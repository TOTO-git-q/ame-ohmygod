/**
 * Phase 2 Verification Suite:
 *   1. Radial Disposable-Leaf KV-Cache Forking (1 pristine Anchor + 5 disposable leaf forks)
 *      proving S0+S1 never re-sent on forked leaves, zero linear history growth, 90%+ cache hit
 *   2. Streamable HTTP MCP Gateway: token-scoped lattice_mutate + auto-revocation (401)
 *   3. Crash-Kill-Reattach (Property P7): detached shim survives watcher drop & completes with 0 lost events
 */

import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { createEmptyState, decide, evolve } from "../core/reducer.ts";
import type { Command, KernelState, SpeciesProfile } from "../core/types.ts";
import { compileAperture } from "../lattice/aperture.ts";
import { projectManifold } from "../lattice/projector.ts";
import { ensureEpochAnchor, launchLeafImpulse } from "../runtime/anchors.ts";
import type { HarnessConfig } from "../runtime/drivers.ts";
import { McpGateway } from "../runtime/mcp.ts";
import { attachRun, launchDetachedRun } from "../runtime/shim.ts";

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const FAKE_CLI = path.join(REPO_ROOT, "omega", "tests", "fake_cli.ts");

function makeTempDir(prefix: string): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

function apply(state: KernelState, cmd: Command): KernelState {
  const res = decide(state, cmd);
  let next = state;
  for (const ev of res.events) next = evolve(next, ev);
  return next;
}

function makeFakeHarness(logFile: string, format: "claude-stream" | "codex-jsonl" = "claude-stream"): HarnessConfig {
  const baseArgs = [FAKE_CLI];
  if (format === "codex-jsonl") {
    return {
      id: "fake-codex",
      vendor: "OpenAI",
      label: "Fake Codex",
      parser: "codex-jsonl",
      canFork: true,
      liveInput: false,
      supportsMcp: true,
      cacheTtlSec: 3600,
      handleMode: "stream",
      clearEnv: [],
      exe: [[process.execPath, ...baseArgs]],
      access: { read: [], write: [] },
      anchor: ["exec", "anchor"],
      new: ["exec", "new"],
      fork: ["exec", "fork", "{anchor}"],
    };
  }
  return {
    id: "fake-claude",
    vendor: "Anthropic",
    label: "Fake Claude",
    parser: "claude-stream",
    canFork: true,
    liveInput: false,
    supportsMcp: true,
    cacheTtlSec: 3600,
    handleMode: "uuid",
    clearEnv: [],
    exe: [[process.execPath, ...baseArgs]],
    access: { read: [], write: [] },
    anchor: ["--anchor", "--session-id", "{leaf}"],
    new: ["--new", "--session-id", "{leaf}"],
    fork: ["--resume", "{anchor}", "--fork-session", "--session-id", "{leaf}"],
  };
}

test("Radial Disposable-Leaf Forking mints 1 pristine Anchor and forks 5 clean leaves off the EXACT same Anchor", async () => {
  const dir = makeTempDir("ame-radial-");
  const logFile = path.join(dir, "invocations.ndjson");
  const prevLog = process.env.FAKE_CLI_LOG;
  process.env.FAKE_CLI_LOG = logFile;

  try {
    let state = apply(createEmptyState(), {
      type: "INIT_PROJECT",
      projectId: "proj-radial",
      title: "Radial KV Test",
      workspacePath: dir,
      workspaceKind: "plain",
      rootWorld: { id: "w0", treeHash: "t0", parents: [], cause: "init", changedPaths: ["a.ts"], createdAt: "2026-12-09T01:00:00Z" },
      skeletonText: "a.ts :: main\n" + "module_info ".repeat(300), // substantial S0 bedrock!
      ts: "2026-12-09T01:00:00Z",
    });

    const harness = makeFakeHarness(logFile, "claude-stream");
    const species: SpeciesProfile = {
      id: "claude-opus",
      vendor: "Anthropic",
      harness: "fake-claude",
      model: "opus",
      effort: "high",
      access: "write",
      label: "Opus",
      canFork: true,
      liveInput: false,
      supportsMcp: true,
      cacheTtlSec: 3600,
      aperture: { stripAuthorProse: false, includeOptical: true },
    };

    const runsRoot = path.join(dir, "runs");
    let firstAnchorHandle = "";

    // Fire 5 consecutive impulses across 5 different holes
    for (let i = 1; i <= 5; i++) {
      state = apply(state, {
        type: "HUMAN_SAY",
        text: `Fix component #${i}`,
        ts: `2026-12-09T01:00:0${i}Z`,
      });
      const hole = Object.values(state.holes).find((h) => h.title === `Fix component #${i}`)!;
      const manifold = projectManifold(state);

      const ensured = await ensureEpochAnchor({
        state,
        species,
        harness,
        s01: manifold.s01,
        s01Sha: manifold.s01Sha,
        cwd: dir,
        runsRootDir: runsRoot,
        repoRoot: REPO_ROOT,
        onBindAnchor: (anchor) => {
          state = apply(state, { type: "BIND_ANCHOR", anchor, ts: `2026-12-09T01:00:0${i}Z` });
        },
      });

      if (i === 1) {
        assert.equal(ensured.minted, true, "First impulse lazily mints pristine S0+S1 Epoch Anchor");
        assert.ok(ensured.anchor?.handle);
        firstAnchorHandle = ensured.anchor.handle;
      } else {
        assert.equal(ensured.minted, false, `Impulse #${i} MUST reuse warm Epoch Anchor (no re-minting!)`);
        assert.equal(ensured.anchor?.handle, firstAnchorHandle);
      }

      const ap = compileAperture(state, hole, species);
      const run = launchLeafImpulse({
        impulseId: `imp-${i}`,
        species,
        harness,
        anchor: ensured.anchor,
        fullPrompt: ap.fullPrompt,
        leafPrompt: ap.leafPrompt,
        imagePaths: ap.imagePaths,
        cwd: dir,
        runDir: path.join(runsRoot, `imp-${i}`),
        repoRoot: REPO_ROOT,
        timeoutSec: 30,
      });

      assert.equal(run.mode, "fork");
      const meta = await run.promise;
      assert.equal(meta.status, "done");
      assert.ok((meta.usage.cacheReadTokens ?? 0) > 10000, "Forked leaf hits hot anchor KV-Cache");

      // Commit a tiny atomic cell into S2 (simulating MCP lattice_mutate)
      state = apply(state, {
        type: "CRYSTALLIZE_CELL",
        cell: {
          id: `fact-${i}`,
          kind: "fact",
          stratum: 2,
          statement: `Component #${i} verified`,
          worldId: "w0",
          author: species.id,
          status: "live",
          createdAt: `2026-12-09T01:00:1${i}Z`,
        },
        ts: `2026-12-09T01:00:1${i}Z`,
      });
    }

    const logs = fs
      .readFileSync(logFile, "utf8")
      .trim()
      .split("\n")
      .map((l) => JSON.parse(l) as Record<string, unknown>);

    assert.equal(logs.length, 6, "1 pristine Anchor + 5 disposable leaf forks = 6 total CLI runs");
    assert.equal(logs[0].isAnchor, true);
    assert.equal(logs[0].hasS01, true, "Anchor receives S0+S1");
    assert.equal(logs[0].hasS3, false, "Anchor NEVER sees task aperture or chat");

    for (let i = 1; i <= 5; i++) {
      assert.equal(logs[i].isAnchor, false);
      assert.equal(logs[i].resumeHandle, firstAnchorHandle, `Leaf #${i} MUST fork directly off pristine Anchor, never chained!`);
      assert.equal(logs[i].hasS01, false, `Leaf #${i} does NOT re-send frozen S0+S1 bytes!`);
      assert.equal(logs[i].hasS2, true);
      assert.equal(logs[i].hasS3, true);
    }
  } finally {
    if (prevLog === undefined) delete process.env.FAKE_CLI_LOG;
    else process.env.FAKE_CLI_LOG = prevLog;
    fs.rmSync(dir, { recursive: true, force: true, maxRetries: 6, retryDelay: 80 });
  }
});

test("MCP Gateway executes leaf-scoped lattice_mutate & hole_open and immediately rejects after revocation", () => {
  let state = apply(createEmptyState(), {
    type: "INIT_PROJECT",
    projectId: "p-mcp",
    title: "MCP Test",
    workspacePath: "/tmp",
    workspaceKind: "plain",
    rootWorld: { id: "w0", treeHash: "t0", parents: [], cause: "init", changedPaths: [], createdAt: "2026-12-09T01:00:00Z" },
    skeletonText: "",
    ts: "2026-12-09T01:00:00Z",
  });

  const gw = new McpGateway({
    getState: (pid) => (pid === "p-mcp" ? state : null),
    dispatch: (pid, cmd) => {
      if (pid !== "p-mcp") return { ok: false, error: "missing" };
      state = apply(state, cmd);
      return { ok: true };
    },
  });

  const token = gw.issueToken({ projectId: "p-mcp", impulseId: "imp-mcp", holeId: "h1", speciesId: "codex-sol" });
  const initRes = gw.handleJsonRpc(token, { jsonrpc: "2.0", id: 1, method: "initialize" });
  assert.equal(initRes.status, 200);

  const listRes = gw.handleJsonRpc(token, { jsonrpc: "2.0", id: 2, method: "tools/list" });
  const tools = ((listRes.body.result as { tools: Array<{ name: string }> }).tools).map((t) => t.name);
  assert.ok(tools.includes("lattice_mutate"));
  assert.ok(tools.includes("hole_open"));

  const mutRes = gw.handleJsonRpc(token, {
    jsonrpc: "2.0",
    id: 3,
    method: "tools/call",
    params: {
      name: "lattice_mutate",
      arguments: { op: "crystallize", kind: "decision", statement: "Use 4px pixel grid", anchorPath: "ui/omega.css" },
    },
  });
  assert.equal(mutRes.status, 200);
  assert.equal(state.cellOrder.length, 1);
  assert.equal(state.cells[state.cellOrder[0]].statement, "Use 4px pixel grid");

  // Revoke leaf token immediately on exit -> subsequent call MUST return 401
  gw.revokeImpulse("imp-mcp");
  const denied = gw.handleJsonRpc(token, { jsonrpc: "2.0", id: 4, method: "tools/list" });
  assert.equal(denied.status, 401);
});

test("Crash-Only Detached Shim survives daemon watcher drop and re-attaches with 0 lost events", async () => {
  const dir = makeTempDir("ame-crash-");
  const runDir = path.join(dir, "run-1");
  try {
    launchDetachedRun({
      runId: "run-crash-1",
      runDir,
      argv: [process.execPath, FAKE_CLI, "--session-id", "crash-leaf"],
      cwd: dir,
      env: { ...process.env, FAKE_CLI_DELAY_MS: "450", FAKE_CLI_FORMAT: "claude-stream" } as Record<string, string>,
      stdinPayload: "hello after crash",
      parser: "claude-stream",
      liveInput: false,
      timeoutSec: 15,
    });

    // Simulate daemon #1 watching briefly then crashing (cancelWatch)
    const watcher1 = attachRun(runDir);
    await new Promise((r) => setTimeout(r, 120));
    watcher1.cancelWatch();

    // Simulate brand-new daemon #2 starting up and re-attaching solely from `runDir` on disk
    const seen: string[] = [];
    const watcher2 = attachRun(runDir, (ev) => seen.push(ev.ev));
    const finalMeta = await watcher2.promise;

    assert.equal(finalMeta.status, "done");
    assert.ok(seen.includes("init"), "re-attached daemon receives init event");
    assert.ok(seen.includes("result"), "re-attached daemon receives result event");
    assert.match(finalMeta.summary ?? "", /Done on/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true, maxRetries: 6, retryDelay: 80 });
  }
});
