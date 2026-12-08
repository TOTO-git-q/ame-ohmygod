/**
 * Phase 3 Verification: Unified Sensory Cortex & Proof Engine
 *
 * Tests:
 *  1. Dynamic Stage Lens discovery & extension/multi-dot matching
 *  2. Shell oracle (pass, fail, timeout)
 *  3. Counterfactual oracle (catches test_weakening & literal_leak on real WorldStore diffs)
 *  4. Real Electron 33 Optical Cortex on `samples/` (web + diff heatmap, docx, xlsx, pptx, 3D scene)
 *     + CAS memoization (<5ms instant hit on identical world treeHash!)
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { OmegaDB } from "../core/db.ts";
import { discoverLenses, matchLens } from "../cortex/lenses.ts";
import { findElectronBinary, OpticalCortex } from "../cortex/optical.ts";
import { runProofWithCas } from "../cortex/runner.ts";
import { WorldStore } from "../reality/worldstore.ts";

const REPO_ROOT = path.resolve(import.meta.dirname, "..", "..");

function makeTmp(prefix: string): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

test("Stage Lens registry discovers all 8 lenses dynamically and matches extensions accurately", () => {
  const lenses = discoverLenses(REPO_ROOT);
  assert.ok(lenses.length >= 8, `expected >= 8 lenses, got ${lenses.length}`);
  assert.equal(matchLens(lenses, "index.html")?.id, "desktop-web");
  assert.equal(matchLens(lenses, "manuscript.docx")?.id, "docx-page");
  assert.equal(matchLens(lenses, "subgroup.xlsx")?.id, "xlsx-grid");
  assert.equal(matchLens(lenses, "deck.pptx")?.id, "pptx-deck");
  assert.equal(matchLens(lenses, "room_v1.scene.js")?.id, "three-stage");
  assert.equal(matchLens(lenses, "forest.png")?.id, "media-diff");
  assert.equal(matchLens(lenses, "clip.mp4")?.id, "video");
  assert.equal(matchLens(lenses, "archive.unknownext")?.id, "fallback");
});

test("Shell & Counterfactual oracles catch failures, test weakening, and literal leaks with CAS memoization", async () => {
  const hub = makeTmp("ame-c3-hub-");
  const wsDir = makeTmp("ame-c3-ws-");
  const db = new OmegaDB(path.join(hub, "omega.db"));
  const ws = new WorldStore(hub, "p-c3");
  const optical = new OpticalCortex(REPO_ROOT);

  try {
    fs.writeFileSync(path.join(wsDir, "calc.js"), "export function add(a, b) { return a + b; }\n", "utf8");
    fs.writeFileSync(
      path.join(wsDir, "calc.test.js"),
      "import assert from 'node:assert/strict';\nimport { add } from './calc.js';\nassert.equal(add(2, 3), 5);\nassert.equal(add(10, -2), 8);\n",
      "utf8"
    );
    const w0 = ws.capture(wsDir, { cause: "init" });

    // 1. Shell probe PASS + CAS hit
    const probeOk = { kind: "shell" as const, command: "node calc.test.js" };
    const r1 = await runProofWithCas(
      { db, worldStore: ws, optical, world: w0, mediaDir: path.join(hub, "media") },
      probeOk
    );
    assert.equal(r1.cached, false);
    assert.equal(r1.proof.verdict, "proven");
    assert.equal(r1.proof.energy, 0);

    const t0 = Date.now();
    const r2 = await runProofWithCas(
      { db, worldStore: ws, optical, world: w0, mediaDir: path.join(hub, "media") },
      probeOk
    );
    assert.equal(r2.cached, true, "Identical world+probe MUST hit CAS!");
    assert.ok(Date.now() - t0 < 25, "CAS hit must be near-instant");

    // 2. Weakened test world (drops an assertion & inserts test.skip)
    fs.writeFileSync(
      path.join(wsDir, "calc.test.js"),
      "// test.skip('broken')\nimport { add } from './calc.js';\nconsole.log(add(2, 3));\n",
      "utf8"
    );
    const wWeak = ws.capture(wsDir, { parentId: w0.id, cause: "impulse" });
    const weakRes = await runProofWithCas(
      { db, worldStore: ws, optical, world: wWeak, parentWorld: w0, mediaDir: path.join(hub, "media") },
      { kind: "counterfactual", mode: "test_weakening" }
    );
    assert.equal(weakRes.proof.verdict, "violated", "Counterfactual oracle MUST catch test weakening!");
    assert.ok(weakRes.proof.energy >= 1);

    // 3. Literal leak world (hardcodes secret canary into production calc.js)
    fs.writeFileSync(path.join(wsDir, "calc.js"), "export function add() { return 'CANARY_99182'; }\n", "utf8");
    const wLeak = ws.capture(wsDir, { parentId: w0.id, cause: "impulse" });
    const leakRes = await runProofWithCas(
      { db, worldStore: ws, optical, world: wLeak, parentWorld: w0, mediaDir: path.join(hub, "media") },
      { kind: "counterfactual", mode: "literal_leak", target: "CANARY_99182" }
    );
    assert.equal(leakRes.proof.verdict, "violated", "Counterfactual oracle MUST catch literal leak!");
  } finally {
    optical.close();
    db.close();
    fs.rmSync(hub, { recursive: true, force: true, maxRetries: 5, retryDelay: 60 });
    fs.rmSync(wsDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 60 });
  }
});

test("Real Electron 33 Optical Cortex renders multi-modal samples + pixel-diff heatmap + CAS hit", async (t) => {
  const electron = findElectronBinary(REPO_ROOT);
  if (!electron) {
    t.skip("Electron binary not installed");
    return;
  }

  const hub = makeTmp("ame-opt-hub-");
  const db = new OmegaDB(path.join(hub, "omega.db"));
  const ws = new WorldStore(hub, "p-opt");
  const optical = new OpticalCortex(REPO_ROOT);
  const mediaDir = path.join(hub, "media");

  try {
    // Capture samples/web/v1 as w1, samples/web/v2 as w2
    const w1 = ws.capture(path.join(REPO_ROOT, "samples", "web", "v1"), { cause: "init" });
    const w2 = ws.capture(path.join(REPO_ROOT, "samples", "web", "v2"), { parentId: w1.id, cause: "impulse" });

    // Render v1 via desktop-web lens
    const p1 = await runProofWithCas(
      { db, worldStore: ws, optical, world: w1, mediaDir },
      { kind: "optical", path: "index.html", checks: ["zero_console_errors", "non_blank", "no_overflow"] }
    );
    assert.equal(p1.cached, false);
    assert.equal(p1.proof.verdict, "proven", p1.proof.evidence.summary);
    assert.ok(p1.proof.evidence.screenshotRef && fs.existsSync(p1.proof.evidence.screenshotRef), "v1 PNG must exist");

    // Render v2 with prevPngPath -> generates red-glow pixel-diff heatmap!
    const p2 = await runProofWithCas(
      {
        db,
        worldStore: ws,
        optical,
        world: w2,
        parentWorld: w1,
        prevPngPath: p1.proof.evidence.screenshotRef,
        mediaDir,
      },
      { kind: "optical", path: "index.html", checks: ["zero_console_errors", "non_blank", "no_overflow", "visual_diff"] }
    );
    assert.equal(p2.proof.verdict, "proven", p2.proof.evidence.summary);
    assert.ok(p2.proof.evidence.screenshotRef && fs.existsSync(p2.proof.evidence.screenshotRef), "v2 PNG must exist");
    assert.ok(p2.proof.evidence.diffHeatmapRef && fs.existsSync(p2.proof.evidence.diffHeatmapRef), "diff heatmap PNG must exist");
    assert.ok(Number(p2.proof.evidence.metrics?.pixelDiffRatio ?? 0) > 0, "v1 vs v2 must have non-zero pixel diff!");

    // Second call on w2 MUST hit CAS in <10ms!
    const casStart = Date.now();
    const p2Cached = await runProofWithCas(
      { db, worldStore: ws, optical, world: w2, mediaDir },
      { kind: "optical", path: "index.html", checks: ["zero_console_errors", "non_blank", "no_overflow", "visual_diff"] }
    );
    assert.equal(p2Cached.cached, true);
    assert.ok(Date.now() - casStart < 20);

    // Multi-modal samples: DOCX, XLSX, PPTX, 3D scene!
    const wSamples = ws.capture(path.join(REPO_ROOT, "samples"), { cause: "init" });
    for (const rel of [
      "docx/manuscript_v1.docx",
      "xlsx/subgroup_v1.xlsx",
      "pptx/deck_v1.pptx",
      "three/room_v1.scene.js",
    ]) {
      const res = await runProofWithCas(
        { db, worldStore: ws, optical, world: wSamples, mediaDir },
        { kind: "optical", path: rel, checks: ["zero_console_errors", "non_blank"] }
      );
      assert.equal(res.proof.verdict, "proven", `${rel} optical probe failed: ${res.proof.evidence.summary}`);
      assert.ok(res.proof.evidence.screenshotRef && fs.existsSync(res.proof.evidence.screenshotRef));
      assert.ok(Number(res.proof.evidence.metrics?.nonBlankRatio ?? 0) > 0.01, `${rel} render must be visually non-blank`);
    }
  } finally {
    optical.close();
    db.close();
    fs.rmSync(hub, { recursive: true, force: true, maxRetries: 5, retryDelay: 80 });
  }
});
