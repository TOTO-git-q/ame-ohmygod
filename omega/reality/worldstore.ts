/**
 * Unified Content-Addressed Shadow-Git WorldStore.
 *
 * Eliminates the v1/v2 split between Git repos and plain folders:
 *   - Every project gets a lightweight bare object store at `HUB/projects/<pid>/worlds.git`.
 *   - Plain folders NEVER get polluted with a `.git/` directory.
 *   - Captures any directory into an immutable Merkle `treeHash` + `WorldId` in milliseconds.
 *   - Performs 3-way semantic `FUSE` purely inside the object store (`git merge-tree --write-tree`)
 *     with ZERO temporary worktree on disk!
 *   - Materializes ephemeral sandboxes and projects collapsed worlds cleanly without touching
 *     ignored paths (`node_modules`, `.git`, `.venv`, etc.).
 */

import { execFileSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import type { WorldId, WorldNode } from "../core/types.ts";

const DEFAULT_EXCLUDES = [
  ".git/",
  "node_modules/",
  "__pycache__/",
  ".venv/",
  "venv/",
  ".pytest_cache/",
  ".mypy_cache/",
  ".ruff_cache/",
  ".tmp/",
  "dist/",
  "build/",
  "out/",
  "target/",
  "coverage/",
  "*.pyc",
  "*.pyo",
  ".DS_Store",
  "Thumbs.db",
];

export interface FuseResult {
  ok: boolean;
  world?: WorldNode;
  conflicts: string[];
  detail?: string;
}

export class WorldStore {
  readonly projectDir: string;
  readonly gitDir: string;
  readonly sandboxesDir: string;

  constructor(hubDir: string, projectId: string) {
    this.projectDir = path.join(hubDir, "projects", projectId);
    this.gitDir = path.join(this.projectDir, "worlds.git");
    this.sandboxesDir = path.join(this.projectDir, "sandboxes");
    this.ensureInit();
  }

  private ensureInit(): void {
    fs.mkdirSync(this.sandboxesDir, { recursive: true });
    if (!fs.existsSync(path.join(this.gitDir, "HEAD"))) {
      fs.mkdirSync(this.gitDir, { recursive: true });
      this.git(["init", "--bare", "--quiet"]);
      this.git(["config", "core.autocrlf", "false"]);
      this.git(["config", "core.quotepath", "false"]);
      this.git(["config", "user.name", "AME-Omega"]);
      this.git(["config", "user.email", "omega@local"]);
      const excludePath = path.join(this.gitDir, "info", "exclude");
      fs.mkdirSync(path.dirname(excludePath), { recursive: true });
      fs.writeFileSync(excludePath, DEFAULT_EXCLUDES.join("\n") + "\n", "utf8");
    }
  }

  private git(
    args: string[],
    opts: { env?: Record<string, string>; cwd?: string; input?: string | Buffer; allowFail?: boolean } = {}
  ): { status: number; stdout: string; stderr: string } {
    const env = {
      ...process.env,
      GIT_DIR: this.gitDir,
      GIT_TERMINAL_PROMPT: "0",
      ...(opts.env ?? {}),
    };
    try {
      const stdout = execFileSync("git", args, {
        cwd: opts.cwd,
        env,
        input: opts.input,
        encoding: "utf8",
        maxBuffer: 64 * 1024 * 1024,
        windowsHide: true,
        stdio: ["pipe", "pipe", "pipe"],
      });
      return { status: 0, stdout, stderr: "" };
    } catch (err: unknown) {
      const e = err as { status?: number; stdout?: string | Buffer; stderr?: string | Buffer; message?: string };
      const status = typeof e.status === "number" ? e.status : 1;
      const stdout = typeof e.stdout === "string" ? e.stdout : e.stdout?.toString("utf8") ?? "";
      const stderr = typeof e.stderr === "string" ? e.stderr : e.stderr?.toString("utf8") ?? e.message ?? "";
      if (opts.allowFail) return { status, stdout, stderr };
      throw new Error(`git ${args.join(" ")} failed (${status}): ${stderr.trim() || stdout.trim()}`);
    }
  }

  private gitBuffer(args: string[]): Buffer {
    return execFileSync("git", args, {
      env: { ...process.env, GIT_DIR: this.gitDir, GIT_TERMINAL_PROMPT: "0" },
      maxBuffer: 128 * 1024 * 1024,
      windowsHide: true,
      stdio: ["pipe", "pipe", "pipe"],
    });
  }

  static detectWorkspaceKind(workspacePath: string): { kind: "git" | "plain"; mainBranch: string | null } {
    try {
      const out = execFileSync("git", ["-C", workspacePath, "rev-parse", "--is-inside-work-tree"], {
        encoding: "utf8",
        windowsHide: true,
        stdio: ["pipe", "pipe", "pipe"],
      }).trim();
      if (out === "true") {
        let branch: string | null = null;
        try {
          branch = execFileSync("git", ["-C", workspacePath, "symbolic-ref", "--short", "HEAD"], {
            encoding: "utf8",
            windowsHide: true,
            stdio: ["pipe", "pipe", "pipe"],
          }).trim();
        } catch {
          branch = "HEAD";
        }
        return { kind: "git", mainBranch: branch };
      }
    } catch {
      // plain directory
    }
    return { kind: "plain", mainBranch: null };
  }

  /**
   * Capture any directory (Git repo or plain folder) into an immutable WorldNode.
   * Never creates `.git` in `workTree`.
   */
  capture(
    workTree: string,
    opts: {
      parents?: WorldId[];
      cause: WorldNode["cause"];
      impulseId?: string;
      holeId?: string;
      speciesId?: string;
      label?: string;
      ts?: string;
    }
  ): WorldNode {
    const absTree = path.resolve(workTree);
    const tmpIndex = path.join(this.gitDir, `tmp-idx-${crypto.randomBytes(6).toString("hex")}`);
    try {
      const env = {
        GIT_WORK_TREE: absTree,
        GIT_INDEX_FILE: tmpIndex,
      };
      this.git(["add", "-A", "--", "."], { env, cwd: absTree });
      const treeHash = this.git(["write-tree"], { env }).stdout.trim();
      const parents = opts.parents ?? [];
      const commitArgs = ["commit-tree", treeHash];
      for (const p of parents) commitArgs.push("-p", p);
      commitArgs.push("-m", `${opts.cause}${opts.label ? `: ${opts.label}` : ""}`);
      const id = this.git(commitArgs).stdout.trim();

      let changedPaths: string[] = [];
      if (parents.length === 0) {
        const listed = this.git(["ls-tree", "-r", "--name-only", treeHash]).stdout.trim();
        changedPaths = listed ? listed.split(/\r?\n/).filter(Boolean) : [];
      } else {
        const diffOut = this.git(["diff-tree", "--no-commit-id", "--name-only", "-r", parents[0], id]).stdout.trim();
        changedPaths = diffOut ? diffOut.split(/\r?\n/).filter(Boolean) : [];
      }

      return {
        id,
        treeHash,
        parents,
        cause: opts.cause,
        impulseId: opts.impulseId,
        holeId: opts.holeId,
        speciesId: opts.speciesId,
        changedPaths,
        label: opts.label,
        createdAt: opts.ts ?? new Date().toISOString(),
      };
    } finally {
      fs.rmSync(tmpIndex, { force: true });
    }
  }

  /**
   * Materialize any WorldId into an isolated ephemeral sandbox directory (no `.git` inside!).
   */
  materialize(worldId: WorldId, destDir?: string): string {
    const target = destDir
      ? path.resolve(destDir)
      : path.join(this.sandboxesDir, `sb-${worldId.slice(0, 8)}-${crypto.randomBytes(4).toString("hex")}`);
    fs.rmSync(target, { recursive: true, force: true });
    fs.mkdirSync(target, { recursive: true });
    const tmpIndex = path.join(this.gitDir, `mat-idx-${crypto.randomBytes(6).toString("hex")}`);
    try {
      const env = { GIT_WORK_TREE: target, GIT_INDEX_FILE: tmpIndex };
      // Read tree into temp index then checkout-index writes every file cleanly
      this.git(["read-tree", worldId], { env });
      this.git(["checkout-index", "-a", "-f"], { env });
      return target;
    } finally {
      fs.rmSync(tmpIndex, { force: true });
    }
  }

  removeSandbox(sandboxDir: string): void {
    const abs = path.resolve(sandboxDir);
    if (!abs.startsWith(path.resolve(this.sandboxesDir))) return;
    try {
      fs.rmSync(abs, { recursive: true, force: true, maxRetries: 6, retryDelay: 60 });
    } catch { /* best-effort cleanup on Windows handle release */ }
  }

  /**
   * Pure in-object-store 3-way semantic FUSE using `git merge-tree --write-tree`.
   * Zero temporary worktree on disk!
   */
  fuse(baseWorldId: WorldId, worldA: WorldId, worldB: WorldId, ts?: string): FuseResult {
    const res = this.git(
      ["merge-tree", "--write-tree", "--name-only", `--merge-base=${baseWorldId}`, worldA, worldB],
      { allowFail: true }
    );
    const lines = res.stdout.split(/\r?\n/).filter((l) => l.length > 0);
    if (res.status === 0 && lines.length > 0) {
      const treeHash = lines[0].trim();
      const id = this.git([
        "commit-tree",
        treeHash,
        "-p",
        worldA,
        "-p",
        worldB,
        "-m",
        `fuse: ${worldA.slice(0, 8)} + ${worldB.slice(0, 8)}`,
      ]).stdout.trim();
      const diffOut = this.git(["diff-tree", "--no-commit-id", "--name-only", "-r", baseWorldId, id]).stdout.trim();
      const changedPaths = diffOut ? diffOut.split(/\r?\n/).filter(Boolean) : [];
      return {
        ok: true,
        conflicts: [],
        world: {
          id,
          treeHash,
          parents: [worldA, worldB],
          cause: "fuse",
          changedPaths,
          createdAt: ts ?? new Date().toISOString(),
        },
      };
    }

    // Parse conflicting filenames from merge-tree output
    const conflicts: string[] = [];
    for (const line of lines.slice(1)) {
      if (line.startsWith("CONFLICT ")) continue;
      if (!line.includes("\t") && !line.startsWith("Auto-merging") && line.trim()) {
        conflicts.push(line.trim());
      }
    }
    return {
      ok: false,
      conflicts: Array.from(new Set(conflicts)),
      detail: res.stdout.trim() || res.stderr.trim(),
    };
  }

  listFiles(worldId: WorldId): string[] {
    const out = this.git(["ls-tree", "-r", "--name-only", worldId]).stdout.trim();
    return out ? out.split(/\r?\n/).filter(Boolean) : [];
  }

  readFile(worldId: WorldId, relPath: string): Buffer | null {
    const clean = relPath.replace(/\\/g, "/").replace(/^\.\//, "");
    try {
      return this.gitBuffer(["show", `${worldId}:${clean}`]);
    } catch {
      return null;
    }
  }

  readText(worldId: WorldId, relPath: string): string | null {
    const buf = this.readFile(worldId, relPath);
    return buf ? buf.toString("utf8") : null;
  }

  diffNames(fromWorldId: WorldId, toWorldId: WorldId): Array<{ status: string; path: string }> {
    const out = this.git(["diff", "--name-status", fromWorldId, toWorldId]).stdout.trim();
    if (!out) return [];
    return out
      .split(/\r?\n/)
      .filter(Boolean)
      .map((line) => {
        const [status, ...rest] = line.split("\t");
        return { status, path: rest.join("\t") };
      });
  }

  diffPatch(fromWorldId: WorldId, toWorldId: WorldId, paths?: string[]): string {
    const args = ["diff", "--unified=3", fromWorldId, toWorldId];
    if (paths?.length) args.push("--", ...paths);
    return this.git(args).stdout;
  }

  /**
   * Project a collapsed WorldId back onto the user's real workspace directory
   * with surgical precision (only writing changed files & removing deleted files,
   * never touching `.git/`, `node_modules/`, or ignored files).
   */
  projectToWorkspace(worldId: WorldId, workspacePath: string): { written: string[]; deleted: string[] } {
    const abs = path.resolve(workspacePath);
    fs.mkdirSync(abs, { recursive: true });
    const current = this.capture(abs, { cause: "collapse", label: "pre-project-scan" });
    const changes = this.diffNames(current.id, worldId);
    const written: string[] = [];
    const deleted: string[] = [];

    for (const ch of changes) {
      const targetFile = path.join(abs, ch.path);
      if (ch.status.startsWith("D")) {
        fs.rmSync(targetFile, { force: true });
        deleted.push(ch.path);
      } else {
        const data = this.readFile(worldId, ch.path);
        if (data !== null) {
          fs.mkdirSync(path.dirname(targetFile), { recursive: true });
          fs.writeFileSync(targetFile, data);
          written.push(ch.path);
        }
      }
    }
    return { written, deleted };
  }

  /**
   * Build the ultra-dense S0 Bedrock Topology Skeleton from a WorldId.
   * Extracts file paths + key exported symbols / classes / markdown headings
   * without dumping raw source files into the prefix.
   */
  extractSkeleton(worldId: WorldId, maxFiles = 120): string {
    const files = this.listFiles(worldId);
    const lines: string[] = [`files=${files.length}`];
    const shown = files.slice(0, maxFiles);
    const symbolRegex =
      /^(?:export\s+(?:async\s+)?(?:function|class|interface|type|const)\s+(\w+)|(?:async\s+)?def\s+(\w+)|class\s+(\w+)|#{1,2}\s+(.{1,60}))/;

    for (const rel of shown) {
      const ext = path.extname(rel).toLowerCase();
      if ([".ts", ".tsx", ".js", ".mjs", ".py", ".md", ".css", ".html"].includes(ext)) {
        const txt = this.readText(worldId, rel);
        if (txt && txt.length < 256 * 1024) {
          const syms: string[] = [];
          for (const line of txt.split(/\r?\n/)) {
            const m = symbolRegex.exec(line.trim());
            if (m) {
              const name = (m[1] || m[2] || m[3] || m[4] || "").trim();
              if (name && syms.length < 8) syms.push(name);
            }
          }
          lines.push(syms.length ? `${rel} :: ${syms.join(", ")}` : rel);
          continue;
        }
      }
      lines.push(rel);
    }
    if (files.length > maxFiles) {
      lines.push(`... (+${files.length - maxFiles} more files)`);
    }
    return lines.join("\n");
  }
}
