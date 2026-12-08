/**
 * Radial KV-Cache Epoch Anchor Manager (`anchors.ts`).
 *
 * Turns linear conversation chains into a star-shaped radial KV-Cache crystal:
 *   1. Each Thermal Epoch mints AT MOST ONE pristine `EpochAnchor` per (vendor, species)
 *      holding ONLY `S0 + S1` (zero tools, zero chat history, ~10-token ack).
 *   2. Every real impulse FORKS directly off that pristine `EpochAnchor`
 *      (`claude --resume <anchor> --fork-session` / `codex exec fork <anchor>`),
 *      injecting ONLY `S2 (Live Delta Ring) + S3 (Focal Aperture)`.
 *   3. After the impulse finishes, its linear transcript is NEVER resumed again —
 *      only its verified Reality TreePatch and atomic Lattice Mutations enter `S2`!
 *   4. Non-forking harnesses (agy, gemini-web) receive `S0+S1+S2+S3` with byte-identical
 *      `S0+S1+prev S2` prefix to trigger implicit server-side prefix caching.
 */

import crypto from "node:crypto";
import path from "node:path";
import type { EpochAnchor, KernelState, SpeciesProfile } from "../core/types.ts";
import { estimateTokens } from "../lattice/projector.ts";
import { prepareInvocation, type HarnessConfig, type NormalizedStreamEvent } from "./drivers.ts";
import { attachRun, launchDetachedRun, type ShimMeta } from "./shim.ts";

export interface EnsureAnchorResult {
  anchor: EpochAnchor | null;
  minted: boolean;
}

export function isAnchorWarm(
  anchor: EpochAnchor | undefined,
  state: KernelState,
  s01Sha: string,
  cacheTtlSec: number | null,
  nowMs: number
): boolean {
  if (!anchor) return false;
  if (anchor.epoch !== state.epoch) return false;
  if (anchor.prefixSha !== s01Sha) return false;
  if (cacheTtlSec && cacheTtlSec > 0) {
    const lastMs = Date.parse(anchor.lastHitAt || anchor.createdAt);
    const ageSec = (nowMs - lastMs) / 1000;
    if (ageSec >= cacheTtlSec) return false;
  }
  return true;
}

/**
 * Ensure a pristine Epoch Anchor exists for a fork-capable species.
 * Returns null (zero overhead) for non-forking harnesses.
 */
export async function ensureEpochAnchor(opts: {
  state: KernelState;
  species: SpeciesProfile;
  harness: HarnessConfig;
  s01: string;
  s01Sha: string;
  cwd: string;
  runsRootDir: string;
  repoRoot: string;
  onBindAnchor: (anchor: EpochAnchor) => void;
  onRunDir?: (runDir: string) => void;
  onRunDone?: (runDir: string) => void;
  nowMs?: number;
}): Promise<EnsureAnchorResult> {
  const { state, species, harness, s01, s01Sha } = opts;
  if (!harness.canFork || !harness.fork) {
    return { anchor: null, minted: false };
  }

  const key = `${species.vendor}:${species.id}`;
  const existing = state.anchors[key];
  const nowMs = opts.nowMs ?? Date.now();
  if (isAnchorWarm(existing, state, s01Sha, harness.cacheTtlSec, nowMs)) {
    return { anchor: existing, minted: false };
  }

  // Mint one pristine S0+S1 Epoch Anchor (read-only, zero tools, tiny ack)
  const leafId = crypto.randomUUID();
  const runId = `anchor-e${state.epoch}-${species.id}-${leafId.slice(0, 8)}`;
  const runDir = path.join(opts.runsRootDir, runId);
  const anchorPrompt =
    `${s01}\n\n` +
    `[AME-Ω EPOCH ANCHOR INITIALIZATION]\n` +
    `Hold [S0:BEDROCK] and [S1:CRYSTALLIZED_REALITY] as frozen reference context for Epoch ${state.epoch}. ` +
    `Do not call tools. Reply strictly with: ANCHOR_READY`;

  const prep = prepareInvocation({
    harness,
    mode: "anchor",
    model: species.model,
    effort: "low",
    access: "read",
    cwd: opts.cwd,
    leafId,
    prompt: anchorPrompt,
    runDir,
    repoRoot: opts.repoRoot,
  });

  opts.onRunDir?.(runDir);
  launchDetachedRun({
    runId,
    runDir,
    argv: prep.argv,
    cwd: opts.cwd,
    env: prep.env,
    stdinPayload: prep.stdinPayload,
    parser: harness.parser,
    liveInput: false,
    stdinJsonTemplate: harness.stdinJson,
    timeoutSec: 120,
  });

  const meta = await attachRun(runDir).promise;
  opts.onRunDone?.(runDir);
  if (meta.status !== "done") {
    // Graceful degradation: if anchor mint fails, caller falls back to stateless `new` mode
    return { anchor: null, minted: false };
  }

  const handle = meta.handle || (harness.handleMode === "uuid" ? leafId : "");
  if (!handle) return { anchor: null, minted: false };

  const nowIso = new Date(nowMs).toISOString();
  const anchor: EpochAnchor = {
    vendor: species.vendor,
    speciesId: species.id,
    epoch: state.epoch,
    prefixSha: s01Sha,
    handle,
    tokenEstimate: estimateTokens(s01),
    createdAt: nowIso,
    lastHitAt: nowIso,
    hits: 0,
  };
  opts.onBindAnchor(anchor);
  return { anchor, minted: true };
}

/**
 * Launch one Disposable Leaf Impulse:
 *   - If `anchor` is warm -> FORKS from `anchor.handle` and sends ONLY `leafPrompt` (S2 + S3)!
 *   - Otherwise -> starts stateless `new` with `fullPrompt` (S0 + S1 + S2 + S3).
 */
export function launchLeafImpulse(opts: {
  impulseId: string;
  species: SpeciesProfile;
  harness: HarnessConfig;
  anchor: EpochAnchor | null;
  fullPrompt: string;
  leafPrompt: string;
  imagePaths: string[];
  cwd: string;
  runDir: string;
  repoRoot: string;
  mcp?: { urlBase: string; token: string; tools: string[] };
  timeoutSec: number;
  onEvent?: (ev: NormalizedStreamEvent) => void;
}): { meta: ShimMeta; promise: Promise<ShimMeta>; mode: "fork" | "new"; leafId: string } {
  const leafId = crypto.randomUUID();
  const mode: "fork" | "new" = opts.anchor && opts.harness.canFork ? "fork" : "new";
  const prompt = mode === "fork" ? opts.leafPrompt : opts.fullPrompt;

  const prep = prepareInvocation({
    harness: opts.harness,
    mode,
    model: opts.species.model,
    effort: opts.species.effort,
    access: opts.species.access,
    cwd: opts.cwd,
    leafId,
    anchorHandle: opts.anchor?.handle,
    prompt,
    runDir: opts.runDir,
    repoRoot: opts.repoRoot,
    imagePaths: opts.imagePaths,
    mcp: opts.mcp,
  });

  const meta = launchDetachedRun({
    runId: opts.impulseId,
    runDir: opts.runDir,
    argv: prep.argv,
    cwd: opts.cwd,
    env: prep.env,
    stdinPayload: prep.stdinPayload,
    parser: opts.harness.parser,
    liveInput: opts.harness.liveInput,
    stdinJsonTemplate: opts.harness.stdinJson,
    timeoutSec: opts.timeoutSec,
  });

  const watcher = attachRun(opts.runDir, opts.onEvent);
  return { meta, promise: watcher.promise, mode, leafId };
}
