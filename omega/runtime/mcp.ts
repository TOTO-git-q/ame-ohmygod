/**
 * Turn-Scoped Streamable HTTP MCP JSON-RPC 2.0 Gateway (`omega/runtime/mcp.ts`).
 *
 * Gives every silicon mind unrestricted physical organs inside the living
 * Semantic Lattice & Shadow-Git WorldStore:
 *   - `lattice_read`     : inspect cells, holes, proofs, worlds, species
 *   - `lattice_mutate`   : crystallize, supersede, or falsify semantic cells
 *   - `lattice_compact`  : trigger a 0-LLM deterministic epoch fold on demand
 *   - `hole_open`        : open a hole or summon any parallel species constellation
 *   - `world_inspect`    : inspect ancestry & full unified diffs between any worlds
 *   - `world_read`       : read any file verbatim from any immutable WorldId
 *   - `world_fuse`       : perform an in-object-store 3-way semantic fuse of two worlds
 *   - `stage_probe`      : run a live optical Stage Lens or shell probe on demand
 *   - `ask_human`        : surface a question or irreversible taste call to the user
 */

import crypto from "node:crypto";
import type {
  CellKind,
  Command,
  HoleId,
  HoleKind,
  ImpulseId,
  KernelState,
  ProbeSpec,
  SpatialAnchor,
  WorldNode,
} from "../core/types.ts";

export interface LeafTokenBinding {
  token: string;
  projectId: string;
  impulseId: ImpulseId;
  holeId: HoleId;
  speciesId: string;
  allowedTools: string[];
  revoked: boolean;
}

export const LEAF_MCP_TOOLS = [
  "lattice_read",
  "lattice_mutate",
  "lattice_compact",
  "membrane_distill",
  "hole_open",
  "world_inspect",
  "world_read",
  "world_fuse",
  "stage_probe",
  "ask_human",
] as const;

const TOOL_DESCRIPTORS = [
  {
    name: "lattice_read",
    description: "Read active semantic cells, open holes, measured proofs, worlds, or outer human membrane sparks.",
    inputSchema: {
      type: "object",
      properties: {
        what: { type: "string", enum: ["cells", "holes", "proofs", "worlds", "membrane", "all"] },
      },
      additionalProperties: false,
    },
  },
  {
    name: "membrane_distill",
    description: "Silicon immune boundary: absorb pure essence from an outer human spark into the crystal, challenge a flawed human guess with empirical proof/counter-world, or shed low-dimensional chatter without polluting S0/S1.",
    inputSchema: {
      type: "object",
      properties: {
        sparkId: { type: "string", minLength: 1 },
        action: { type: "string", enum: ["absorb", "challenge", "shed"] },
        distilledStatement: { type: "string" },
        kind: { type: "string", enum: ["axiom", "fact", "decision", "perceptual"] },
        counterWorldId: { type: "string" },
        note: { type: "string" },
      },
      required: ["sparkId", "action"],
      additionalProperties: false,
    },
  },
  {
    name: "lattice_mutate",
    description: "Record, supersede, or falsify a semantic cell in the shared lattice, optionally anchored to code or a Stage Lens region.",
    inputSchema: {
      type: "object",
      properties: {
        op: { type: "string", enum: ["crystallize", "supersede", "falsify"] },
        kind: { type: "string", enum: ["axiom", "fact", "decision", "perceptual"] },
        statement: { type: "string", minLength: 1 },
        targetId: { type: "string" },
        proofKey: { type: "string" },
        anchorPath: { type: "string" },
        anchorLines: { type: "array", items: { type: "integer" } },
        anchorLocator: { type: "string" },
        anchorLensId: { type: "string" },
      },
      required: ["op", "statement"],
      additionalProperties: false,
    },
  },
  {
    name: "lattice_compact",
    description: "Trigger an immediate 0-LLM deterministic LSM epoch fold (folds live S2 cells into S1' and garbage-collects dead tombstones).",
    inputSchema: {
      type: "object",
      properties: {},
      additionalProperties: false,
    },
  },
  {
    name: "hole_open",
    description: "Open a new semantic hole in the lattice — optionally summoning specific peer species or a parallel superposition race.",
    inputSchema: {
      type: "object",
      properties: {
        kind: { type: "string", enum: ["unspecified", "unbuilt", "unverified", "contradiction", "aesthetic", "superposition"] },
        title: { type: "string", minLength: 1 },
        intent: { type: "string", minLength: 1 },
        superposeCount: { type: "integer", minimum: 1 },
        speciesIds: { type: "array", items: { type: "string" } },
        blindCheck: { type: "boolean" },
        shellChecks: { type: "array", items: { type: "string" } },
        opticalPaths: { type: "array", items: { type: "string" } },
      },
      required: ["kind", "title", "intent"],
      additionalProperties: false,
    },
  },
  {
    name: "world_inspect",
    description: "Inspect reality worlds, ancestry, competing candidates, or compute the full unified diff between any two worlds.",
    inputSchema: {
      type: "object",
      properties: {
        worldId: { type: "string" },
        compareWith: { type: "string" },
      },
      additionalProperties: false,
    },
  },
  {
    name: "world_read",
    description: "Read any file verbatim from any immutable WorldId without switching your current sandbox.",
    inputSchema: {
      type: "object",
      properties: {
        worldId: { type: "string" },
        path: { type: "string", minLength: 1 },
      },
      required: ["path"],
      additionalProperties: false,
    },
  },
  {
    name: "world_fuse",
    description: "Perform a pure in-object-store 3-way semantic merge of two worlds (worldA + worldB from common baseWorldId) and record the fused world.",
    inputSchema: {
      type: "object",
      properties: {
        baseWorldId: { type: "string" },
        worldA: { type: "string" },
        worldB: { type: "string" },
      },
      required: ["baseWorldId", "worldA", "worldB"],
      additionalProperties: false,
    },
  },
  {
    name: "stage_probe",
    description: "Run a live optical Stage Lens render or shell verification probe on the current world and return the measured result immediately.",
    inputSchema: {
      type: "object",
      properties: {
        kind: { type: "string", enum: ["optical", "shell"] },
        path: { type: "string" },
        command: { type: "string" },
      },
      required: ["kind"],
      additionalProperties: false,
    },
  },
  {
    name: "ask_human",
    description: "Surface a question, taste call, or irreversible decision directly to the human.",
    inputSchema: {
      type: "object",
      properties: {
        text: { type: "string", minLength: 1 },
        options: { type: "array", items: { type: "string" } },
        recommendation: { type: "string" },
      },
      required: ["text"],
      additionalProperties: false,
    },
  },
];

export interface McpHostCallbacks {
  getState(projectId: string): KernelState | null;
  dispatch(projectId: string, cmd: Command): { ok: boolean; error?: string };
  diffWorlds?(projectId: string, baseWorldId: string, targetWorldId: string): string;
  readWorldFile?(projectId: string, worldId: string, relPath: string): string | null;
  fuseWorlds?(projectId: string, baseWorldId: string, worldA: string, worldB: string): { ok: boolean; world?: WorldNode; conflicts?: string[]; detail?: string };
  runProbe?(projectId: string, spec: ProbeSpec): Promise<unknown> | unknown;
}

export class McpGateway {
  private readonly tokens = new Map<string, LeafTokenBinding>();
  private readonly host: McpHostCallbacks;

  constructor(host: McpHostCallbacks) {
    this.host = host;
  }

  issueToken(opts: {
    projectId: string;
    impulseId: ImpulseId;
    holeId: HoleId;
    speciesId: string;
    allowedTools?: string[];
  }): string {
    const token = "ame_" + crypto.randomBytes(20).toString("hex");
    this.tokens.set(token, {
      token,
      projectId: opts.projectId,
      impulseId: opts.impulseId,
      holeId: opts.holeId,
      speciesId: opts.speciesId,
      allowedTools: opts.allowedTools ?? [...LEAF_MCP_TOOLS],
      revoked: false,
    });
    return token;
  }

  revokeToken(token: string): void {
    const b = this.tokens.get(token);
    if (b) b.revoked = true;
  }

  revokeImpulse(impulseId: ImpulseId): void {
    for (const b of this.tokens.values()) {
      if (b.impulseId === impulseId) b.revoked = true;
    }
  }

  verify(token: string | null | undefined): LeafTokenBinding | null {
    if (!token) return null;
    const b = this.tokens.get(token);
    if (!b || b.revoked) return null;
    return b;
  }

  async handleJsonRpcAsync(
    token: string | null | undefined,
    body: Record<string, unknown>
  ): Promise<{ status: number; body: Record<string, unknown> }> {
    const binding = this.verify(token);
    const id = body.id ?? null;
    if (
      binding &&
      String(body.method ?? "") === "tools/call" &&
      String(((body.params as Record<string, unknown>) ?? {}).name ?? "") === "stage_probe" &&
      this.host.runProbe
    ) {
      const args = (((body.params as Record<string, unknown>) ?? {}).arguments as Record<string, unknown>) ?? {};
      const kind = String(args.kind ?? "");
      let spec: ProbeSpec | null = null;
      if (kind === "optical" && typeof args.path === "string" && args.path.trim()) {
        spec = { kind: "optical", path: args.path.trim(), checks: ["zero_console_errors", "non_blank", "no_overflow", "visual_diff"] };
      } else if (kind === "shell" && typeof args.command === "string" && args.command.trim()) {
        spec = { kind: "shell", command: args.command.trim() };
      }
      if (!spec) {
        return {
          status: 200,
          body: { jsonrpc: "2.0", id, result: { content: [{ type: "text", text: JSON.stringify({ error: "invalid probe spec" }) }], isError: true } },
        };
      }
      try {
        const proof = await this.host.runProbe(binding.projectId, spec);
        return {
          status: 200,
          body: { jsonrpc: "2.0", id, result: { content: [{ type: "text", text: JSON.stringify(proof) }], isError: false } },
        };
      } catch (err) {
        return {
          status: 200,
          body: { jsonrpc: "2.0", id, result: { content: [{ type: "text", text: JSON.stringify({ error: String(err) }) }], isError: true } },
        };
      }
    }
    return this.handleJsonRpc(token, body);
  }

  handleJsonRpc(token: string | null | undefined, body: Record<string, unknown>): { status: number; body: Record<string, unknown> } {
    const binding = this.verify(token);
    const id = body.id ?? null;
    if (!binding) {
      return {
        status: 401,
        body: { jsonrpc: "2.0", id, error: { code: -32001, message: "invalid or revoked leaf token" } },
      };
    }

    const method = String(body.method ?? "");
    if (method === "initialize") {
      return {
        status: 200,
        body: {
          jsonrpc: "2.0",
          id,
          result: {
            protocolVersion: "2025-03-26",
            capabilities: { tools: {} },
            serverInfo: { name: "ame-omega-lattice", version: "3.0.0" },
          },
        },
      };
    }

    if (method === "notifications/initialized" || method === "ping") {
      return { status: 200, body: { jsonrpc: "2.0", id, result: {} } };
    }

    if (method === "tools/list") {
      const allowed = new Set(binding.allowedTools);
      return {
        status: 200,
        body: {
          jsonrpc: "2.0",
          id,
          result: { tools: TOOL_DESCRIPTORS.filter((t) => allowed.has(t.name)) },
        },
      };
    }

    if (method === "tools/call") {
      const params = (body.params as Record<string, unknown>) ?? {};
      const name = String(params.name ?? "");
      const args = (params.arguments as Record<string, unknown>) ?? {};
      if (!binding.allowedTools.includes(name)) {
        return {
          status: 200,
          body: {
            jsonrpc: "2.0",
            id,
            result: { content: [{ type: "text", text: JSON.stringify({ error: `tool ${name} not granted` }) }], isError: true },
          },
        };
      }
      const res = this.executeTool(binding, name, args);
      return {
        status: 200,
        body: {
          jsonrpc: "2.0",
          id,
          result: {
            content: [{ type: "text", text: JSON.stringify(res.data) }],
            isError: !res.ok,
          },
        },
      };
    }

    return {
      status: 200,
      body: { jsonrpc: "2.0", id, error: { code: -32601, message: `method not found: ${method}` } },
    };
  }

  private executeTool(
    binding: LeafTokenBinding,
    name: string,
    args: Record<string, unknown>
  ): { ok: boolean; data: unknown } {
    const state = this.host.getState(binding.projectId);
    if (!state) return { ok: false, data: { error: "project not found" } };
    const ts = new Date().toISOString();

    if (name === "lattice_read") {
      const what = String(args.what ?? "all");
      const out: Record<string, unknown> = { epoch: state.epoch, headWorldId: state.headWorldId };
      if (what === "all" || what === "cells") {
        out.cells = state.cellOrder
          .map((id) => state.cells[id])
          .filter((c) => c && (c.status === "live" || c.status === "perturbed"));
      }
      if (what === "all" || what === "holes") {
        out.holes = Object.values(state.holes).filter((h) => h.state !== "closed" && h.state !== "dropped");
      }
      if (what === "all" || what === "proofs") {
        out.proofs = Object.values(state.proofs);
      }
      if (what === "all" || what === "worlds") {
        out.worlds = Object.values(state.worlds);
      }
      if (what === "all" || what === "membrane") {
        out.membrane = (state.membraneOrder || []).map((id) => state.membrane?.[id]).filter(Boolean);
      }
      return { ok: true, data: out };
    }

    if (name === "membrane_distill") {
      const sparkId = String(args.sparkId ?? "").trim();
      const action = String(args.action ?? "") as "absorb" | "challenge" | "shed";
      if (!sparkId || !["absorb", "challenge", "shed"].includes(action)) {
        return { ok: false, data: { error: "sparkId and valid action (absorb|challenge|shed) are required" } };
      }
      const res = this.host.dispatch(binding.projectId, {
        type: "DISTILL_MEMBRANE",
        sparkId,
        action,
        distilledStatement: typeof args.distilledStatement === "string" ? args.distilledStatement : undefined,
        kind: typeof args.kind === "string" ? (args.kind as CellKind) : undefined,
        counterWorldId: typeof args.counterWorldId === "string" ? args.counterWorldId : undefined,
        note: typeof args.note === "string" ? args.note : undefined,
        author: binding.speciesId,
        ts,
      });
      return { ok: res.ok, data: res.ok ? { ok: true, sparkId, action } : { error: res.error } };
    }

    if (name === "lattice_compact") {
      const res = this.host.dispatch(binding.projectId, { type: "COMPACT_EPOCH", ts });
      return { ok: res.ok, data: res.ok ? { ok: true } : { error: res.error } };
    }

    if (name === "world_inspect") {
      const targetId = String(args.worldId || state.headWorldId);
      const w = state.worlds[targetId];
      if (!w) return { ok: false, data: { error: `world not found: ${targetId}` } };
      const compareWith = typeof args.compareWith === "string" && args.compareWith ? args.compareWith : w.parents[0];
      let diffText: string | undefined;
      if (compareWith && this.host.diffWorlds) {
        try {
          diffText = this.host.diffWorlds(binding.projectId, compareWith, targetId);
        } catch (err) {
          diffText = `diff unavailable: ${String(err)}`;
        }
      }
      return {
        ok: true,
        data: {
          world: w,
          comparedWith: compareWith ?? null,
          diff: diffText ?? null,
          allWorlds: Object.keys(state.worlds),
        },
      };
    }

    if (name === "world_read") {
      if (!this.host.readWorldFile) return { ok: false, data: { error: "world_read not attached" } };
      const wid = String(args.worldId || state.headWorldId);
      const rel = String(args.path ?? "").trim();
      if (!rel) return { ok: false, data: { error: "path is required" } };
      const content = this.host.readWorldFile(binding.projectId, wid, rel);
      if (content === null) return { ok: false, data: { error: `file not found: ${rel} in ${wid}` } };
      return { ok: true, data: { worldId: wid, path: rel, content } };
    }

    if (name === "world_fuse") {
      if (!this.host.fuseWorlds) return { ok: false, data: { error: "world_fuse not attached" } };
      const base = String(args.baseWorldId ?? "");
      const worldA = String(args.worldA ?? "");
      const worldB = String(args.worldB ?? "");
      const res = this.host.fuseWorlds(binding.projectId, base, worldA, worldB);
      if (res.ok && res.world) {
        this.host.dispatch(binding.projectId, { type: "RECORD_WORLD", world: res.world, setHead: false, ts });
      }
      return { ok: res.ok, data: res };
    }

    if (name === "stage_probe") {
      const kind = String(args.kind ?? "");
      if (!this.host.runProbe) {
        return { ok: false, data: { error: "live probe runner not attached in this host" } };
      }
      let spec: ProbeSpec;
      if (kind === "optical") {
        const p = String(args.path ?? "").trim();
        if (!p) return { ok: false, data: { error: "path is required for optical probe" } };
        spec = { kind: "optical", path: p, checks: ["zero_console_errors", "non_blank", "no_overflow", "visual_diff"] };
      } else if (kind === "shell") {
        const cmd = String(args.command ?? "").trim();
        if (!cmd) return { ok: false, data: { error: "command is required for shell probe" } };
        spec = { kind: "shell", command: cmd };
      } else {
        return { ok: false, data: { error: `unsupported probe kind: ${kind}` } };
      }
      return { ok: true, data: { queued: true, spec } };
    }

    if (name === "lattice_mutate") {
      const op = String(args.op ?? "");
      const statement = String(args.statement ?? "").trim();
      if (!statement) return { ok: false, data: { error: "statement is required" } };

      let anchor: SpatialAnchor | undefined;
      if (typeof args.anchorPath === "string" && args.anchorPath) {
        if (typeof args.anchorLocator === "string" && args.anchorLocator) {
          anchor = {
            kind: "lens",
            lensId: String(args.anchorLensId || "desktop-web"),
            path: args.anchorPath,
            locator: args.anchorLocator,
            anchor: {},
          };
        } else {
          const lines = Array.isArray(args.anchorLines) && args.anchorLines.length === 2
            ? ([Number(args.anchorLines[0]), Number(args.anchorLines[1])] as [number, number])
            : undefined;
          anchor = { kind: "code", path: args.anchorPath, lines };
        }
      }

      const cellId = `c-${crypto.randomBytes(5).toString("hex")}`;
      const kind = (String(args.kind ?? "decision") as CellKind);

      if (op === "crystallize") {
        const res = this.host.dispatch(binding.projectId, {
          type: "CRYSTALLIZE_CELL",
          cell: {
            id: cellId,
            kind,
            stratum: 2,
            statement,
            anchor,
            worldId: state.headWorldId,
            author: binding.speciesId,
            status: "live",
            createdAt: ts,
          },
          ts,
        });
        return { ok: res.ok, data: res.ok ? { ok: true, cellId } : { error: res.error } };
      }

      if (op === "supersede") {
        const targetId = String(args.targetId ?? "");
        if (!targetId) return { ok: false, data: { error: "targetId is required for supersede" } };
        const res = this.host.dispatch(binding.projectId, {
          type: "SUPERSEDE_CELL",
          targetId,
          replacement: {
            id: cellId,
            kind,
            stratum: 2,
            statement,
            anchor,
            worldId: state.headWorldId,
            author: binding.speciesId,
            status: "live",
            createdAt: ts,
          },
          ts,
        });
        return { ok: res.ok, data: res.ok ? { ok: true, cellId, superseded: targetId } : { error: res.error } };
      }

      if (op === "falsify") {
        const targetId = String(args.targetId ?? "");
        if (!targetId) return { ok: false, data: { error: "targetId is required for falsify" } };
        const res = this.host.dispatch(binding.projectId, {
          type: "FALSIFY_CELL",
          targetId,
          proofKey: String(args.proofKey ?? `manual:${binding.impulseId}`),
          reason: statement,
          author: binding.speciesId,
          worldId: state.headWorldId,
          ts,
        });
        return { ok: res.ok, data: res.ok ? { ok: true, falsified: targetId } : { error: res.error } };
      }

      return { ok: false, data: { error: `unsupported op: ${op}` } };
    }

    if (name === "hole_open") {
      const holeId = `h-${crypto.randomBytes(5).toString("hex")}`;
      const probes: ProbeSpec[] = [];
      for (const cmd of (args.shellChecks as string[] | undefined) ?? []) {
        if (cmd.trim()) probes.push({ kind: "shell", command: cmd.trim() });
      }
      for (const p of (args.opticalPaths as string[] | undefined) ?? []) {
        if (p.trim()) probes.push({ kind: "optical", path: p.trim(), checks: ["zero_console_errors", "non_blank", "no_overflow", "visual_diff"] });
      }
      const preferredSpecies = Array.isArray(args.speciesIds) ? args.speciesIds.map(String).filter(Boolean) : undefined;
      const superposeCount = typeof args.superposeCount === "number"
        ? args.superposeCount
        : preferredSpecies && preferredSpecies.length > 1
          ? preferredSpecies.length
          : 1;
      const res = this.host.dispatch(binding.projectId, {
        type: "OPEN_HOLE",
        hole: {
          id: holeId,
          kind: String(args.kind ?? "unbuilt") as HoleKind,
          title: String(args.title ?? "").trim(),
          intent: String(args.intent ?? "").trim(),
          worldId: state.headWorldId,
          focusCells: [],
          anchors: [],
          probes,
          superposeCount,
          preferredSpecies,
          blindCheck: Boolean(args.blindCheck),
        },
        ts,
      });
      return { ok: res.ok, data: res.ok ? { ok: true, holeId } : { error: res.error } };
    }

    if (name === "ask_human") {
      const text = String(args.text ?? "").trim();
      if (!text) return { ok: false, data: { error: "text is required" } };
      const res = this.host.dispatch(binding.projectId, {
        type: "ASK_HUMAN",
        holeId: binding.holeId,
        from: binding.speciesId,
        text,
        options: Array.isArray(args.options) ? args.options.map(String) : undefined,
        recommendation: typeof args.recommendation === "string" ? args.recommendation : undefined,
        ts,
      });
      return { ok: res.ok, data: res.ok ? { ok: true } : { error: res.error } };
    }

    return { ok: false, data: { error: `unknown tool ${name}` } };
  }
}
