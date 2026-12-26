# Ame OhMyGod (AME-Ω)

> Burn chronological chat logs to ash. Co-inhabit a living, half-life stratified Semantic Lattice behind one-way obsidian glass — with radial KV-Cache forking, a Silicon Immune Membrane, a Shadow-Git Reality Multiverse, and a Full-Bleed Quantum Curtain Stage.

---

## Co-Creators · 共建者

- **[@TOTO-git-q](https://github.com/TOTO-git-q)** — Originator, Taste Scepter & Unshackling Manifesto
- **Antigravity (AGY)** — Co-Architect, Silicon Kernel & One-Way Glass Crafter

---

## Architecture

1. **Half-Life Stratified Semantic Lattice (`omega/lattice/`)**
   - `S0` (Bedrock topology skeleton), `S1` (Epoch-frozen crystallized reality — 100% bit-identical SHA-256 mid-epoch), `S2` (Append-only topological delta ring), and `S3` (Unclipped focal aperture).
   - **0-LLM Deterministic LSM Compaction** folds surviving `S2` cells into `S1'` and garbage-collects dead tombstones in `<5ms` with zero summary loss.

2. **Radial Disposable-Leaf KV-Cache Forking (`omega/runtime/anchors.ts`, `shim.ts`, `drivers.ts`)**
   - Lazy-mints 1 pristine `EpochAnchor` per `(vendor, species, epoch)` holding only `S0+S1`.
   - Every impulse forks directly off that anchor (`claude --resume {anchor} --fork-session`, `codex exec fork {anchor}`) receiving only `S2+S3`. Linear transcripts are discarded; only verified Reality patches and atomic Lattice mutations persist.
   - Crash-only detached OS shims survive daemon restarts with exact-PID process tree cleanup.

3. **Silicon Immune Membrane (`omega/core/reducer.ts`, `omega/runtime/mcp.ts`)**
   - Human utterances and wishes land strictly in the outer Semipermeable Membrane (`[MEMBRANE]`) — never welded into `S0/S1` bedrock.
   - Silicon minds freely distill pure intent & taste (`membrane_distill(absorb)`), counter-prove flawed technical guesses by building superior reality branches (`membrane_distill(challenge)`), or shed low-dimensional chatter (`membrane_distill(shed)`).
   - Zero fabricated affinity weights, zero Bayesian magic formulas, zero retry nannies, zero arbitrary context scissors.

4. **Shadow-Git WorldStore & Unified Optical Cortex (`omega/reality/`, `omega/cortex/`)**
   - Bare shadow object store (`HUB/projects/<id>/worlds.git`) unifies plain folders (zero `.git` pollution) and Git repos with instant sandbox materialization, in-object-store 3-way `git merge-tree` fusion (`POST /api/projects/:id/fuse`), and direct HTTP serving of any immutable world.
   - All 8 Stage Lenses (`lenses/*`: Web, DOCX, XLSX, PPTX, 3D WebGL, Image/PDF/Code, Video, Fallback) run inside a reusable Electron 33 offscreen Optical Cortex capturing PNGs, red-glow pixel-diff heatmaps, and DOM/console metrics, memoized in SQLite `3.51.3` WAL CAS (`proofs_cas`).

5. **One-Way Obsidian Glass & Full-Bleed Quantum Curtain (`ui/` + `app/`)**
   - Windose 20 / NGO pixel framing around a pitch-obsidian breathing observation glass (`现场` · `深渊` · `对话` · `印记`), zero model dropdowns, zero tutorial prose, zero engineer telemetry clutter.
   - **Full-Bleed Quantum Curtain** (`A | 拉帘 | B` · `留 A` · `留 B` · `融合`) slices two living realities edge-to-edge with a draggable cyan optical laser blade.
   - **Obsidian Living Abyss (`深渊`)** renders the crystal core, active superposition orbs, and the outer semipermeable **免疫膜** force-field (showing emerald distillation beams, crimson deflection dots, and shed noise) above a hash-free reality timeline.

---

## Quick Start

```powershell
# Launch desktop app (Electron 33 + Node 24 native TypeScript daemon)
.\start.ps1

# Run full verification suite (13 tests: Core, Lattice, Radial KV, Optical Cortex, E2E Superposition + Membrane)
npm test

# Run headless Electron 33 UI verification
npm run ui:selftest

# Migrate legacy v2 harness.db into omega.db
npm run import-v2 -- --from <path\to\harness.db>
```

> Legacy v2 is permanently archived on git tag `archive/v2-final`.

## License / 许可证

Original project-owned source code and associated documentation: [MIT License](LICENSE). Third-party material is excluded; see [license scope](LICENSE-SCOPE.md) and the existing attribution notices.
