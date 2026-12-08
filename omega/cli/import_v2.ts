/**
 * Legacy v2 (`harness.db`) -> AME-Ω (`omega.db`) Importer (`omega/cli/import_v2.ts`).
 *
 * Non-destructively migrates existing v2 projects/sessions and pinned consensus
 * items from a legacy `harness.db` into `omega.db` using Node 24 native `node:sqlite`.
 *
 * Usage:
 *   node omega/cli/import_v2.ts --from <path/to/harness.db> [--hub <omega_hub_dir>]
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";
import { OmegaDB } from "../core/db.ts";
import { createEmptyState, decide, evolve } from "../core/reducer.ts";
import { WorldStore } from "../reality/worldstore.ts";

export interface ImportSummary {
  importedProjects: number;
  importedCells: number;
  skipped: number;
}

export function importV2Database(legacyDbPath: string, hubDir: string): ImportSummary {
  if (!fs.existsSync(legacyDbPath)) {
    throw new Error(`Legacy DB not found: ${legacyDbPath}`);
  }
  fs.mkdirSync(hubDir, { recursive: true });
  const src = new DatabaseSync(legacyDbPath, { open: true, readOnly: true });
  const dst = new OmegaDB(path.join(hubDir, "omega.db"));

  let importedProjects = 0;
  let importedCells = 0;
  let skipped = 0;

  try {
    const tables = (src.prepare("SELECT name FROM sqlite_master WHERE type='table'").all() as Array<{ name: string }>).map((r) => r.name);
    if (!tables.includes("sessions")) {
      return { importedProjects: 0, importedCells: 0, skipped: 0 };
    }

    const existing = new Set(dst.listProjectIds());
    const sessions = src.prepare("SELECT * FROM sessions").all() as Array<Record<string, unknown>>;

    for (const s of sessions) {
      const sid = String(s.id ?? s.sid ?? "");
      if (!sid || existing.has(sid)) {
        skipped++;
        continue;
      }
      const title = String(s.title ?? s.name ?? sid);
      const rawDir = String(s.repo_dir ?? s.cwd ?? s.workspace ?? "");
      const wsDir = rawDir && fs.existsSync(rawDir)
        ? path.resolve(rawDir)
        : path.join(hubDir, "workspaces", sid);
      fs.mkdirSync(wsDir, { recursive: true });

      const ws = new WorldStore(hubDir, sid);
      const detected = WorldStore.detectWorkspaceKind(wsDir);
      const rootWorld = ws.capture(wsDir, { cause: "init", label: "从 v2 迁入" });
      const skeletonText = ws.extractSkeleton(rootWorld.id);
      const ts = new Date().toISOString();

      let st = createEmptyState();
      const applyCmd = (cmd: Parameters<typeof decide>[1]) => {
        const { events } = decide(st, cmd);
        const rows = dst.appendEvents(sid, st.epoch, events);
        for (const r of rows) st = evolve(st, r.event, r.seq);
      };

      applyCmd({
        type: "INIT_PROJECT",
        projectId: sid,
        title,
        workspacePath: wsDir,
        workspaceKind: detected.kind,
        mainBranch: detected.mainBranch ?? null,
        rootWorld,
        skeletonText,
        ts,
      });

      // Import pinned consensus / notes if present
      if (tables.includes("notes") || tables.includes("consensus")) {
        const tbl = tables.includes("consensus") ? "consensus" : "notes";
        try {
          const rows = src.prepare(`SELECT * FROM ${tbl} WHERE session_id = ?`).all(sid) as Array<Record<string, unknown>>;
          for (const row of rows) {
            const text = String(row.text ?? row.statement ?? row.content ?? "").trim();
            if (!text) continue;
            applyCmd({
              type: "CRYSTALLIZE_CELL",
              cell: {
                id: `v2-${importedCells + 1}`,
                kind: "axiom",
                stratum: 1,
                statement: text,
                worldId: rootWorld.id,
                author: "v2-import",
                status: "live",
                createdAt: ts,
              },
              ts,
            });
            importedCells++;
          }
        } catch { /* schema variation */ }
      }

      if (String(s.status ?? "") === "archived") {
        applyCmd({ type: "SET_PROJECT_STATUS", status: "archived", ts });
      }
      dst.saveSnapshot(st);
      importedProjects++;
    }
  } finally {
    src.close();
    dst.close();
  }

  return { importedProjects, importedCells, skipped };
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));
if (isMain) {
  let from = "";
  let hub = process.env.AME_HUB_DIR || path.join(os.homedir(), ".ameharness");
  for (let i = 2; i < process.argv.length; i++) {
    if (process.argv[i] === "--from" && process.argv[i + 1]) from = process.argv[++i];
    else if (process.argv[i] === "--hub" && process.argv[i + 1]) hub = process.argv[++i];
  }
  if (!from) {
    console.error("Usage: node omega/cli/import_v2.ts --from <path/to/harness.db> [--hub <dir>]");
    process.exit(1);
  }
  console.log(JSON.stringify(importV2Database(from, hub), null, 2));
}
