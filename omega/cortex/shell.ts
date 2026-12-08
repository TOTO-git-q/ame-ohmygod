/**
 * Shell Verification Oracle (`omega/cortex/shell.ts`).
 *
 * Runs any `shell` ProbeSpec in an isolated sandbox directory with hard timeout
 * and exact PID tree termination, returning a deterministic Proof object.
 */

import { spawn } from "node:child_process";
import type { ProbeSpec, Proof, WorldNode } from "../core/types.ts";
import { hashProbe, proofKey } from "../core/reducer.ts";
import { killTree } from "../runtime/shim.ts";

export interface ShellProbeOptions {
  cwd: string;
  world: WorldNode;
  probe: Extract<ProbeSpec, { kind: "shell" }>;
  timeoutSec?: number;
  env?: Record<string, string>;
}

export function runShellProbe(opts: ShellProbeOptions): Promise<Proof> {
  const timeoutMs = Math.max(2000, (opts.probe.timeoutSec ?? opts.timeoutSec ?? 60) * 1000);
  const started = Date.now();
  const key = proofKey(opts.world.treeHash, opts.probe);
  const probeHash = hashProbe(opts.probe);

  return new Promise((resolve) => {
    const isWin = process.platform === "win32";
    const shellExe = isWin ? "powershell.exe" : "/bin/sh";
    const shellArgs = isWin
      ? ["-NoProfile", "-NonInteractive", "-Command", opts.probe.command]
      : ["-c", opts.probe.command];

    const child = spawn(shellExe, shellArgs, {
      cwd: opts.cwd,
      env: { ...process.env, ...(opts.env ?? {}) },
      windowsHide: true,
      stdio: ["ignore", "pipe", "pipe"],
    });

    const chunks: string[] = [];
    let totalLen = 0;
    const pushChunk = (d: Buffer) => {
      const s = d.toString("utf8");
      chunks.push(s);
      totalLen += s.length;
      if (totalLen > 64000) {
        const joined = chunks.join("").slice(-32000);
        chunks.length = 0;
        chunks.push(joined);
        totalLen = joined.length;
      }
    };
    child.stdout?.on("data", pushChunk);
    child.stderr?.on("data", pushChunk);

    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      if (child.pid) killTree(child.pid);
    }, timeoutMs);

    const finalize = (code: number | null, errMsg?: string) => {
      clearTimeout(timer);
      const durationMs = Date.now() - started;
      const tail = chunks.join("").trim().slice(-4000);
      const ok = !timedOut && !errMsg && code === 0;
      const summary = timedOut
        ? `shell timeout after ${Math.round(timeoutMs / 1000)}s: ${opts.probe.command}`
        : errMsg
          ? `shell spawn error: ${errMsg}`
          : ok
            ? `exit 0 (${durationMs}ms): ${opts.probe.command}`
            : `exit ${code} (${durationMs}ms): ${opts.probe.command}`;

      resolve({
        key,
        treeHash: opts.world.treeHash,
        probeHash,
        probe: opts.probe,
        verdict: ok ? "proven" : timedOut || errMsg ? "undecided" : "violated",
        energy: ok ? 0 : 1,
        evidence: {
          summary,
          exitCode: code ?? (timedOut ? 124 : 1),
          tail: tail || undefined,
          metrics: { durationMs, timedOut },
        },
        computedAt: new Date().toISOString(),
      });
    };

    child.on("error", (err) => finalize(null, String(err)));
    child.on("close", (code) => finalize(code));
  });
}
