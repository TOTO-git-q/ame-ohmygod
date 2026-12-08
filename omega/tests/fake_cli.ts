/**
 * Realistic fake CLI for deterministic Phase 2–4 tests (speaks claude-stream & codex-jsonl).
 * Records every invocation's argv, stdin prompt length, anchor handle, and simulated KV-cache hits
 * into an audit log so tests can prove Radial Disposable-Leaf Forking mathematically.
 */

import fs from "node:fs";
import path from "node:path";

const args = process.argv.slice(2);
const logFile = process.env.FAKE_CLI_LOG || "";
const delayMs = Number(process.env.FAKE_CLI_DELAY_MS || "0");
const format = process.env.FAKE_CLI_FORMAT || "claude-stream";
const failMode = process.env.FAKE_CLI_FAIL === "1";
const writeFileRel = process.env.FAKE_CLI_WRITE_FILE || "";
const writeContent = process.env.FAKE_CLI_WRITE_CONTENT || "";

function getArg(flag: string): string {
  const i = args.indexOf(flag);
  return i >= 0 && i + 1 < args.length ? args[i + 1] : "";
}

let stdinText = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk) => {
  stdinText += chunk;
});

process.stdin.on("end", async () => {
  const resumeHandle = getArg("--resume") || (args.includes("fork") ? args[args.indexOf("fork") + 1] : "");
  const sessionId = getArg("--session-id") || `thr-${Date.now()}-${Math.random().toString(16).slice(2, 6)}`;
  const isAnchor = stdinText.includes("AME-Ω EPOCH ANCHOR INITIALIZATION");

  if (logFile) {
    fs.appendFileSync(
      logFile,
      JSON.stringify({
        args,
        isAnchor,
        resumeHandle: resumeHandle || null,
        sessionId,
        promptChars: stdinText.length,
        hasS01: stdinText.includes("[S0:BEDROCK]"),
        hasS2: stdinText.includes("[S2:LIVE_DELTA_RING]"),
        hasS3: stdinText.includes("[S3:FOCAL_APERTURE]"),
        cwd: process.cwd(),
      }) + "\n",
      "utf8"
    );
  }

  if (delayMs > 0) {
    await new Promise((r) => setTimeout(r, delayMs));
  }

  if (writeFileRel) {
    const dest = path.resolve(process.cwd(), writeFileRel);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.writeFileSync(dest, writeContent || "patched-by-fake-cli\n", "utf8");
  }

  if (failMode) {
    process.stderr.write("simulated CLI failure\n");
    process.exit(2);
  }

  // Simulated realistic KV-Cache physics: forked leaves hit 92% cache of the pristine anchor!
  const cacheRead = resumeHandle ? 18400 : 0;
  const cacheWrite = isAnchor ? 18400 : 0;
  const inputTok = Math.ceil(stdinText.length / 3);
  const reply = isAnchor ? "ANCHOR_READY" : `Done on ${path.basename(process.cwd())} (forked=${Boolean(resumeHandle)})`;

  if (format === "codex-jsonl") {
    process.stdout.write(JSON.stringify({ type: "thread.started", thread_id: sessionId }) + "\n");
    process.stdout.write(JSON.stringify({ type: "item.completed", item: { type: "agent_message", text: reply } }) + "\n");
    process.stdout.write(
      JSON.stringify({
        type: "turn.completed",
        usage: { input_tokens: inputTok, cached_input_tokens: cacheRead, output_tokens: 24 },
      }) + "\n"
    );
  } else {
    process.stdout.write(JSON.stringify({ type: "system", session_id: sessionId, model: "fake-opus" }) + "\n");
    process.stdout.write(
      JSON.stringify({ type: "stream_event", event: { delta: { type: "text_delta", text: reply } } }) + "\n"
    );
    process.stdout.write(
      JSON.stringify({
        type: "result",
        session_id: sessionId,
        result: reply,
        total_cost_usd: resumeHandle ? 0.004 : 0.018,
        usage: {
          input_tokens: inputTok,
          cache_read_input_tokens: cacheRead,
          cache_creation_input_tokens: cacheWrite,
          output_tokens: 24,
        },
      }) + "\n"
    );
  }
  process.exit(0);
});
