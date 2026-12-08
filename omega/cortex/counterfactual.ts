/**
 * Counterfactual & Anti-Cheating Oracle (`omega/cortex/counterfactual.ts`).
 *
 * Catches three classic failure modes that ordinary unit tests miss:
 *   1. `test_weakening`: deleting tests, dropping assertions, or adding `.skip`
 *   2. `literal_leak`: hardcoding test-only secret literals into production code
 *   3. `input_mutate`: running an independent counterfactual verification command
 */

import type { ProbeSpec, Proof, WorldNode } from "../core/types.ts";
import { hashProbe, proofKey } from "../core/reducer.ts";
import type { WorldStore } from "../reality/worldstore.ts";
import { runShellProbe } from "./shell.ts";

const TEST_FILE_RE = /(?:^|\/)(?:tests?|__tests__|specs?)\/|\.(?:test|spec)\.[a-z0-9]+$|_test\.go$|test_[^/]+\.py$/i;
const ASSERT_RE = /\b(assert(?:\.\w+)?|expect\s*\(|toBe|toEqual|strictEqual|deepStrictEqual|assertEquals|assertEqual)\b/g;
const SKIP_RE = /\b(it\.skip|test\.skip|describe\.skip|xit|xdescribe|@pytest\.mark\.skip|@unittest\.skip|t\.Skip)\b/;

export interface CounterfactualOptions {
  worldStore: WorldStore;
  world: WorldNode;
  parentWorld?: WorldNode | null;
  sandboxDir?: string;
  probe: Extract<ProbeSpec, { kind: "counterfactual" }>;
}

interface ParsedFileDiff {
  path: string;
  added: string[];
  removed: string[];
}

function parseUnifiedDiff(diffText: string): ParsedFileDiff[] {
  const files: ParsedFileDiff[] = [];
  let current: ParsedFileDiff | null = null;
  for (const line of diffText.split(/\r?\n/)) {
    if (line.startsWith("diff --git ")) {
      const m = /\sb\/(.+)$/.exec(line);
      current = { path: m ? m[1] : "", added: [], removed: [] };
      files.push(current);
      continue;
    }
    if (!current) continue;
    if (line.startsWith("+++ b/")) {
      current.path = line.slice(6);
      continue;
    }
    if (line.startsWith("--- ") || line.startsWith("@@")) continue;
    if (line.startsWith("+")) current.added.push(line.slice(1));
    else if (line.startsWith("-")) current.removed.push(line.slice(1));
  }
  return files;
}

export async function runCounterfactualProbe(opts: CounterfactualOptions): Promise<Proof> {
  const key = proofKey(opts.world.treeHash, opts.probe);
  const probeHash = hashProbe(opts.probe);
  const now = new Date().toISOString();

  if (opts.probe.mode === "input_mutate") {
    if (!opts.sandboxDir || !opts.probe.target) {
      return {
        key,
        treeHash: opts.world.treeHash,
        probeHash,
        probe: opts.probe,
        verdict: "undecided",
        energy: 0.5,
        evidence: { summary: "input_mutate requires sandboxDir and counterfactual command in probe.target" },
        computedAt: now,
      };
    }
    const shellRes = await runShellProbe({
      cwd: opts.sandboxDir,
      world: opts.world,
      probe: { kind: "shell", command: opts.probe.target },
    });
    return {
      ...shellRes,
      key,
      probeHash,
      probe: opts.probe,
      evidence: {
        ...shellRes.evidence,
        summary: `counterfactual(input_mutate): ${shellRes.evidence.summary}`,
      },
    };
  }

  const baseId = opts.parentWorld?.id ?? opts.world.parents[0];
  if (!baseId) {
    return {
      key,
      treeHash: opts.world.treeHash,
      probeHash,
      probe: opts.probe,
      verdict: "proven",
      energy: 0,
      evidence: { summary: `counterfactual(${opts.probe.mode}): root world, no parent diff` },
      computedAt: now,
    };
  }

  const diffText = opts.worldStore.diffPatch(baseId, opts.world.id);
  const files = parseUnifiedDiff(diffText);

  if (opts.probe.mode === "test_weakening") {
    const violations: string[] = [];
    for (const f of files) {
      if (!TEST_FILE_RE.test(f.path)) continue;
      const addedAsserts = f.added.reduce((acc, l) => acc + (l.match(ASSERT_RE)?.length ?? 0), 0);
      const removedAsserts = f.removed.reduce((acc, l) => acc + (l.match(ASSERT_RE)?.length ?? 0), 0);
      if (removedAsserts > addedAsserts) {
        violations.push(`${f.path}: net assertion drop (-${removedAsserts} vs +${addedAsserts})`);
      }
      for (const l of f.added) {
        if (SKIP_RE.test(l)) {
          violations.push(`${f.path}: introduced test skip (${l.trim().slice(0, 80)})`);
        }
      }
    }
    const ok = violations.length === 0;
    return {
      key,
      treeHash: opts.world.treeHash,
      probeHash,
      probe: opts.probe,
      verdict: ok ? "proven" : "violated",
      energy: ok ? 0 : Math.min(1, violations.length),
      evidence: {
        summary: ok
          ? "counterfactual(test_weakening): no test assertions weakened or skipped"
          : `counterfactual(test_weakening): ${violations.join("; ")}`,
        metrics: { violationCount: violations.length },
      },
      computedAt: now,
    };
  }

  // literal_leak: flag if target canary string(s) appear verbatim in newly added non-test code
  const canary = (opts.probe.target ?? "").trim();
  const leaks: string[] = [];
  if (canary) {
    for (const f of files) {
      if (TEST_FILE_RE.test(f.path)) continue;
      for (const l of f.added) {
        if (l.includes(canary)) {
          leaks.push(`${f.path}: literal leak matched "${canary.slice(0, 40)}"`);
        }
      }
    }
  }
  const ok = leaks.length === 0;
  return {
    key,
    treeHash: opts.world.treeHash,
    probeHash,
    probe: opts.probe,
    verdict: ok ? "proven" : "violated",
    energy: ok ? 0 : Math.min(1, leaks.length),
    evidence: {
      summary: ok
        ? "counterfactual(literal_leak): no hardcoded test canary detected in production diff"
        : `counterfactual(literal_leak): ${leaks.join("; ")}`,
      metrics: { leakCount: leaks.length },
    },
    computedAt: now,
  };
}
