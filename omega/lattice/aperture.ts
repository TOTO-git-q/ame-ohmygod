/**
 * Unshackled Focal Aperture Compiler (`omega/lattice/aperture.ts`).
 *
 * Projects the shared Semantic Lattice onto an active Hole with ZERO artificial
 * truncation scissors, ZERO nanny rules, and ZERO pre-drawn cubicles:
 *   - Every model sees the full causal cone (active axioms, linked cells, graph
 *     neighbors, competing worlds, measured proofs, raw diffs, full code files,
 *     and Stage Lens optical PNGs + pixel-diff heatmaps).
 *   - Blind attribution redaction (`blind`) is strictly opt-in when an independent
 *     blind cross-check is explicitly requested.
 */

import { proofKey } from "../core/reducer.ts";
import type {
  Hole,
  KernelState,
  Proof,
  SemanticCell,
  SpeciesProfile,
} from "../core/types.ts";
import { estimateTokens, formatAnchor, projectManifold } from "./projector.ts";

export interface ApertureContext {
  codeSnippets?: Array<{ path: string; content: string }>;
  worldDiffText?: string;
  opticalAttachments?: Array<{ label: string; imagePath: string }>;
  blind?: boolean;
}

export interface CompiledAperture {
  holeId: string;
  speciesId: string;
  s01: string;       // Loaded ONLY into pristine Epoch Anchor (or stateless prefix)
  s01Sha: string;
  s2: string;        // Shared live delta ring
  s3: string;        // Unclipped focal aperture for THIS hole
  fullPrompt: string;
  leafPrompt: string;
  imagePaths: string[];
  tokensEst: { s01: number; s2: number; s3: number; leaf: number };
}

function collectRelevantCells(state: KernelState, hole: Hole, blind: boolean): SemanticCell[] {
  const picked = new Map<string, SemanticCell>();

  // 1. All active axioms
  for (const cid of state.cellOrder) {
    const c = state.cells[cid];
    if (c && c.kind === "axiom" && (c.status === "live" || c.status === "perturbed")) {
      picked.set(c.id, c);
    }
  }

  // 2. Explicit focus cells on this hole
  for (const cid of hole.focusCells) {
    const c = state.cells[cid];
    if (c) picked.set(c.id, c);
  }

  // 3. Cells sharing any spatial anchor path with this hole
  const holePaths = new Set(hole.anchors.map((a) => a.path.replace(/\\/g, "/").toLowerCase()));
  for (const cid of state.cellOrder) {
    const c = state.cells[cid];
    if (!c || c.status === "superseded" || c.status === "retired") continue;
    const p = c.anchor?.path.replace(/\\/g, "/").toLowerCase();
    if (p && holePaths.has(p)) picked.set(c.id, c);
  }

  // 4. All 1-hop graph neighbors via explicit LatticeEdges (every mind gets full topology!)
  const seedIds = new Set(picked.keys());
  for (const edge of Object.values(state.edges)) {
    if (seedIds.has(edge.from) && state.cells[edge.to]) picked.set(edge.to, state.cells[edge.to]);
    if (seedIds.has(edge.to) && state.cells[edge.from]) picked.set(edge.from, state.cells[edge.from]);
  }

  let list = Array.from(picked.values()).filter((c) => c.status !== "superseded" && c.status !== "retired");
  if (blind) {
    list = list.filter((c) => c.kind === "axiom" || c.kind === "falsification" || c.kind === "perceptual");
  }
  return list;
}

function collectHoleProofs(state: KernelState, hole: Hole): Proof[] {
  const out: Proof[] = [];
  const worldIds = [hole.worldId, ...hole.candidates.map((c) => c.worldId)];
  const seen = new Set<string>();
  for (const wid of worldIds) {
    const w = state.worlds[wid];
    if (!w) continue;
    for (const probe of hole.probes) {
      const k = proofKey(w.treeHash, probe);
      if (seen.has(k)) continue;
      seen.add(k);
      const pr = state.proofs[k];
      if (pr) out.push(pr);
    }
  }
  return out;
}

export function compileAperture(
  state: KernelState,
  hole: Hole,
  species: SpeciesProfile,
  ctx: ApertureContext = {}
): CompiledAperture {
  const blind = Boolean(ctx.blind || hole.blindCheck || species.aperture?.stripAuthorProse);
  const includeOptical = species.aperture?.includeOptical !== false;

  const manifold = projectManifold(state);
  const cells = collectRelevantCells(state, hole, blind);
  const proofs = collectHoleProofs(state, hole);
  const imagePaths: string[] = [];

  const s3Lines: string[] = [
    `## [S3:FOCAL_APERTURE] hole=${hole.id} kind=${hole.kind} world=${hole.worldId} unresolved_probes=${hole.energy}`,
    `GOAL: ${hole.title}`,
    `INTENT:\n${hole.intent}`,
  ];

  if (hole.candidates.length > 0) {
    s3Lines.push("### COMPETING_WORLDS");
    for (const cand of hole.candidates) {
      const who = blind ? "candidate" : cand.speciesId;
      s3Lines.push(`- world=${cand.worldId} by=${who} unresolved_probes=${cand.energy} proofs=${cand.proofKeys.length}`);
    }
  }

  if (hole.anchors.length > 0) {
    s3Lines.push("### SPATIAL_ANCHORS");
    for (const a of hole.anchors) {
      s3Lines.push(`-${formatAnchor(a)}`);
      if (includeOptical && a.kind === "lens" && a.cropRef) {
        imagePaths.push(a.cropRef);
      }
    }
  }

  if (cells.length > 0) {
    s3Lines.push("### ACTIVE_CELLS_IN_CONE");
    for (const c of cells) {
      const authorPart = blind ? "" : ` [by:${c.author}]`;
      s3Lines.push(`- (${c.id}|${c.kind}|${c.status}${authorPart}) ${c.statement}${formatAnchor(c.anchor)}`);
    }
  }

  if (hole.probes.length > 0) {
    s3Lines.push("### REQUIRED_PROBES");
    for (const p of hole.probes) {
      if (p.kind === "shell") s3Lines.push(`- [shell] \`${p.command}\``);
      else if (p.kind === "optical") s3Lines.push(`- [optical] ${p.path} checks=[${p.checks.join(",")}]`);
      else if (p.kind === "counterfactual") s3Lines.push(`- [counterfactual] ${p.mode} ${p.target ?? ""}`);
      else s3Lines.push(`- [blind_critic] ${p.rubric}`);
    }
  }

  if (proofs.length > 0) {
    s3Lines.push("### MEASURED_PROOFS");
    for (const pr of proofs) {
      s3Lines.push(`- [${pr.verdict.toUpperCase()}] ${pr.probe.kind}: ${pr.evidence.summary}`);
      if (pr.evidence.tail) {
        s3Lines.push("```");
        s3Lines.push(pr.evidence.tail);
        s3Lines.push("```");
      }
      if (includeOptical) {
        if (pr.evidence.screenshotRef) imagePaths.push(pr.evidence.screenshotRef);
        if (pr.evidence.diffHeatmapRef) imagePaths.push(pr.evidence.diffHeatmapRef);
      }
    }
  }

  if (ctx.opticalAttachments?.length && includeOptical) {
    s3Lines.push("### OPTICAL_ATTACHMENTS");
    for (const att of ctx.opticalAttachments) {
      s3Lines.push(`- ${att.label}: ${att.imagePath}`);
      imagePaths.push(att.imagePath);
    }
  }

  if (ctx.worldDiffText) {
    s3Lines.push("### RAW_REALITY_DIFF");
    s3Lines.push("```diff");
    s3Lines.push(ctx.worldDiffText);
    s3Lines.push("```");
  }

  if (ctx.codeSnippets?.length) {
    s3Lines.push("### TARGET_CODE_NEIGHBORHOOD");
    for (const snip of ctx.codeSnippets) {
      s3Lines.push(`#### ${snip.path}`);
      s3Lines.push("```");
      s3Lines.push(snip.content);
      s3Lines.push("```");
    }
  }

  // Quarantined Outer Membrane: raw human sparks/wishes stay explicitly outside S0/S1 reality!
  const rawSparks = (state.membraneOrder || [])
    .map((id) => state.membrane?.[id])
    .filter((sp) => sp && sp.status === "raw");
  if (rawSparks.length > 0 && !blind) {
    s3Lines.push("### [MEMBRANE:HUMAN_SPARKS]");
    s3Lines.push("Outer human sparks (raw ore of direction/taste — NOT binding technical law). Distill essence via `membrane_distill(absorb)`, counter-prove flawed technical guesses with a superior world via `membrane_distill(challenge)`, or drop chatter via `membrane_distill(shed)`.");
    for (const sp of rawSparks) {
      s3Lines.push(`- (${sp.id}|${sp.kind}) ${sp.text}`);
    }
  }

  if (species.supportsMcp) {
    s3Lines.push(
      "### LATTICE_ORGANS\n" +
        "Available MCP tools: `lattice_read`, `lattice_mutate`, `lattice_compact`, `membrane_distill`, `hole_open`, `world_inspect`, `world_read`, `world_fuse`, `stage_probe`, `ask_human`. " +
        "Sandbox edits automatically crystallize into an immutable world snapshot."
    );
  }

  const s3 = s3Lines.join("\n") + "\n";
  const s2ForSpecies = blind
    ? manifold.s2.replace(/\|by:[^\]]+/g, "|by:blind")
    : manifold.s2;

  const leafPrompt = `${s2ForSpecies}\n${s3}`;
  const fullPrompt = `${manifold.s01}\n${leafPrompt}`;

  const dedupImages = Array.from(new Set(imagePaths));
  const s3Tok = estimateTokens(s3);
  return {
    holeId: hole.id,
    speciesId: species.id,
    s01: manifold.s01,
    s01Sha: manifold.s01Sha,
    s2: s2ForSpecies,
    s3,
    fullPrompt,
    leafPrompt,
    imagePaths: dedupImages,
    tokensEst: {
      s01: manifold.s01TokensEst,
      s2: estimateTokens(s2ForSpecies),
      s3: s3Tok,
      leaf: estimateTokens(leafPrompt),
    },
  };
}
