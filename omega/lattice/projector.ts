/**
 * Half-Life Stratified LSM-Attention Byte Projector.
 *
 * Burns chronological chat logs to ash. Projects the living semantic hypergraph
 * into 3 deterministic, cache-aligned concentric strata:
 *   S0 (Bedrock, τ = ∞):          project skeleton + S0 axioms
 *   S1 (Crystallized, τ = epoch): frozen settled cells at epoch start
 *   S2 (Delta Ring, τ = live):    append-only topological patches & tombstones
 *
 * CORE MATHEMATICAL GUARANTEE:
 * Within any single Thermal Epoch, mutating the lattice (adding cells,
 * superseding S1 cells, falsifying claims, recording proofs, opening holes)
 * ONLY appends to S2. The byte sequence of (S0 + S1) has an IDENTICAL SHA-256
 * across every single impulse in the epoch -> maximal KV-Cache prefix hits!
 */

import { sha256Hex } from "../core/reducer.ts";
import type { KernelState, SemanticCell, SpatialAnchor } from "../core/types.ts";

export interface ProjectedManifold {
  epoch: number;
  s0: string;
  s1: string;
  s2: string;
  s01: string;
  s0Sha: string;
  s1Sha: string;
  s01Sha: string; // Prefix-cache identity key for Epoch Anchors!
  s2Sha: string;
  s01TokensEst: number;
  s2TokensEst: number;
}

export function estimateTokens(text: string): number {
  if (!text) return 0;
  // Conservative bilingual heuristic (~2.6 chars/token for mixed CJK + code)
  return Math.ceil(text.length / 2.6);
}

export function formatAnchor(anchor?: SpatialAnchor): string {
  if (!anchor) return "";
  if (anchor.kind === "code") {
    const linePart = anchor.lines ? `:L${anchor.lines[0]}-${anchor.lines[1]}` : "";
    const symPart = anchor.symbol ? `#${anchor.symbol}` : "";
    return ` @code(${anchor.path}${linePart}${symPart})`;
  }
  return ` @lens(${anchor.lensId}:${anchor.path}|${anchor.locator})`;
}

/**
 * Format a frozen S0/S1 cell strictly from its immutable creation fields.
 * NEVER include mutable runtime `status` here — status changes are expressed
 * as append-only topological overlays in S2 so S0+S1 bytes NEVER mutate mid-epoch!
 */
function formatFrozenCell(cell: SemanticCell): string {
  const tag = cell.kind.toUpperCase();
  const anc = formatAnchor(cell.anchor);
  return `[${cell.id}|${tag}] ${cell.statement}${anc}`;
}

/**
 * Format an append-only S2 delta entry.
 */
function formatDeltaCell(cell: SemanticCell): string {
  const tag = cell.kind.toUpperCase();
  const anc = formatAnchor(cell.anchor);
  const proof = cell.proofKey ? ` proof=${cell.proofKey.slice(0, 14)}` : "";
  return `+${cell.seq} [${cell.id}|${tag}|by:${cell.author}] ${cell.statement}${anc}${proof}`;
}

export function projectManifold(state: KernelState): ProjectedManifold {
  const s0Cells: SemanticCell[] = [];
  const s1Cells: SemanticCell[] = [];
  const s2Cells: SemanticCell[] = [];

  for (const cid of state.cellOrder) {
    const cell = state.cells[cid];
    if (!cell) continue;
    if (cell.stratum === 0) s0Cells.push(cell);
    else if (cell.stratum === 1) s1Cells.push(cell);
    else s2Cells.push(cell);
  }

  // S0: Bedrock (skeleton + S0 immutable axioms)
  const s0Lines: string[] = [
    `# AME-Ω SEMANTIC LATTICE · EPOCH ${state.epoch}`,
    `## [S0:BEDROCK] project=${state.projectId} workspace=${state.workspaceKind}`,
  ];
  if (state.skeletonText.trim()) {
    s0Lines.push("### TOPOLOGY_SKELETON");
    s0Lines.push(state.skeletonText.trim());
  }
  if (s0Cells.length > 0) {
    s0Lines.push("### BEDROCK_AXIOMS");
    for (const c of s0Cells) s0Lines.push(formatFrozenCell(c));
  }
  const s0 = s0Lines.join("\n") + "\n";

  // S1: Crystallized reality at epoch start (STRICTLY FROZEN bytes mid-epoch!)
  const s1Lines: string[] = ["## [S1:CRYSTALLIZED_REALITY]"];
  if (s1Cells.length === 0) {
    s1Lines.push("(empty-epoch-base)");
  } else {
    for (const c of s1Cells) s1Lines.push(formatFrozenCell(c));
  }
  const s1 = s1Lines.join("\n") + "\n";

  // S2: Append-only live topological delta ring
  const s2Lines: string[] = ["## [S2:LIVE_DELTA_RING]"];
  // 2a. Explicit shadows/retirements/perturbations over frozen S0/S1 cells
  //     Ordered deterministically by cellOrder so earlier lines stay prefix-stable!
  const overlayOps: Array<{ seq: number; line: string }> = [];
  for (const cell of s2Cells) {
    overlayOps.push({ seq: cell.seq, line: formatDeltaCell(cell) });
  }
  for (const edge of Object.values(state.edges)) {
    if (edge.rel === "supersedes") {
      const repl = state.cells[edge.from];
      overlayOps.push({
        seq: (repl?.seq ?? state.seq) + 0.1,
        line: `~SUPERSEDE ${edge.to} -> ${edge.from}`,
      });
    } else if (edge.rel === "falsifies") {
      const fals = state.cells[edge.from];
      overlayOps.push({
        seq: (fals?.seq ?? state.seq) + 0.1,
        line: `!FALSIFY ${edge.to} via ${edge.from}`,
      });
    }
  }
  // Surface retired / perturbed flags on S0/S1 cells in S2 (never touching S0/S1!)
  for (const cell of [...s0Cells, ...s1Cells]) {
    if (cell.status === "retired") {
      overlayOps.push({ seq: state.seq + 0.2, line: `-RETIRE ${cell.id}` });
    } else if (cell.status === "perturbed") {
      overlayOps.push({ seq: state.seq + 0.3, line: `?PERTURBED ${cell.id}${formatAnchor(cell.anchor)}` });
    }
  }
  overlayOps.sort((a, b) => a.seq - b.seq);
  for (const op of overlayOps) s2Lines.push(op.line);

  // Active head world coordinate
  s2Lines.push(`@HEAD_WORLD ${state.headWorldId} (collapsed=${state.collapsedWorldId})`);

  const s2 = s2Lines.join("\n") + "\n";
  const s01 = s0 + "\n" + s1;

  return {
    epoch: state.epoch,
    s0,
    s1,
    s2,
    s01,
    s0Sha: sha256Hex(s0),
    s1Sha: sha256Hex(s1),
    s01Sha: sha256Hex(s01),
    s2Sha: sha256Hex(s2),
    s01TokensEst: estimateTokens(s01),
    s2TokensEst: estimateTokens(s2),
  };
}
