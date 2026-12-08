/**
 * AME-Ω Command-Line Interface (`omega/cli/ame.ts`).
 *
 * Clean, scriptable JSON-capable CLI over the local AME-Ω daemon or direct hub:
 *   node omega/cli/ame.ts serve [--port 7420] [--hub <dir>]
 *   node omega/cli/ame.ts init <dir> [--title "名称"] [--url <daemon>]
 *   node omega/cli/ame.ts say <projectId> "<text>" [--race 2] [--url <daemon>]
 *   node omega/cli/ame.ts pin <projectId> "<rule>" [--path <file>]
 *   node omega/cli/ame.ts collapse <projectId> <worldId> [--hole <holeId>]
 *   node omega/cli/ame.ts status <projectId>
 */

import path from "node:path";
import { startOmegaDaemon } from "../runtime/daemon.ts";

function parseArgs(argv: string[]): { cmd: string; pos: string[]; flags: Record<string, string | boolean> } {
  const pos: string[] = [];
  const flags: Record<string, string | boolean> = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith("--")) {
      const eq = a.indexOf("=");
      if (eq !== -1) {
        flags[a.slice(2, eq)] = a.slice(eq + 1);
      } else if (argv[i + 1] && !argv[i + 1].startsWith("--")) {
        flags[a.slice(2)] = argv[++i];
      } else {
        flags[a.slice(2)] = true;
      }
    } else {
      pos.push(a);
    }
  }
  return { cmd: pos[0] || "help", pos: pos.slice(1), flags };
}

async function api(baseUrl: string, method: string, p: string, body?: unknown): Promise<unknown> {
  const resp = await fetch(`${baseUrl.replace(/\/$/, "")}${p}`, {
    method,
    headers: body ? { "Content-Type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await resp.text();
  try {
    return JSON.parse(text);
  } catch {
    return { status: resp.status, text };
  }
}

async function main(): Promise<void> {
  const { cmd, pos, flags } = parseArgs(process.argv.slice(2));
  const baseUrl = String(flags.url || process.env.AME_URL || "http://127.0.0.1:7420");

  if (cmd === "serve") {
    const port = Number(flags.port ?? 7420);
    const hubDir = typeof flags.hub === "string" ? flags.hub : undefined;
    const d = await startOmegaDaemon({ port, hubDir });
    console.log(JSON.stringify({ ok: true, url: d.url, port: d.port, hubDir: d.hubDir }));
    process.on("SIGINT", () => void d.close().finally(() => process.exit(0)));
    process.on("SIGTERM", () => void d.close().finally(() => process.exit(0)));
    return;
  }

  if (cmd === "init") {
    const dir = path.resolve(pos[0] || ".");
    const title = typeof flags.title === "string" ? flags.title : path.basename(dir);
    console.log(JSON.stringify(await api(baseUrl, "POST", "/api/projects", { workspacePath: dir, title }), null, 2));
    return;
  }

  if (cmd === "list") {
    console.log(JSON.stringify(await api(baseUrl, "GET", "/api/projects"), null, 2));
    return;
  }

  if (cmd === "status" && pos[0]) {
    console.log(JSON.stringify(await api(baseUrl, "GET", `/api/projects/${encodeURIComponent(pos[0])}/state`), null, 2));
    return;
  }

  if (cmd === "say" && pos[0] && pos[1]) {
    const race = flags.race ? Number(flags.race) : 1;
    console.log(
      JSON.stringify(
        await api(baseUrl, "POST", `/api/projects/${encodeURIComponent(pos[0])}/say`, {
          text: pos.slice(1).join(" "),
          superposeCount: race,
        }),
        null,
        2
      )
    );
    return;
  }

  if (cmd === "pin" && pos[0] && pos[1]) {
    const anchor = typeof flags.path === "string" ? { kind: "code", path: flags.path } : undefined;
    console.log(
      JSON.stringify(
        await api(baseUrl, "POST", `/api/projects/${encodeURIComponent(pos[0])}/pin`, {
          statement: pos.slice(1).join(" "),
          anchor,
        }),
        null,
        2
      )
    );
    return;
  }

  if (cmd === "collapse" && pos[0] && pos[1]) {
    console.log(
      JSON.stringify(
        await api(baseUrl, "POST", `/api/projects/${encodeURIComponent(pos[0])}/collapse`, {
          worldId: pos[1],
          holeId: typeof flags.hole === "string" ? flags.hole : undefined,
        }),
        null,
        2
      )
    );
    return;
  }

  if (cmd === "stop" && pos[0]) {
    console.log(JSON.stringify(await api(baseUrl, "POST", `/api/projects/${encodeURIComponent(pos[0])}/stop`, {}), null, 2));
    return;
  }

  console.log(
    [
      "AME-Ω CLI",
      "  serve [--port 7420] [--hub <dir>]",
      "  init <dir> [--title <name>]",
      "  list",
      "  status <projectId>",
      "  say <projectId> <text> [--race 2]",
      "  pin <projectId> <statement> [--path <file>]",
      "  collapse <projectId> <worldId> [--hole <holeId>]",
      "  stop <projectId>",
    ].join("\n")
  );
}

main().catch((err) => {
  console.error(String(err));
  process.exit(1);
});
