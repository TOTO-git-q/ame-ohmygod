/**
 * The Obsidian Living Silicon Habitat (`ui/space.js` — `深渊`).
 *
 * Interactive Zoom/Pan Semantic Lattice & Immune Membrane Map:
 *   - Mouse-wheel zoom + drag-to-pan + 1-click Reset View
 *   - Pulsing faceted crystalline core (HEAD reality)
 *   - Luminous geometric jewels for distilled crystal strata
 *   - Pulsing neon-magenta superposition orbs for active multi-world hunts
 *   - Translucent glowing cyan Semipermeable Immune Membrane visibly holding raw
 *     human sparks OUTSIDE the silicon brain (with emerald absorption beams,
 *     crimson counter-proof deflections + 1-click `看反证现场`, and ash-faded noise)
 *   - Bottom clean World Strip with 1-click preview / Diff / branch time-travel!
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
  let zoom = 1;
  let panX = 0;
  let panY = 0;

  const canvasWrap = el("div", { class: "om-space-canvas-wrap" });
  const svg = svgEl("svg", {
    class: "om-space-svg",
    viewBox: "0 0 1000 560",
    preserveAspectRatio: "xMidYMid meet",
  });
  const cardSlot = el("div");

  const zoomControls = el("div", { class: "om-space-zoom" }, [
    el("button", {
      class: "om-zoom-btn",
      type: "button",
      title: "放大",
      text: "+",
      onClick: () => { zoom = Math.min(2.4, zoom * 1.18); applyViewBox(); },
    }),
    el("button", {
      class: "om-zoom-btn",
      type: "button",
      title: "缩小",
      text: "−",
      onClick: () => { zoom = Math.max(0.65, zoom / 1.18); applyViewBox(); },
    }),
    el("button", {
      class: "om-zoom-btn",
      type: "button",
      title: "重置视角",
      text: "◎",
      onClick: () => { zoom = 1; panX = 0; panY = 0; applyViewBox(); },
    }),
  ]);

  function applyViewBox() {
    const w = 1000 / zoom;
    const h = 560 / zoom;
    const x = (1000 - w) / 2 - panX;
    const y = (560 - h) / 2 - panY;
    svg.setAttribute("viewBox", `${x.toFixed(1)} ${y.toFixed(1)} ${w.toFixed(1)} ${h.toFixed(1)}`);
  }

  // Smooth wheel zoom & drag pan on the Living Abyss
  svg.addEventListener("wheel", (ev) => {
    ev.preventDefault();
    const factor = ev.deltaY < 0 ? 1.1 : 0.91;
    zoom = Math.max(0.65, Math.min(2.4, zoom * factor));
    applyViewBox();
  }, { passive: false });

  let panning = false;
  let lastPt = null;
  svg.addEventListener("pointerdown", (ev) => {
    if (ev.target && ev.target.closest && ev.target.closest("[data-node]")) return;
    panning = true;
    lastPt = { x: ev.clientX, y: ev.clientY };
    svg.setPointerCapture(ev.pointerId);
  });
  svg.addEventListener("pointermove", (ev) => {
    if (!panning || !lastPt) return;
    const rect = svg.getBoundingClientRect();
    if (rect.width <= 0) return;
    const scale = (1000 / zoom) / rect.width;
    panX += (ev.clientX - lastPt.x) * scale;
    panY += (ev.clientY - lastPt.y) * scale;
    lastPt = { x: ev.clientX, y: ev.clientY };
    applyViewBox();
  });
  const stopPan = () => { panning = false; lastPt = null; };
  svg.addEventListener("pointerup", stopPan);
  svg.addEventListener("pointercancel", stopPan);

  canvasWrap.appendChild(svg);
  canvasWrap.appendChild(zoomControls);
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

    svg.appendChild(svgEl("rect", { x: -400, y: -300, width: 1800, height: 1160, fill: "url(#abyss-bg)" }));
    svg.appendChild(svgEl("rect", { x: -400, y: -300, width: 1800, height: 1160, fill: "url(#abyss-grid)" }));

    const rings = [
      { r: 88, stroke: "#90f4e4", op: "0.26", width: "1.2", dash: "2 5" },
      { r: 158, stroke: "#8f6aff", op: "0.30", width: "1.2", dash: "4 6" },
      { r: 224, stroke: "#5bb4e2", op: "0.62", width: "2", dash: "10 5" },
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

    const posMap = new Map();
    posMap.set("CORE", { x: cx, y: cy });

    const innerCells = liveCells.filter((c) => c.kind === "axiom");
    const outerCells = liveCells.filter((c) => c.kind !== "axiom");

    innerCells.forEach((c, i) => {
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

    sparks.forEach((sp, i) => {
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

    const coreLabel = compactTag(ks.title || "现实", 6);
    const coreG = svgEl("g", { "data-node": "core", style: "cursor:pointer" }, [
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

      const g = svgEl("g", { "data-node": c.id, style: "cursor:pointer" }, [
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

      const g = svgEl("g", { "data-node": h.id, style: "cursor:pointer" }, kids);
      appendPillTag(g, p.x, p.y + 34, compactTag(h.title, 6), isSel ? "#ffffff" : stroke, "#ffd9ee");
      g.addEventListener("click", () => {
        selected = { kind: "hole", id: h.id };
        render(store.get());
      });
      svg.appendChild(g);
    }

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

      const g = svgEl("g", { "data-node": sp.id, style: "cursor:pointer", opacity }, [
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

    applyViewBox();

    // Node Inspector Card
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
        if (sp.counterWorldId && ks.worlds && ks.worlds[sp.counterWorldId]) {
          bodyKids.push(
            el("button", {
              class: "ngo-btn primary",
              type: "button",
              text: "看反证现场",
              onClick: () => actions.previewWorldAndStage(sp.counterWorldId, "preview"),
            })
          );
        }
      } else if (selected.kind === "hole" && ks.holes[selected.id]) {
        const h = ks.holes[selected.id];
        title = compactTag(h.title, 14);
        bodyKids = [el("p", { class: "om-selectable", text: h.intent })];
        if (h.candidates && h.candidates.length > 0) {
          const letters = ["A", "B", "C", "D"];
          h.candidates.forEach((cand, idx) => {
            const spName = speciesLabel.get(cand.speciesId) || "";
            bodyKids.push(
              el("div", { class: "om-card-row" }, [
                el("span", { text: `方案 ${letters[idx] || idx + 1}${spName ? ` · ${spName}` : ""}` }),
                el("button", {
                  class: "ngo-btn",
                  type: "button",
                  text: "看现场",
                  onClick: () => actions.previewWorldAndStage(cand.worldId, "preview"),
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
          w.changedPaths && w.changedPaths.length
            ? el("p", { class: "om-muted-note", text: `改动：${w.changedPaths.slice(0, 4).join("、")}` })
            : null,
          el("div", { class: "om-card-row" }, [
            el("button", {
              class: "ngo-btn",
              type: "button",
              text: "看现场",
              onClick: () => actions.previewWorldAndStage(w.id, "preview"),
            }),
            el("button", {
              class: "ngo-btn",
              type: "button",
              text: "看改动",
              onClick: () => actions.previewWorldAndStage(w.id, "diff"),
            }),
            w.id !== ks.headWorldId
              ? el("button", {
                  class: "ngo-btn primary",
                  type: "button",
                  text: "回退到此版",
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

    // Bottom World Time-Travel Strip (zero raw git hashes!)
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
