/**
 * Thin 3-Layer Driver Protocol (Transport · Declarative Codec · Capability).
 *
 * Replaces 1,570 lines of `ameharness/adapters.py` with a crisp, 100% data-driven
 * protocol reading `kit/species.json` (+ optional `HUB/species.json` overlay).
 */

import fs from "node:fs";
import path from "node:path";
import type { SpeciesProfile } from "../core/types.ts";

export interface HarnessConfig {
  id: string;
  vendor: string;
  label: string;
  parser: "claude-stream" | "codex-jsonl" | "agy-stream" | "plain-text";
  canFork: boolean;
  liveInput: boolean;
  supportsMcp: boolean;
  cacheTtlSec: number | null;
  handleMode: "uuid" | "stream";
  clearEnv: string[];
  exe: string[][];
  stdinJson?: Record<string, unknown>;
  mcp?: {
    home?: string;
    file?: { path: string; content: unknown };
    env?: Record<string, string>;
    permission?: string;
    args?: unknown[];
  };
  access: Record<string, string[]>;
  accessDeny?: Record<string, string[]>;
  anchor?: unknown[];
  new: unknown[];
  fork?: unknown[];
}

export interface SpeciesRegistry {
  harnesses: Record<string, HarnessConfig>;
  species: SpeciesProfile[];
}

export type NormalizedStreamEvent =
  | { ev: "init"; handle: string; model?: string }
  | { ev: "delta"; text: string }
  | { ev: "thinking"; text: string }
  | { ev: "tool"; name: string; target?: string }
  | { ev: "tool_end"; name: string; ok: boolean }
  | {
      ev: "usage";
      inputTokens?: number;
      cacheReadTokens?: number;
      cacheWriteTokens?: number;
      outputTokens?: number;
      costUsd?: number;
    }
  | { ev: "result"; text?: string; handle?: string; costUsd?: number }
  | { ev: "error"; message: string };

function readJsonSafe(filePath: string): Record<string, unknown> | null {
  try {
    if (!fs.existsSync(filePath)) return null;
    return JSON.parse(fs.readFileSync(filePath, "utf8")) as Record<string, unknown>;
  } catch {
    return null;
  }
}

export function loadSpeciesRegistry(repoRoot: string, hubDir?: string): SpeciesRegistry {
  const base = readJsonSafe(path.join(repoRoot, "kit", "species.json")) ?? {};
  const over = hubDir ? readJsonSafe(path.join(hubDir, "species.json")) ?? {} : {};

  const rawHarnesses = {
    ...((base.harnesses as Record<string, Record<string, unknown>>) ?? {}),
    ...((over.harnesses as Record<string, Record<string, unknown>>) ?? {}),
  };

  const harnesses: Record<string, HarnessConfig> = {};
  for (const [id, h] of Object.entries(rawHarnesses)) {
    if (!h || typeof h !== "object") continue;
    harnesses[id] = { ...(h as unknown as HarnessConfig), id };
  }

  const baseSpecies = (base.species as Array<Record<string, unknown>>) ?? [];
  const overSpecies = (over.species as Array<Record<string, unknown>>) ?? [];
  const byId = new Map<string, Record<string, unknown>>();
  for (const s of [...baseSpecies, ...overSpecies]) {
    if (s && typeof s.id === "string") {
      byId.set(s.id, { ...(byId.get(s.id) ?? {}), ...s });
    }
  }

  const species: SpeciesProfile[] = [];
  for (const raw of byId.values()) {
    const harness = harnesses[String(raw.harness ?? "")];
    if (!harness) continue;
    species.push({
      id: String(raw.id),
      vendor: harness.vendor,
      harness: harness.id,
      model: String(raw.model ?? ""),
      effort: raw.effort ? String(raw.effort) : undefined,
      access: raw.access === "read" ? "read" : "write",
      label: String(raw.label ?? raw.id),
      hint: typeof raw.hint === "string" ? raw.hint : undefined,
      quotaGuard: raw.quotaGuard === true,
      canFork: harness.canFork,
      liveInput: harness.liveInput,
      supportsMcp: harness.supportsMcp,
      cacheTtlSec: harness.cacheTtlSec,
      aperture: raw.aperture ? (raw.aperture as SpeciesProfile["aperture"]) : undefined,
    });
  }

  return { harnesses, species };
}

export function expandEnvPath(raw: string): string {
  let out = raw.replace(/%([^%]+)%/g, (_, key) => process.env[key] ?? "");
  if (out.startsWith("~/") || out === "~") {
    out = path.join(process.env.USERPROFILE || process.env.HOME || "", out.slice(1));
  }
  return out;
}

function existsOnPath(binName: string): string | null {
  const pathEnv = process.env.PATH || process.env.Path || "";
  const dirs = pathEnv.split(path.delimiter).filter(Boolean);
  const exts = process.platform === "win32" ? ["", ".exe", ".cmd", ".bat"] : [""];
  for (const d of dirs) {
    for (const ext of exts) {
      const full = path.join(d, binName.endsWith(ext) ? binName : binName + ext);
      if (fs.existsSync(full)) return full;
    }
  }
  return null;
}

export function checkHarnessAvailability(
  harness: HarnessConfig,
  vars: { python: string; root: string }
): { available: boolean; resolved: string } {
  for (const cand of harness.exe ?? []) {
    const expanded = cand.map((tok) =>
      expandEnvPath(tok.replace(/\{python\}/g, vars.python).replace(/\{root\}/g, vars.root))
    );
    const bin = expanded[0];
    if (!bin) continue;
    // Handle `node <script>` style launchers by checking the script target too
    if ((bin === "node" || bin === "node.exe" || bin === vars.python) && expanded[1]) {
      const target = expanded[1];
      if (fs.existsSync(target)) return { available: true, resolved: expanded.join(" ") };
      continue;
    }
    if (path.isAbsolute(bin)) {
      if (fs.existsSync(bin)) return { available: true, resolved: bin };
    } else {
      const found = existsOnPath(bin);
      if (found) return { available: true, resolved: found };
    }
  }
  return { available: false, resolved: "" };
}

export function resolveExe(harness: HarnessConfig, vars: { python: string; root: string }): string[] {
  const candidates = harness.exe ?? [];
  for (const cand of candidates) {
    const expanded = cand.map((tok) =>
      expandEnvPath(tok.replace(/\{python\}/g, vars.python).replace(/\{root\}/g, vars.root))
    );
    const bin = expanded[0];
    if (!bin) continue;
    if (path.isAbsolute(bin)) {
      if (fs.existsSync(bin)) return expanded;
    } else {
      return expanded;
    }
  }
  return candidates[candidates.length - 1] ?? [harness.id];
}

function renderTemplateValue(value: unknown, vars: Record<string, string>): unknown {
  if (typeof value === "string") {
    return value.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? vars[k] : m));
  }
  if (Array.isArray(value)) return value.map((v) => renderTemplateValue(v, vars));
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) {
      out[String(renderTemplateValue(k, vars))] = renderTemplateValue(v, vars);
    }
    return out;
  }
  return value;
}

export function expandArgTemplate(
  template: unknown[],
  scalars: Record<string, string>,
  lists: Record<string, string[]>
): string[] {
  const out: string[] = [];
  for (const item of template) {
    if (typeof item === "string") {
      // Pure list placeholder like "{access_args}"
      const m = /^\{(\w+)\}$/.exec(item);
      if (m && m[1] in lists) {
        out.push(...lists[m[1]]);
      } else {
        out.push(item.replace(/\{(\w+)\}/g, (orig, k) => (k in scalars ? scalars[k] : orig)));
      }
    } else if (Array.isArray(item)) {
      // Optional group: dropped if any scalar placeholder is empty; repeated per element for list variables
      const placeholders = item
        .filter((x): x is string => typeof x === "string")
        .flatMap((s) => Array.from(s.matchAll(/\{(\w+)\}/g), (m) => m[1]));
      const listVar = placeholders.find((k) => k in lists);
      if (listVar) {
        for (const elem of lists[listVar]) {
          if (!elem) continue;
          out.push(...expandArgTemplate(item, { ...scalars, [listVar]: elem }, {}));
        }
      } else {
        const missing = placeholders.some((k) => !(k in scalars) || !scalars[k]);
        if (!missing) {
          out.push(...expandArgTemplate(item, scalars, lists));
        }
      }
    }
  }
  return out;
}

export interface PreparedInvocation {
  argv: string[];
  env: Record<string, string>;
  stdinPayload: string;
}

export function prepareInvocation(opts: {
  harness: HarnessConfig;
  mode: "anchor" | "new" | "fork";
  model: string;
  effort?: string;
  access: "read" | "write";
  cwd: string;
  leafId: string;
  anchorHandle?: string;
  prompt: string;
  runDir: string;
  repoRoot: string;
  imagePaths?: string[];
  mcp?: { urlBase: string; token: string; tools: string[] };
}): PreparedInvocation {
  const { harness, mode, access, cwd, runDir } = opts;
  fs.mkdirSync(runDir, { recursive: true });

  const env: Record<string, string> = { ...process.env } as Record<string, string>;
  for (const k of harness.clearEnv ?? []) delete env[k];

  const scalars: Record<string, string> = {
    model: opts.model,
    effort: opts.effort ?? "",
    cwd,
    leaf: opts.leafId,
    anchor: opts.anchorHandle ?? "",
    root: opts.repoRoot,
    python: process.env.AME_PYTHON || "python",
    seat_home: path.join(runDir, "home"),
    mcp_allowed: "",
    mcp_allow: "[]",
    access_deny: "[]",
    mcp_url: "",
    mcp_url_base: "",
    mcp_token: "",
    mcp_file: "",
  };

  let mcpArgs: string[] = [];
  if (opts.mcp && harness.supportsMcp && harness.mcp && mode !== "anchor") {
    scalars.mcp_url_base = opts.mcp.urlBase.replace(/\/$/, "");
    scalars.mcp_url = `${scalars.mcp_url_base}/${opts.mcp.token}`;
    scalars.mcp_token = opts.mcp.token;

    if (harness.mcp.home) {
      fs.mkdirSync(scalars.seat_home, { recursive: true });
    }
    if (harness.mcp.permission) {
      const perms = opts.mcp.tools.map((tool) =>
        harness.mcp!.permission!.replace(/\{tool\}/g, tool)
      );
      scalars.mcp_allow = JSON.stringify(perms);
      scalars.mcp_allowed = perms.map((p) => "," + p).join("");
    }
    if (harness.accessDeny?.[access]) {
      const denied = harness.accessDeny[access].map((d) => String(renderTemplateValue(d, scalars)));
      scalars.access_deny = JSON.stringify(denied);
    }
    if (harness.mcp.file) {
      const target = String(renderTemplateValue(harness.mcp.file.path, scalars));
      const fullPath = path.isAbsolute(target) ? target : path.join(runDir, target);
      fs.mkdirSync(path.dirname(fullPath), { recursive: true });
      const content = renderTemplateValue(harness.mcp.file.content, scalars);
      fs.writeFileSync(fullPath, JSON.stringify(content, null, 2), "utf8");
      scalars.mcp_file = fullPath;
    }
    if (harness.mcp.env) {
      for (const [k, v] of Object.entries(harness.mcp.env)) {
        env[k] = String(renderTemplateValue(v, scalars));
      }
    }
    if (harness.mcp.args) {
      mcpArgs = expandArgTemplate(harness.mcp.args, scalars, {});
    }
  }

  const accessArgs = (harness.access?.[access] ?? []).map((a) =>
    String(renderTemplateValue(a, scalars))
  );
  const images = (opts.imagePaths ?? []).filter((p) => fs.existsSync(p));
  const imageDirs = Array.from(new Set(images.map((p) => path.dirname(p))));

  const template =
    mode === "anchor" && harness.anchor
      ? harness.anchor
      : mode === "fork" && harness.fork && opts.anchorHandle
        ? harness.fork
        : harness.new;

  const exe = resolveExe(harness, { python: scalars.python, root: opts.repoRoot });
  const args = expandArgTemplate(template, scalars, {
    access_args: accessArgs,
    mcp_args: mcpArgs,
    image: images,
    image_dir: imageDirs,
  });

  let stdinPayload = opts.prompt;
  if (harness.stdinJson) {
    const obj = renderTemplateValue(harness.stdinJson, { prompt: opts.prompt });
    stdinPayload = JSON.stringify(obj) + "\n";
  }

  return { argv: [...exe, ...args], env, stdinPayload };
}

/**
 * Declarative NDJSON stream codec normalizing Claude / Codex / AGY / plain stdout.
 */
export function parseStreamLine(
  parser: HarnessConfig["parser"],
  rawLine: string
): NormalizedStreamEvent[] {
  const line = rawLine.trim();
  if (!line) return [];
  if (parser === "plain-text") {
    return [{ ev: "delta", text: rawLine }];
  }

  let obj: Record<string, unknown>;
  try {
    obj = JSON.parse(line) as Record<string, unknown>;
  } catch {
    return [];
  }

  if (parser === "claude-stream") {
    const out: NormalizedStreamEvent[] = [];
    const type = obj.type;
    if (type === "system" && typeof obj.session_id === "string") {
      out.push({ ev: "init", handle: obj.session_id, model: typeof obj.model === "string" ? obj.model : undefined });
    } else if (type === "stream_event") {
      const ev = obj.event as Record<string, unknown> | undefined;
      const delta = ev?.delta as Record<string, unknown> | undefined;
      if (delta?.type === "text_delta" && typeof delta.text === "string") {
        out.push({ ev: "delta", text: delta.text });
      } else if (delta?.type === "thinking_delta" && typeof delta.thinking === "string") {
        out.push({ ev: "thinking", text: delta.thinking });
      }
    } else if (type === "assistant") {
      const msg = obj.message as Record<string, unknown> | undefined;
      const content = (msg?.content as Array<Record<string, unknown>>) ?? [];
      for (const block of content) {
        if (block.type === "tool_use" && typeof block.name === "string") {
          const inp = (block.input as Record<string, unknown>) ?? {};
          const target = String(inp.file_path ?? inp.path ?? inp.command ?? "").slice(0, 120) || undefined;
          out.push({ ev: "tool", name: block.name, target });
        }
      }
      const u = msg?.usage as Record<string, number> | undefined;
      if (u) {
        out.push({
          ev: "usage",
          inputTokens: u.input_tokens,
          cacheReadTokens: u.cache_read_input_tokens,
          cacheWriteTokens: u.cache_creation_input_tokens,
          outputTokens: u.output_tokens,
        });
      }
    } else if (type === "result") {
      const u = obj.usage as Record<string, number> | undefined;
      if (u) {
        out.push({
          ev: "usage",
          inputTokens: u.input_tokens,
          cacheReadTokens: u.cache_read_input_tokens,
          cacheWriteTokens: u.cache_creation_input_tokens,
          outputTokens: u.output_tokens,
          costUsd: typeof obj.total_cost_usd === "number" ? obj.total_cost_usd : undefined,
        });
      }
      out.push({
        ev: "result",
        text: typeof obj.result === "string" ? obj.result : undefined,
        handle: typeof obj.session_id === "string" ? obj.session_id : undefined,
        costUsd: typeof obj.total_cost_usd === "number" ? obj.total_cost_usd : undefined,
      });
    }
    return out;
  }

  if (parser === "codex-jsonl") {
    const out: NormalizedStreamEvent[] = [];
    const type = obj.type;
    if (type === "thread.started" && typeof obj.thread_id === "string") {
      out.push({ ev: "init", handle: obj.thread_id });
    } else if (type === "item.completed") {
      const item = obj.item as Record<string, unknown> | undefined;
      if (item?.type === "agent_message" && typeof item.text === "string") {
        out.push({ ev: "delta", text: item.text });
        out.push({ ev: "result", text: item.text });
      } else if (item?.type === "command_execution") {
        out.push({
          ev: "tool_end",
          name: "command",
          ok: item.exit_code === 0,
        });
      }
    } else if (type === "item.started") {
      const item = obj.item as Record<string, unknown> | undefined;
      if (item?.type === "command_execution") {
        out.push({ ev: "tool", name: "command", target: String(item.command ?? "").slice(0, 120) });
      }
    } else if (type === "turn.completed") {
      const u = obj.usage as Record<string, number> | undefined;
      if (u) {
        out.push({
          ev: "usage",
          inputTokens: u.input_tokens,
          cacheReadTokens: u.cached_input_tokens,
          outputTokens: u.output_tokens,
        });
      }
    } else if (type === "error" && typeof obj.message === "string") {
      out.push({ ev: "error", message: obj.message });
    }
    return out;
  }

  if (parser === "agy-stream") {
    const out: NormalizedStreamEvent[] = [];
    const type = obj.type ?? obj.event;
    if (type === "init") {
      const initObj = (obj.init as Record<string, unknown> | undefined) ?? obj;
      const cid =
        typeof obj.conversation_id === "string"
          ? obj.conversation_id
          : typeof initObj.conversation_id === "string"
            ? initObj.conversation_id
            : undefined;
      if (cid) out.push({ ev: "init", handle: cid, model: typeof initObj.model === "string" ? initObj.model : undefined });
    } else if (type === "step_update") {
      const su = (obj.step_update as Record<string, unknown> | undefined) ?? {};
      if (typeof su.conversation_id === "string" && su.step_index === 0) {
        out.push({ ev: "init", handle: su.conversation_id });
      }
      if (typeof su.text_delta === "string" && su.text_delta) {
        out.push({ ev: "delta", text: su.text_delta });
      }
      if (typeof su.thinking_delta === "string" && su.thinking_delta) {
        out.push({ ev: "thinking", text: su.thinking_delta });
      }
      if (typeof su.tool_name === "string" && su.state === "ACTIVE") {
        out.push({ ev: "tool", name: su.tool_name, target: typeof su.tool_target === "string" ? su.tool_target : undefined });
      } else if (su.step_type && typeof su.step_type === "string" && su.step_type !== "user_input" && su.step_type !== "agent_response" && su.state === "ACTIVE") {
        out.push({ ev: "tool", name: su.step_type });
      }
      const u = su.usage as Record<string, number> | undefined;
      if (u) {
        out.push({
          ev: "usage",
          inputTokens: typeof u.input_tokens === "number" ? u.input_tokens : undefined,
          cacheReadTokens: typeof u.cache_read_tokens === "number" ? u.cache_read_tokens : undefined,
          outputTokens: typeof u.output_tokens === "number" ? u.output_tokens : undefined,
        });
      }
    } else if ((type === "delta" || type === "text") && typeof obj.text === "string") {
      out.push({ ev: "delta", text: obj.text });
    } else if (type === "thinking" && typeof obj.text === "string") {
      out.push({ ev: "thinking", text: obj.text });
    } else if (type === "tool" && typeof obj.name === "string") {
      out.push({ ev: "tool", name: obj.name, target: typeof obj.target === "string" ? obj.target : undefined });
    } else if (type === "usage") {
      out.push({
        ev: "usage",
        inputTokens: typeof obj.input_tokens === "number" ? obj.input_tokens : undefined,
        cacheReadTokens: typeof obj.cache_read_tokens === "number" ? obj.cache_read_tokens : undefined,
        outputTokens: typeof obj.output_tokens === "number" ? obj.output_tokens : undefined,
        costUsd: typeof obj.cost_usd === "number" ? obj.cost_usd : undefined,
      });
    } else if (type === "result") {
      const resObj = (obj.result as Record<string, unknown> | undefined) ?? obj;
      const u = resObj.usage as Record<string, number> | undefined;
      if (u) {
        out.push({
          ev: "usage",
          inputTokens: typeof u.input_tokens === "number" ? u.input_tokens : undefined,
          cacheReadTokens: typeof u.cache_read_tokens === "number" ? u.cache_read_tokens : undefined,
          outputTokens: typeof u.output_tokens === "number" ? u.output_tokens : undefined,
        });
      }
      const text =
        typeof resObj.response === "string"
          ? resObj.response
          : typeof resObj.text === "string"
            ? resObj.text
            : undefined;
      const handle =
        typeof resObj.conversation_id === "string"
          ? resObj.conversation_id
          : typeof obj.conversation_id === "string"
            ? obj.conversation_id
            : undefined;
      out.push({ ev: "result", text, handle });
    } else if (type === "error") {
      const errObj = (obj.error as Record<string, unknown> | undefined) ?? obj;
      const msg = typeof errObj.message === "string" ? errObj.message : JSON.stringify(errObj);
      out.push({ ev: "error", message: msg });
    }
    return out;
  }

  return [];
}
