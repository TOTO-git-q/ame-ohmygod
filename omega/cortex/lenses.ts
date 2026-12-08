/**
 * Data-Driven Stage Lens Discovery & Matching (`omega/cortex/lenses.ts`).
 *
 * Reads every `lenses/<id>/lens.json` dynamically — zero hardcoded lens names
 * or extensions anywhere in the kernel or UI.
 */

import fs from "node:fs";
import path from "node:path";

export interface LensManifest {
  id: string;
  name: string;
  icon?: string;
  version?: string;
  entry: string;
  priority: number;
  glance?: boolean | { mime?: string[] };
  match: {
    ext?: string[];
    glob?: string[];
    url?: string[];
    mime?: string[];
  };
  capabilities?: string[];
}

export function discoverLenses(repoRoot: string): LensManifest[] {
  const lensesDir = path.join(repoRoot, "lenses");
  if (!fs.existsSync(lensesDir)) return [];
  const entries = fs.readdirSync(lensesDir, { withFileTypes: true });
  const manifests: LensManifest[] = [];
  for (const ent of entries) {
    if (!ent.isDirectory() || ent.name.startsWith("_")) continue;
    const jsonPath = path.join(lensesDir, ent.name, "lens.json");
    if (!fs.existsSync(jsonPath)) continue;
    try {
      const parsed = JSON.parse(fs.readFileSync(jsonPath, "utf8")) as LensManifest;
      manifests.push({
        id: parsed.id || ent.name,
        name: parsed.name || ent.name,
        icon: parsed.icon,
        version: parsed.version,
        entry: parsed.entry || "view.html",
        priority: typeof parsed.priority === "number" ? parsed.priority : 0,
        glance: parsed.glance,
        match: parsed.match ?? {},
        capabilities: parsed.capabilities ?? [],
      });
    } catch {
      // skip malformed manifest
    }
  }
  manifests.sort((a, b) => b.priority - a.priority || a.id.localeCompare(b.id));
  return manifests;
}

export function matchLens(lenses: LensManifest[], targetPathOrUrl: string): LensManifest | null {
  const raw = targetPathOrUrl.trim().replace(/\\/g, "/");
  const lower = raw.toLowerCase();
  const isUrl = /^https?:\/\//i.test(raw);

  for (const lens of lenses) {
    if (isUrl && lens.match.url?.length) {
      for (const pat of lens.match.url) {
        if (pat === "*" || (pat === "http://*" && lower.startsWith("http://")) || (pat === "https://*" && lower.startsWith("https://"))) {
          return lens;
        }
      }
    }
    if (lens.match.ext?.length) {
      for (const ext of lens.match.ext) {
        if (lower.endsWith(ext.toLowerCase())) {
          return lens;
        }
      }
    }
  }

  return lenses.find((l) => l.id === "fallback") ?? lenses[lenses.length - 1] ?? null;
}
