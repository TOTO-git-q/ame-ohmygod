/**
 * Stage Lens Optical Cortex Host (`omega/cortex/optical.ts`).
 *
 * Promotes all existing `lenses/*` Stage Lenses into a first-class kernel
 * sensory organ! Spawns a single lazy, reusable Electron 33 offscreen worker
 * (`optical_worker.cjs`), renders any artifact from an immutable WorldNode
 * (or live URL/file), captures crisp PNG + pixel-diff heatmap + DOM/console
 * metrics, and returns a structured `Proof`.
 */

import { spawn, type ChildProcess } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { hashProbe, proofKey } from "../core/reducer.ts";
import type { ProbeSpec, Proof, WorldNode } from "../core/types.ts";
import { killTree } from "../runtime/shim.ts";
import { discoverLenses, matchLens, type LensManifest } from "./lenses.ts";

const MIME: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".htm": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".mjs": "application/javascript; charset=utf-8",
  ".cjs": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".pdf": "application/pdf",
  ".wasm": "application/wasm",
  ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  ".xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  ".pptx": "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  ".glb": "model/gltf-binary",
  ".gltf": "model/gltf+json",
  ".obj": "text/plain; charset=utf-8",
  ".csv": "text/csv; charset=utf-8",
  ".tsv": "text/tab-separated-values; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
  ".md": "text/markdown; charset=utf-8",
  ".py": "text/plain; charset=utf-8",
  ".ts": "text/plain; charset=utf-8",
};

export function findElectronBinary(repoRoot: string): string | null {
  const candidates: string[] = [];
  if (process.env.AME_ELECTRON_EXE) candidates.push(process.env.AME_ELECTRON_EXE);
  const shellJson = path.join(repoRoot, "app", "shell.json");
  if (fs.existsSync(shellJson)) {
    try {
      const cfg = JSON.parse(fs.readFileSync(shellJson, "utf8")) as { electron?: string };
      if (cfg.electron) candidates.push(cfg.electron);
    } catch { /* ignore */ }
  }
  candidates.push("C:\\dev\\electron33\\electron.exe");
  candidates.push(path.join(repoRoot, "node_modules", ".bin", process.platform === "win32" ? "electron.cmd" : "electron"));
  for (const c of candidates) {
    if (c && fs.existsSync(c)) return c;
  }
  return null;
}

interface WorkerResponse {
  id?: string;
  type?: string;
  ok?: boolean;
  error?: string;
  durationMs?: number;
  outPng?: string | null;
  outHeatmapPng?: string | null;
  rendered?: { ok?: boolean; error?: string; info?: unknown } | null;
  inspected?: {
    lensId?: string;
    errors?: string[];
    viewport?: { width: number; height: number; scrollWidth: number; scrollHeight: number; overflowX: boolean; overflowY: boolean };
    textLength?: number;
    canvasCount?: number;
    nonBlankCanvasCount?: number;
    imgCount?: number;
    brokenImages?: number;
    interactiveCount?: number;
    renderInfo?: unknown;
  } | null;
  consoleErrors?: string[];
  bitmap?: { width: number; height: number; nonBlankRatio: number; distinctBuckets: number };
  diff?: { pixelDiffRatio: number; changedPixels: number; width: number; height: number } | null;
}

export interface OpticalProbeInput {
  world: WorldNode;
  probe: Extract<ProbeSpec, { kind: "optical" }>;
  /** Base HTTP URL serving `lenses/` and world files, OR local filesystem root to serve ephemerally. */
  baseUrl?: string;
  targetUrl?: string;
  prevUrl?: string;
  localRoot?: string;
  prevLocalRoot?: string;
  prevPngPath?: string;
  outputDir: string;
  settleMs?: number;
}

export class OpticalCortex {
  private readonly repoRoot: string;
  private readonly lenses: LensManifest[];
  private worker: ChildProcess | null = null;
  private workerBaseUrl: string | null = null;
  private workerReady: Promise<string> | null = null;
  private readyFile: string | null = null;

  constructor(repoRoot: string) {
    this.repoRoot = repoRoot;
    this.lenses = discoverLenses(repoRoot);
  }

  listLenses(): LensManifest[] {
    return this.lenses;
  }

  match(targetPath: string): LensManifest | null {
    return matchLens(this.lenses, targetPath);
  }

  private ensureWorker(): Promise<string> {
    if (this.worker && !this.worker.killed && this.workerReady) return this.workerReady;

    const electronExe = findElectronBinary(this.repoRoot);
    if (!electronExe) {
      return Promise.reject(new Error("Electron binary not found (set AME_ELECTRON_EXE or install C:\\dev\\electron33\\electron.exe)"));
    }

    const workerScript = path.join(path.dirname(fileURLToPath(import.meta.url)), "optical_worker.cjs");
    const readyPath = path.join(os.tmpdir(), `ame-opt-ready-${process.pid}-${crypto.randomBytes(4).toString("hex")}.json`);
    this.readyFile = readyPath;
    const env = { ...process.env };
    delete env.ELECTRON_RUN_AS_NODE;

    const child = spawn(electronExe, [workerScript, `--ready-file=${readyPath}`], {
      cwd: this.repoRoot,
      env,
      windowsHide: true,
      stdio: "ignore",
    });
    this.worker = child;

    this.workerReady = new Promise<string>((resolve, reject) => {
      const deadline = Date.now() + 15000;
      const poll = () => {
        if (fs.existsSync(readyPath)) {
          try {
            const info = JSON.parse(fs.readFileSync(readyPath, "utf8")) as { port: number };
            if (info.port > 0) {
              this.workerBaseUrl = `http://127.0.0.1:${info.port}`;
              try { fs.unlinkSync(readyPath); } catch { /* ignore */ }
              resolve(this.workerBaseUrl);
              return;
            }
          } catch { /* wait */ }
        }
        if (child.exitCode !== null) {
          reject(new Error(`optical worker exited with code ${child.exitCode} before ready`));
          return;
        }
        if (Date.now() > deadline) {
          reject(new Error("optical worker boot timeout (15s)"));
          return;
        }
        setTimeout(poll, 50);
      };
      child.on("error", (err) => reject(err));
      child.on("close", () => {
        this.worker = null;
        this.workerBaseUrl = null;
        this.workerReady = null;
      });
      poll();
    });

    return this.workerReady;
  }

  private async sendWorker(req: Record<string, unknown>, timeoutMs = 25000): Promise<WorkerResponse> {
    const base = await this.ensureWorker();
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    try {
      const resp = await fetch(`${base}/render`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(req),
        signal: ctrl.signal,
      });
      return (await resp.json()) as WorkerResponse;
    } catch (err) {
      return { ok: false, error: `optical worker RPC failed: ${String(err)}` };
    } finally {
      clearTimeout(timer);
    }
  }

  private startEphemeralServer(mounts: Array<{ prefix: string; rootDir: string }>): Promise<{ url: string; close(): Promise<void> }> {
    return new Promise((resolve, reject) => {
      const server = http.createServer((req, res) => {
        const rawUrl = decodeURIComponent((req.url || "/").split("?")[0]);
        for (const m of mounts) {
          if (rawUrl === m.prefix || rawUrl.startsWith(m.prefix + "/")) {
            const rel = rawUrl.slice(m.prefix.length).replace(/^\/+/, "");
            const full = path.resolve(m.rootDir, rel);
            if (!full.startsWith(path.resolve(m.rootDir)) || !fs.existsSync(full) || fs.statSync(full).isDirectory()) {
              res.writeHead(404);
              res.end("not found");
              return;
            }
            const ext = path.extname(full).toLowerCase();
            res.writeHead(200, {
              "Content-Type": MIME[ext] || "application/octet-stream",
              "Cache-Control": "no-store",
            });
            fs.createReadStream(full).pipe(res);
            return;
          }
        }
        res.writeHead(404);
        res.end("not found");
      });
      server.on("error", reject);
      server.listen(0, "127.0.0.1", () => {
        const addr = server.address() as { port: number };
        resolve({
          url: `http://127.0.0.1:${addr.port}`,
          close: () => new Promise<void>((r) => server.close(() => r())),
        });
      });
    });
  }

  async probe(input: OpticalProbeInput): Promise<Proof> {
    const key = proofKey(input.world.treeHash, input.probe);
    const probeHash = hashProbe(input.probe);
    const lens = input.probe.lensId
      ? this.lenses.find((l) => l.id === input.probe.lensId) ?? this.match(input.probe.path)
      : this.match(input.probe.path);
    if (!lens) {
      return {
        key,
        treeHash: input.world.treeHash,
        probeHash,
        probe: input.probe,
        verdict: "undecided",
        energy: 1,
        evidence: { summary: `no Stage Lens matched ${input.probe.path}` },
        computedAt: new Date().toISOString(),
      };
    }

    let ephemeral: { url: string; close(): Promise<void> } | null = null;
    try {
      await this.ensureWorker();
      let baseUrl = input.baseUrl;
      let targetUrl = input.targetUrl;
      let prevUrl = input.prevUrl;

      if (!baseUrl) {
        const mounts: Array<{ prefix: string; rootDir: string }> = [
          { prefix: "/lenses", rootDir: path.join(this.repoRoot, "lenses") },
        ];
        if (input.localRoot) mounts.push({ prefix: "/curr", rootDir: input.localRoot });
        if (input.prevLocalRoot) mounts.push({ prefix: "/prev", rootDir: input.prevLocalRoot });
        ephemeral = await this.startEphemeralServer(mounts);
        baseUrl = ephemeral.url;
      }

      const relClean = input.probe.path.replace(/\\/g, "/").replace(/^\/+/, "");
      if (!targetUrl) {
        targetUrl = /^https?:\/\//i.test(input.probe.path)
          ? input.probe.path
          : `${baseUrl}/curr/${relClean.split("/").map(encodeURIComponent).join("/")}`;
      }
      if (!prevUrl && input.prevLocalRoot) {
        prevUrl = `${baseUrl}/prev/${relClean.split("/").map(encodeURIComponent).join("/")}`;
      }

      const lensUrl = `${baseUrl}/lenses/${encodeURIComponent(lens.id)}/${lens.entry}?lens=${encodeURIComponent(lens.id)}`;
      const shotId = `${input.world.id}_${key.slice(0, 10)}`;
      fs.mkdirSync(input.outputDir, { recursive: true });
      const outPng = path.join(input.outputDir, `${shotId}.png`);
      const outHeatmapPng = input.prevPngPath ? path.join(input.outputDir, `${shotId}_diff.png`) : undefined;

      const res = await this.sendWorker({
        id: crypto.randomBytes(6).toString("hex"),
        lensUrl,
        targetUrl,
        targetPath: relClean,
        prevUrl,
        viewport: input.probe.viewport ?? { w: 1280, h: 800 },
        outPng,
        outHeatmapPng,
        prevPng: input.prevPngPath,
        settleMs: input.settleMs ?? (lens.id === "three-stage" ? 700 : 380),
      });

      const violations: string[] = [];
      if (!res.ok) violations.push(res.error || res.rendered?.error || "render failed");

      const allErrors = [...(res.consoleErrors ?? []), ...(res.inspected?.errors ?? [])];
      const checks = new Set(input.probe.checks);
      if (checks.has("zero_console_errors") && allErrors.length > 0) {
        violations.push(`${allErrors.length} console/runtime error(s): ${allErrors[0]}`);
      }
      if (checks.has("non_blank")) {
        // Pure physical check: fail ONLY if every single sampled pixel is identical (single solid color)
        const buckets = res.bitmap?.distinctBuckets ?? 0;
        if (buckets <= 1) {
          violations.push(`rendered frame is a single flat solid color (distinctBuckets=${buckets})`);
        }
      }
      if (checks.has("no_overflow") && res.inspected?.viewport?.overflowX) {
        const vp = res.inspected.viewport;
        violations.push(`horizontal overflow (${vp.scrollWidth}px > ${vp.width}px)`);
      }
      if ((res.inspected?.brokenImages ?? 0) > 0) {
        violations.push(`${res.inspected!.brokenImages} broken image(s)`);
      }

      const ok = violations.length === 0;
      const metrics: Record<string, number | string | boolean> = {
        lensId: lens.id,
        durationMs: res.durationMs ?? 0,
        nonBlankRatio: res.bitmap?.nonBlankRatio ?? 0,
        distinctBuckets: res.bitmap?.distinctBuckets ?? 0,
        consoleErrorCount: allErrors.length,
        overflowX: res.inspected?.viewport?.overflowX ?? false,
        textLength: res.inspected?.textLength ?? 0,
        canvasCount: res.inspected?.canvasCount ?? 0,
        brokenImages: res.inspected?.brokenImages ?? 0,
      };
      if (res.diff) {
        metrics.pixelDiffRatio = res.diff.pixelDiffRatio;
        metrics.changedPixels = res.diff.changedPixels;
      }

      return {
        key,
        treeHash: input.world.treeHash,
        probeHash,
        probe: input.probe,
        verdict: ok ? "proven" : "violated",
        energy: ok ? 0 : Math.min(1, violations.length),
        evidence: {
          summary: ok
            ? `optical(${lens.id}) PASS ${relClean} (${res.durationMs ?? 0}ms, nonBlank=${metrics.nonBlankRatio}${res.diff ? `, diff=${res.diff.pixelDiffRatio}` : ""})`
            : `optical(${lens.id}) FAIL ${relClean}: ${violations.join("; ")}`,
          screenshotRef: res.outPng || undefined,
          diffHeatmapRef: res.outHeatmapPng || undefined,
          diffRatio: res.diff?.pixelDiffRatio,
          consoleErrors: allErrors.length ? allErrors : undefined,
          tail: allErrors.length ? allErrors.join("\n") : undefined,
          metrics,
        },
        computedAt: new Date().toISOString(),
      };
    } catch (err) {
      return {
        key,
        treeHash: input.world.treeHash,
        probeHash,
        probe: input.probe,
        verdict: "undecided",
        energy: 1,
        evidence: { summary: `optical cortex error: ${String(err)}` },
        computedAt: new Date().toISOString(),
      };
    } finally {
      if (ephemeral) await ephemeral.close();
    }
  }

  close(): void {
    const base = this.workerBaseUrl;
    const pid = this.worker?.pid;
    if (base) {
      fetch(`${base}/quit`, { method: "POST" }).catch(() => {});
    }
    if (this.readyFile && fs.existsSync(this.readyFile)) {
      try { fs.unlinkSync(this.readyFile); } catch { /* ignore */ }
    }
    if (pid) {
      setTimeout(() => killTree(pid), 350).unref();
    }
    this.worker = null;
    this.workerBaseUrl = null;
    this.workerReady = null;
  }
}
