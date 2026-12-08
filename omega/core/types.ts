/**
 * AME-Ω Algebraic Ontology
 *
 * Zero human-office abstractions (no seats, tickets, inboxes, or linear chat logs).
 * Everything reduces to five primitives:
 *   1. WorldNode      — content-addressed reality state (unified Git & plain folders)
 *   2. SemanticCell   — half-life stratified living truth node (S0 / S1 / S2)
 *   3. LatticeEdge    — explicit causal / epistemic topology (not vector similarity)
 *   4. Hole           — excitatory topological gap attracting minds & oracles
 *   5. EpochAnchor    — pristine vendor KV-Cache root (S0+S1 only) for radial leaf forks
 */

export type WorldId = string;
export type CellId = string;
export type HoleId = string;
export type ImpulseId = string;
export type ProofKey = string;

export interface WorldNode {
  id: WorldId;
  treeHash: string;
  parents: WorldId[];
  cause: "init" | "human_edit" | "impulse" | "fuse" | "synthesize" | "rollback" | "collapse";
  impulseId?: ImpulseId;
  holeId?: HoleId;
  speciesId?: string;
  changedPaths: string[];
  label?: string;
  createdAt: string;
}

export type SpatialAnchor =
  | {
      kind: "code";
      path: string;
      lines?: [number, number];
      symbol?: string;
      contentHash?: string;
    }
  | {
      kind: "lens";
      lensId: string;
      path: string;
      locator: string;
      anchor: Record<string, unknown>;
      cropRef?: string;
    };

export type CellKind = "axiom" | "fact" | "decision" | "perceptual" | "falsification";
export type Stratum = 0 | 1 | 2;
export type CellStatus = "live" | "perturbed" | "superseded" | "falsified" | "retired";

export interface SemanticCell {
  id: CellId;
  kind: CellKind;
  stratum: Stratum;
  statement: string;
  anchor?: SpatialAnchor;
  proofKey?: ProofKey;
  worldId: WorldId;
  author: string; // "you" | speciesId | "lens:<id>" | "oracle:<id>" | "system"
  status: CellStatus;
  supersededBy?: CellId;
  createdAt: string;
  seq: number;
  meta?: Record<string, unknown>;
}

export type EdgeRel =
  | "causes"
  | "constrains"
  | "falsifies"
  | "supersedes"
  | "renders"
  | "depends_on"
  | "disputes";

export interface LatticeEdge {
  id: string;
  from: string;
  to: string;
  rel: EdgeRel;
  createdAt: string;
}

export type OpticalCheck =
  | "zero_console_errors"
  | "non_blank"
  | "no_overflow"
  | "visual_diff"
  | "bounds";

export type ProbeSpec =
  | {
      kind: "shell";
      command: string;
      timeoutSec?: number;
      cwdRel?: string;
    }
  | {
      kind: "optical";
      path: string;
      lensId?: string;
      viewport?: { width: number; height: number };
      checks: OpticalCheck[];
      selector?: string;
    }
  | {
      kind: "counterfactual";
      mode: "test_weakening" | "literal_leak" | "input_mutate";
      target?: string;
      command?: string;
    }
  | {
      kind: "blind_critic";
      rubric: string;
      speciesHint?: string;
    };

export interface ProofEvidence {
  summary: string;
  exitCode?: number | null;
  tail?: string;
  screenshotRef?: string;
  diffHeatmapRef?: string;
  diffRatio?: number;
  consoleErrors?: string[];
  metrics?: Record<string, number | string | boolean>;
  citations?: Array<{ path: string; line: number; held: boolean; excerpt?: string }>;
}

export interface Proof {
  key: ProofKey;
  treeHash: string;
  probeHash: string;
  probe: ProbeSpec;
  verdict: "proven" | "violated" | "undecided";
  energy: number; // 0.0 = proven; (0, 1] = violation/residual intensity
  evidence: ProofEvidence;
  computedAt: string;
}

export type HoleKind =
  | "unspecified"
  | "unbuilt"
  | "unverified"
  | "contradiction"
  | "aesthetic"
  | "superposition";

export type HoleState =
  | "open"
  | "excited"
  | "superposed"
  | "awaiting_human"
  | "closed"
  | "dropped";

export interface HoleCandidate {
  worldId: WorldId;
  speciesId: string;
  impulseId: ImpulseId;
  energy: number;
  proofKeys: ProofKey[];
  summary?: string;
  screenshotRef?: string;
  createdAt: string;
}

export interface Hole {
  id: HoleId;
  kind: HoleKind;
  title: string;
  intent: string;
  worldId: WorldId;
  focusCells: CellId[];
  anchors: SpatialAnchor[];
  probes: ProbeSpec[];
  candidates: HoleCandidate[];
  superposeCount: number; // 1 = single path; >=2 = parallel A/B race
  preferredSpecies?: string[]; // explicit species chosen by user or another model
  blindCheck?: boolean; // optional opt-in blind cross-check (redacts author attribution)
  impedance: Record<string, number>; // raw observed failure count per species
  activeImpulses: ImpulseId[];
  state: HoleState;
  energy: number;
  humanOptions?: string[];
  humanRecommendation?: string;
  closedWorldId?: WorldId;
  createdAt: string;
  updatedAt: string;
}

export interface Impulse {
  id: ImpulseId;
  holeId: HoleId;
  speciesId: string;
  vendor: string;
  model: string;
  effort?: string;
  access: "read" | "write";
  baseWorldId: WorldId;
  epoch: number;
  anchorHandle?: string;
  leafHandle?: string;
  status: "starting" | "running" | "done" | "failed" | "stopped" | "timeout";
  resultWorldId?: WorldId;
  mutatedCells: CellId[];
  summary?: string;
  error?: string;
  usage?: {
    inputTokens?: number;
    cacheReadTokens?: number;
    cacheWriteTokens?: number;
    outputTokens?: number;
    costUsd?: number;
  };
  pid?: number;
  pidCtime?: number;
  startedAt: string;
  endedAt?: string;
}

export interface EpochAnchor {
  vendor: string;
  speciesId: string;
  epoch: number;
  prefixSha: string; // sha256(S0 + S1)
  handle: string;
  tokenEstimate: number;
  createdAt: string;
  lastHitAt: string;
  hits: number;
}

export interface MembraneSpark {
  id: string;
  text: string;
  kind: "spark" | "wish";
  anchors: SpatialAnchor[];
  status: "raw" | "absorbed" | "challenged" | "shed";
  distilledCellId?: CellId;
  counterWorldId?: WorldId;
  note?: string;
  createdAt: string;
  resolvedAt?: string;
}

export interface Utterance {
  id: string;
  seq: number;
  from: "you" | string;
  text: string;
  anchors?: SpatialAnchor[];
  holeId?: HoleId;
  worldId?: WorldId;
  kind: "say" | "conclusion" | "ask" | "notice";
  options?: string[];
  resolved?: boolean;
  createdAt: string;
}

export interface AperturePolicy {
  /** Optional opt-in blind cross-check (strips author identities when true). Default: false. */
  stripAuthorProse?: boolean;
  /** Default true — every model sees optical renders unless explicitly disabled. */
  includeOptical?: boolean;
}

export interface SpeciesProfile {
  id: string;
  vendor: string;
  harness: string;
  model: string;
  effort?: string;
  access: "read" | "write";
  label: string;
  hint?: string;
  quotaGuard?: boolean;
  canFork: boolean;
  liveInput: boolean;
  supportsMcp: boolean;
  cacheTtlSec: number | null; // real physical provider KV-cache TTL
  aperture?: AperturePolicy;
}

export interface KernelState {
  projectId: string;
  title: string;
  workspacePath: string;
  workspaceKind: "git" | "plain";
  mainBranch?: string | null;
  status: "active" | "archived";
  seq: number;
  epoch: number;
  epochStartedAt: string;
  epochS2StartSeq: number;
  skeletonText: string; // S0 compressed AST/file skeleton
  headWorldId: WorldId;
  collapsedWorldId: WorldId;
  heldByHuman: boolean;
  worlds: Record<WorldId, WorldNode>;
  cells: Record<CellId, SemanticCell>;
  cellOrder: CellId[]; // deterministic insertion order for canonical S0/S1/S2 byte projection
  edges: Record<string, LatticeEdge>;
  holes: Record<HoleId, Hole>;
  impulses: Record<ImpulseId, Impulse>;
  proofs: Record<ProofKey, Proof>;
  anchors: Record<string, EpochAnchor>; // key = `${vendor}:${speciesId}`
  membrane: Record<string, MembraneSpark>; // Outer quarantine membrane for human input (never pollutes S0/S1!)
  membraneOrder: string[];
  utterances: Utterance[];
  updatedAt: string;
}

export interface TelemetryRecord {
  projectId: string;
  impulseId: ImpulseId;
  speciesId: string;
  vendor: string;
  model: string;
  effort?: string;
  holeKind: HoleKind;
  closedOnFirstTry: boolean;
  energyBefore: number;
  energyAfter: number;
  cacheHitRatio: number | null;
  prefixTokens: number;
  outputTokens: number;
  costUsd: number;
  durationMs: number;
  ts: string;
}

/* ------------------------------------------------------------------ Events */

export type DomainEvent =
  | { kind: "PROJECT_INIT"; projectId: string; title: string; workspacePath: string; workspaceKind: "git" | "plain"; mainBranch?: string | null; rootWorld: WorldNode; skeletonText: string; ts: string }
  | { kind: "SKELETON_UPDATED"; skeletonText: string; ts: string }
  | { kind: "WORLD_RECORDED"; world: WorldNode; setHead: boolean; ts: string }
  | { kind: "CELL_CRYSTALLIZED"; cell: Omit<SemanticCell, "seq">; edges?: Array<Omit<LatticeEdge, "id" | "createdAt">>; ts: string }
  | { kind: "CELL_SUPERSEDED"; targetId: CellId; replacement: Omit<SemanticCell, "seq">; ts: string }
  | { kind: "CELL_FALSIFIED"; targetId: CellId; proofKey: ProofKey; reason: string; author: string; worldId: WorldId; ts: string }
  | { kind: "CELL_RETIRED"; targetId: CellId; actor: string; ts: string }
  | { kind: "EDGE_LINKED"; edge: Omit<LatticeEdge, "id" | "createdAt">; ts: string }
  | { kind: "HOLE_OPENED"; hole: Hole; ts: string }
  | { kind: "HOLE_UPDATED"; holeId: HoleId; patch: Partial<Pick<Hole, "title" | "intent" | "probes" | "anchors" | "focusCells" | "superposeCount" | "preferredSpecies" | "state" | "energy" | "humanOptions" | "humanRecommendation">>; ts: string }
  | { kind: "HOLE_CLOSED"; holeId: HoleId; worldId: WorldId; reason: string; ts: string }
  | { kind: "HOLE_DROPPED"; holeId: HoleId; actor: string; reason: string; ts: string }
  | { kind: "IMPULSE_STARTED"; impulse: Impulse; ts: string }
  | { kind: "IMPULSE_FINISHED"; impulseId: ImpulseId; status: "done" | "failed" | "stopped" | "timeout"; resultWorldId?: WorldId; mutatedCells?: CellId[]; summary?: string; error?: string; usage?: Impulse["usage"]; ts: string }
  | { kind: "PROOF_RECORDED"; proof: Proof; holeId?: HoleId; ts: string }
  | { kind: "SUPERPOSITION_CANDIDATE"; holeId: HoleId; candidate: HoleCandidate; ts: string }
  | { kind: "SUPERPOSITION_COLLAPSED"; holeId: HoleId; chosenWorldId: WorldId; actor: string; ts: string }
  | { kind: "WORLD_COLLAPSED"; worldId: WorldId; actor: string; ts: string }
  | { kind: "EPOCH_COMPACTED"; newEpoch: number; keptCellIds: CellId[]; removedCellIds: CellId[]; ts: string }
  | { kind: "ANCHOR_BOUND"; anchor: EpochAnchor; ts: string }
  | { kind: "HUMAN_HOLD_SET"; held: boolean; reason?: string; ts: string }
  | { kind: "UTTERANCE_ADDED"; utterance: Omit<Utterance, "seq">; ts: string }
  | { kind: "UTTERANCE_RESOLVED"; utteranceId: string; ts: string }
  | { kind: "MEMBRANE_SPARK_RECEIVED"; spark: MembraneSpark; ts: string }
  | { kind: "MEMBRANE_SPARK_DISTILLED"; sparkId: string; status: "absorbed" | "challenged" | "shed"; distilledCellId?: CellId; counterWorldId?: WorldId; note?: string; ts: string }
  | { kind: "PROJECT_STATUS_SET"; status: "active" | "archived"; ts: string };

/* ---------------------------------------------------------------- Commands */

export type Command =
  | { type: "INIT_PROJECT"; projectId: string; title: string; workspacePath: string; workspaceKind: "git" | "plain"; mainBranch?: string | null; rootWorld: WorldNode; skeletonText: string; ts: string }
  | { type: "UPDATE_SKELETON"; skeletonText: string; ts: string }
  | { type: "HUMAN_SAY"; text: string; anchors?: SpatialAnchor[]; holeId?: HoleId; superposeCount?: number; preferredSpecies?: string[]; probes?: ProbeSpec[]; ts: string }
  | { type: "HUMAN_PIN"; statement: string; anchor?: SpatialAnchor; probes?: ProbeSpec[]; ts: string }
  | { type: "HUMAN_RETIRE_CELL"; cellId: CellId; ts: string }
  | { type: "HUMAN_STOP_ALL"; reason?: string; ts: string }
  | { type: "HUMAN_CARRY_ON"; ts: string }
  | { type: "HUMAN_COLLAPSE"; holeId?: HoleId; worldId: WorldId; ts: string }
  | { type: "HUMAN_DROP_HOLE"; holeId: HoleId; reason?: string; ts: string }
  | { type: "RECORD_WORLD"; world: WorldNode; setHead?: boolean; ts: string }
  | { type: "CRYSTALLIZE_CELL"; cell: Omit<SemanticCell, "seq">; edges?: Array<Omit<LatticeEdge, "id" | "createdAt">>; ts: string }
  | { type: "SUPERSEDE_CELL"; targetId: CellId; replacement: Omit<SemanticCell, "seq">; ts: string }
  | { type: "FALSIFY_CELL"; targetId: CellId; proofKey: ProofKey; reason: string; author: string; worldId: WorldId; ts: string }
  | { type: "OPEN_HOLE"; hole: Omit<Hole, "candidates" | "impedance" | "activeImpulses" | "state" | "energy" | "createdAt" | "updatedAt"> & { superposeCount?: number }; ts: string }
  | { type: "START_IMPULSE"; impulse: Omit<Impulse, "status" | "mutatedCells" | "startedAt">; ts: string }
  | { type: "FINISH_IMPULSE"; impulseId: ImpulseId; status: "done" | "failed" | "stopped" | "timeout"; resultWorldId?: WorldId; mutatedCells?: CellId[]; summary?: string; error?: string; usage?: Impulse["usage"]; ts: string }
  | { type: "RECORD_PROOF"; proof: Proof; holeId?: HoleId; ts: string }
  | { type: "COMPACT_EPOCH"; ts: string }
  | { type: "BIND_ANCHOR"; anchor: EpochAnchor; ts: string }
  | { type: "ASK_HUMAN"; holeId?: HoleId; from: string; text: string; options?: string[]; recommendation?: string; ts: string }
  | { type: "DISTILL_MEMBRANE"; sparkId: string; action: "absorb" | "challenge" | "shed"; distilledStatement?: string; kind?: CellKind; anchor?: SpatialAnchor; counterWorldId?: WorldId; note?: string; author: string; ts: string }
  | { type: "SET_PROJECT_STATUS"; status: "active" | "archived"; ts: string };

/* ----------------------------------------------------------------- Effects */

export type Effect =
  | { type: "SCHEDULE_RESONANCE"; reason: string }
  | { type: "RUN_PROBES"; holeId: HoleId; worldId: WorldId; probes: ProbeSpec[] }
  | { type: "STOP_IMPULSES"; impulseIds: ImpulseId[] }
  | { type: "PROJECT_WORLD_TO_DISK"; worldId: WorldId }
  | { type: "NOTIFY_HUMAN"; title: string; body: string; holeId?: HoleId };

export interface DecideResult {
  events: DomainEvent[];
  effects: Effect[];
}
