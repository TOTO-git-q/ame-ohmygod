/**
 * Single-writer SQLite 3.51.3 WAL Event Store (4 tables total).
 *
 * Replaces 24 v1/v2 tables, 10 migrations, DELETE-mode reader/writer deadlocks,
 * and 5 external `.lock` files with one atomic append-only event log.
 */

import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import path from "node:path";
import type { DomainEvent, KernelState, Proof, ProofKey, TelemetryRecord } from "./types.ts";

const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS delta_log (
  seq        INTEGER PRIMARY KEY AUTOINCREMENT,
  project_id TEXT    NOT NULL,
  epoch      INTEGER NOT NULL DEFAULT 1,
  ts         TEXT    NOT NULL,
  kind       TEXT    NOT NULL,
  payload    TEXT    NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_delta_project_seq ON delta_log(project_id, seq);

CREATE TABLE IF NOT EXISTS snapshots (
  project_id TEXT    PRIMARY KEY,
  seq        INTEGER NOT NULL,
  state      TEXT    NOT NULL,
  updated_at TEXT    NOT NULL
);

CREATE TABLE IF NOT EXISTS proofs_cas (
  key        TEXT    PRIMARY KEY,
  tree_hash  TEXT    NOT NULL,
  probe_hash TEXT    NOT NULL,
  verdict    TEXT    NOT NULL,
  energy     REAL    NOT NULL,
  probe_json TEXT    NOT NULL,
  evidence   TEXT    NOT NULL,
  created_at TEXT    NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_proofs_tree ON proofs_cas(tree_hash);

CREATE TABLE IF NOT EXISTS telemetry (
  id                 INTEGER PRIMARY KEY AUTOINCREMENT,
  project_id         TEXT    NOT NULL,
  impulse_id         TEXT    NOT NULL,
  species_id         TEXT    NOT NULL,
  vendor             TEXT    NOT NULL,
  model              TEXT    NOT NULL,
  effort             TEXT,
  hole_kind          TEXT    NOT NULL,
  closed_on_first    INTEGER NOT NULL,
  energy_before      REAL    NOT NULL,
  energy_after       REAL    NOT NULL,
  cache_hit_ratio    REAL,
  prefix_tokens      INTEGER NOT NULL,
  output_tokens      INTEGER NOT NULL,
  cost_usd           REAL    NOT NULL,
  duration_ms        INTEGER NOT NULL,
  ts                 TEXT    NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_telemetry_species ON telemetry(species_id, hole_kind, id);
`;

export interface StoredEventRow {
  seq: number;
  projectId: string;
  epoch: number;
  ts: string;
  event: DomainEvent;
}

export interface SpeciesEmpiricalStats {
  speciesId: string;
  holeKind: string;
  runs: number;
  firstTryRate: number;
  avgCacheHitRatio: number | null;
  avgCostUsd: number;
  avgDurationMs: number;
}

export class OmegaDB {
  readonly dbPath: string;
  readonly db: DatabaseSync;

  constructor(hubDir: string) {
    fs.mkdirSync(hubDir, { recursive: true });
    this.dbPath = path.join(hubDir, "omega.db");
    this.db = new DatabaseSync(this.dbPath);
    this.db.exec("PRAGMA journal_mode = WAL;");
    this.db.exec("PRAGMA synchronous = NORMAL;");
    this.db.exec("PRAGMA foreign_keys = ON;");
    this.db.exec("PRAGMA busy_timeout = 10000;");
    this.db.exec(SCHEMA_SQL);
  }

  journalMode(): string {
    const row = this.db.prepare("PRAGMA journal_mode;").get() as { journal_mode: string };
    return String(row?.journal_mode ?? "").toUpperCase();
  }

  sqliteVersion(): string {
    const row = this.db.prepare("SELECT sqlite_version() AS v").get() as { v: string };
    return row.v;
  }

  appendEvents(projectId: string, epoch: number, events: DomainEvent[]): StoredEventRow[] {
    if (events.length === 0) return [];
    const insert = this.db.prepare(
      "INSERT INTO delta_log (project_id, epoch, ts, kind, payload) VALUES (?, ?, ?, ?, ?)"
    );
    const out: StoredEventRow[] = [];
    this.db.exec("BEGIN IMMEDIATE");
    try {
      for (const ev of events) {
        const res = insert.run(projectId, epoch, ev.ts, ev.kind, JSON.stringify(ev));
        out.push({
          seq: Number(res.lastInsertRowid),
          projectId,
          epoch,
          ts: ev.ts,
          event: ev,
        });
      }
      this.db.exec("COMMIT");
    } catch (err) {
      this.db.exec("ROLLBACK");
      throw err;
    }
    return out;
  }

  readEvents(projectId: string, afterSeq = 0): StoredEventRow[] {
    const rows = this.db
      .prepare("SELECT seq, project_id, epoch, ts, payload FROM delta_log WHERE project_id = ? AND seq > ? ORDER BY seq ASC")
      .all(projectId, afterSeq) as Array<{
      seq: number;
      project_id: string;
      epoch: number;
      ts: string;
      payload: string;
    }>;
    return rows.map((r) => ({
      seq: Number(r.seq),
      projectId: r.project_id,
      epoch: Number(r.epoch),
      ts: r.ts,
      event: JSON.parse(r.payload) as DomainEvent,
    }));
  }

  listProjectIds(): string[] {
    const rows = this.db
      .prepare("SELECT DISTINCT project_id FROM delta_log ORDER BY project_id ASC")
      .all() as Array<{ project_id: string }>;
    return rows.map((r) => r.project_id);
  }

  saveSnapshot(state: KernelState): void {
    this.db
      .prepare(
        `INSERT INTO snapshots (project_id, seq, state, updated_at)
         VALUES (?, ?, ?, ?)
         ON CONFLICT(project_id) DO UPDATE SET seq=excluded.seq, state=excluded.state, updated_at=excluded.updated_at`
      )
      .run(state.projectId, state.seq, JSON.stringify(state), state.updatedAt);
  }

  loadSnapshot(projectId: string): { seq: number; state: KernelState } | null {
    const row = this.db
      .prepare("SELECT seq, state FROM snapshots WHERE project_id = ?")
      .get(projectId) as { seq: number; state: string } | undefined;
    if (!row) return null;
    return { seq: Number(row.seq), state: JSON.parse(row.state) as KernelState };
  }

  deleteProject(projectId: string): void {
    this.db.exec("BEGIN IMMEDIATE");
    try {
      this.db.prepare("DELETE FROM delta_log WHERE project_id = ?").run(projectId);
      this.db.prepare("DELETE FROM snapshots WHERE project_id = ?").run(projectId);
      this.db.prepare("DELETE FROM telemetry WHERE project_id = ?").run(projectId);
      this.db.exec("COMMIT");
    } catch (err) {
      this.db.exec("ROLLBACK");
      throw err;
    }
  }

  getProof(key: ProofKey): Proof | null {
    const row = this.db
      .prepare("SELECT key, tree_hash, probe_hash, verdict, energy, probe_json, evidence, created_at FROM proofs_cas WHERE key = ?")
      .get(key) as
      | {
          key: string;
          tree_hash: string;
          probe_hash: string;
          verdict: Proof["verdict"];
          energy: number;
          probe_json: string;
          evidence: string;
          created_at: string;
        }
      | undefined;
    if (!row) return null;
    return {
      key: row.key,
      treeHash: row.tree_hash,
      probeHash: row.probe_hash,
      verdict: row.verdict,
      energy: Number(row.energy),
      probe: JSON.parse(row.probe_json),
      evidence: JSON.parse(row.evidence),
      computedAt: row.created_at,
    };
  }

  putProof(proof: Proof): void {
    // Undecided proofs are never memoized in CAS so subsequent runs retry cleanly (v2 property P4)
    if (proof.verdict === "undecided") return;
    this.db
      .prepare(
        `INSERT OR REPLACE INTO proofs_cas (key, tree_hash, probe_hash, verdict, energy, probe_json, evidence, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        proof.key,
        proof.treeHash,
        proof.probeHash,
        proof.verdict,
        proof.energy,
        JSON.stringify(proof.probe),
        JSON.stringify(proof.evidence),
        proof.computedAt
      );
  }

  recordTelemetry(rec: TelemetryRecord): void {
    this.db
      .prepare(
        `INSERT INTO telemetry
          (project_id, impulse_id, species_id, vendor, model, effort, hole_kind,
           closed_on_first, energy_before, energy_after, cache_hit_ratio,
           prefix_tokens, output_tokens, cost_usd, duration_ms, ts)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        rec.projectId,
        rec.impulseId,
        rec.speciesId,
        rec.vendor,
        rec.model,
        rec.effort ?? null,
        rec.holeKind,
        rec.closedOnFirstTry ? 1 : 0,
        rec.energyBefore,
        rec.energyAfter,
        rec.cacheHitRatio,
        rec.prefixTokens,
        rec.outputTokens,
        rec.costUsd,
        rec.durationMs,
        rec.ts
      );
  }

  getEmpiricalStats(projectId?: string): SpeciesEmpiricalStats[] {
    const where = projectId ? "WHERE project_id = ?" : "";
    const stmt = this.db.prepare(
      `SELECT species_id, hole_kind,
              COUNT(*) AS runs,
              AVG(closed_on_first) AS first_try_rate,
              AVG(cache_hit_ratio) AS avg_cache_hit,
              AVG(cost_usd) AS avg_cost,
              AVG(duration_ms) AS avg_ms
       FROM telemetry ${where}
       GROUP BY species_id, hole_kind`
    );
    const rows = (projectId ? stmt.all(projectId) : stmt.all()) as Array<{
      species_id: string;
      hole_kind: string;
      runs: number;
      first_try_rate: number;
      avg_cache_hit: number | null;
      avg_cost: number;
      avg_ms: number;
    }>;
    return rows.map((r) => ({
      speciesId: r.species_id,
      holeKind: r.hole_kind,
      runs: Number(r.runs),
      firstTryRate: Number(r.first_try_rate),
      avgCacheHitRatio: r.avg_cache_hit === null ? null : Number(r.avg_cache_hit),
      avgCostUsd: Number(r.avg_cost),
      avgDurationMs: Number(r.avg_ms),
    }));
  }

  close(): void {
    this.db.close();
  }
}
