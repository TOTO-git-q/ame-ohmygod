/**
 * Zero-LLM Deterministic LSM Compactor (`omega/lattice/compactor.ts`).
 *
 * Compaction is driven ONLY by physical reality — never by fabricated magic
 * token budgets or made-up tombstone counters:
 *   1. Physical provider KV-Cache TTL expiration (when all live anchors have
 *      physically expired according to their provider's real `cacheTtlSec`).
 *   2. Explicit on-demand fold requested by a model (`lattice_compact` MCP tool)
 *      or the human.
 */

import { decide, evolve } from "../core/reducer.ts";
import type { KernelState } from "../core/types.ts";
import { projectManifold } from "./projector.ts";

export interface CompactionCheck {
  needed: boolean;
  reason: "physical_ttl_expired" | "none";
  s2Tokens: number;
  deadCells: number;
  epochAgeSec: number;
}

/**
 * Pure physical check: did the provider's real KV-Cache TTL expire while live
 * S2 mutations or dead cells exist to fold into a fresh S1'?
 */
export function shouldCompactEpoch(
  state: KernelState,
  nowMs: number,
  providerCacheTtlSec: number | null = null
): CompactionCheck {
  const proj = projectManifold(state);
  const startedMs = state.epochStartedAt ? Date.parse(state.epochStartedAt) : nowMs;
  const epochAgeSec = Math.max(0, (nowMs - startedMs) / 1000);

  let deadCells = 0;
  let s2LiveCells = 0;
  for (const cid of state.cellOrder) {
    const c = state.cells[cid];
    if (!c) continue;
    if (c.status === "superseded" || c.status === "falsified" || c.status === "retired") {
      deadCells++;
    } else if (c.stratum === 2) {
      s2LiveCells++;
    }
  }

  // Only fold automatically when a real physical cache TTL has actually elapsed
  if (providerCacheTtlSec && providerCacheTtlSec > 0 && epochAgeSec >= providerCacheTtlSec && (s2LiveCells > 0 || deadCells > 0)) {
    return { needed: true, reason: "physical_ttl_expired", s2Tokens: proj.s2TokensEst, deadCells, epochAgeSec };
  }
  return { needed: false, reason: "none", s2Tokens: proj.s2TokensEst, deadCells, epochAgeSec };
}

/**
 * Pure deterministic 0-LLM fold for direct execution or tests.
 */
export function compactPure(state: KernelState, ts: string): KernelState {
  const res = decide(state, { type: "COMPACT_EPOCH", ts });
  let next = state;
  for (const ev of res.events) next = evolve(next, ev);
  return next;
}
