/**
 * Pure, Zero-I/O Deterministic State Machine for AME-Ω.
 *
 * CRITICAL INVARIANT:
 * This EXACT file runs both in production (`daemon.ts`) AND inside the
 * exhaustive state-space model checker (`tests/core_and_lattice.test.ts`).
 * Zero clocks, zero randomness, zero filesystem, zero network.
 */

import crypto from "node:crypto";
import type {
  CellId,
  Command,
  DecideResult,
  DomainEvent,
  Effect,
  Hole,
  HoleId,
  Impulse,
  ImpulseId,
  KernelState,
  LatticeEdge,
  ProbeSpec,
  Proof,
  SemanticCell,
  SpatialAnchor,
  WorldId,
} from "./types.ts";

export function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return "[" + value.map(canonicalJson).join(",") + "]";
  const keys = Object.keys(value as Record<string, unknown>).sort();
  return (
    "{" +
    keys
      .filter((k) => (value as Record<string, unknown>)[k] !== undefined)
      .map((k) => JSON.stringify(k) + ":" + canonicalJson((value as Record<string, unknown>)[k]))
      .join(",") +
    "}"
  );
}

export function sha256Hex(text: string): string {
  return crypto.createHash("sha256").update(text, "utf8").digest("hex");
}

export function probeHash(probe: ProbeSpec): string {
  return sha256Hex(canonicalJson(probe));
}
export const hashProbe = probeHash;

export function proofKey(treeHash: string, probe: ProbeSpec): string {
  return `${treeHash}:${probeHash(probe).slice(0, 24)}`;
}

export function normalizePath(p: string): string {
  return p.replace(/\\/g, "/").replace(/^\.\//, "").toLowerCase();
}

export function anchorPath(anchor?: SpatialAnchor): string | null {
  if (!anchor) return null;
  return normalizePath(anchor.path);
}

export function computeBlastRadius(state: KernelState, changedPaths: string[]): CellId[] {
  if (!changedPaths.length) return [];
  const changed = new Set(changedPaths.map(normalizePath));
  const hit: CellId[] = [];
  for (const id of state.cellOrder) {
    const cell = state.cells[id];
    if (!cell || cell.status !== "live") continue;
    const p = anchorPath(cell.anchor);
    if (p && changed.has(p)) {
      hit.push(id);
    }
  }
  return hit;
}

export function createEmptyState(): KernelState {
  return {
    projectId: "",
    title: "",
    workspacePath: "",
    workspaceKind: "plain",
    mainBranch: null,
    status: "active",
    seq: 0,
    epoch: 1,
    epochStartedAt: "",
    epochS2StartSeq: 0,
    skeletonText: "",
    headWorldId: "",
    collapsedWorldId: "",
    heldByHuman: false,
    worlds: {},
    cells: {},
    cellOrder: [],
    edges: {},
    holes: {},
    impulses: {},
    proofs: {},
    anchors: {},
    membrane: {},
    membraneOrder: [],
    utterances: [],
    updatedAt: "",
  };
}

function deterministicId(prefix: string, seed: string): string {
  return `${prefix}-${sha256Hex(seed).slice(0, 10)}`;
}

function edgeId(from: string, to: string, rel: LatticeEdge["rel"]): string {
  return `${from}|${rel}|${to}`;
}

function cloneState(state: KernelState): KernelState {
  return structuredClone(state);
}

/**
 * Pure state transition: apply one committed DomainEvent to produce next KernelState.
 */
export function evolve(prev: KernelState, ev: DomainEvent, seqOverride?: number): KernelState {
  const s = cloneState(prev);
  const nextSeq = seqOverride ?? s.seq + 1;
  s.seq = nextSeq;
  s.updatedAt = ev.ts;

  switch (ev.kind) {
    case "PROJECT_INIT": {
      s.projectId = ev.projectId;
      s.title = ev.title;
      s.workspacePath = ev.workspacePath;
      s.workspaceKind = ev.workspaceKind;
      s.mainBranch = ev.mainBranch ?? null;
      s.status = "active";
      s.epoch = 1;
      s.epochStartedAt = ev.ts;
      s.epochS2StartSeq = nextSeq;
      s.skeletonText = ev.skeletonText;
      s.worlds[ev.rootWorld.id] = ev.rootWorld;
      s.headWorldId = ev.rootWorld.id;
      s.collapsedWorldId = ev.rootWorld.id;
      return s;
    }

    case "SKELETON_UPDATED": {
      s.skeletonText = ev.skeletonText;
      return s;
    }

    case "WORLD_RECORDED": {
      s.worlds[ev.world.id] = ev.world;
      if (ev.setHead) s.headWorldId = ev.world.id;
      // Causal blast-radius propagation: mark anchored live cells as perturbed
      const affected = computeBlastRadius(s, ev.world.changedPaths);
      for (const cid of affected) {
        const cell = s.cells[cid];
        // Never mark a cell created by this very same world as perturbed
        if (cell && cell.worldId !== ev.world.id && cell.status === "live") {
          cell.status = "perturbed";
        }
      }
      return s;
    }

    case "CELL_CRYSTALLIZED": {
      const full: SemanticCell = { ...ev.cell, seq: nextSeq };
      if (!s.cells[full.id]) s.cellOrder.push(full.id);
      s.cells[full.id] = full;
      if (ev.edges) {
        for (const e of ev.edges) {
          const id = edgeId(e.from, e.to, e.rel);
          s.edges[id] = { id, ...e, createdAt: ev.ts };
        }
      }
      return s;
    }

    case "CELL_SUPERSEDED": {
      const oldCell = s.cells[ev.targetId];
      if (oldCell) {
        oldCell.status = "superseded";
        oldCell.supersededBy = ev.replacement.id;
      }
      // Replacement enters Stratum 2 (append-only delta ring) so S0+S1 bytes remain frozen mid-epoch!
      const repl: SemanticCell = { ...ev.replacement, stratum: 2, seq: nextSeq };
      if (!s.cells[repl.id]) s.cellOrder.push(repl.id);
      s.cells[repl.id] = repl;
      const eid = edgeId(repl.id, ev.targetId, "supersedes");
      s.edges[eid] = { id: eid, from: repl.id, to: ev.targetId, rel: "supersedes", createdAt: ev.ts };
      return s;
    }

    case "CELL_FALSIFIED": {
      const target = s.cells[ev.targetId];
      if (target) {
        target.status = "falsified";
      }
      const fId = deterministicId("fals", `${ev.targetId}:${ev.proofKey}:${nextSeq}`);
      const falsCell: SemanticCell = {
        id: fId,
        kind: "falsification",
        stratum: 2,
        statement: `FALSIFIED(${ev.targetId}): ${ev.reason}`,
        anchor: target?.anchor,
        proofKey: ev.proofKey,
        worldId: ev.worldId,
        author: ev.author,
        status: "live",
        createdAt: ev.ts,
        seq: nextSeq,
      };
      s.cells[fId] = falsCell;
      s.cellOrder.push(fId);
      const eid = edgeId(fId, ev.targetId, "falsifies");
      s.edges[eid] = { id: eid, from: fId, to: ev.targetId, rel: "falsifies", createdAt: ev.ts };
      return s;
    }

    case "CELL_RETIRED": {
      const target = s.cells[ev.targetId];
      if (target) target.status = "retired";
      return s;
    }

    case "EDGE_LINKED": {
      const id = edgeId(ev.edge.from, ev.edge.to, ev.edge.rel);
      s.edges[id] = { id, ...ev.edge, createdAt: ev.ts };
      return s;
    }

    case "HOLE_OPENED": {
      s.holes[ev.hole.id] = ev.hole;
      return s;
    }

    case "HOLE_UPDATED": {
      const hole = s.holes[ev.holeId];
      if (hole) {
        Object.assign(hole, ev.patch, { updatedAt: ev.ts });
      }
      return s;
    }

    case "HOLE_CLOSED": {
      const hole = s.holes[ev.holeId];
      if (hole) {
        hole.state = "closed";
        hole.energy = 0;
        hole.closedWorldId = ev.worldId;
        hole.activeImpulses = [];
        hole.updatedAt = ev.ts;
      }
      return s;
    }

    case "HOLE_DROPPED": {
      const hole = s.holes[ev.holeId];
      if (hole) {
        hole.state = "dropped";
        hole.activeImpulses = [];
        hole.updatedAt = ev.ts;
      }
      return s;
    }

    case "IMPULSE_STARTED": {
      s.impulses[ev.impulse.id] = ev.impulse;
      const hole = s.holes[ev.impulse.holeId];
      if (hole && hole.state !== "closed" && hole.state !== "dropped") {
        if (!hole.activeImpulses.includes(ev.impulse.id)) {
          hole.activeImpulses.push(ev.impulse.id);
        }
        hole.state = hole.superposeCount > 1 ? "superposed" : "excited";
        hole.updatedAt = ev.ts;
      }
      return s;
    }

    case "IMPULSE_FINISHED": {
      const imp = s.impulses[ev.impulseId];
      if (!imp) return s;
      imp.status = ev.status;
      imp.resultWorldId = ev.resultWorldId;
      imp.mutatedCells = ev.mutatedCells ?? imp.mutatedCells;
      imp.summary = ev.summary;
      imp.error = ev.error;
      imp.usage = ev.usage ?? imp.usage;
      imp.endedAt = ev.ts;

      const hole = s.holes[imp.holeId];
      if (hole) {
        hole.activeImpulses = hole.activeImpulses.filter((id) => id !== ev.impulseId);
        if (ev.status === "failed" || ev.status === "timeout") {
          hole.impedance[imp.speciesId] = (hole.impedance[imp.speciesId] ?? 0) + 1;
          if (hole.activeImpulses.length === 0 && hole.state !== "closed" && hole.state !== "dropped") {
            hole.state = "open";
          }
        } else if (ev.status === "stopped") {
          if (hole.activeImpulses.length === 0 && hole.state !== "closed" && hole.state !== "dropped") {
            hole.state = "open";
          }
        }
        hole.updatedAt = ev.ts;
      }
      return s;
    }

    case "PROOF_RECORDED": {
      s.proofs[ev.proof.key] = ev.proof;
      if (ev.holeId && s.holes[ev.holeId]) {
        const hole = s.holes[ev.holeId];
        // Update matching candidate if present
        for (const cand of hole.candidates) {
          const w = s.worlds[cand.worldId];
          if (w && w.treeHash === ev.proof.treeHash) {
            if (!cand.proofKeys.includes(ev.proof.key)) cand.proofKeys.push(ev.proof.key);
            if (ev.proof.evidence.screenshotRef) cand.screenshotRef = ev.proof.evidence.screenshotRef;
            cand.energy = computeCandidateEnergy(s, hole, cand.worldId);
          }
        }
        // Recompute overall hole energy
        hole.energy = computeHoleEnergy(s, hole);
        hole.updatedAt = ev.ts;
      }
      return s;
    }

    case "SUPERPOSITION_CANDIDATE": {
      const hole = s.holes[ev.holeId];
      if (hole) {
        const idx = hole.candidates.findIndex(
          (c) => c.worldId === ev.candidate.worldId && c.speciesId === ev.candidate.speciesId
        );
        if (idx >= 0) hole.candidates[idx] = ev.candidate;
        else hole.candidates.push(ev.candidate);
        hole.energy = computeHoleEnergy(s, hole);
        hole.updatedAt = ev.ts;
      }
      return s;
    }

    case "SUPERPOSITION_COLLAPSED": {
      const hole = s.holes[ev.holeId];
      if (hole) {
        hole.state = "closed";
        hole.energy = 0;
        hole.closedWorldId = ev.chosenWorldId;
        hole.activeImpulses = [];
        hole.updatedAt = ev.ts;
      }
      s.headWorldId = ev.chosenWorldId;
      s.collapsedWorldId = ev.chosenWorldId;
      return s;
    }

    case "WORLD_COLLAPSED": {
      if (s.worlds[ev.worldId]) {
        s.headWorldId = ev.worldId;
        s.collapsedWorldId = ev.worldId;
      }
      return s;
    }

    case "EPOCH_COMPACTED": {
      s.epoch = ev.newEpoch;
      s.epochStartedAt = ev.ts;
      s.epochS2StartSeq = nextSeq;
      const keepSet = new Set(ev.keptCellIds);
      for (const cid of ev.removedCellIds) {
        delete s.cells[cid];
      }
      // Fold surviving S2 live cells into S1 (frozen for the new epoch)
      const nextOrder: CellId[] = [];
      for (const cid of s.cellOrder) {
        if (!keepSet.has(cid)) continue;
        const cell = s.cells[cid];
        if (!cell) continue;
        if (cell.stratum === 2) cell.stratum = 1;
        nextOrder.push(cid);
      }
      s.cellOrder = nextOrder;
      // Prune edges pointing to garbage-collected cells
      for (const [eid, edge] of Object.entries(s.edges)) {
        const fromDead = ev.removedCellIds.includes(edge.from);
        const toDead = ev.removedCellIds.includes(edge.to);
        if (fromDead || toDead) delete s.edges[eid];
      }
      // Old vendor anchors belong to previous epoch and will be lazily re-minted
      s.anchors = {};
      return s;
    }

    case "ANCHOR_BOUND": {
      const key = `${ev.anchor.vendor}:${ev.anchor.speciesId}`;
      s.anchors[key] = ev.anchor;
      return s;
    }

    case "HUMAN_HOLD_SET": {
      s.heldByHuman = ev.held;
      return s;
    }

    case "UTTERANCE_ADDED": {
      s.utterances.push({ ...ev.utterance, seq: nextSeq });
      return s;
    }

    case "UTTERANCE_RESOLVED": {
      const u = s.utterances.find((x) => x.id === ev.utteranceId);
      if (u) u.resolved = true;
      return s;
    }

    case "MEMBRANE_SPARK_RECEIVED": {
      s.membrane = { ...(s.membrane || {}), [ev.spark.id]: { ...ev.spark } };
      s.membraneOrder = s.membraneOrder || [];
      if (!s.membraneOrder.includes(ev.spark.id)) {
        s.membraneOrder = [...s.membraneOrder, ev.spark.id];
      }
      return s;
    }

    case "MEMBRANE_SPARK_DISTILLED": {
      const sp = s.membrane?.[ev.sparkId];
      if (sp) {
        s.membrane = {
          ...s.membrane,
          [ev.sparkId]: {
            ...sp,
            status: ev.status,
            distilledCellId: ev.distilledCellId ?? sp.distilledCellId,
            counterWorldId: ev.counterWorldId ?? sp.counterWorldId,
            note: ev.note ?? sp.note,
            resolvedAt: ev.ts,
          },
        };
      }
      return s;
    }

    case "PROJECT_STATUS_SET": {
      s.status = ev.status;
      return s;
    }
  }
}

export function computeCandidateEnergy(state: KernelState, hole: Hole, worldId: WorldId): number {
  const world = state.worlds[worldId];
  if (!world) return Math.max(1, hole.probes.length);
  if (hole.probes.length === 0) return 0;
  // Pure physical count of probes that have NOT yet proven true (zero fabricated fractional weights!)
  let unresolved = 0;
  for (const probe of hole.probes) {
    const key = proofKey(world.treeHash, probe);
    const pr = state.proofs[key];
    if (!pr || pr.verdict !== "proven") unresolved++;
  }
  return unresolved;
}

export function computeHoleEnergy(state: KernelState, hole: Hole): number {
  if (hole.state === "closed" || hole.state === "dropped") return 0;
  if (hole.candidates.length > 0) {
    return Math.min(...hole.candidates.map((c) => computeCandidateEnergy(state, hole, c.worldId)));
  }
  return computeCandidateEnergy(state, hole, hole.worldId);
}

/**
 * Pure decision function: validates a Command against current KernelState
 * and returns atomic DomainEvents + downstream Effects (never performs I/O).
 */
export function decide(state: KernelState, cmd: Command): DecideResult {
  const events: DomainEvent[] = [];
  const effects: Effect[] = [];

  switch (cmd.type) {
    case "INIT_PROJECT": {
      events.push({
        kind: "PROJECT_INIT",
        projectId: cmd.projectId,
        title: cmd.title,
        workspacePath: cmd.workspacePath,
        workspaceKind: cmd.workspaceKind,
        mainBranch: cmd.mainBranch ?? null,
        rootWorld: cmd.rootWorld,
        skeletonText: cmd.skeletonText,
        ts: cmd.ts,
      });
      return { events, effects };
    }

    case "UPDATE_SKELETON": {
      if (cmd.skeletonText !== state.skeletonText) {
        events.push({ kind: "SKELETON_UPDATED", skeletonText: cmd.skeletonText, ts: cmd.ts });
      }
      return { events, effects };
    }

    case "HUMAN_SAY": {
      const uttId = deterministicId("u", `${state.seq}:${cmd.ts}:${cmd.text}`);
      // Speaking to the system always releases a human hold (PRODUCT_RULES + P1)
      if (state.heldByHuman) {
        events.push({ kind: "HUMAN_HOLD_SET", held: false, reason: "human_spoke", ts: cmd.ts });
      }
      // Resolve any open ask utterances when human replies directly
      for (const u of state.utterances) {
        if (u.kind === "ask" && !u.resolved) {
          events.push({ kind: "UTTERANCE_RESOLVED", utteranceId: u.id, ts: cmd.ts });
        }
      }
      const targetHoleId =
        cmd.holeId && state.holes[cmd.holeId] && state.holes[cmd.holeId].state !== "closed"
          ? cmd.holeId
          : deterministicId("h", `${state.seq}:${cmd.ts}:${cmd.text}`);

      events.push({
        kind: "UTTERANCE_ADDED",
        utterance: {
          id: uttId,
          from: "you",
          text: cmd.text,
          anchors: cmd.anchors,
          holeId: targetHoleId,
          worldId: state.headWorldId,
          kind: "say",
          createdAt: cmd.ts,
        },
        ts: cmd.ts,
      });
      // Outer Semipermeable Membrane: raw human utterances stay quarantined outside S0/S1
      events.push({
        kind: "MEMBRANE_SPARK_RECEIVED",
        spark: {
          id: deterministicId("sp", `${state.seq}:${cmd.ts}:${cmd.text}`),
          text: cmd.text,
          kind: "spark",
          anchors: cmd.anchors ?? [],
          status: "raw",
          createdAt: cmd.ts,
        },
        ts: cmd.ts,
      });

      const preferredSpecies = cmd.preferredSpecies?.filter(Boolean);
      const effectiveSuperpose = Math.max(
        1,
        cmd.superposeCount ?? 1,
        preferredSpecies && preferredSpecies.length >= 2 ? preferredSpecies.length : 1
      );

      if (cmd.holeId && state.holes[cmd.holeId] && state.holes[cmd.holeId].state !== "closed") {
        const existing = state.holes[cmd.holeId];
        events.push({
          kind: "HOLE_UPDATED",
          holeId: existing.id,
          patch: {
            intent: `${existing.intent}\n\n[补充]: ${cmd.text}`,
            anchors: cmd.anchors?.length ? [...existing.anchors, ...cmd.anchors] : existing.anchors,
            state: "open",
            superposeCount: cmd.superposeCount || (preferredSpecies && preferredSpecies.length >= 2) ? effectiveSuperpose : existing.superposeCount,
            preferredSpecies: preferredSpecies?.length ? preferredSpecies : existing.preferredSpecies,
          },
          ts: cmd.ts,
        });
      } else {
        const hasVisualAnchor = Boolean(cmd.anchors?.some((a) => a.kind === "lens"));
        const hole: Hole = {
          id: targetHoleId,
          kind: effectiveSuperpose > 1 ? "superposition" : hasVisualAnchor ? "aesthetic" : "unbuilt",
          title: cmd.text.split("\n")[0].trim().slice(0, 80) || "新意图",
          intent: cmd.text,
          worldId: state.headWorldId,
          focusCells: [],
          anchors: cmd.anchors ?? [],
          probes: cmd.probes ?? [],
          candidates: [],
          superposeCount: effectiveSuperpose,
          preferredSpecies: preferredSpecies?.length ? preferredSpecies : undefined,
          impedance: {},
          activeImpulses: [],
          state: "open",
          energy: 1.0,
          createdAt: cmd.ts,
          updatedAt: cmd.ts,
        };
        events.push({ kind: "HOLE_OPENED", hole, ts: cmd.ts });
      }

      effects.push({ type: "SCHEDULE_RESONANCE", reason: "human_say" });
      return { events, effects };
    }

    case "HUMAN_PIN": {
      // Silicon Immune Membrane: human pins enter the outer Membrane as `wish`
      // AND stay in S2 (never polluting frozen S0/S1) until distilled or counter-proven!
      const sparkId = deterministicId("wish", `${state.seq}:${cmd.ts}:${cmd.statement}`);
      events.push({
        kind: "MEMBRANE_SPARK_RECEIVED",
        spark: {
          id: sparkId,
          text: cmd.statement.trim(),
          kind: "wish",
          anchors: cmd.anchor ? [cmd.anchor] : [],
          status: "raw",
          createdAt: cmd.ts,
        },
        ts: cmd.ts,
      });
      const cellId = deterministicId("ax", `${state.seq}:${cmd.ts}:${cmd.statement}`);
      events.push({
        kind: "CELL_CRYSTALLIZED",
        cell: {
          id: cellId,
          kind: "axiom",
          stratum: 2,
          statement: cmd.statement.trim(),
          anchor: cmd.anchor,
          worldId: state.headWorldId,
          author: "you",
          status: "live",
          createdAt: cmd.ts,
        },
        ts: cmd.ts,
      });
      if (cmd.probes?.length) {
        const holeId = deterministicId("h", `pin:${cellId}`);
        events.push({
          kind: "HOLE_OPENED",
          hole: {
            id: holeId,
            kind: "unverified",
            title: `核验规矩：${cmd.statement.slice(0, 60)}`,
            intent: cmd.statement,
            worldId: state.headWorldId,
            focusCells: [cellId],
            anchors: cmd.anchor ? [cmd.anchor] : [],
            probes: cmd.probes,
            candidates: [],
            superposeCount: 1,
            impedance: {},
            activeImpulses: [],
            state: "open",
            energy: cmd.probes.length,
            createdAt: cmd.ts,
            updatedAt: cmd.ts,
          },
          ts: cmd.ts,
        });
        effects.push({ type: "RUN_PROBES", holeId, worldId: state.headWorldId, probes: cmd.probes });
      }
      return { events, effects };
    }

    case "DISTILL_MEMBRANE": {
      const sp = state.membrane?.[cmd.sparkId];
      if (!sp) return { events, effects };
      if (cmd.action === "absorb") {
        const statement = (cmd.distilledStatement || sp.text).trim();
        const cellId = deterministicId("c", `distill:${cmd.sparkId}:${cmd.ts}`);
        events.push({
          kind: "CELL_CRYSTALLIZED",
          cell: {
            id: cellId,
            kind: cmd.kind ?? "decision",
            stratum: 2,
            statement,
            anchor: cmd.anchor ?? sp.anchors[0],
            worldId: state.headWorldId,
            author: cmd.author,
            status: "live",
            createdAt: cmd.ts,
          },
          ts: cmd.ts,
        });
        events.push({
          kind: "MEMBRANE_SPARK_DISTILLED",
          sparkId: cmd.sparkId,
          status: "absorbed",
          distilledCellId: cellId,
          note: cmd.note,
          ts: cmd.ts,
        });
      } else if (cmd.action === "challenge") {
        events.push({
          kind: "MEMBRANE_SPARK_DISTILLED",
          sparkId: cmd.sparkId,
          status: "challenged",
          counterWorldId: cmd.counterWorldId,
          note: cmd.note || "Counter-proven by empirical silicon reality",
          ts: cmd.ts,
        });
      } else {
        events.push({
          kind: "MEMBRANE_SPARK_DISTILLED",
          sparkId: cmd.sparkId,
          status: "shed",
          note: cmd.note || "Shed low-dimensional noise at membrane",
          ts: cmd.ts,
        });
      }
      return { events, effects };
    }

    case "HUMAN_RETIRE_CELL": {
      if (!state.cells[cmd.cellId]) return { events, effects };
      events.push({ kind: "CELL_RETIRED", targetId: cmd.cellId, actor: "you", ts: cmd.ts });
      return { events, effects };
    }

    case "HUMAN_STOP_ALL": {
      events.push({ kind: "HUMAN_HOLD_SET", held: true, reason: cmd.reason ?? "stopped_by_human", ts: cmd.ts });
      const activeIds = Object.values(state.impulses)
        .filter((i) => i.status === "starting" || i.status === "running")
        .map((i) => i.id);
      if (activeIds.length > 0) {
        effects.push({ type: "STOP_IMPULSES", impulseIds: activeIds });
      }
      return { events, effects };
    }

    case "HUMAN_CARRY_ON": {
      if (state.heldByHuman) {
        events.push({ kind: "HUMAN_HOLD_SET", held: false, reason: "human_carry_on", ts: cmd.ts });
      }
      effects.push({ type: "SCHEDULE_RESONANCE", reason: "human_carry_on" });
      return { events, effects };
    }

    case "HUMAN_COLLAPSE": {
      if (!state.worlds[cmd.worldId]) {
        throw new Error(`Unknown worldId: ${cmd.worldId}`);
      }
      if (cmd.holeId && state.holes[cmd.holeId]) {
        events.push({
          kind: "SUPERPOSITION_COLLAPSED",
          holeId: cmd.holeId,
          chosenWorldId: cmd.worldId,
          actor: "you",
          ts: cmd.ts,
        });
        const hole = state.holes[cmd.holeId];
        if (hole.activeImpulses.length > 0) {
          effects.push({ type: "STOP_IMPULSES", impulseIds: [...hole.activeImpulses] });
        }
      } else {
        events.push({
          kind: "WORLD_COLLAPSED",
          worldId: cmd.worldId,
          actor: "you",
          ts: cmd.ts,
        });
      }
      effects.push({ type: "PROJECT_WORLD_TO_DISK", worldId: cmd.worldId });
      return { events, effects };
    }

    case "HUMAN_DROP_HOLE": {
      const hole = state.holes[cmd.holeId];
      if (!hole || hole.state === "closed" || hole.state === "dropped") return { events, effects };
      events.push({
        kind: "HOLE_DROPPED",
        holeId: cmd.holeId,
        actor: "you",
        reason: cmd.reason ?? "dropped",
        ts: cmd.ts,
      });
      if (hole.activeImpulses.length > 0) {
        effects.push({ type: "STOP_IMPULSES", impulseIds: [...hole.activeImpulses] });
      }
      return { events, effects };
    }

    case "RECORD_WORLD": {
      events.push({
        kind: "WORLD_RECORDED",
        world: cmd.world,
        setHead: cmd.setHead ?? true,
        ts: cmd.ts,
      });
      return { events, effects };
    }

    case "CRYSTALLIZE_CELL": {
      events.push({
        kind: "CELL_CRYSTALLIZED",
        cell: { ...cmd.cell, stratum: cmd.cell.stratum === 0 && cmd.cell.author === "system" ? 0 : 2 },
        edges: cmd.edges,
        ts: cmd.ts,
      });
      return { events, effects };
    }

    case "SUPERSEDE_CELL": {
      if (!state.cells[cmd.targetId]) return { events, effects };
      events.push({
        kind: "CELL_SUPERSEDED",
        targetId: cmd.targetId,
        replacement: { ...cmd.replacement, stratum: 2 },
        ts: cmd.ts,
      });
      return { events, effects };
    }

    case "FALSIFY_CELL": {
      if (!state.cells[cmd.targetId]) return { events, effects };
      events.push({
        kind: "CELL_FALSIFIED",
        targetId: cmd.targetId,
        proofKey: cmd.proofKey,
        reason: cmd.reason,
        author: cmd.author,
        worldId: cmd.worldId,
        ts: cmd.ts,
      });
      const target = state.cells[cmd.targetId];
      const holeId = deterministicId("h", `contra:${cmd.targetId}:${cmd.proofKey}`);
      if (!state.holes[holeId]) {
        events.push({
          kind: "HOLE_OPENED",
          hole: {
            id: holeId,
            kind: "contradiction",
            title: `矛盾待修：${cmd.reason.slice(0, 64)}`,
            intent: `Cell ${cmd.targetId} (${target.statement}) was falsified: ${cmd.reason}`,
            worldId: cmd.worldId,
            focusCells: [cmd.targetId],
            anchors: target.anchor ? [target.anchor] : [],
            probes: [],
            candidates: [],
            superposeCount: 1,
            impedance: {},
            activeImpulses: [],
            state: "open",
            energy: 1.0,
            createdAt: cmd.ts,
            updatedAt: cmd.ts,
          },
          ts: cmd.ts,
        });
        effects.push({ type: "SCHEDULE_RESONANCE", reason: "cell_falsified" });
      }
      return { events, effects };
    }

    case "OPEN_HOLE": {
      if (state.holes[cmd.hole.id]) return { events, effects };
      const hole: Hole = {
        ...cmd.hole,
        superposeCount: Math.max(1, cmd.hole.superposeCount ?? 1),
        candidates: [],
        impedance: {},
        activeImpulses: [],
        state: "open",
        energy: 1.0,
        createdAt: cmd.ts,
        updatedAt: cmd.ts,
      };
      events.push({ kind: "HOLE_OPENED", hole, ts: cmd.ts });
      if (hole.kind === "unverified" && hole.probes.length > 0) {
        effects.push({ type: "RUN_PROBES", holeId: hole.id, worldId: hole.worldId, probes: hole.probes });
      } else {
        effects.push({ type: "SCHEDULE_RESONANCE", reason: "hole_opened" });
      }
      return { events, effects };
    }

    case "START_IMPULSE": {
      if (state.heldByHuman) return { events, effects };
      const hole = state.holes[cmd.impulse.holeId];
      if (!hole || hole.state === "closed" || hole.state === "dropped") return { events, effects };
      if (state.impulses[cmd.impulse.id]) return { events, effects };
      const full: Impulse = {
        ...cmd.impulse,
        status: "running",
        mutatedCells: [],
        startedAt: cmd.ts,
      };
      events.push({ kind: "IMPULSE_STARTED", impulse: full, ts: cmd.ts });
      return { events, effects };
    }

    case "FINISH_IMPULSE": {
      const imp = state.impulses[cmd.impulseId];
      if (!imp || (imp.status !== "starting" && imp.status !== "running")) return { events, effects };
      events.push({
        kind: "IMPULSE_FINISHED",
        impulseId: cmd.impulseId,
        status: cmd.status,
        resultWorldId: cmd.resultWorldId,
        mutatedCells: cmd.mutatedCells,
        summary: cmd.summary,
        error: cmd.error,
        usage: cmd.usage,
        ts: cmd.ts,
      });

      const hole = state.holes[imp.holeId];
      if (!hole || hole.state === "closed" || hole.state === "dropped") {
        return { events, effects };
      }

      if (cmd.status === "done") {
        const resultWorld = cmd.resultWorldId ?? imp.baseWorldId;
        const wNode = state.worlds[resultWorld];
        const existingProofKeys: string[] = [];
        let existingShot: string | undefined;
        if (wNode) {
          for (const prSpec of hole.probes) {
            const pk = proofKey(wNode.treeHash, prSpec);
            const pr = state.proofs[pk];
            if (pr) {
              existingProofKeys.push(pk);
              if (pr.evidence.screenshotRef) existingShot = pr.evidence.screenshotRef;
            }
          }
        }
        const candidate: Hole["candidates"][number] = {
          worldId: resultWorld,
          speciesId: imp.speciesId,
          impulseId: imp.id,
          energy: computeCandidateEnergy(state, hole, resultWorld),
          proofKeys: existingProofKeys,
          summary: cmd.summary,
          screenshotRef: existingShot,
          createdAt: cmd.ts,
        };
        events.push({ kind: "SUPERPOSITION_CANDIDATE", holeId: hole.id, candidate, ts: cmd.ts });

        if (hole.probes.length > 0 && candidate.energy > 0) {
          effects.push({ type: "RUN_PROBES", holeId: hole.id, worldId: resultWorld, probes: hole.probes });
        } else if (hole.superposeCount <= 1) {
          // Single-track hole with all probes proven (or no probes) closes cleanly and projects to disk!
          events.push({ kind: "HOLE_CLOSED", holeId: hole.id, worldId: resultWorld, reason: hole.probes.length > 0 ? "probes_proven" : "done", ts: cmd.ts });
          if (resultWorld !== state.headWorldId && state.worlds[resultWorld]) {
            events.push({ kind: "WORLD_COLLAPSED", worldId: resultWorld, actor: imp.speciesId, ts: cmd.ts });
            effects.push({ type: "PROJECT_WORLD_TO_DISK", worldId: resultWorld });
          }
          if (cmd.summary) {
            events.push({
              kind: "UTTERANCE_ADDED",
              utterance: {
                id: deterministicId("u", `done:${imp.id}`),
                from: imp.speciesId,
                text: cmd.summary,
                holeId: hole.id,
                worldId: resultWorld,
                kind: "conclusion",
                createdAt: cmd.ts,
              },
              ts: cmd.ts,
            });
          }
        } else {
          // Superposition race: wait until all active impulses settle or enough candidates exist
          if (cmd.summary) {
            events.push({
              kind: "UTTERANCE_ADDED",
              utterance: {
                id: deterministicId("u", `cand:${imp.id}`),
                from: imp.speciesId,
                text: cmd.summary,
                holeId: hole.id,
                worldId: resultWorld,
                kind: "conclusion",
                createdAt: cmd.ts,
              },
              ts: cmd.ts,
            });
          }
          const remaining = hole.activeImpulses.filter((id) => id !== imp.id).length;
          const totalCandidates = hole.candidates.length + 1;
          if (remaining === 0 && totalCandidates >= hole.superposeCount) {
            events.push({
              kind: "HOLE_UPDATED",
              holeId: hole.id,
              patch: { state: "awaiting_human", energy: 0 },
              ts: cmd.ts,
            });
            effects.push({
              type: "NOTIFY_HUMAN",
              title: "多个方案已就绪",
              body: `「${hole.title}」已有 ${totalCandidates} 个候选方案，可拉帘对比并选定`,
              holeId: hole.id,
            });
          }
        }
      } else if (cmd.status === "failed" || cmd.status === "timeout") {
        // Trigger resonance to pivot to another species (impedance was increased in evolve)
        if (!state.heldByHuman) {
          effects.push({ type: "SCHEDULE_RESONANCE", reason: `impulse_${cmd.status}` });
        }
      }
      return { events, effects };
    }

    case "RECORD_PROOF": {
      events.push({ kind: "PROOF_RECORDED", proof: cmd.proof, holeId: cmd.holeId, ts: cmd.ts });
      if (!cmd.holeId || !state.holes[cmd.holeId]) return { events, effects };

      const hole = state.holes[cmd.holeId];
      if (hole.state === "closed" || hole.state === "dropped") return { events, effects };

      // Simulate evolved proof state to decide closure or re-excitation
      const next = evolve(state, events[0]);
      const updatedHole = next.holes[cmd.holeId];

      // Determine whether any candidate has ALL required probes settled & proven (energy === 0)
      const provenCandidates = updatedHole.candidates.filter((c) => {
        const w = next.worlds[c.worldId];
        if (!w) return false;
        return updatedHole.probes.every((p) => {
          const pr = next.proofs[proofKey(w.treeHash, p)];
          return pr?.verdict === "proven";
        });
      });

      const allProbesViolatedOnLatest =
        cmd.proof.verdict === "violated" &&
        updatedHole.activeImpulses.length === 0;

      if (updatedHole.superposeCount <= 1 && provenCandidates.length > 0) {
        const winner = provenCandidates[provenCandidates.length - 1];
        events.push({
          kind: "HOLE_CLOSED",
          holeId: hole.id,
          worldId: winner.worldId,
          reason: "probes_proven",
          ts: cmd.ts,
        });
        events.push({
          kind: "WORLD_COLLAPSED",
          worldId: winner.worldId,
          actor: winner.speciesId,
          ts: cmd.ts,
        });
        effects.push({ type: "PROJECT_WORLD_TO_DISK", worldId: winner.worldId });
        if (winner.summary) {
          events.push({
            kind: "UTTERANCE_ADDED",
            utterance: {
              id: deterministicId("u", `proven:${hole.id}:${winner.worldId}`),
              from: winner.speciesId,
              text: winner.summary,
              holeId: hole.id,
              worldId: winner.worldId,
              kind: "conclusion",
              createdAt: cmd.ts,
            },
            ts: cmd.ts,
          });
        }
      } else if (updatedHole.superposeCount > 1 && updatedHole.activeImpulses.length === 0 && provenCandidates.length >= 2) {
        events.push({
          kind: "HOLE_UPDATED",
          holeId: hole.id,
          patch: { state: "awaiting_human", energy: 0 },
          ts: cmd.ts,
        });
        effects.push({
          type: "NOTIFY_HUMAN",
          title: "多方案均已通过验证",
          body: `「${hole.title}」有 ${provenCandidates.length} 套过检方案，可拉帘对比`,
          holeId: hole.id,
        });
      } else if (allProbesViolatedOnLatest) {
        // Record falsification and bump impedance of the species that produced this treeHash
        const latestCand = [...updatedHole.candidates]
          .reverse()
          .find((c) => next.worlds[c.worldId]?.treeHash === cmd.proof.treeHash);
        const failCellId = deterministicId("fals", `probe:${cmd.proof.key}:${state.seq}`);
        events.push({
          kind: "CELL_CRYSTALLIZED",
          cell: {
            id: failCellId,
            kind: "falsification",
            stratum: 2,
            statement: `PROBE_VIOLATED(${cmd.proof.probe.kind}): ${cmd.proof.evidence.summary}`,
            proofKey: cmd.proof.key,
            worldId: latestCand?.worldId ?? hole.worldId,
            author: `oracle:${cmd.proof.probe.kind}`,
            status: "live",
            createdAt: cmd.ts,
          },
          ts: cmd.ts,
        });
        events.push({
          kind: "HOLE_UPDATED",
          holeId: hole.id,
          patch: {
            state: "open",
            focusCells: [...new Set([...updatedHole.focusCells, failCellId])],
          },
          ts: cmd.ts,
        });
        if (!state.heldByHuman) {
          effects.push({ type: "SCHEDULE_RESONANCE", reason: "probe_violated" });
        }
      }
      return { events, effects };
    }

    case "COMPACT_EPOCH": {
      const keptCellIds: CellId[] = [];
      const removedCellIds: CellId[] = [];
      for (const cid of state.cellOrder) {
        const cell = state.cells[cid];
        if (!cell) continue;
        if (cell.status === "live" || cell.status === "perturbed") {
          keptCellIds.push(cid);
        } else {
          removedCellIds.push(cid);
        }
      }
      events.push({
        kind: "EPOCH_COMPACTED",
        newEpoch: state.epoch + 1,
        keptCellIds,
        removedCellIds,
        ts: cmd.ts,
      });
      return { events, effects };
    }

    case "BIND_ANCHOR": {
      events.push({ kind: "ANCHOR_BOUND", anchor: cmd.anchor, ts: cmd.ts });
      return { events, effects };
    }

    case "ASK_HUMAN": {
      const uttId = deterministicId("ask", `${state.seq}:${cmd.ts}:${cmd.text}`);
      events.push({
        kind: "UTTERANCE_ADDED",
        utterance: {
          id: uttId,
          from: cmd.from,
          text: cmd.text,
          holeId: cmd.holeId,
          worldId: state.headWorldId,
          kind: "ask",
          options: cmd.options,
          resolved: false,
          createdAt: cmd.ts,
        },
        ts: cmd.ts,
      });
      if (cmd.holeId && state.holes[cmd.holeId]) {
        events.push({
          kind: "HOLE_UPDATED",
          holeId: cmd.holeId,
          patch: {
            state: "awaiting_human",
            humanOptions: cmd.options,
            humanRecommendation: cmd.recommendation,
          },
          ts: cmd.ts,
        });
      }
      effects.push({
        type: "NOTIFY_HUMAN",
        title: "等你拍板",
        body: cmd.text.slice(0, 140),
        holeId: cmd.holeId,
      });
      return { events, effects };
    }

    case "SET_PROJECT_STATUS": {
      events.push({ kind: "PROJECT_STATUS_SET", status: cmd.status, ts: cmd.ts });
      return { events, effects };
    }
  }
}
