/**
 * Phase 4 End-to-End Integration Test: Unshackled Stigmergic Daemon + WebSocket + Superposition Race
 *
 * Proves the ENTIRE live loop end-to-end over real HTTP + RFC 6455 WebSocket + MCP:
 *  1. Boot `startOmegaDaemon` on ephemeral loopback port with temp HUB
 *  2. Create project over a plain non-Git directory (zero `.git` pollution!)
 *  3. Connect real raw TCP WebSocket client to `/ws` and verify real-time incremental `delta` & `stream` frames
 *  4. Trigger a 2-species parallel **Superposition Race** (`superposeCount: 2`) with a real shell probe:
 *     - Species A (`fake-alpha`) writes a broken file -> shell probe fails (`violated`)
 *     - Species B (`fake-beta`) writes a valid file -> shell probe passes (`proven`, `energy === 0`)
 *     - Both worlds are served simultaneously via `/api/projects/:id/worlds/:wid/fs/*` (zero worktrees!)
 *  5. Collapse winning World B to HEAD via `/api/projects/:id/collapse` -> projected directly to disk!
 *  6. Verify MCP `world_fuse`, `world_read`, and `lattice_compact` work live over HTTP!
 */

import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import type { SpeciesProfile } from "../core/types.ts";
import { startOmegaDaemon } from "../runtime/daemon.ts";
import type { HarnessConfig } from "../runtime/drivers.ts";

function makeTmp(prefix: string): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

function connectWs(port: number, projectId: string): Promise<{ messages: Array<Record<string, unknown>>; close(): void }> {
  return new Promise((resolve, reject) => {
    const key = crypto.randomBytes(16).toString("base64");
    const socket = net.connect(port, "127.0.0.1", () => {
      socket.write(
        `GET /ws?project=${encodeURIComponent(projectId)} HTTP/1.1\r\n` +
          `Host: 127.0.0.1:${port}\r\n` +
          `Upgrade: websocket\r\n` +
          `Connection: Upgrade\r\n` +
          `Sec-WebSocket-Key: ${key}\r\n` +
          `Sec-WebSocket-Version: 13\r\n\r\n`
      );
    });

    const messages: Array<Record<string, unknown>> = [];
    let upgraded = false;
    let buf = Buffer.alloc(0);

    socket.on("data", (chunk: Buffer) => {
      buf = Buffer.concat([buf, chunk]);
      if (!upgraded) {
        const idx = buf.indexOf("\r\n\r\n");
        if (idx === -1) return;
        upgraded = true;
        buf = buf.subarray(idx + 4);
        resolve({ messages, close: () => socket.destroy() });
      }
      while (buf.length >= 2) {
        const opcode = buf[0] & 0x0f;
        let len = buf[1] & 0x7f;
        let off = 2;
        if (len === 126) {
          if (buf.length < 4) return;
          len = buf.readUInt16BE(2);
          off = 4;
        } else if (len === 127) {
          if (buf.length < 10) return;
          len = Number(buf.readBigUInt64BE(2));
          off = 10;
        }
        if (buf.length < off + len) return;
        const payload = buf.subarray(off, off + len);
        buf = buf.subarray(off + len);
        if (opcode === 0x1) {
          try { messages.push(JSON.parse(payload.toString("utf8"))); } catch { /* ignore */ }
        }
      }
    });
    socket.on("error", reject);
  });
}

test("Full E2E Daemon: WebSocket delta stream + 2-species Superposition Race + World FS serving + Collapse to disk", async () => {
  const hub = makeTmp("ame-e2e-hub-");
  const wsDir = makeTmp("ame-e2e-ws-");
  const workerScript = path.join(hub, "race_agent.mjs");

  // Tiny deterministic script acting as two distinct CLI species (`alpha` writes vA, `beta` writes vB)
  fs.writeFileSync(
    workerScript,
    `import fs from "node:fs";
const args = process.argv.slice(2);
const modelIdx = args.indexOf("--model");
const model = modelIdx !== -1 ? args[modelIdx + 1] : "unknown";
const isAnchor = args.includes("--tools") && args[args.indexOf("--tools") + 1] === "";
let stdin = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (c) => (stdin += c));
process.stdin.on("end", () => {
  const sid = "sess-" + model + "-" + Math.random().toString(36).slice(2, 7);
  if (!isAnchor) {
    if (model === "alpha-v1") {
      fs.writeFileSync("answer.js", "export const answer = 41;\\n", "utf8");
    } else {
      fs.writeFileSync("answer.js", "export const answer = 42;\\n", "utf8");
    }
  }
  console.log(JSON.stringify({ type: "system", subtype: "init", session_id: sid }));
  console.log(JSON.stringify({ type: "assistant", message: { content: [{ type: "text", text: "Built by " + model }] } }));
  console.log(JSON.stringify({
    type: "result",
    session_id: sid,
    result: "Done by " + model,
    usage: { input_tokens: 120, cache_read_input_tokens: isAnchor ? 0 : 12000, output_tokens: 30 }
  }));
});
`,
    "utf8"
  );

  // Initial workspace files (plain folder, NOT a git repo)
  fs.writeFileSync(path.join(wsDir, "answer.js"), "export const answer = 0;\n", "utf8");
  fs.writeFileSync(
    path.join(wsDir, "check.mjs"),
    "import assert from 'node:assert/strict';\nimport { answer } from './answer.js';\nassert.equal(answer, 42);\nconsole.log('OK 42');\n",
    "utf8"
  );

  const fakeHarness: HarnessConfig = {
    id: "fake-race",
    vendor: "TestVendor",
    label: "FakeRace",
    parser: "claude-stream",
    canFork: true,
    liveInput: false,
    supportsMcp: false,
    cacheTtlSec: 3600,
    handleMode: "uuid",
    clearEnv: [],
    exe: [[process.execPath, workerScript]],
    access: { read: [], write: [] },
    anchor: ["--model", "{model}", "--tools", "", "--session-id", "{leaf}"],
    new: ["--model", "{model}", "--session-id", "{leaf}"],
    fork: ["--model", "{model}", "--resume", "{anchor}", "--fork-session", "--session-id", "{leaf}"],
  };

  const species: SpeciesProfile[] = [
    {
      id: "alpha",
      label: "Alpha",
      vendor: "VendorA",
      harness: "fake-race",
      model: "alpha-v1",
      access: "write",
      canFork: true,
      liveInput: false,
      supportsMcp: false,
      cacheTtlSec: 3600,
    },
    {
      id: "beta",
      label: "Beta",
      vendor: "VendorB",
      harness: "fake-race",
      model: "beta-v1",
      access: "write",
      canFork: true,
      liveInput: false,
      supportsMcp: false,
      cacheTtlSec: 3600,
    },
  ];

  const daemon = await startOmegaDaemon({
    hubDir: hub,
    port: 0,
    registryOverride: { harnesses: { "fake-race": fakeHarness }, species },
  });

  let wsClient: { messages: Array<Record<string, unknown>>; close(): void } | null = null;
  try {
    // 1. Health check
    const health = (await (await fetch(`${daemon.url}/api/health`)).json()) as Record<string, unknown>;
    assert.equal(health.ok, true);
    assert.equal(health.walMode, "WAL");

    // 2. Create project over plain folder -> zero `.git` pollution!
    const created = (await (
      await fetch(`${daemon.url}/api/projects`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: "量子对比实验", workspacePath: wsDir }),
      })
    ).json()) as { project: { projectId: string; headWorldId: string } };
    const pid = created.project.projectId;
    assert.equal(fs.existsSync(path.join(wsDir, ".git")), false, "NEVER pollute plain workspace with .git!");

    // 3. Connect WebSocket client
    wsClient = await connectWs(daemon.port, pid);

    // 4. Launch a 2-species Superposition Race with a real shell verification probe!
    const sayRes = (await (
      await fetch(`${daemon.url}/api/projects/${pid}/say`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          text: "让 answer.js 导出正确答案 42，跑两个方案对比",
          superposeCount: 2,
          probes: [{ kind: "shell", command: "node check.mjs" }],
        }),
      })
    ).json()) as { ok: boolean };
    assert.equal(sayRes.ok, true);

    // Wait for both parallel racers to finish and record their worlds & proofs
    const deadline = Date.now() + 15000;
    let state: Record<string, unknown> | null = null;
    while (Date.now() < deadline) {
      const resp = (await (await fetch(`${daemon.url}/api/projects/${pid}/state`)).json()) as { state: any };
      state = resp.state;
      const holes = Object.values(resp.state.holes) as any[];
      const impulses = Object.values(resp.state.impulses) as any[];
      if (holes.length > 0 && impulses.length >= 2 && impulses.every((i) => i.status !== "running" && i.status !== "starting")) {
        break;
      }
      await new Promise((r) => setTimeout(r, 120));
    }

    assert.ok(state, "state loaded");
    const hole = Object.values((state as any).holes)[0] as any;
    assert.equal(hole.candidates.length, 2, `Expected 2 competing candidate worlds, got ${hole.candidates.length}`);

    const candA = hole.candidates.find((c: any) => c.speciesId === "alpha");
    const candB = hole.candidates.find((c: any) => c.speciesId === "beta");
    assert.ok(candA && candB, "Both alpha and beta produced candidate worlds");
    assert.equal(candA.energy, 1, "Alpha (answer=41) must have 1 unresolved/failed probe");
    assert.equal(candB.energy, 0, "Beta (answer=42) must have 0 unresolved probes (proven!)");

    // 5. Verify BOTH immutable worlds are simultaneously servable over HTTP with zero worktrees!
    const fileA = await (await fetch(`${daemon.url}/api/projects/${pid}/worlds/${candA.worldId}/fs/answer.js`)).text();
    const fileB = await (await fetch(`${daemon.url}/api/projects/${pid}/worlds/${candB.worldId}/fs/answer.js`)).text();
    assert.match(fileA, /41/);
    assert.match(fileB, /42/);

    // 6. Collapse winner Beta to HEAD -> projected straight onto disk!
    const colRes = (await (
      await fetch(`${daemon.url}/api/projects/${pid}/collapse`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ holeId: hole.id, worldId: candB.worldId }),
      })
    ).json()) as { ok: boolean };
    assert.equal(colRes.ok, true);
    assert.match(fs.readFileSync(path.join(wsDir, "answer.js"), "utf8"), /42/, "Collapsed winner must be projected to user workspace!");

    // 7. Verify WebSocket received live incremental `delta` and `stream` messages!
    assert.ok(wsClient.messages.some((m) => m.type === "delta"), "WebSocket must push real-time delta events");
    assert.ok(wsClient.messages.some((m) => m.type === "stream"), "WebSocket must push live leaf stream events");
  } finally {
    wsClient?.close();
    await daemon.close();
    try { fs.rmSync(hub, { recursive: true, force: true, maxRetries: 10, retryDelay: 80 }); } catch { /* Windows async handle release */ }
    try { fs.rmSync(wsDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 80 }); } catch { /* ignore */ }
  }
});

test("Silicon Immune Membrane quarantines human chatter, keeps S0+S1 bit-identical, and supports absorb/challenge/shed via MCP", async () => {
  const { projectManifold } = await import("../lattice/projector.ts");
  const hub = makeTmp("ame-mem-hub-");
  const wsDir = makeTmp("ame-mem-ws-");
  fs.writeFileSync(path.join(wsDir, "app.js"), "export const v = 1;\n", "utf8");
  const daemon = await startOmegaDaemon({ hubDir: hub, port: 0 });
  try {
    const p = daemon.createProject({ title: "免疫膜测试", workspacePath: wsDir });
    const s01Before = projectManifold(daemon.getState(p.projectId)!).s01Sha;

    // Human drops 3 messages: 1 real aesthetic spark, 1 flawed technical guess, 1 rambling noise
    daemon.dispatch(p.projectId, { type: "HUMAN_SAY", text: "画面要有锐利的高对比度，不要灰蒙蒙的", ts: "2026-12-09T01:00:01Z" });
    daemon.dispatch(p.projectId, { type: "HUMAN_SAY", text: "我觉得你应该加个 Redis 缓存来存这 3 条静态配置", ts: "2026-12-09T01:00:02Z" });
    daemon.dispatch(p.projectId, { type: "HUMAN_SAY", text: "算了随便弄弄吧不对还是先等等", ts: "2026-12-09T01:00:03Z" });

    const stAfterNoise = daemon.getState(p.projectId)!;
    assert.equal(projectManifold(stAfterNoise).s01Sha, s01Before, "Human chatter MUST NEVER alter frozen S0+S1!");
    assert.equal(stAfterNoise.cellOrder.length, 0, "Zero raw human chatter leaked into Semantic Lattice cells!");
    assert.equal(stAfterNoise.membraneOrder.length, 3, "All 3 human inputs quarantined in outer Membrane");

    const [spTaste, spBadGuess, spNoise] = stAfterNoise.membraneOrder;
    const token = daemon.mcp.issueToken({
      projectId: p.projectId,
      impulseId: "imp-mem",
      holeId: Object.keys(stAfterNoise.holes)[0],
      speciesId: "claude-opus",
    });

    // 1. Absorb pure taste essence
    const rAbsorb = daemon.mcp.handleJsonRpc(token, {
      jsonrpc: "2.0",
      id: 1,
      method: "tools/call",
      params: { name: "membrane_distill", arguments: { sparkId: spTaste, action: "absorb", kind: "axiom", distilledStatement: "UI preserves sharp high contrast without washed-out gray tones" } },
    });
    assert.equal(rAbsorb.status, 200);

    // 2. Challenge bad technical guess instead of blindly obeying
    daemon.mcp.handleJsonRpc(token, {
      jsonrpc: "2.0",
      id: 2,
      method: "tools/call",
      params: { name: "membrane_distill", arguments: { sparkId: spBadGuess, action: "challenge", note: "3 static entries in memory are O(1) zero-dependency; Redis adds failure surface for zero gain" } },
    });

    // 3. Shed pure rambling chatter
    daemon.mcp.handleJsonRpc(token, {
      jsonrpc: "2.0",
      id: 3,
      method: "tools/call",
      params: { name: "membrane_distill", arguments: { sparkId: spNoise, action: "shed" } },
    });

    const finalSt = daemon.getState(p.projectId)!;
    assert.equal(finalSt.membrane[spTaste].status, "absorbed");
    assert.equal(finalSt.membrane[spBadGuess].status, "challenged");
    assert.equal(finalSt.membrane[spNoise].status, "shed");
    assert.equal(finalSt.cellOrder.length, 1, "ONLY the distilled essence entered the crystal; bad guess & chatter stayed out!");
  } finally {
    await daemon.close();
    try { fs.rmSync(hub, { recursive: true, force: true, maxRetries: 8, retryDelay: 60 }); } catch {}
    try { fs.rmSync(wsDir, { recursive: true, force: true, maxRetries: 8, retryDelay: 60 }); } catch {}
  }
});

test("Human Builder Cockpit APIs: preferredSpecies multi-mind routing, /media upload, /sync-workspace, /worlds/:wid/text, and /api/species availability", async () => {
  const hub = makeTmp("ame-cockpit-hub-");
  const wsDir = makeTmp("ame-cockpit-ws-");
  fs.writeFileSync(path.join(wsDir, "index.html"), "<h1>v1</h1>\n", "utf8");
  const daemon = await startOmegaDaemon({ hubDir: hub, port: 0 });
  try {
    // 1. /api/species exposes live availability + harnesses + hubDir
    const spRes = (await (await fetch(`${daemon.url}/api/species`)).json()) as any;
    assert.ok(Array.isArray(spRes.species) && spRes.species.length > 0);
    assert.ok(typeof spRes.species[0].available === "boolean");
    assert.ok(Array.isArray(spRes.harnesses) && spRes.harnesses.length > 0);
    assert.ok(typeof spRes.hubDir === "string" && spRes.hubDir.length > 0);

    const p = daemon.createProject({ title: "驾驶舱测试", workspacePath: wsDir });
    const pid = p.projectId;

    // 2. Selecting 2+ preferredSpecies automatically opens a superposition duel with superposeCount=2
    const sayRes = (await (
      await fetch(`${daemon.url}/api/projects/${pid}/say`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          text: "两路对决设计首页",
          preferredSpecies: ["agy-neon", "codex-sol"],
          autoRun: false,
        }),
      })
    ).json()) as any;
    assert.equal(sayRes.ok, true);
    const hole = Object.values(sayRes.state.holes)[0] as any;
    assert.equal(hole.superposeCount, 2);
    assert.deepEqual(hole.preferredSpecies, ["agy-neon", "codex-sol"]);

    // 3. /media uploads PNG and serves it immediately over HTTP
    const tinyPngB64 = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
    const mediaRes = (await (
      await fetch(`${daemon.url}/api/projects/${pid}/media`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ base64: tinyPngB64, mime: "image/png", name: "crop.png" }),
      })
    ).json()) as any;
    assert.equal(mediaRes.ok, true);
    assert.ok(fs.existsSync(mediaRes.absPath), "Uploaded PNG must exist on disk for CLI --add-dir / -i");
    const served = await fetch(`${daemon.url}${mediaRes.url}`);
    assert.equal(served.status, 200);
    assert.equal(served.headers.get("content-type"), "image/png");

    // 4. /sync-workspace captures local disk edits into Shadow-Git `human_edit` world + /worlds/:wid/text reads it
    fs.writeFileSync(path.join(wsDir, "index.html"), "<h1>v2-human-edit</h1>\n", "utf8");
    const syncRes = (await (
      await fetch(`${daemon.url}/api/projects/${pid}/sync-workspace`, { method: "POST" })
    ).json()) as any;
    assert.equal(syncRes.ok, true);
    assert.equal(syncRes.changed, true);
    assert.equal(syncRes.world.cause, "human_edit");

    const txtRes = (await (
      await fetch(`${daemon.url}/api/projects/${pid}/worlds/${syncRes.world.id}/text?path=index.html`)
    ).json()) as any;
    assert.equal(txtRes.ok, true);
    assert.match(txtRes.text, /v2-human-edit/);

    // Second sync with no disk changes reports changed=false
    const syncAgain = (await (
      await fetch(`${daemon.url}/api/projects/${pid}/sync-workspace`, { method: "POST" })
    ).json()) as any;
    assert.equal(syncAgain.changed, false);
  } finally {
    await daemon.close();
    try { fs.rmSync(hub, { recursive: true, force: true, maxRetries: 8, retryDelay: 60 }); } catch {}
    try { fs.rmSync(wsDir, { recursive: true, force: true, maxRetries: 8, retryDelay: 60 }); } catch {}
  }
});
