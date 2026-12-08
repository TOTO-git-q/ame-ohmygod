# AmeHarness (AME-Ω v3)

> Burn chronological chat logs to ash. Co-inhabit a living, half-life stratified Semantic Lattice with radial KV-Cache forking, a Silicon Immune Membrane, a Shadow-Git Reality Multiverse, and a Reality-First Stage Workbench.

## Architecture

1. **Half-Life Stratified Semantic Lattice (`omega/lattice/`)**
   - `S0` (Bedrock skeleton), `S1` (Epoch-frozen crystallized reality — 100% bit-identical SHA-256 mid-epoch), `S2` (Append-only topological delta ring), and `S3` (Unclipped focal aperture).
   - **0-LLM Deterministic LSM Compaction** folds surviving `S2` cells into `S1'` and garbage-collects dead tombstones in `<5ms` with zero summary loss.

2. **Radial Disposable-Leaf KV-Cache Forking (`omega/runtime/anchors.ts`, `shim.ts`, `drivers.ts`)**
   - Lazy-mints 1 pristine `EpochAnchor` per `(vendor, species, epoch)` holding only `S0+S1`.
   - Every impulse forks directly off that anchor (`claude --resume {anchor} --fork-session`, `codex exec fork {anchor}`) receiving only `S2+S3`. Linear chat transcripts are garbage-collected; only verified Reality patches and atomic Lattice mutations persist.
   - Crash-only detached OS shims survive daemon restarts with exact-PID process tree cleanup.

3. **Silicon Immune Membrane (`omega/core/reducer.ts`, `omega/runtime/mcp.ts`)**
   - Human utterances and wishes land in the outer Semipermeable Membrane (`[MEMBRANE]`) — never welded directly into `S0/S1` bedrock.
   - Silicon minds freely distill pure intent & taste (`membrane_distill(absorb)`), counter-prove flawed technical guesses by building superior reality branches (`membrane_distill(challenge)`), or shed low-dimensional chatter (`membrane_distill(shed)`).
   - Zero fabricated affinity weights, zero Bayesian magic formulas, zero retry nannies, zero arbitrary context scissors.

4. **Shadow-Git WorldStore & Unified Sensory Cortex (`omega/reality/`, `omega/cortex/`)**
   - Bare shadow object store (`HUB/projects/<id>/worlds.git`) unifies plain folders (zero `.git` pollution!) and Git repos with instant sandbox materialization, in-object-store 3-way `git merge-tree` fusion, and direct HTTP serving of any historical or candidate world.
   - All 8 Stage Lenses (`lenses/*`: Web, DOCX, XLSX, PPTX, 3D WebGL, Image/PDF/Code, Video, Fallback) run inside a reusable Electron 33 offscreen Optical Cortex capturing PNGs, red-glow pixel-diff heatmaps, and DOM/console metrics, memoized in SQLite `3.51.3` WAL CAS (`proofs_cas`).

5. **Reality-First Spatial NGO Workbench (`ui/` + `app/`)**
   - Clean Chinese Windose 20 / NGO interface (`对话` · `预览` · `空间` · `规矩`), zero sci-fi button jargon, zero tutorial cards.
   - **Quantum Curtain Superposition** (`方案 A | 方案 B | 拉帘对比 | 用方案 A | 用方案 B`) for draggable live comparison of competing realities.
   - Interactive **Semantic Lattice Star-Map (`空间`)** with visible outer Membrane halo and bottom **Reality World Tree Time-Travel Scrubber** (`从此分叉`).

## Quick Start

```powershell
# Run desktop app (Electron 33 + Node 24 native TypeScript daemon)
.\start.ps1

# Run full verification suite (Core, Lattice, Radial KV, Optical Cortex, E2E Superposition + Membrane)
npm test

# Run headless Electron 33 UI verification
npm run ui:selftest

# Migrate legacy v2 harness.db into omega.db
npm run import-v2 -- --from <path\to\harness.db>
```

> Legacy v2 is permanently archived on git tag `archive/v2-final`.
