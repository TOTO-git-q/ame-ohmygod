/**
 * CAS-Memoized Unified Proof Coordinator (`omega/cortex/runner.ts`).
 *
 * Every probe result is content-addressed by `(world.treeHash, probeSpec)`.
 * If the exact same tree was already proven for the same probe, returns in
 * `<1ms` directly from SQLite `proofs_cas` with zero wasted compute.
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { OmegaDB } from "../core/db.ts";
import { hashProbe, proofKey } from "../core/reducer.ts";
import type { ProbeSpec, Proof, WorldNode } from "../core/types.ts";
import type { WorldStore } from "../reality/worldstore.ts";
import { runCounterfactualProbe } from "./counterfactual.ts";
import { OpticalCortex } from "./optical.ts";
import { runShellProbe } from "./shell.ts";

export interface ProofRunContext {
  db: OmegaDB;
  worldStore: WorldStore;
  optical: OpticalCortex;
  world: WorldNode;
  parentWorld?: WorldNode | null;
  /** Optional already-materialized directory for `world` (avoids re-materializing). */
  sandboxDir?: string;
  /** Directory under HUB to store screenshots and heatmaps. */
  mediaDir: string;
  prevPngPath?: string;
  baseUrl?: string;
  targetUrl?: string;
  prevUrl?: string;
}

export interface ProofRunResult {
  proof: Proof;
  cached: boolean;
}

export async function runProofWithCas(
  ctx: ProofRunContext,
  probe: ProbeSpec
): Promise<ProofRunResult> {
  const key = proofKey(ctx.world.treeHash, probe);
  const hit = ctx.db.getProof(key);
  if (hit) {
    return { proof: hit, cached: true };
  }

  let tempDir: string | null = null;
  const ensureSandbox = (): string => {
    if (ctx.sandboxDir) return ctx.sandboxDir;
    if (!tempDir) {
      tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "ame-probe-"));
      ctx.worldStore.materialize(ctx.world.id, tempDir);
    }
    return tempDir;
  };

  let proof: Proof;
  try {
    if (probe.kind === "shell") {
      proof = await runShellProbe({
        cwd: ensureSandbox(),
        world: ctx.world,
        probe,
      });
    } else if (probe.kind === "counterfactual") {
      proof = await runCounterfactualProbe({
        worldStore: ctx.worldStore,
        world: ctx.world,
        parentWorld: ctx.parentWorld,
        sandboxDir: probe.mode === "input_mutate" ? ensureSandbox() : ctx.sandboxDir,
        probe,
      });
    } else if (probe.kind === "optical") {
      const localRoot = ctx.baseUrl ? undefined : ensureSandbox();
      let prevRoot: string | undefined;
      if (!ctx.baseUrl && ctx.parentWorld) {
        prevRoot = fs.mkdtempSync(path.join(os.tmpdir(), "ame-probe-prev-"));
        ctx.worldStore.materialize(ctx.parentWorld.id, prevRoot);
      }
      try {
        proof = await ctx.optical.probe({
          world: ctx.world,
          probe,
          baseUrl: ctx.baseUrl,
          targetUrl: ctx.targetUrl,
          prevUrl: ctx.prevUrl,
          localRoot,
          prevLocalRoot: prevRoot,
          prevPngPath: ctx.prevPngPath,
          outputDir: ctx.mediaDir,
        });
      } finally {
        if (prevRoot) {
          fs.rmSync(prevRoot, { recursive: true, force: true, maxRetries: 4, retryDelay: 50 });
        }
      }
    } else {
      proof = {
        key,
        treeHash: ctx.world.treeHash,
        probeHash: hashProbe(probe),
        probe,
        verdict: "undecided",
        energy: 0.5,
        evidence: { summary: "blind_critic probes are resolved by a blind species impulse" },
        computedAt: new Date().toISOString(),
      };
    }
  } finally {
    if (tempDir) {
      fs.rmSync(tempDir, { recursive: true, force: true, maxRetries: 4, retryDelay: 50 });
    }
  }

  ctx.db.putProof(proof);
  return { proof, cached: false };
}
