/**
 * The Obsidian Living Silicon Habitat (`ui/space.js` — `深渊`).
 *
 * ZERO engineer telemetry vomit (`纪元`, `前缀命中`, `整理纪元`).
 * ZERO raw Git hashes (`e7f513`).
 * ZERO clipped or overlapping pastel text boxes.
 *
 * Renders the living non-linear Semantic Lattice behind one-way obsidian glass:
 *   - Pulsing faceted crystalline core (HEAD reality)
 *   - Luminous geometric jewels for distilled crystal strata (diamonds / hexagons / crimson shards)
 *   - Pulsing neon-magenta superposition orbs for active multi-world hunts
 *   - Translucent glowing cyan Semipermeable Immune Membrane visibly holding raw
 *     human sparks OUTSIDE the silicon brain (with emerald absorption beams,
 *     crimson counter-proof deflections, and ash-faded noise)
 *   - Bottom clean World Strip (`初始`, `方案 A`, `方案 B`, `融合`) — 1-click time travel!
 */

import { el } from "./rx.js";

const SVG_NS = "http://www.w3.org/2000/svg";

function svgEl(tag, attrs = {}, children = []) {
  const n = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === null || v === undefined) continue;
    n.setAttribute(k, String(v));
  }
  for (const c of children) {
    if (c) n.appendChild(typeof c === "string" ? document.createTextNode(c) : c);
  }
  return n;
}

/** Measure visual display width (CJK = 12px, ASCII = 7px) so NO pill ever clips or overflows! */
function measureLabelWidth(text, fontSize = 11) {
  let w = 0;
  for (const ch of String(text || "")) {
    w += ch.charCodeAt(0) > 255 ? fontSize * 1.05 : fontSize * 0.62;
  }
  return Math.ceil(w) + 18;
}

function compactTag(text, maxChars = 7) {
  const clean = String(text || "").replace(/\s+/g, " ").trim();
  if (clean.length <= maxChars) return clean;
  return clean.slice(0, maxChars - 1) + "…";
}

function diamondPoints(x, y, r) {
  return `${x},${y - r} ${x + r},${y} ${x},${y + r} ${x - r},${y}`;
}

function hexPoints(x, y, r) {
  const pts = [];
  for (let i = 0; i < 6; i++) {
    const a = (Math.PI / 3) * i - Math.PI / 6;
    pts.push(`${(x + Math.cos(a) * r).toFixed(1)},${(y + Math.sin(a) * r).toFixed(1)}`);
  }
  return pts.join(" ");
}

export function mountSpace(container, store, actions) {
  let selected = null; // { kind: 'cell'|'hole'|'world'|'spark', id }

  const canvasWrap = el("div", { class: "om-space-canvas-wrap" });
  const svg = svgEl("svg", {
    class: "om-space-svg",
    viewBox: "0 0 1000 560",
    preserveAspectRatio: "xMidYMid meet",
  });
  const cardSlot = el("div");
  canvasWrap.appendChild(svg);
  canvasWrap.appendChild(cardSlot);

  const scrubber = el("div", { class: "om-scrubber" });

  container.innerHTML = "";
  container.appendChild(canvasWrap);
  container.appendChild(scrubber);

  function render(app) {
    const ks = app.kernel;
    if (!ks) return;

    const liveCells = (ks.cellOrder || [])
      .map((id) => ks.cells[id])
      .filter((c) => c && (c.status === "live" || c.status === "perturbed"));
    const holes = Object.values(ks.holes || {}).filter((h) => h.state !== "dropped");
    const worlds = Object.values(ks.worlds || {}).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    const sparks = (ks.membraneOrder || []).map((id) => ks.membrane && ks.membrane[id]).filter(Boolean);
    const speciesLabel = new Map((app.species || []).map((s) => [s.id, s.label || s.id]));

    svg.innerHTML = "";
    const cx = 485;
    const cy = 280;

    // SVG Glow & Radial Gradients
    const defs = svgEl("defs", {}, [
      svgEl("radialGradient", { id: "abyss-bg", cx: "48%", cy: "50%", r: "65%" }, [
        svgEl("stop", { offset: "0%", "stop-color": "#1a113b" }),
        svgEl("stop", { offset: "55%", "stop-color": "#090616" }),
        svgEl("stop", { offset: "100%", "stop-color": "#04030a" }),
      ]),
      svgEl("radialGradient", { id: "core-glow", cx: "50%", cy: "50%", r: "50%" }, [
        svgEl("stop", { offset: "0%", "stop-color": "#90f4e4", "stop-opacity": "0.75" }),
        svgEl("stop", { offset: "48%", "stop-color": "#7c4dff", "stop-opacity": "0.24" }),
        svgEl("stop", { offset: "100%", "stop-color": "#7c4dff", "stop-opacity": "0" }),
      ]),
      svgEl("radialGradient", { id: "hole-glow", cx: "50%", cy: "50%", r: "50%" }, [
        svgEl("stop", { offset: "0%", "stop-color": "#ff4fa8", "stop-opacity": "0.6" }),
        svgEl("stop", { offset: "100%", "stop-color": "#ff4fa8", "stop-opacity": "0" }),
      ]),
      svgEl("pattern", { id: "abyss-grid", width: "36", height: "36", patternUnits: "userSpaceOnUse" }, [
        svgEl("path", { d: "M 36 0 L 0 0 0 36", fill: "none", stroke: "#815cdd", "stroke-opacity": "0.10", "stroke-width": "1" }),
      ]),
    ]);
    svg.appendChild(defs);

    // Deep obsidian background + crisp architectural grid
    svg.appendChild(svgEl("rect", { x: 0, y: 0, width: 1000, height: 560, fill: "url(#abyss-bg)" }));
    svg.appendChild(svgEl("rect", { x: 0, y: 0, width: 1000, height: 560, fill: "url(#abyss-grid)" }));

    // Concentric Strata Rings + Outer Semipermeable Immune Membrane Force-Field
    const rings = [
      { r: 88, stroke: "#90f4e4", op: "0.26", width: "1.2", dash: "2 5" },
      { r: 158, stroke: "#8f6aff", op: "0.30", width: "1.2", dash: "4 6" },
      { r: 224, stroke: "#5bb4e2", op: "0.62", width: "2", dash: "10 5" }, // Semipermeable Immune Membrane
    ];
    for (const rg of rings) {
      svg.appendChild(
        svgEl("circle", {
          cx,
          cy,
          r: rg.r,
          fill: "none",
          stroke: rg.stroke,
          "stroke-width": rg.width,
          "stroke-dasharray": rg.dash,
          opacity: rg.op,
        })
      );
    }

    // Subtle membrane barrier label placed cleanly at top of membrane arc (zero collision)
    svg.appendChild(
      svgEl("text", {
        x: cx,
        y: cy - 232,
        fill: "#7fd4ff",
        "font-size": "11",
        "font-weight": "700",
        "letter-spacing": "3",
        "text-anchor": "middle",
        opacity: "0.82",
      }, ["免疫膜"])
    );

    // Deterministic collision-free angular placement for cells, holes, and outer membrane sparks
    const posMap = new Map();
    posMap.set("CORE", { x: cx, y: cy });

    const innerCells = liveCells.filter((c) => c.kind === "axiom");
    const outerCells = liveCells.filter((c) => c.kind !== "axiom");

    innerCells.forEach((c, i) => {
      // Spread cleanly on left/bottom-left/right-lower arcs away from top membrane label
      const ang = (i / Math.max(1, innerCells.length)) * Math.PI * 2 + Math.PI * 0.25;
      posMap.set(c.id, { x: cx + Math.cos(ang) * 88, y: cy + Math.sin(ang) * 88, ang });
    });

    outerCells.forEach((c, i) => {
      const ang = (i / Math.max(1, outerCells.length)) * Math.PI * 2 + Math.PI * 0.72;
      posMap.set(c.id, { x: cx + Math.cos(ang) * 158, y: cy + Math.sin(ang) * 158, ang });
    });

    holes.forEach((h, i) => {
      const ang = (i / Math.max(1, holes.length)) * Math.PI * 1.1 - Math.PI * 0.15;
      const r = 188;
      posMap.set(h.id, { x: cx + Math.cos(ang) * r, y: cy + Math.sin(ang) * r, ang });
    });

    // Place outer Membrane Sparks STRICTLY OUTSIDE the r=224 immune barrier (at x-stretched ellipse rX=320, rY=240)
    sparks.forEach((sp, i) => {
      // Left & right outer quarantine orbits so they NEVER hit top/bottom viewport edges
      const side = i % 2 === 0 ? -1 : 1;
      const rank = Math.floor(i / 2);
      const totalOnSide = Math.ceil(sparks.length / 2);
      const span = Math.min(0.95, 0.35 * Math.max(1, totalOnSide - 1));
      const base = side < 0 ? Math.PI : 0;
      const offset = totalOnSide <= 1 ? 0 : (-span / 2 + (rank / Math.max(1, totalOnSide - 1)) * span);
      const ang = base + offset;
      const rx = 318;
      const ry = 215;
      posMap.set(sp.id, { x: cx + Math.cos(ang) * rx, y: cy + Math.sin(ang) * ry, ang, side });
    });

    // Core glow + causal filaments
    svg.appendChild(svgEl("circle", { cx, cy, r: 78, fill: "url(#core-glow)" }));

    for (const c of innerCells) {
      const p = posMap.get(c.id);
      if (p) {
        svg.appendChild(svgEl("line", { x1: cx, y1: cy, x2: p.x, y2: p.y, stroke: "#90f4e4", "stroke-width": "1.4", opacity: "0.45" }));
      }
    }
    for (const c of outerCells) {
      const p = posMap.get(c.id);
      if (p) {
        svg.appendChild(svgEl("line", { x1: cx, y1: cy, x2: p.x, y2: p.y, stroke: "#9b7bff", "stroke-width": "1", opacity: "0.28" }));
      }
    }

    // Explicit causal edges
    for (const e of Object.values(ks.edges || {})) {
      const a = posMap.get(e.from);
      const b = posMap.get(e.to);
      if (!a || !b) continue;
      svg.appendChild(
        svgEl("line", {
          x1: a.x,
          y1: a.y,
          x2: b.x,
          y2: b.y,
          stroke: e.rel === "falsifies" ? "#ff5b79" : "#90f4e4",
          "stroke-width": "1.5",
          opacity: "0.55",
        })
      );
    }

    // Membrane interaction vectors (absorb beam / challenge deflection / raw hover)
    for (const sp of sparks) {
      const p = posMap.get(sp.id);
      if (!p) continue;
      if (sp.status === "absorbed" && sp.distilledCellId && posMap.has(sp.distilledCellId)) {
        const target = posMap.get(sp.distilledCellId);
        svg.appendChild(
          svgEl("line", {
            x1: p.x,
            y1: p.y,
            x2: target.x,
            y2: target.y,
            stroke: "#48f09c",
            "stroke-width": "1.6",
            "stroke-dasharray": "5 3",
            opacity: "0.7",
          })
        );
      } else if (sp.status === "challenged") {
        // Deflection arc stopping at the r=224 membrane wall!
        const ang = Math.atan2(p.y - cy, p.x - cx);
        const mx = cx + Math.cos(ang) * 224;
        const my = cy + Math.sin(ang) * 224;
        svg.appendChild(
          svgEl("line", {
            x1: p.x,
            y1: p.y,
            x2: mx,
            y2: my,
            stroke: "#ff5b79",
            "stroke-width": "1.8",
            opacity: "0.75",
          })
        );
        svg.appendChild(svgEl("circle", { cx: mx, cy: my, r: 4, fill: "#ff5b79" }));
      }
    }

    // Center Crystal Core (current reality — zero raw git hash!)
    const coreLabel = compactTag(ks.title || "现实", 6);
    const coreG = svgEl("g", { style: "cursor:pointer" }, [
      svgEl("polygon", {
        points: diamondPoints(cx, cy, 34),
        fill: "#0f1e2e",
        stroke: "#90f4e4",
        "stroke-width": "2.4",
      }),
      svgEl("polygon", {
        points: diamondPoints(cx, cy, 22),
        fill: "rgba(144, 244, 228, 0.14)",
        stroke: "#90f4e4",
        "stroke-width": "1",
        opacity: "0.8",
      }),
      svgEl("text", {
        x: cx,
        y: cy + 4,
        fill: "#e9fffb",
        "font-size": "11",
        "font-weight": "700",
        "text-anchor": "middle",
      }, [coreLabel]),
    ]);
    coreG.addEventListener("click", () => {
      selected = { kind: "world", id: ks.headWorldId };
      render(store.get());
    });
    svg.appendChild(coreG);

    // Helper: crisp auto-sized dark-glass tag pill that NEVER clips text
    function appendPillTag(parent, x, y, text, borderColor, textColor = "#eef2ff", align = "middle") {
      const w = measureLabelWidth(text, 11);
      const rx = align === "start" ? x : align === "end" ? x - w : x - w / 2;
      parent.appendChild(
        svgEl("rect", {
          x: rx,
          y: y - 10,
          width: w,
          height: 20,
          fill: "rgba(10, 7, 24, 0.92)",
          stroke: borderColor,
          "stroke-width": "1.2",
        })
      );
      parent.appendChild(
        svgEl("text", {
          x: rx + w / 2,
          y: y + 4,
          fill: textColor,
          "font-size": "11",
          "text-anchor": "middle",
        }, [text])
      );
    }

    // Draw Distilled Semantic Crystal Jewels
    for (const c of liveCells) {
      const p = posMap.get(c.id);
      if (!p) continue;
      const isSel = selected && selected.kind === "cell" && selected.id === c.id;
      const color = c.status === "perturbed"
        ? "#fffb83"
        : c.kind === "axiom"
          ? "#90f4e4"
          : c.kind === "falsification"
            ? "#ff5b79"
            : c.kind === "perceptual"
              ? "#48f09c"
              : "#b38eff";

      const shape = c.kind === "axiom"
        ? svgEl("polygon", {
            points: diamondPoints(p.x, p.y, 11),
            fill: "#0d0920",
            stroke: isSel ? "#ffffff" : color,
            "stroke-width": isSel ? "2.6" : "2",
          })
        : svgEl("polygon", {
            points: hexPoints(p.x, p.y, 10),
            fill: "#0d0920",
            stroke: isSel ? "#ffffff" : color,
            "stroke-width": isSel ? "2.6" : "2",
          });

      const g = svgEl("g", { style: "cursor:pointer" }, [
        shape,
        svgEl("circle", { cx: p.x, cy: p.y, r: 3.5, fill: color }),
      ]);
      const tag = compactTag(c.statement, 6);
      const labelY = p.y >= cy ? p.y + 24 : p.y - 22;
      appendPillTag(g, p.x, labelY, tag, isSel ? "#ffffff" : color);

      g.addEventListener("click", () => {
        selected = { kind: "cell", id: c.id };
        render(store.get());
      });
      svg.appendChild(g);
    }

    // Draw Active / Superposed Holes (Pulsing Magenta Beacons + Orbiting Candidate Dots)
    for (const h of holes) {
      const p = posMap.get(h.id);
      if (!p) continue;
      const isClosed = h.state === "closed";
      const isRace = h.candidates && h.candidates.length >= 2;
      const isSel = selected && selected.kind === "hole" && selected.id === h.id;
      const stroke = isClosed ? "#48f09c" : "#ff4fa8";

      const kids = [];
      if (!isClosed) {
        kids.push(svgEl("circle", { cx: p.x, cy: p.y, r: 34, fill: "url(#hole-glow)" }));
        kids.push(
          svgEl("circle", {
            cx: p.x,
            cy: p.y,
            r: 22,
            fill: "none",
            stroke,
            "stroke-width": "1.2",
            "stroke-dasharray": "3 3",
            opacity: "0.85",
          })
        );
      }
      kids.push(
        svgEl("circle", {
          cx: p.x,
          cy: p.y,
          r: 14,
          fill: "#160926",
          stroke: isSel ? "#ffffff" : stroke,
          "stroke-width": isSel ? "2.8" : "2.2",
        })
      );
      kids.push(
        svgEl("text", {
          x: p.x,
          y: p.y + 4,
          fill: "#ffffff",
          "font-size": "11",
          "font-weight": "700",
          "text-anchor": "middle",
        }, [isClosed ? "✓" : isRace ? String(h.candidates.length) : "●"])
      );

      // Orbiting satellite dots for competing worlds (A, B...)
      if (isRace) {
        h.candidates.forEach((cand, idx) => {
          const sa = -Math.PI * 0.4 + idx * 1.1;
          const sx = p.x + Math.cos(sa) * 26;
          const sy = p.y + Math.sin(sa) * 26;
          kids.push(
            svgEl("circle", {
              cx: sx,
              cy: sy,
              r: 6,
              fill: cand.energy === 0 ? "#90f4e4" : "#fffb83",
              stroke: "#090616",
              "stroke-width": "1.5",
            })
          );
        });
      }

      const g = svgEl("g", { style: "cursor:pointer" }, kids);
      appendPillTag(g, p.x, p.y + 34, compactTag(h.title, 6), isSel ? "#ffffff" : stroke, "#ffd9ee");
      g.addEventListener("click", () => {
        selected = { kind: "hole", id: h.id };
        render(store.get());
      });
      svg.appendChild(g);
    }

    // Draw Quarantined Outer Membrane Sparks (strictly outside r=224 barrier)
    for (const sp of sparks) {
      const p = posMap.get(sp.id);
      if (!p) continue;
      const isSel = selected && selected.kind === "spark" && selected.id === sp.id;
      const color = sp.status === "absorbed"
        ? "#48f09c"
        : sp.status === "challenged"
          ? "#ff5b79"
          : sp.status === "shed"
            ? "#6e6888"
            : "#7fd4ff";
      const opacity = sp.status === "shed" ? "0.48" : "0.95";
      const tag = compactTag(sp.text, 7);
      const w = measureLabelWidth(tag, 11) + 14;
      const gx = p.side < 0 ? Math.max(16, p.x - w / 2) : Math.min(984 - w, p.x - w / 2);

      const g = svgEl("g", { style: "cursor:pointer", opacity }, [
        svgEl("rect", {
          x: gx,
          y: p.y - 13,
          width: w,
          height: 26,
          fill: "rgba(9, 14, 28, 0.90)",
          stroke: isSel ? "#ffffff" : color,
          "stroke-width": isSel ? "2.4" : "1.6",
          "stroke-dasharray": sp.status === "raw" ? "5 3" : "",
        }),
        svgEl("circle", { cx: gx + 10, cy: p.y, r: 3.5, fill: color }),
        svgEl("text", {
          x: gx + 19,
          y: p.y + 4,
          fill: sp.status === "shed" ? "#9891b3" : "#dff5ff",
          "font-size": "11",
          "text-anchor": "start",
        }, [tag]),
      ]);
      g.addEventListener("click", () => {
        selected = { kind: "spark", id: sp.id };
        render(store.get());
      });
      svg.appendChild(g);
    }

    // Clean Dark-Glass Inspector Card (only when a node is clicked)
    cardSlot.innerHTML = "";
    if (selected) {
      let title = "";
      let bodyKids = [];
      if (selected.kind === "cell" && ks.cells[selected.id]) {
        const c = ks.cells[selected.id];
        title = c.kind === "axiom" ? "晶体" : c.kind === "falsification" ? "反证" : "实测";
        bodyKids = [el("p", { class: "om-selectable", text: c.statement })];
        if (c.anchor && c.anchor.path) {
          bodyKids.push(
            el("button", {
              class: "ngo-btn primary",
              type: "button",
              text: "去现场",
              onClick: () => actions.jumpToFile(c.anchor.path),
            })
          );
        }
      } else if (selected.kind === "spark" && ks.membrane && ks.membrane[selected.id]) {
        const sp = ks.membrane[selected.id];
        const sMap = { raw: "隔离中", absorbed: "已提纯", challenged: "已反证", shed: "已滤除" };
        title = `免疫膜 · ${sMap[sp.status] || sp.status}`;
        bodyKids = [el("p", { class: "om-selectable", text: sp.text })];
        if (sp.note) bodyKids.push(el("p", { class: "om-muted-note", text: sp.note }));
      } else if (selected.kind === "hole" && ks.holes[selected.id]) {
        const h = ks.holes[selected.id];
        title = compactTag(h.title, 14);
        bodyKids = [el("p", { class: "om-selectable", text: h.intent })];
        if (h.candidates && h.candidates.length > 0) {
          const letters = ["A", "B", "C", "D"];
          h.candidates.forEach((cand, idx) => {
            bodyKids.push(
              el("div", { class: "om-card-row" }, [
                el("span", { text: `方案 ${letters[idx] || idx + 1}` }),
                el("button", {
                  class: "ngo-btn",
                  type: "button",
                  text: "看现场",
                  onClick: () => actions.previewWorldAndStage(cand.worldId),
                }),
                el("button", {
                  class: "ngo-btn primary",
                  type: "button",
                  text: "留这个",
                  onClick: () => actions.collapseWorld(h.id, cand.worldId),
                }),
              ])
            );
          });
        }
      } else if (selected.kind === "world" && ks.worlds[selected.id]) {
        const w = ks.worlds[selected.id];
        title = w.label || "现实快照";
        bodyKids = [
          el("div", { class: "om-card-row" }, [
            el("button", {
              class: "ngo-btn",
              type: "button",
              text: "看现场",
              onClick: () => actions.previewWorldAndStage(w.id),
            }),
            w.id !== ks.headWorldId
              ? el("button", {
                  class: "ngo-btn primary",
                  type: "button",
                  text: "从此分叉",
                  onClick: () => actions.branchWorld(w.id),
                })
              : null,
          ]),
        ];
      }

      if (title) {
        cardSlot.appendChild(
          el("div", { class: "om-node-card ngo-window" }, [
            el("div", { class: "ngo-titlebar" }, [
              el("span", { class: "ngo-title", text: title }),
              el("div", { class: "ngo-winbtns" }, [
                el("button", {
                  class: "ngo-winbtn close",
                  type: "button",
                  onClick: () => { selected = null; render(store.get()); },
                }),
              ]),
            ]),
            el("div", { class: "ngo-window-body" }, bodyKids),
          ])
        );
      }
    }

    // Bottom World Time-Travel Strip (ZERO raw git hashes!)
    scrubber.innerHTML = "";
    worlds.forEach((w, i) => {
      const isHead = w.id === ks.headWorldId;
      const isSel = (app.previewWorldId || ks.headWorldId) === w.id;
      const fallbackName = i === 0 ? "初始" : w.speciesId ? (speciesLabel.get(w.speciesId) || `分支 ${i}`) : `现实 ${i}`;
      const label = w.label || fallbackName;
      scrubber.appendChild(
        el("button", {
          class: `om-world-chip${isHead ? " head" : ""}${isSel ? " selected" : ""}`,
          type: "button",
          text: label,
          onClick: () => {
            selected = { kind: "world", id: w.id };
            render(store.get());
          },
        })
      );
    });
  }

  return {
    render,
    focus(kind, id) {
      selected = { kind, id };
      render(store.get());
    },
  };
}
