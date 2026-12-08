/**
 * Unshackled Stigmergic Resonance Engine (`omega/runtime/resonance.ts`).
 *
 * ZERO fabricated affinity weights, ZERO Bayesian magic coefficients, ZERO
 * stop-loss nannies, ZERO arbitrary retry caps!
 *
 * Pure physical law only:
 *   - If the human or a model explicitly selects `preferredSpecies` (or `forcedSpeciesId`),
 *     summon EXACTLY those species.
 *   - Otherwise, choose from available species ordered cleanly by least-used on this hole
 *     (maximizing vendor diversity when running a parallel Superposition Race).
 *   - Compaction triggers automatically ONLY when a provider's real physical `cacheTtlSec`
 *     has elapsed (or whenever a model/human invokes `lattice_compact` explicitly).
 *   - Every impulse gets unclipped perception, warm radial KV-Cache forking, full MCP organs,
 *     and immediate Shadow-Git reality capture + CAS proof verification.
 */

import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import type { OmegaDB } from "../core/db.ts";
import type {
  Command,
  DomainEvent,
  Effect,
  Hole,
  HoleId,
  ImpulseId,
  KernelState,
  Proof,
  SpeciesProfile,
  WorldNode,
} from "../core/types.ts";
import type { OpticalCortex } from "../cortex/optical.ts";
import { runProofWithCas } from "../cortex/runner.ts";
import { compileAperture } from "../lattice/aperture.ts";
import { shouldCompactEpoch } from "../lattice/compactor.ts";
import { projectManifold } from "../lattice/projector.ts";
import type { WorldStore } from "../reality/worldstore.ts";
import { ensureEpochAnchor, launchLeafImpulse } from "./anchors.ts";
import { checkHarnessAvailability, loadSpeciesRegistry, type HarnessConfig, type NormalizedStreamEvent } from "./drivers.ts";
import { LEAF_MCP_TOOLS, type McpGateway } from "./mcp.ts";
import { stopDetachedRun } from "./shim.ts";

export interface RuntimeConfig {
  probeTimeoutSec: number;
  impulseTimeoutSec: number;
  opticalEnabled: boolean;
}

export function loadRuntimeConfig(repoRoot: string, hubDir?: string): RuntimeConfig {
  const basePath = path.join(repoRoot, "kit", "physics.json");
  const raw = fs.existsSync(basePath) ? JSON.parse(fs.readFileSync(basePath, "utf8")) : {};
  let rt = raw.runtime ?? {};
  if (hubDir) {
    const overridePath = path.join(hubDir, "physics.json");
    if (fs.existsSync(overridePath)) {
      try {
        const ov = JSON.parse(fs.readFileSync(overridePath, "utf8"));
        rt = { ...rt, ...(ov.runtime ?? {}) };
      } catch { /* ignore malformed override */ }
    }
  }
  return {
    probeTimeoutSec: Number(rt.probeTimeoutSec ?? 180),
    impulseTimeoutSec: Number(rt.impulseTimeoutSec ?? 1800),
    opticalEnabled: rt.opticalEnabled !== false,
  };
}

export interface ResonanceHost {
  repoRoot: string;
  hubDir: string;
  db: OmegaDB;
  optical: OpticalCortex;
  mcp: McpGateway;
  mcpBaseUrl: () => string;
  getState(projectId: string): KernelState | null;
  getWorldStore(projectId: string): WorldStore | null;
  dispatch(projectId: string, cmd: Command): { ok: boolean; events: DomainEvent[]; effects: Effect[]; error?: string };
  onLiveStream(projectId: string, impulseId: ImpulseId, holeId: HoleId, speciesId: string, ev: NormalizedStreamEvent): void;
  registryOverride?: { harnesses: Record<string, HarnessConfig>; species: SpeciesProfile[] };
}

export class ResonanceEngine {
  private readonly host: ResonanceHost;
  private readonly activeRunDirs = new Map<ImpulseId, string>();
  private readonly inFlight = new Set<string>(); // `${projectId}:${holeId}`
  private readonly stopped = new Set<string>();

  constructor(host: ResonanceHost) {
    this.host = host;
  }

  getRegistry(): { harnesses: Record<string, HarnessConfig>; species: SpeciesProfile[] } {
    if (this.host.registryOverride) return this.host.registryOverride;
    return loadSpeciesRegistry(this.host.repoRoot, this.host.hubDir);
  }

  getRuntimeConfig(): RuntimeConfig {
    return loadRuntimeConfig(this.host.repoRoot, this.host.hubDir);
  }

  /**
   * Pure, bias-free species selection:
   *  1. Explicit user or peer-model choice (`forcedSpeciesId` / `hole.preferredSpecies`).
   *  2. Otherwise rotate cleanly through configured species (least attempted on this hole first,
   *     preferring distinct vendors when launching a parallel Superposition Race).
   */
  selectSpeciesForHole(
    state: KernelState,
    hole: Hole,
    count: number,
    forcedSpeciesId?: string
  ): SpeciesProfile[] {
    const reg = this.getRegistry();
    if (reg.species.length === 0) return [];

    if (forcedSpeciesId) {
      const exact = reg.species.find((s) => s.id === forcedSpeciesId);
      if (exact) return [exact];
    }

    if (hole.preferredSpecies?.length) {
      const explicit = hole.preferredSpecies
        .map((id) => reg.species.find((s) => s.id === id))
        .filter((s): s is SpeciesProfile => Boolean(s));
      if (explicit.length > 0) return explicit.slice(0, Math.max(count, explicit.length));
    }

    const attempts = new Map<string, number>();
    for (const imp of Object.values(state.impulses)) {
      if (imp.holeId === hole.id) {
        attempts.set(imp.speciesId, (attempts.get(imp.speciesId) ?? 0) + 1);
      }
    }

    // Filter to physically installed harnesses (falling back to all if running with mock registries)
    const exeVars = { python: process.env.AME_PYTHON || "python", root: this.host.repoRoot };
    const installed = reg.species.filter((sp) => {
      const h = reg.harnesses[sp.harness];
      return h ? checkHarnessAvailability(h, exeVars).available : false;
    });
    const basePool = installed.length > 0 ? installed : reg.species;
    const writePool = basePool.filter((sp) => sp.access === "write");
    const pool = writePool.length > 0 ? writePool : basePool;

    // Order strictly by fewest attempts on this hole so every fresh eye gets a fair turn
    const ordered = [...pool].sort((a, b) => (attempts.get(a.id) ?? 0) - (attempts.get(b.id) ?? 0));
    if (count <= 1) return [ordered[0]];

    // Maximize vendor diversity across parallel superposition branches
    const picked: SpeciesProfile[] = [];
    const seenVendors = new Set<string>();
    for (const sp of ordered) {
      if (picked.length >= count) break;
      if (!seenVendors.has(sp.vendor)) {
        picked.push(sp);
        seenVendors.add(sp.vendor);
      }
    }
    for (const sp of ordered) {
      if (picked.length >= count) break;
      if (!picked.includes(sp)) picked.push(sp);
    }
    return picked;
  }

  tick(projectId: string, opts: { forcedSpeciesId?: string } = {}): void {
    this.stopped.delete(projectId);
    const state = this.host.getState(projectId);
    if (!state || state.heldByHuman) return;

    // Physical-TTL-only epoch compaction: check shortest real provider cacheTtlSec among active anchors
    const reg = this.getRegistry();
    const ttls = reg.species.map((s) => s.cacheTtlSec).filter((t): t is number => typeof t === "number" && t > 0);
    const physicalTtl = ttls.length > 0 ? Math.min(...ttls) : null;
    if (shouldCompactEpoch(state, Date.now(), physicalTtl).needed) {
      this.host.dispatch(projectId, { type: "COMPACT_EPOCH", ts: new Date().toISOString() });
    }

    const fresh = this.host.getState(projectId);
    if (!fresh || fresh.heldByHuman) return;

    const openHoles = Object.values(fresh.holes)
      .filter((h) => h.state === "open")
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt));

    for (const hole of openHoles) {
      const key = `${projectId}:${hole.id}`;
      if (this.inFlight.has(key)) continue;

      const wantCount = Math.max(1, hole.superposeCount || 1);
      const speciesList = this.selectSpeciesForHole(fresh, hole, wantCount, opts.forcedSpeciesId);
      if (speciesList.length === 0) continue;

      this.inFlight.add(key);
      void this.runHoleWave(projectId, hole.id, speciesList)
        .catch(() => { /* individual impulse errors are recorded in state */ })
        .finally(() => {
        this.inFlight.delete(key);
        if (!this.stopped.has(projectId)) {
          const after = this.host.getState(projectId);
          if (after && !after.heldByHuman) {
            const curHole = after.holes[hole.id];
            // Never infinite-loop on a hole whose explicit/all available species already failed
            const failedSpecies = new Set(
              Object.values(after.impulses)
                .filter((i) => i.holeId === hole.id && (i.status === "failed" || i.status === "timeout"))
                .map((i) => i.speciesId)
            );
            const explicitBlocked = Boolean(
              curHole?.preferredSpecies?.length &&
              curHole.preferredSpecies.every((id) => failedSpecies.has(id))
            );
            const regNow = this.getRegistry();
            const allTriedAndFailed = regNow.species.length > 0 && regNow.species.every((s) => failedSpecies.has(s.id) || s.access !== "write");
            const hasMore = Object.values(after.holes).some(
              (h) => h.state === "open" && !(h.id === hole.id && (explicitBlocked || allTriedAndFailed))
            );
            if (hasMore) setTimeout(() => this.tick(projectId), 30).unref();
          }
        }
      });
    }
  }

  stopProject(projectId: string): void {
    this.stopped.add(projectId);
    const state = this.host.getState(projectId);
    if (state) {
      for (const imp of Object.values(state.impulses)) {
        if (imp.status === "running" || imp.status === "starting") {
          const rd = this.activeRunDirs.get(imp.id);
          if (rd) stopDetachedRun(rd);
          this.host.mcp.revokeImpulse(imp.id);
          this.activeRunDirs.delete(imp.id);
        }
      }
    }
    // Also kill any in-flight anchor mints tracked for this project
    const prefix = `${projectId}:anchor:`;
    for (const [k, rd] of [...this.activeRunDirs.entries()]) {
      if (k.startsWith(prefix)) {
        stopDetachedRun(rd);
        this.activeRunDirs.delete(k);
      }
    }
    this.host.dispatch(projectId, { type: "HUMAN_STOP_ALL", ts: new Date().toISOString() });
  }

  private collectCodeSnippets(ws: WorldStore, worldId: string, hole: Hole): Array<{ path: string; content: string }> {
    const paths = new Set<string>();
    for (const a of hole.anchors) {
      if (a.path) paths.add(a.path);
    }
    for (const p of hole.probes) {
      if (p.kind === "optical") paths.add(p.path);
    }
    const out: Array<{ path: string; content: string }> = [];
    for (const p of paths) {
      const txt = ws.readText(worldId, p);
      if (txt !== null) out.push({ path: p, content: txt });
    }
    return out;
  }

  private async runHoleWave(projectId: string, holeId: HoleId, speciesList: SpeciesProfile[]): Promise<void> {
    await Promise.all(speciesList.map((sp) => this.runSingleImpulse(projectId, holeId, sp)));

    const state = this.host.getState(projectId);
    const hole = state?.holes[holeId];
    const ws = this.host.getWorldStore(projectId);
    if (!state || !hole || !ws) return;

    if (hole.state === "closed" && hole.closedWorldId && hole.closedWorldId !== state.headWorldId && (hole.superposeCount ?? 1) <= 1) {
      this.host.dispatch(projectId, {
        type: "HUMAN_COLLAPSE",
        holeId,
        worldId: hole.closedWorldId,
        ts: new Date().toISOString(),
      });
      ws.projectToWorkspace(hole.closedWorldId, state.workspacePath);
    }
  }

  private async runSingleImpulse(projectId: string, holeId: HoleId, species: SpeciesProfile): Promise<void> {
    const state = this.host.getState(projectId);
    const ws = this.host.getWorldStore(projectId);
    if (!state || !ws) return;
    const hole = state.holes[holeId];
    if (!hole || hole.state === "closed" || hole.state === "dropped") return;

    const reg = this.getRegistry();
    const harness = reg.harnesses[species.harness];
    if (!harness) return;

    const rt = this.getRuntimeConfig();
    const impulseId: ImpulseId = `imp-${crypto.randomBytes(5).toString("hex")}`;
    const runsRoot = path.join(this.host.hubDir, "projects", projectId, "runs");
    const runDir = path.join(runsRoot, impulseId);
    const mediaDir = path.join(this.host.hubDir, "media", projectId);
    fs.mkdirSync(runDir, { recursive: true });
    fs.mkdirSync(mediaDir, { recursive: true });

    const energyBefore = hole.energy;
    const startedAt = Date.now();
    const baseWorldId = hole.worldId || state.headWorldId;
    const baseWorld = state.worlds[baseWorldId];
    const sandboxDir = ws.materialize(baseWorldId);

    // 1. Ensure warm pristine Epoch Anchor (physical KV-cache anchor)
    const manifold = projectManifold(state);
    const anchorTrackKey = `${projectId}:anchor:${impulseId}`;
    const ensured = await ensureEpochAnchor({
      state,
      species,
      harness,
      s01: manifold.s01,
      s01Sha: manifold.s01Sha,
      cwd: sandboxDir,
      runsRootDir: runsRoot,
      repoRoot: this.host.repoRoot,
      onRunDir: (rd) => { this.activeRunDirs.set(anchorTrackKey, rd); },
      onRunDone: () => { this.activeRunDirs.delete(anchorTrackKey); },
      onBindAnchor: (anchor) => {
        this.host.dispatch(projectId, {
          type: "BIND_ANCHOR",
          anchor,
          ts: new Date().toISOString(),
        });
      },
    });
    if (this.stopped.has(projectId)) {
      ws.removeSandbox(sandboxDir);
      return;
    }

    // 2. Compile unclipped focal aperture
    const latestState = this.host.getState(projectId) ?? state;
    const latestHole = latestState.holes[holeId] ?? hole;
    const codeSnippets = this.collectCodeSnippets(ws, baseWorldId, latestHole);
    const compiled = compileAperture(latestState, latestHole, species, { codeSnippets });

    // 3. Issue leaf-scoped MCP token
    const mcpToken = species.supportsMcp
      ? this.host.mcp.issueToken({ projectId, impulseId, holeId, speciesId: species.id })
      : undefined;

    // 4. Register running impulse in pure reducer
    this.host.dispatch(projectId, {
      type: "START_IMPULSE",
      impulse: {
        id: impulseId,
        holeId,
        speciesId: species.id,
        vendor: species.vendor,
        model: species.model,
        effort: species.effort,
        access: species.access,
        baseWorldId,
        epoch: latestState.epoch,
        anchorHandle: ensured.anchor?.handle,
      },
      ts: new Date().toISOString(),
    });

    this.activeRunDirs.set(impulseId, runDir);

    try {
      // 5. Launch disposable leaf via crash-only detached OS shim
      const run = launchLeafImpulse({
        impulseId,
        species,
        harness,
        anchor: ensured.anchor,
        fullPrompt: compiled.fullPrompt,
        leafPrompt: compiled.leafPrompt,
        imagePaths: compiled.imagePaths,
        cwd: sandboxDir,
        runDir,
        repoRoot: this.host.repoRoot,
        mcp: mcpToken
          ? { urlBase: this.host.mcpBaseUrl(), token: mcpToken, tools: [...LEAF_MCP_TOOLS] }
          : undefined,
        timeoutSec: rt.impulseTimeoutSec,
        onEvent: (ev) => this.host.onLiveStream(projectId, impulseId, holeId, species.id, ev),
      });

      const meta = await run.promise;
      this.host.mcp.revokeImpulse(impulseId);
      this.activeRunDirs.delete(impulseId);

      if (this.stopped.has(projectId)) return;

      // 6. Capture mutated sandbox into Shadow-Git WorldStore
      let resultWorld: WorldNode | undefined;
      if (meta.status === "done") {
        const captured = ws.capture(sandboxDir, {
          parentId: baseWorldId,
          cause: "impulse",
          impulseId,
          holeId,
          speciesId: species.id,
        });
        if (captured.treeHash !== baseWorld?.treeHash) {
          resultWorld = captured;
          this.host.dispatch(projectId, {
            type: "RECORD_WORLD",
            world: captured,
            setHead: false,
            ts: new Date().toISOString(),
          });
        }
      }

      // 7. Run all Hole probes via CAS-memoized Proof Coordinator
      const targetWorld = resultWorld ?? baseWorld;
      const proofs: Proof[] = [];
      if (targetWorld && meta.status === "done") {
        const postState = this.host.getState(projectId) ?? latestState;
        const postHole = postState.holes[holeId] ?? latestHole;
        for (const probe of postHole.probes) {
          if (probe.kind === "blind_critic") continue;
          const res = await runProofWithCas(
            {
              db: this.host.db,
              worldStore: ws,
              optical: this.host.optical,
              world: targetWorld,
              parentWorld: baseWorld,
              sandboxDir,
              mediaDir,
            },
            probe
          );
          proofs.push(res.proof);
          this.host.dispatch(projectId, {
            type: "RECORD_PROOF",
            proof: res.proof,
            holeId,
            ts: new Date().toISOString(),
          });
        }
      }

      // 8. Finish impulse in pure reducer
      const totalIn = (meta.usage.inputTokens ?? 0) + (meta.usage.cacheReadTokens ?? 0);
      const cacheHitRatio = totalIn > 0 ? (meta.usage.cacheReadTokens ?? 0) / totalIn : 0;

      const finishRes = this.host.dispatch(projectId, {
        type: "FINISH_IMPULSE",
        impulseId,
        status: meta.status === "done" ? "done" : meta.status === "timeout" ? "timeout" : "failed",
        resultWorldId: targetWorld?.id,
        summary: meta.summary,
        error: meta.error,
        usage: meta.usage,
        ts: new Date().toISOString(),
      });

      for (const eff of finishRes.effects) {
        if (eff.type === "PROJECT_WORLD_TO_DISK") {
          const cur = this.host.getState(projectId);
          if (cur) ws.projectToWorkspace(eff.worldId, cur.workspacePath);
        }
      }

      // 9. Persist pure physical telemetry (zero scoring judgment — raw facts only!)
      const afterState = this.host.getState(projectId);
      const afterHole = afterState?.holes[holeId];
      const energyAfter = afterHole ? afterHole.energy : 0;
      const priorRunsOnHole = Object.values(latestState.impulses).filter((i) => i.holeId === holeId).length;
      this.host.db.recordTelemetry({
        projectId,
        impulseId,
        speciesId: species.id,
        vendor: species.vendor,
        model: species.model,
        effort: species.effort,
        holeKind: latestHole.kind,
        closedOnFirstTry: energyAfter === 0 && priorRunsOnHole === 0,
        energyBefore,
        energyAfter,
        cacheHitRatio: totalIn > 0 ? Number(cacheHitRatio.toFixed(4)) : null,
        prefixTokens: totalIn,
        outputTokens: meta.usage.outputTokens ?? 0,
        costUsd: meta.usage.costUsd ?? 0,
        durationMs: Date.now() - startedAt,
        ts: new Date().toISOString(),
      });
    } finally {
      this.host.mcp.revokeImpulse(impulseId);
      this.activeRunDirs.delete(impulseId);
      ws.removeSandbox(sandboxDir);
    }
  }
}
