/**
 * Single-Process Async AME-Ω Daemon (`omega/runtime/daemon.ts`).
 *
 * Unifies:
 *   - Deterministic Event-Sourced Kernel (`OmegaDB` SQLite 3.51.3 WAL + `reducer.ts`)
 *   - Shadow-Git WorldStore serving ANY immutable world file via HTTP (`/worlds/:wid/fs/*`)
 *   - Stage Lens Optical Cortex + Shell/Counterfactual CAS Proof Runner
 *   - Unshackled Stigmergic Resonance Engine (`resonance.ts`)
 *   - Leaf-Scoped Streamable HTTP MCP JSON-RPC 2.0 Gateway (`/mcp/:token`)
 *   - Zero-Dependency WebSocket Incremental Delta Stream (`/ws`)
 *   - Static host for `ui/`, `lenses/`, and captured optical PNGs (`/media/*`)
 */

import crypto from "node:crypto";
import fs from "node:fs";
import http, { type IncomingMessage, type ServerResponse } from "node:http";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { OmegaDB } from "../core/db.ts";
import { createEmptyState, decide, evolve } from "../core/reducer.ts";
import type {
  Command,
  DomainEvent,
  Effect,
  KernelState,
  ProbeSpec,
  SpatialAnchor,
  SpeciesProfile,
} from "../core/types.ts";
import { findElectronBinary, OpticalCortex } from "../cortex/optical.ts";
import { runProofWithCas } from "../cortex/runner.ts";
import { WorldStore } from "../reality/worldstore.ts";
import { checkHarnessAvailability, type HarnessConfig } from "./drivers.ts";
import { McpGateway } from "./mcp.ts";
import { ResonanceEngine } from "./resonance.ts";
import { WsHub } from "./ws.ts";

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
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
  ".woff": "font/woff",
  ".ttf": "font/ttf",
  ".otf": "font/otf",
  ".cur": "image/x-icon",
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
  ".md": "text/markdown; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
  ".py": "text/plain; charset=utf-8",
  ".ts": "text/plain; charset=utf-8",
  ".mp4": "video/mp4",
  ".webm": "video/webm",
};

export interface DaemonOptions {
  repoRoot?: string;
  hubDir?: string;
  host?: string;
  port?: number;
  registryOverride?: { harnesses: Record<string, HarnessConfig>; species: SpeciesProfile[] };
}

export interface OmegaDaemon {
  url: string;
  port: number;
  hubDir: string;
  db: OmegaDB;
  ws: WsHub;
  optical: OpticalCortex;
  mcp: McpGateway;
  resonance: ResonanceEngine;
  getState(projectId: string): KernelState | null;
  getWorldStore(projectId: string): WorldStore | null;
  dispatch(projectId: string, cmd: Command): { ok: boolean; events: DomainEvent[]; effects: Effect[]; error?: string };
  createProject(opts: { projectId?: string; title: string; workspacePath: string }): KernelState;
  close(): Promise<void>;
}

function defaultHubDir(): string {
  if (process.env.AME_HUB_DIR) return path.resolve(process.env.AME_HUB_DIR);
  const home = os.homedir();
  return path.join(home, ".ameharness");
}

function readBody(req: IncomingMessage, maxBytes = 4 * 1024 * 1024): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    req.on("data", (c: Buffer) => {
      size += c.length;
      if (size > maxBytes) {
        reject(new Error("request body too large"));
        req.destroy();
        return;
      }
      chunks.push(c);
    });
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}

function sendJson(res: ServerResponse, status: number, body: unknown): void {
  const buf = Buffer.from(JSON.stringify(body), "utf8");
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": buf.length,
    "Cache-Control": "no-store",
  });
  res.end(buf);
}

function serveStaticFile(res: ServerResponse, rootDir: string, relPath: string): boolean {
  const clean = relPath.replace(/^\/+/, "");
  const full = path.resolve(rootDir, clean);
  const absRoot = path.resolve(rootDir);
  if (!full.startsWith(absRoot) || !fs.existsSync(full) || fs.statSync(full).isDirectory()) {
    return false;
  }
  const ext = path.extname(full).toLowerCase();
  res.writeHead(200, {
    "Content-Type": MIME[ext] || "application/octet-stream",
    "Cache-Control": "no-store",
  });
  fs.createReadStream(full).pipe(res);
  return true;
}

export async function startOmegaDaemon(opts: DaemonOptions = {}): Promise<OmegaDaemon> {
  const repoRoot = path.resolve(opts.repoRoot ?? path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", ".."));
  const hubDir = path.resolve(opts.hubDir ?? defaultHubDir());
  fs.mkdirSync(hubDir, { recursive: true });
  fs.mkdirSync(path.join(hubDir, "media"), { recursive: true });

  const db = new OmegaDB(path.join(hubDir, "omega.db"));
  const ws = new WsHub();
  const optical = new OpticalCortex(repoRoot);

  const states = new Map<string, KernelState>();
  const worldStores = new Map<string, WorldStore>();
  const eventCountsSinceSnap = new Map<string, number>();

  let boundPort = 0;
  const baseUrl = () => `http://127.0.0.1:${boundPort}`;

  const getWorldStore = (projectId: string): WorldStore | null => {
    if (worldStores.has(projectId)) return worldStores.get(projectId)!;
    const st = states.get(projectId);
    if (!st) return null;
    const store = new WorldStore(hubDir, projectId);
    worldStores.set(projectId, store);
    return store;
  };

  // Hydrate all persisted projects deterministically from snapshot + delta_log
  for (const pid of db.listProjectIds()) {
    const snap = db.loadSnapshot(pid);
    let st = snap ? snap.state : createEmptyState();
    const afterSeq = snap ? snap.seq : 0;
    const rows = db.readEvents(pid, afterSeq);
    for (const r of rows) {
      st = evolve(st, r.event, r.seq);
    }
    if (st.projectId) {
      states.set(st.projectId, st);
    }
  }

  let resonance!: ResonanceEngine;

  const dispatch = (
    projectId: string,
    cmd: Command
  ): { ok: boolean; events: DomainEvent[]; effects: Effect[]; error?: string } => {
    try {
      const cur = states.get(projectId) ?? createEmptyState();
      const { events, effects } = decide(cur, cmd);
      if (events.length === 0) return { ok: true, events: [], effects };

      const stored = db.appendEvents(projectId, cur.epoch, events);
      let next = cur;
      for (const row of stored) {
        next = evolve(next, row.event, row.seq);
      }
      states.set(projectId, next);

      const since = (eventCountsSinceSnap.get(projectId) ?? 0) + stored.length;
      if (since >= 20 || cmd.type === "INIT_PROJECT" || cmd.type === "COMPACT_EPOCH") {
        db.saveSnapshot(next);
        eventCountsSinceSnap.set(projectId, 0);
      } else {
        eventCountsSinceSnap.set(projectId, since);
      }

      // Broadcast atomic incremental delta to all subscribed WebSocket clients in <1ms!
      ws.broadcast(projectId, {
        type: "delta",
        projectId,
        seq: next.seq,
        epoch: next.epoch,
        events: stored.map((r) => ({ seq: r.seq, event: r.event })),
      });

      // Handle pure side-effects emitted by the reducer
      for (const eff of effects) {
        if (eff.type === "PROJECT_WORLD_TO_DISK") {
          const store = getWorldStore(projectId);
          if (store && next.workspacePath) {
            store.projectToWorkspace(eff.worldId, next.workspacePath);
          }
        }
      }

      return { ok: true, events, effects };
    } catch (err) {
      return { ok: false, events: [], effects: [], error: String((err as Error)?.message ?? err) };
    }
  };

  // Reconcile any orphaned running/starting impulses left behind from a previous app crash/close
  for (const [pid, st] of states.entries()) {
    const orphans = Object.values(st.impulses || {}).filter(
      (i) => i.status === "running" || i.status === "starting"
    );
    if (orphans.length > 0) {
      const ts = new Date().toISOString();
      for (const imp of orphans) {
        dispatch(pid, {
          type: "FINISH_IMPULSE",
          impulseId: imp.id,
          status: "stopped",
          error: "上次会话关闭时已中断",
          ts,
        });
      }
    }
  }

  const mcp = new McpGateway({
    getState: (pid) => states.get(pid) ?? null,
    dispatch: (pid, cmd) => {
      const r = dispatch(pid, cmd);
      if (r.ok && r.effects.some((e) => e.type === "SCHEDULE_RESONANCE")) {
        setTimeout(() => resonance.tick(pid), 10).unref();
      }
      return { ok: r.ok, error: r.error };
    },
    diffWorlds: (pid, baseWid, targetWid) => {
      const store = getWorldStore(pid);
      if (!store) return "";
      return store.diffPatch(baseWid, targetWid);
    },
    readWorldFile: (pid, wid, relPath) => {
      const store = getWorldStore(pid);
      if (!store) return null;
      return store.readText(wid, relPath);
    },
    fuseWorlds: (pid, baseWid, worldA, worldB) => {
      const store = getWorldStore(pid);
      if (!store) return { ok: false, detail: "project not found" };
      return store.fuse(baseWid, worldA, worldB);
    },
    runProbe: async (pid, spec) => {
      const st = states.get(pid);
      const store = getWorldStore(pid);
      if (!st || !store) throw new Error("project not found");
      const w = st.worlds[st.headWorldId];
      if (!w) throw new Error("head world missing");
      const res = await runProofWithCas(
        {
          db,
          worldStore: store,
          optical,
          world: w,
          parentWorld: w.parents[0] ? st.worlds[w.parents[0]] : null,
          mediaDir: path.join(hubDir, "media", pid),
        },
        spec
      );
      dispatch(pid, { type: "RECORD_PROOF", proof: res.proof, ts: new Date().toISOString() });
      return res.proof;
    },
  });

  resonance = new ResonanceEngine({
    repoRoot,
    hubDir,
    db,
    optical,
    mcp,
    mcpBaseUrl: () => `${baseUrl()}/mcp`,
    getState: (pid) => states.get(pid) ?? null,
    getWorldStore,
    dispatch,
    onLiveStream: (projectId, impulseId, holeId, speciesId, ev) => {
      ws.broadcast(projectId, {
        type: "stream",
        projectId,
        impulseId,
        holeId,
        speciesId,
        ev,
      });
    },
    registryOverride: opts.registryOverride,
  });

  const createProject = (input: { projectId?: string; title: string; workspacePath: string }): KernelState => {
    const absPath = path.resolve(input.workspacePath);
    fs.mkdirSync(absPath, { recursive: true });
    const projectId = input.projectId || `p-${crypto.randomBytes(4).toString("hex")}`;
    const detected = WorldStore.detectWorkspaceKind(absPath);
    const store = new WorldStore(hubDir, projectId);
    worldStores.set(projectId, store);

    const rootWorld = store.capture(absPath, { cause: "init", label: "初始现实" });
    const skeletonText = store.extractSkeleton(rootWorld.id);
    const ts = new Date().toISOString();

    const res = dispatch(projectId, {
      type: "INIT_PROJECT",
      projectId,
      title: input.title.trim() || path.basename(absPath) || "未命名项目",
      workspacePath: absPath,
      workspaceKind: detected.kind,
      mainBranch: detected.mainBranch ?? null,
      rootWorld,
      skeletonText,
      ts,
    });
    if (!res.ok) throw new Error(res.error || "INIT_PROJECT failed");
    return states.get(projectId)!;
  };

  const server = http.createServer(async (req, res) => {
    const method = req.method || "GET";
    const parsedUrl = new URL(req.url || "/", "http://127.0.0.1");
    const pathname = decodeURIComponent(parsedUrl.pathname);

    // CORS for loopback UI / lens frames
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");
    res.setHeader("Access-Control-Allow-Methods", "GET, POST, DELETE, OPTIONS");
    if (method === "OPTIONS") {
      res.writeHead(204);
      res.end();
      return;
    }

    try {
      // --- Health & Metadata ---
      if (method === "GET" && pathname === "/api/health") {
        const reg = resonance.getRegistry();
        sendJson(res, 200, {
          ok: true,
          engine: "ame-omega",
          version: "3.0.0",
          pid: process.pid,
          hubDir,
          sqliteVersion: db.sqliteVersion(),
          walMode: db.journalMode(),
          electronAvailable: Boolean(findElectronBinary(repoRoot)),
          lenses: optical.listLenses().length,
          species: reg.species.length,
          wsClients: ws.count(),
        });
        return;
      }

      if (method === "GET" && pathname === "/api/lenses") {
        sendJson(res, 200, { lenses: optical.listLenses() });
        return;
      }

      if (method === "GET" && pathname === "/api/species") {
        const reg = resonance.getRegistry();
        const exeVars = { python: process.env.AME_PYTHON || "python", root: repoRoot };
        const harnessAvailability = new Map<string, { available: boolean; resolved: string }>();
        const harnesses = Object.entries(reg.harnesses).map(([id, h]) => {
          const check = checkHarnessAvailability(h, exeVars);
          harnessAvailability.set(id, check);
          return {
            id,
            vendor: h.vendor,
            label: h.label,
            canFork: h.canFork,
            liveInput: h.liveInput,
            supportsMcp: h.supportsMcp,
            available: check.available,
            resolved: check.resolved,
          };
        });
        sendJson(res, 200, {
          hubDir,
          species: reg.species.map((sp) => ({
            ...sp,
            available: harnessAvailability.get(sp.harness)?.available ?? false,
          })),
          harnesses,
          stats: db.getEmpiricalStats(),
        });
        return;
      }

      // --- Streamable HTTP MCP Gateway (`/mcp/:token` or `/mcp` with Bearer) ---
      if (method === "POST" && (pathname === "/mcp" || pathname.startsWith("/mcp/"))) {
        const raw = await readBody(req);
        const body = JSON.parse(raw || "{}") as Record<string, unknown>;
        let token = pathname.startsWith("/mcp/") ? pathname.slice(5).replace(/\/+$/, "") : "";
        if (!token) {
          const auth = String(req.headers.authorization || "");
          if (auth.toLowerCase().startsWith("bearer ")) token = auth.slice(7).trim();
        }
        const out = await mcp.handleJsonRpcAsync(token, body);
        sendJson(res, out.status, out.body);
        return;
      }

      // --- Projects Collection ---
      if (method === "GET" && pathname === "/api/projects") {
        const list = Array.from(states.values())
          .map((s) => ({
            id: s.projectId,
            title: s.title,
            workspacePath: s.workspacePath,
            workspaceKind: s.workspaceKind,
            status: s.status,
            epoch: s.epoch,
            headWorldId: s.headWorldId,
            worldCount: Object.keys(s.worlds).length,
            openHoles: Object.values(s.holes).filter((h) => h.state !== "closed" && h.state !== "dropped").length,
            activeImpulses: Object.values(s.impulses).filter((i) => i.status === "running").length,
            heldByHuman: s.heldByHuman,
            updatedAt: s.updatedAt,
          }))
          .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
        sendJson(res, 200, { projects: list });
        return;
      }

      if (method === "POST" && pathname === "/api/projects") {
        const body = JSON.parse((await readBody(req)) || "{}") as {
          projectId?: string;
          title?: string;
          workspacePath?: string;
        };
        const wsPath = body.workspacePath?.trim()
          ? path.resolve(body.workspacePath.trim())
          : path.join(hubDir, "workspaces", `ws-${crypto.randomBytes(4).toString("hex")}`);
        const st = createProject({
          projectId: body.projectId,
          title: body.title || path.basename(wsPath) || "新空间",
          workspacePath: wsPath,
        });
        sendJson(res, 201, { project: st });
        return;
      }

      // --- Project-Scoped Routes (`/api/projects/:id/...`) ---
      const projMatch = /^\/api\/projects\/([^/]+)(\/.*)?$/.exec(pathname);
      if (projMatch) {
        const pid = projMatch[1];
        const sub = projMatch[2] || "";
        const st = states.get(pid);
        if (!st) {
          sendJson(res, 404, { error: "project not found" });
          return;
        }
        const store = getWorldStore(pid)!;

        if (method === "GET" && (sub === "" || sub === "/state")) {
          const files = st.headWorldId ? store.listFiles(st.headWorldId) : [];
          const stats = db.getEmpiricalStats();
          sendJson(res, 200, {
            state: st,
            files,
            lenses: optical.listLenses(),
            speciesStats: stats,
          });
          return;
        }

        if (method === "POST" && sub === "/archive") {
          const body = JSON.parse((await readBody(req)) || "{}") as { status?: "active" | "archived" };
          const r = dispatch(pid, {
            type: "SET_PROJECT_STATUS",
            status: body.status === "active" ? "active" : "archived",
            ts: new Date().toISOString(),
          });
          sendJson(res, r.ok ? 200 : 400, r);
          return;
        }

        if (method === "DELETE" && sub === "") {
          const confirm = parsedUrl.searchParams.get("confirm") || "";
          if (confirm !== st.title && confirm !== pid) {
            sendJson(res, 400, { error: "permanent delete requires confirm=<project title>" });
            return;
          }
          resonance.stopProject(pid);
          db.deleteProject(pid);
          states.delete(pid);
          worldStores.delete(pid);
          sendJson(res, 200, { ok: true, deleted: pid });
          return;
        }

        if (method === "POST" && sub === "/say") {
          const body = JSON.parse((await readBody(req)) || "{}") as {
            text?: string;
            anchors?: SpatialAnchor[];
            holeId?: string;
            superposeCount?: number;
            probes?: ProbeSpec[];
            speciesId?: string;
            preferredSpecies?: string[];
            autoRun?: boolean;
          };
          const text = String(body.text ?? "").trim();
          if (!text) {
            sendJson(res, 400, { error: "text is required" });
            return;
          }
          const preferredSpecies = Array.isArray(body.preferredSpecies) && body.preferredSpecies.length > 0
            ? body.preferredSpecies.filter((s): s is string => typeof s === "string" && s.length > 0)
            : body.speciesId
              ? [body.speciesId]
              : undefined;
          const r = dispatch(pid, {
            type: "HUMAN_SAY",
            text,
            anchors: body.anchors,
            holeId: body.holeId,
            superposeCount: body.superposeCount,
            preferredSpecies,
            probes: body.probes,
            ts: new Date().toISOString(),
          });
          if (r.ok && body.autoRun !== false && r.effects.some((e) => e.type === "SCHEDULE_RESONANCE")) {
            resonance.tick(pid, { forcedSpeciesId: preferredSpecies?.length === 1 ? preferredSpecies[0] : body.speciesId });
          }
          sendJson(res, r.ok ? 200 : 400, { ok: r.ok, events: r.events, state: states.get(pid), error: r.error });
          return;
        }

        if (method === "POST" && sub === "/retry-hole") {
          const body = JSON.parse((await readBody(req)) || "{}") as {
            holeId?: string;
            speciesId?: string;
            preferredSpecies?: string[];
          };
          const hole = body.holeId ? st.holes[body.holeId] : undefined;
          if (!hole) {
            sendJson(res, 404, { error: "hole not found" });
            return;
          }
          const preferred = Array.isArray(body.preferredSpecies) && body.preferredSpecies.length > 0
            ? body.preferredSpecies
            : body.speciesId
              ? [body.speciesId]
              : undefined;
          const r = dispatch(pid, {
            type: "HUMAN_SAY",
            text: hole.intent,
            holeId: hole.id,
            preferredSpecies: preferred,
            superposeCount: preferred && preferred.length >= 2 ? preferred.length : 1,
            ts: new Date().toISOString(),
          });
          if (r.ok) {
            resonance.tick(pid, { forcedSpeciesId: preferred?.length === 1 ? preferred[0] : undefined });
          }
          sendJson(res, r.ok ? 200 : 400, { ok: r.ok, state: states.get(pid), error: r.error });
          return;
        }

        if (method === "POST" && sub === "/media") {
          const rawBody = await readBody(req, 16 * 1024 * 1024);
          const body = JSON.parse(rawBody || "{}") as {
            dataUrl?: string;
            base64?: string;
            mime?: string;
            name?: string;
          };
          let mime = body.mime || "image/png";
          let b64 = body.base64 || "";
          if (body.dataUrl) {
            const m = /^data:([^;]+);base64,(.+)$/.exec(body.dataUrl);
            if (!m) {
              sendJson(res, 400, { error: "invalid dataUrl" });
              return;
            }
            mime = m[1];
            b64 = m[2];
          }
          if (!b64) {
            sendJson(res, 400, { error: "image data is required" });
            return;
          }
          const buf = Buffer.from(b64, "base64");
          const ext = mime.includes("jpeg") || mime.includes("jpg")
            ? ".jpg"
            : mime.includes("webp")
              ? ".webp"
              : mime.includes("gif")
                ? ".gif"
                : ".png";
          const sha = crypto.createHash("sha256").update(buf).digest("hex").slice(0, 16);
          const uploadsDir = path.join(hubDir, "media", pid, "uploads");
          fs.mkdirSync(uploadsDir, { recursive: true });
          const fname = `${sha}${ext}`;
          const absPath = path.join(uploadsDir, fname);
          fs.writeFileSync(absPath, buf);
          sendJson(res, 200, {
            ok: true,
            absPath,
            url: `/media/${encodeURIComponent(pid)}/uploads/${fname}`,
            name: body.name || fname,
            size: buf.length,
          });
          return;
        }

        if (method === "POST" && sub === "/sync-workspace") {
          if (!st.workspacePath || !fs.existsSync(st.workspacePath)) {
            sendJson(res, 400, { error: "workspace directory not found" });
            return;
          }
          const headWorld = st.worlds[st.headWorldId];
          const captured = store.capture(st.workspacePath, {
            parentId: st.headWorldId,
            cause: "human_edit",
            label: "本地同步",
          });
          if (headWorld && captured.treeHash === headWorld.treeHash) {
            sendJson(res, 200, { ok: true, changed: false, state: states.get(pid) });
            return;
          }
          const ts = new Date().toISOString();
          dispatch(pid, { type: "RECORD_WORLD", world: captured, setHead: true, ts });
          const skel = store.extractSkeleton(captured.id);
          dispatch(pid, { type: "UPDATE_SKELETON", skeletonText: skel, ts });
          sendJson(res, 200, { ok: true, changed: true, world: captured, state: states.get(pid) });
          return;
        }

        if (method === "POST" && sub === "/pin") {
          const body = JSON.parse((await readBody(req)) || "{}") as {
            statement?: string;
            anchor?: SpatialAnchor;
            probes?: ProbeSpec[];
          };
          const statement = String(body.statement ?? "").trim();
          if (!statement) {
            sendJson(res, 400, { error: "statement is required" });
            return;
          }
          const r = dispatch(pid, {
            type: "HUMAN_PIN",
            statement,
            anchor: body.anchor,
            probes: body.probes,
            ts: new Date().toISOString(),
          });
          sendJson(res, r.ok ? 200 : 400, { ok: r.ok, events: r.events, state: states.get(pid), error: r.error });
          return;
        }

        if (method === "POST" && sub === "/retire-cell") {
          const body = JSON.parse((await readBody(req)) || "{}") as { cellId?: string };
          if (!body.cellId) {
            sendJson(res, 400, { error: "cellId is required" });
            return;
          }
          const r = dispatch(pid, { type: "HUMAN_RETIRE_CELL", cellId: body.cellId, ts: new Date().toISOString() });
          sendJson(res, r.ok ? 200 : 400, { ok: r.ok, state: states.get(pid), error: r.error });
          return;
        }

        if (method === "POST" && sub === "/collapse") {
          const body = JSON.parse((await readBody(req)) || "{}") as { holeId?: string; worldId?: string };
          if (!body.worldId) {
            sendJson(res, 400, { error: "worldId is required" });
            return;
          }
          const r = dispatch(pid, {
            type: "HUMAN_COLLAPSE",
            holeId: body.holeId,
            worldId: body.worldId,
            ts: new Date().toISOString(),
          });
          sendJson(res, r.ok ? 200 : 400, { ok: r.ok, events: r.events, state: states.get(pid), error: r.error });
          return;
        }

        if (method === "POST" && sub === "/branch") {
          const body = JSON.parse((await readBody(req)) || "{}") as { worldId?: string; label?: string };
          const wid = body.worldId || st.headWorldId;
          if (!st.worlds[wid]) {
            sendJson(res, 404, { error: "world not found" });
            return;
          }
          const r = dispatch(pid, {
            type: "HUMAN_COLLAPSE",
            worldId: wid,
            ts: new Date().toISOString(),
          });
          sendJson(res, r.ok ? 200 : 400, { ok: r.ok, headWorldId: wid, state: states.get(pid), error: r.error });
          return;
        }

        if (method === "POST" && sub === "/fuse") {
          const body = JSON.parse((await readBody(req)) || "{}") as {
            holeId?: string;
            baseWorldId?: string;
            worldA?: string;
            worldB?: string;
            collapse?: boolean;
          };
          const hole = body.holeId ? st.holes[body.holeId] : undefined;
          const baseWid = body.baseWorldId || hole?.worldId || st.headWorldId;
          const worldA = body.worldA || hole?.candidates?.[0]?.worldId;
          const worldB = body.worldB || hole?.candidates?.[1]?.worldId;
          if (!baseWid || !worldA || !worldB) {
            sendJson(res, 400, { error: "baseWorldId, worldA, and worldB are required" });
            return;
          }
          const fused = store.fuse(baseWid, worldA, worldB);
          if (!fused.ok || !fused.world) {
            sendJson(res, 409, { ok: false, conflicts: fused.conflicts || [], detail: fused.detail || "merge conflict" });
            return;
          }
          const ts = new Date().toISOString();
          dispatch(pid, { type: "RECORD_WORLD", world: { ...fused.world, label: "融合" }, setHead: false, ts });
          if (body.collapse !== false) {
            dispatch(pid, { type: "HUMAN_COLLAPSE", holeId: body.holeId, worldId: fused.world.id, ts });
          }
          sendJson(res, 200, { ok: true, world: fused.world, state: states.get(pid) });
          return;
        }

        if (method === "POST" && sub === "/stop") {
          resonance.stopProject(pid);
          sendJson(res, 200, { ok: true, state: states.get(pid) });
          return;
        }

        if (method === "POST" && sub === "/carry-on") {
          const r = dispatch(pid, { type: "HUMAN_CARRY_ON", ts: new Date().toISOString() });
          if (r.ok) resonance.tick(pid);
          sendJson(res, r.ok ? 200 : 400, { ok: r.ok, state: states.get(pid), error: r.error });
          return;
        }

        if (method === "POST" && sub === "/compact") {
          const r = dispatch(pid, { type: "COMPACT_EPOCH", ts: new Date().toISOString() });
          sendJson(res, r.ok ? 200 : 400, { ok: r.ok, epoch: states.get(pid)?.epoch, state: states.get(pid), error: r.error });
          return;
        }

        if (method === "POST" && sub === "/probe") {
          const body = JSON.parse((await readBody(req)) || "{}") as { worldId?: string; probe?: ProbeSpec };
          const wid = body.worldId || st.headWorldId;
          const w = st.worlds[wid];
          if (!w || !body.probe) {
            sendJson(res, 400, { error: "valid worldId and probe are required" });
            return;
          }
          const resProof = await runProofWithCas(
            {
              db,
              worldStore: store,
              optical,
              world: w,
              parentWorld: w.parents[0] ? st.worlds[w.parents[0]] : null,
              mediaDir: path.join(hubDir, "media", pid),
            },
            body.probe
          );
          dispatch(pid, { type: "RECORD_PROOF", proof: resProof.proof, ts: new Date().toISOString() });
          sendJson(res, 200, { ok: true, cached: resProof.cached, proof: resProof.proof });
          return;
        }

        // Serve any file directly from ANY immutable WorldId (zero worktree!)
        const worldFsMatch = /^\/worlds\/([^/]+)\/fs\/(.+)$/.exec(sub);
        if (method === "GET" && worldFsMatch) {
          const wid = worldFsMatch[1];
          const rel = worldFsMatch[2];
          const data = store.readFile(wid, rel);
          if (data === null) {
            sendJson(res, 404, { error: "file not found in world" });
            return;
          }
          const ext = path.extname(rel).toLowerCase();
          res.writeHead(200, {
            "Content-Type": MIME[ext] || "application/octet-stream",
            "Content-Length": data.length,
            "Cache-Control": "no-store",
          });
          res.end(data);
          return;
        }

        const worldFilesMatch = /^\/worlds\/([^/]+)\/files$/.exec(sub);
        if (method === "GET" && worldFilesMatch) {
          const wid = worldFilesMatch[1];
          sendJson(res, 200, { worldId: wid, files: store.listFiles(wid) });
          return;
        }

        const worldTextMatch = /^\/worlds\/([^/]+)\/text$/.exec(sub);
        if (method === "GET" && worldTextMatch) {
          const wid = worldTextMatch[1];
          const rel = parsedUrl.searchParams.get("path") || "";
          if (!rel) {
            sendJson(res, 400, { error: "path query parameter is required" });
            return;
          }
          const buf = store.readFile(wid, rel);
          if (buf === null) {
            sendJson(res, 404, { error: "file not found in world" });
            return;
          }
          const maxBytes = 512 * 1024;
          const isBinary = buf.subarray(0, 4096).includes(0);
          sendJson(res, 200, {
            ok: true,
            worldId: wid,
            path: rel,
            size: buf.length,
            binary: isBinary,
            truncated: buf.length > maxBytes,
            text: isBinary ? "" : buf.subarray(0, maxBytes).toString("utf8"),
          });
          return;
        }

        const worldDiffMatch = /^\/worlds\/([^/]+)\/diff$/.exec(sub);
        if (method === "GET" && worldDiffMatch) {
          const wid = worldDiffMatch[1];
          const w = st.worlds[wid];
          const base = parsedUrl.searchParams.get("base") || w?.parents[0] || "";
          if (!base) {
            sendJson(res, 200, { worldId: wid, base: null, patch: "" });
            return;
          }
          sendJson(res, 200, {
            worldId: wid,
            base,
            names: store.diffNames(base, wid),
            patch: store.diffPatch(base, wid),
          });
          return;
        }
      }

      // --- Static Media (Optical PNGs & Heatmaps), Lenses, and UI ---
      if (method === "GET" && pathname.startsWith("/media/")) {
        if (serveStaticFile(res, path.join(hubDir, "media"), pathname.slice("/media/".length))) return;
      }
      if (method === "GET" && pathname.startsWith("/lenses/")) {
        if (serveStaticFile(res, path.join(repoRoot, "lenses"), pathname.slice("/lenses/".length))) return;
      }
      if (method === "GET" && pathname.startsWith("/ui/")) {
        if (serveStaticFile(res, path.join(repoRoot, "ui"), pathname.slice("/ui/".length))) return;
      }
      if (method === "GET" && (pathname === "/" || pathname === "/index.html")) {
        if (serveStaticFile(res, path.join(repoRoot, "ui"), "index.html")) return;
      }

      sendJson(res, 404, { error: `not found: ${method} ${pathname}` });
    } catch (err) {
      sendJson(res, 500, { error: String((err as Error)?.message ?? err) });
    }
  });

  server.on("upgrade", (req, socket) => {
    const pathname = new URL(req.url || "/", "http://127.0.0.1").pathname;
    if (pathname === "/ws") {
      ws.handleUpgrade(req, socket);
    } else {
      socket.destroy();
    }
  });

  const host = opts.host ?? "127.0.0.1";
  const wantPort = opts.port ?? 0;
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(wantPort, host, () => {
      const addr = server.address() as { port: number };
      boundPort = addr.port;
      resolve();
    });
  });

  const close = async (): Promise<void> => {
    for (const pid of states.keys()) {
      resonance.stopProject(pid);
    }
    ws.close();
    optical.close();
    server.closeAllConnections();
    await new Promise<void>((r) => server.close(() => r()));
    db.close();
  };

  return {
    url: baseUrl(),
    port: boundPort,
    hubDir,
    db,
    ws,
    optical,
    mcp,
    resonance,
    getState: (pid) => states.get(pid) ?? null,
    getWorldStore,
    dispatch,
    createProject,
    close,
  };
}

/* ----------------------------------------------------------- Direct CLI Entry */

const isMain =
  process.argv[1] &&
  path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (isMain) {
  let port = 0;
  let hubDir: string | undefined;
  let host = "127.0.0.1";
  for (let i = 2; i < process.argv.length; i++) {
    const a = process.argv[i];
    if (a === "--port" && process.argv[i + 1]) port = Number(process.argv[++i]);
    else if (a.startsWith("--port=")) port = Number(a.slice(7));
    else if (a === "--hub" && process.argv[i + 1]) hubDir = process.argv[++i];
    else if (a.startsWith("--hub=")) hubDir = a.slice(6);
    else if (a === "--host" && process.argv[i + 1]) host = process.argv[++i];
  }

  startOmegaDaemon({ port, hubDir, host })
    .then((d) => {
      // Machine-readable ready line for Electron shell (`app/main.js`)
      process.stdout.write(`AME_READY ${JSON.stringify({ url: d.url, port: d.port, pid: process.pid, hubDir: d.hubDir })}\n`);
      const shutdown = () => {
        void d.close().finally(() => process.exit(0));
      };
      process.on("SIGINT", shutdown);
      process.on("SIGTERM", shutdown);
    })
    .catch((err) => {
      process.stderr.write(`AME_FATAL ${String(err)}\n`);
      process.exit(1);
    });
}
