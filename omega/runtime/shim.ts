/**
 * Crash-Only Detached Run Supervisor (`shim.ts`).
 *
 * Every external CLI impulse runs inside its own detached OS process group:
 *   - Writes `meta.json` (PID, child PID, status, exitCode, usage, summary)
 *   - Appends normalized stream events to `events.ndjson`
 *   - Watches `live_in.ndjson` for mid-turn live user input (`liveInput: true` CLIs)
 *   - If `daemon.ts` crashes or restarts mid-run, the CLI keeps running uninterrupted;
 *     on restart `daemon.ts` simply calls `attachRun(runDir)` and picks up every event!
 */

import { execFileSync, spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseStreamLine, type HarnessConfig, type NormalizedStreamEvent } from "./drivers.ts";

export interface ShimSpec {
  runId: string;
  runDir: string;
  argv: string[];
  cwd: string;
  env: Record<string, string>;
  stdinPayload: string;
  parser: HarnessConfig["parser"];
  liveInput: boolean;
  stdinJsonTemplate?: Record<string, unknown>;
  timeoutSec: number;
}

export interface ShimMeta {
  runId: string;
  shimPid: number;
  childPid?: number;
  status: "starting" | "running" | "done" | "failed" | "stopped" | "timeout";
  exitCode?: number | null;
  handle?: string;
  summary?: string;
  error?: string;
  usage: {
    inputTokens?: number;
    cacheReadTokens?: number;
    cacheWriteTokens?: number;
    outputTokens?: number;
    costUsd?: number;
  };
  startedAt: string;
  endedAt?: string;
}

export function isPidAlive(pid?: number): boolean {
  if (!pid || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

export function killTree(pid?: number): void {
  if (!pid || pid <= 0 || pid === process.pid) return;
  try {
    if (process.platform === "win32") {
      execFileSync("taskkill", ["/PID", String(pid), "/T", "/F"], {
        windowsHide: true,
        stdio: "ignore",
        timeout: 8000,
      });
    } else {
      try {
        process.kill(-pid, "SIGKILL");
      } catch {
        process.kill(pid, "SIGKILL");
      }
    }
  } catch {
    // already exited
  }
}

function writeJsonAtomic(filePath: string, data: unknown): void {
  const payload = JSON.stringify(data, null, 2);
  const tmp = `${filePath}.${process.pid}.${Math.random().toString(36).slice(2, 7)}.tmp`;
  fs.writeFileSync(tmp, payload, "utf8");
  for (let attempt = 0; attempt < 6; attempt++) {
    try {
      fs.renameSync(tmp, filePath);
      return;
    } catch (err) {
      const code = (err as NodeJS.ErrnoException)?.code;
      if (code !== "EPERM" && code !== "EBUSY" && code !== "EACCES") {
        try { fs.unlinkSync(tmp); } catch { /* ignore */ }
        throw err;
      }
      // Small synchronous backoff on Windows rename contention
      const sab = new SharedArrayBuffer(4);
      Atomics.wait(new Int32Array(sab), 0, 0, 15 * (attempt + 1));
    }
  }
  // Fallback direct overwrite if rename stayed contested
  fs.writeFileSync(filePath, payload, "utf8");
  try { fs.unlinkSync(tmp); } catch { /* ignore */ }
}

export function readShimMeta(runDir: string): ShimMeta | null {
  const p = path.join(runDir, "meta.json");
  if (!fs.existsSync(p)) return null;
  try {
    return JSON.parse(fs.readFileSync(p, "utf8")) as ShimMeta;
  } catch {
    return null;
  }
}

export function launchDetachedRun(spec: ShimSpec): ShimMeta {
  fs.mkdirSync(spec.runDir, { recursive: true });
  const specPath = path.join(spec.runDir, "spec.json");
  writeJsonAtomic(specPath, spec);

  const initialMeta: ShimMeta = {
    runId: spec.runId,
    shimPid: 0,
    status: "starting",
    usage: {},
    startedAt: new Date().toISOString(),
  };
  writeJsonAtomic(path.join(spec.runDir, "meta.json"), initialMeta);
  fs.writeFileSync(path.join(spec.runDir, "events.ndjson"), "", "utf8");

  const shimScript = fileURLToPath(import.meta.url);
  const child = spawn(process.execPath, [shimScript, specPath], {
    detached: true,
    stdio: "ignore",
    windowsHide: true,
    cwd: os.tmpdir(),
  });
  child.unref();

  // Do NOT rewrite meta.json after spawn — the detached shim owns meta.json exclusively
  return { ...initialMeta, shimPid: child.pid ?? 0 };
}

export function injectLiveInput(runDir: string, text: string): void {
  const p = path.join(runDir, "live_in.ndjson");
  fs.appendFileSync(p, JSON.stringify({ text, ts: new Date().toISOString() }) + "\n", "utf8");
}

export function stopDetachedRun(runDir: string): void {
  fs.writeFileSync(path.join(runDir, "stop.flag"), "1", "utf8");
  const meta = readShimMeta(runDir);
  if (meta?.childPid) killTree(meta.childPid);
  if (meta?.shimPid && isPidAlive(meta.shimPid)) killTree(meta.shimPid);
}

export interface AttachedRunWatcher {
  promise: Promise<ShimMeta>;
  cancelWatch(): void;
}

/**
 * Attach (or re-attach after a daemon restart!) to a detached run directory.
 * Streams every normalized event from `events.ndjson` and resolves once the run ends.
 */
export function attachRun(
  runDir: string,
  onEvent?: (ev: NormalizedStreamEvent) => void,
  opts: { pollMs?: number; startOffset?: number } = {}
): AttachedRunWatcher {
  const pollMs = opts.pollMs ?? 60;
  let offset = opts.startOffset ?? 0;
  let partial = "";
  let timer: NodeJS.Timeout | null = null;
  let cancelled = false;

  const eventsPath = path.join(runDir, "events.ndjson");

  const drainNewEvents = () => {
    if (!fs.existsSync(eventsPath)) return;
    const stat = fs.statSync(eventsPath);
    if (stat.size <= offset) return;
    const fd = fs.openSync(eventsPath, "r");
    try {
      const len = stat.size - offset;
      const buf = Buffer.allocUnsafe(len);
      fs.readSync(fd, buf, 0, len, offset);
      offset = stat.size;
      const text = partial + buf.toString("utf8");
      const lines = text.split("\n");
      partial = lines.pop() ?? "";
      for (const line of lines) {
        if (!line.trim()) continue;
        try {
          const parsed = JSON.parse(line) as NormalizedStreamEvent;
          onEvent?.(parsed);
        } catch {
          // ignore malformed partial
        }
      }
    } finally {
      fs.closeSync(fd);
    }
  };

  const promise = new Promise<ShimMeta>((resolve) => {
    const tick = () => {
      if (cancelled) return;
      drainNewEvents();
      const meta = readShimMeta(runDir);
      if (meta && meta.status !== "starting" && meta.status !== "running") {
        drainNewEvents();
        resolve(meta);
        return;
      }
      // Crash check: if shim exited unexpectedly without updating meta
      if (meta && meta.shimPid > 0 && !isPidAlive(meta.shimPid)) {
        // One final re-read in case meta was written right before exit
        const finalMeta = readShimMeta(runDir);
        drainNewEvents();
        if (finalMeta && finalMeta.status !== "starting" && finalMeta.status !== "running") {
          resolve(finalMeta);
          return;
        }
        const deadMeta: ShimMeta = {
          ...(finalMeta ?? meta),
          status: "failed",
          error: "shim process exited unexpectedly",
          endedAt: new Date().toISOString(),
        };
        writeJsonAtomic(path.join(runDir, "meta.json"), deadMeta);
        resolve(deadMeta);
        return;
      }
      timer = setTimeout(tick, pollMs);
      timer.unref();
    };
    tick();
  });

  return {
    promise,
    cancelWatch() {
      cancelled = true;
      if (timer) clearTimeout(timer);
    },
  };
}

/* ------------------------------------------- Detached Worker Entrypoint */

async function runAsDetachedWorker(specPath: string): Promise<void> {
  const spec = JSON.parse(fs.readFileSync(specPath, "utf8")) as ShimSpec;
  const metaPath = path.join(spec.runDir, "meta.json");
  const eventsPath = path.join(spec.runDir, "events.ndjson");
  const stderrPath = path.join(spec.runDir, "stderr.log");
  const stopFlag = path.join(spec.runDir, "stop.flag");
  const liveInPath = path.join(spec.runDir, "live_in.ndjson");

  const meta: ShimMeta = {
    runId: spec.runId,
    shimPid: process.pid,
    status: "running",
    usage: {},
    startedAt: new Date().toISOString(),
  };

  const [cmd, ...args] = spec.argv;
  const child = spawn(cmd, args, {
    cwd: spec.cwd,
    env: spec.env,
    windowsHide: true,
    stdio: ["pipe", "pipe", "pipe"],
  });

  meta.childPid = child.pid;
  writeJsonAtomic(metaPath, meta);

  let textBuf = "";
  let stdoutPartial = "";
  let liveInOffset = 0;
  let settled = false;

  const appendEvent = (ev: NormalizedStreamEvent) => {
    fs.appendFileSync(eventsPath, JSON.stringify(ev) + "\n", "utf8");
    if (ev.ev === "init" && ev.handle) meta.handle = ev.handle;
    if (ev.ev === "delta") textBuf += ev.text;
    if (ev.ev === "result") {
      if (ev.handle) meta.handle = ev.handle;
      if (ev.text) textBuf = ev.text;
      if (typeof ev.costUsd === "number") meta.usage.costUsd = ev.costUsd;
      // Disposable-leaf physics: once the turn emits its final `result`, close stdin
      // so `--input-format stream-json` CLIs (claude / agy) exit cleanly instead of waiting forever!
      if (spec.liveInput && !child.stdin.writableEnded) {
        try { child.stdin.end(); } catch { /* ignore */ }
      }
    }
    if (ev.ev === "usage") {
      if (ev.inputTokens !== undefined) meta.usage.inputTokens = ev.inputTokens;
      if (ev.cacheReadTokens !== undefined) meta.usage.cacheReadTokens = ev.cacheReadTokens;
      if (ev.cacheWriteTokens !== undefined) meta.usage.cacheWriteTokens = ev.cacheWriteTokens;
      if (ev.outputTokens !== undefined) meta.usage.outputTokens = ev.outputTokens;
      if (ev.costUsd !== undefined) meta.usage.costUsd = ev.costUsd;
    }
    if (ev.ev === "error") {
      meta.error = ev.message;
    }
  };

  // Deliver initial prompt over stdin
  if (spec.stdinPayload) {
    child.stdin.write(spec.stdinPayload, "utf8");
  }
  if (!spec.liveInput) {
    child.stdin.end();
  }

  // Poll stop flag & live input file
  const controlTimer = setInterval(() => {
    if (fs.existsSync(stopFlag)) {
      meta.status = "stopped";
      killTree(child.pid);
      return;
    }
    if (spec.liveInput && fs.existsSync(liveInPath)) {
      const st = fs.statSync(liveInPath);
      if (st.size > liveInOffset) {
        const fd = fs.openSync(liveInPath, "r");
        try {
          const buf = Buffer.allocUnsafe(st.size - liveInOffset);
          fs.readSync(fd, buf, 0, buf.length, liveInOffset);
          liveInOffset = st.size;
          for (const line of buf.toString("utf8").split("\n")) {
            if (!line.trim()) continue;
            const item = JSON.parse(line) as { text: string };
            if (spec.stdinJsonTemplate) {
              const payload = JSON.stringify(spec.stdinJsonTemplate).replace(
                '"' + "{prompt}" + '"',
                JSON.stringify(item.text)
              );
              child.stdin.write(payload + "\n", "utf8");
            } else {
              child.stdin.write(item.text + "\n", "utf8");
            }
          }
        } catch {
          // ignore write after exit
        } finally {
          fs.closeSync(fd);
        }
      }
    }
  }, 100);

  const timeoutTimer = setTimeout(() => {
    meta.status = "timeout";
    meta.error = `impulse timed out after ${spec.timeoutSec}s`;
    killTree(child.pid);
  }, Math.max(5, spec.timeoutSec) * 1000);

  child.stdout.on("data", (chunk: Buffer) => {
    stdoutPartial += chunk.toString("utf8");
    const lines = stdoutPartial.split(/\r?\n/);
    stdoutPartial = lines.pop() ?? "";
    for (const line of lines) {
      for (const ev of parseStreamLine(spec.parser, line)) {
        appendEvent(ev);
      }
    }
  });

  child.stderr.on("data", (chunk: Buffer) => {
    fs.appendFileSync(stderrPath, chunk);
  });

  const finalize = (code: number | null, errMsg?: string) => {
    if (settled) return;
    settled = true;
    clearInterval(controlTimer);
    clearTimeout(timeoutTimer);
    if (stdoutPartial.trim()) {
      for (const ev of parseStreamLine(spec.parser, stdoutPartial)) {
        appendEvent(ev);
      }
    }
    meta.exitCode = code;
    meta.summary = textBuf.trim();
    if (errMsg) meta.error = errMsg;
    if (meta.status === "running") {
      meta.status = code === 0 && !meta.error ? "done" : "failed";
      if (meta.status === "failed" && !meta.error) {
        const stderrTail = fs.existsSync(stderrPath)
          ? fs.readFileSync(stderrPath, "utf8").slice(-800).trim()
          : "";
        meta.error = meta.summary || stderrTail || `process exited with code ${code}`;
      }
    }
    meta.endedAt = new Date().toISOString();
    writeJsonAtomic(metaPath, meta);
  };

  child.on("error", (err) => finalize(null, err.message));
  child.on("close", (code) => finalize(code));
}

// Execute worker mode when invoked directly as `node omega/runtime/shim.ts <spec.json>`
const isMain = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));
if (isMain && process.argv[2]) {
  void runAsDetachedWorker(process.argv[2]);
}
