/**
 * Interactive Semantic Lattice Star-Map & World Time-Travel Scrubber (`ui/space.js`).
 *
 * Visualizes the living non-linear Semantic Space:
 *   - Concentric strata rings: S0 Bedrock Axioms, S1 Crystallized Reality, S2 Live Deltas
 *   - Glowing Open Holes + animated Active Impulse arcs
 *   - Real KV-Cache hit thermal readout + on-demand 0-LLM Epoch Fold button
 *   - Click any node to inspect statement, proofs, or jump directly to Stage
 *   - Bottom Reality World Tree Scrubber: preview any historical world or `从此分叉`!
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

export function mountSpace(container, store, actions) {
  let selected = null; // { kind: 'cell'|'hole'|'world', id }

  const bar = el("div", { class: "om-space-bar" });
  const canvasWrap = el("div", { class: "om-space-canvas-wrap" });
  const svg = svgEl("svg", { class: "om-space-svg", viewBox: "0 0 1000 560", preserveAspectRatio: "xMidYMid meet" });
  const cardSlot = el("div");
  canvasWrap.appendChild(svg);
  canvasWrap.appendChild(cardSlot);

  const scrubber = el("div", { class: "om-scrubber" });

  container.innerHTML = "";
  container.appendChild(bar);
  container.appendChild(canvasWrap);
  container.appendChild(scrubber);

  function render(app) {
    const ks = app.kernel;
    if (!ks) return;

    const liveCells = (ks.cellOrder || [])
      .map((id) => ks.cells[id])
      .filter((c) => c && (c.status === "live" || c.status === "perturbed"));
    const holes = Object.values(ks.holes || {}).filter((h) => h.state !== "dropped");
    const impulses = Object.values(ks.impulses || {});
    const proofs = Object.values(ks.proofs || {});
    const worlds = Object.values(ks.worlds || {}).sort((a, b) => a.createdAt.localeCompare(b.createdAt));

    // Compute real observed KV-Cache hit ratio from telemetry
    const stats = app.speciesStats || [];
    const hitVals = stats.map((s) => s.avgCacheHitRatio).filter((v) => typeof v === "number");
    const avgHitPct = hitVals.length > 0
      ? `${Math.round((hitVals.reduce((a, b) => a + b, 0) / hitVals.length) * 100)}%`
      : "—";

    const provenCount = proofs.filter((p) => p.verdict === "proven").length;

    bar.innerHTML = "";
    bar.appendChild(
      el("div", { class: "om-metrics-strip" }, [
        el("span", { class: "om-metric", text: `纪元 ${ks.epoch}` }),
        el("span", { class: "om-metric", text: `节点 ${liveCells.length}` }),
        el("span", { class: "om-metric", text: `世界 ${worlds.length}` }),
        el("span", { class: "om-metric", text: `已验 ${provenCount}/${proofs.length}` }),
        el("span", { class: "om-metric", text: `前缀命中 ${avgHitPct}` }),
      ])
    );
    bar.appendChild(
      el("div", { class: "om-metrics-strip" }, [
        el("button", {
          class: "ngo-btn",
          type: "button",
          text: "整理纪元",
          onClick: () => actions.compactEpoch(),
        }),
      ])
    );

    // Draw concentric Semantic Lattice Star-Map
    svg.innerHTML = "";
    const cx = 440;
    const cy = 280;

    // Subtle concentric strata guides + outer Semipermeable Membrane Halo (quarantining human sparks)
    const rings = [
      { r: 80, label: "规矩", stroke: "#4d23cf", dash: "4 4" },
      { r: 150, label: "已定", stroke: "#815cdd", dash: "3 5" },
      { r: 215, label: "实时变化", stroke: "#e84fa8", dash: "2 6" },
      { r: 266, label: "免疫膜 · 外部火种", stroke: "#5bb4e2", dash: "6 4" },
    ];
    for (const rg of rings) {
      svg.appendChild(
        svgEl("circle", {
          cx,
          cy,
          r: rg.r,
          fill: "none",
          stroke: rg.stroke,
          "stroke-width": "1.5",
          "stroke-dasharray": rg.dash,
          opacity: "0.38",
        })
      );
      svg.appendChild(
        svgEl("text", {
          x: cx,
          y: cy - rg.r - 5,
          fill: rg.stroke,
          "font-size": "11",
          "font-weight": "700",
          "text-anchor": "middle",
          opacity: "0.82",
        }, [rg.label])
      );
    }

    // Center world core
    const posMap = new Map();
    posMap.set("CORE", { x: cx, y: cy });

    // Place cells on their stratum ring (S0/axioms inner, S1 middle, S2 outer)
    const buckets = { 0: [], 1: [], 2: [] };
    for (const c of liveCells) {
      const b = c.kind === "axiom" ? 0 : c.stratum === 1 ? 1 : 2;
      buckets[b].push(c);
    }

    [0, 1, 2].forEach((b) => {
      const list = buckets[b];
      const r = b === 0 ? 80 : b === 1 ? 150 : 215;
      list.forEach((c, i) => {
        const ang = (i / Math.max(1, list.length)) * Math.PI * 2 - Math.PI / 2 + b * 0.4;
        posMap.set(c.id, { x: cx + Math.cos(ang) * r, y: cy + Math.sin(ang) * r });
      });
    });

    // Place outer Membrane sparks hovering strictly OUTSIDE the crystal!
    const sparks = (ks.membraneOrder || []).map((id) => ks.membrane && ks.membrane[id]).filter(Boolean);
    sparks.forEach((sp, i) => {
      const ang = (i / Math.max(1, sparks.length)) * Math.PI * 1.4 - Math.PI * 0.7;
      posMap.set(sp.id, { x: cx + Math.cos(ang) * 266, y: cy + Math.sin(ang) * 266 });
    });

    // Place open/superposed holes in outer excitatory orbit
    holes.forEach((h, i) => {
      const ang = (i / Math.max(1, holes.length)) * Math.PI * 2 + 0.35;
      const r = h.state === "closed" ? 205 : 250;
      posMap.set(h.id, { x: cx + Math.cos(ang) * r, y: cy + Math.sin(ang) * r });
    });

    // Draw causal LatticeEdges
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
          stroke: e.kind === "falsifies" ? "#e75252" : "#4d23cf",
          "stroke-width": "1.5",
          opacity: "0.55",
        })
      );
    }

    // Draw core-to-axiom spokes & hole-to-focusCell lines
    for (const c of buckets[0]) {
      const p = posMap.get(c.id);
      if (p) {
        svg.appendChild(svgEl("line", { x1: cx, y1: cy, x2: p.x, y2: p.y, stroke: "#90f4e4", "stroke-width": "2" }));
      }
    }
    for (const h of holes) {
      const hp = posMap.get(h.id);
      if (!hp) continue;
      for (const cid of h.focusCells || []) {
        const cp = posMap.get(cid);
        if (cp) {
          svg.appendChild(
            svgEl("line", {
              x1: hp.x,
              y1: hp.y,
              x2: cp.x,
              y2: cp.y,
              stroke: "#e84fa8",
              "stroke-width": "1.5",
              "stroke-dasharray": "4 3",
            })
          );
        }
      }
    }

    // Draw Center Project Core
    const coreG = svgEl("g", { style: "cursor:pointer" }, [
      svgEl("rect", {
        x: cx - 50,
        y: cy - 26,
        width: 100,
        height: 52,
        fill: "#90f4e4",
        stroke: "#4d23cf",
        "stroke-width": "2.5",
      }),
      svgEl("text", {
        x: cx,
        y: cy - 2,
        fill: "#4d23cf",
        "font-size": "13",
        "font-weight": "700",
        "text-anchor": "middle",
      }, [(ks.title || "空间").slice(0, 7)]),
      svgEl("text", {
        x: cx,
        y: cy + 16,
        fill: "#3a17a8",
        "font-size": "11",
        "text-anchor": "middle",
      }, [ks.headWorldId ? ks.headWorldId.slice(0, 7) : "w0"]),
    ]);
    coreG.addEventListener("click", () => {
      selected = { kind: "world", id: ks.headWorldId };
      render(store.get());
    });
    svg.appendChild(coreG);

    // Draw Semantic Cells
    for (const c of liveCells) {
      const p = posMap.get(c.id);
      if (!p) continue;
      const fill = c.status === "perturbed"
        ? "#fffb83"
        : c.kind === "axiom"
          ? "#cdecfd"
          : c.kind === "falsification"
            ? "#ffd2d2"
            : "#ffffff";
      const isSel = selected && selected.kind === "cell" && selected.id === c.id;
      const g = svgEl("g", { style: "cursor:pointer" }, [
        svgEl("rect", {
          x: p.x - 56,
          y: p.y - 16,
          width: 112,
          height: 32,
          fill,
          stroke: isSel ? "#e84fa8" : "#4d23cf",
          "stroke-width": isSel ? "3" : "2",
        }),
        svgEl("text", {
          x: p.x,
          y: p.y + 4,
          fill: "#2a1f5e",
          "font-size": "12",
          "text-anchor": "middle",
        }, [c.statement.slice(0, 10)]),
      ]);
      g.addEventListener("click", () => {
        selected = { kind: "cell", id: c.id };
        render(store.get());
      });
      svg.appendChild(g);
    }

    // Draw Holes (pulsing magenta/gold beacons + competing candidate badges)
    const speciesLabel = new Map((app.species || []).map((s) => [s.id, s.label || s.id]));
    for (const h of holes) {
      const p = posMap.get(h.id);
      if (!p) continue;
      const isClosed = h.state === "closed";
      const isRace = h.candidates && h.candidates.length >= 2;
      const fill = isClosed ? "#d6f7dc" : isRace ? "#f7c9ec" : "#fffb83";
      const isSel = selected && selected.kind === "hole" && selected.id === h.id;
      const g = svgEl("g", { style: "cursor:pointer" }, [
        svgEl("circle", {
          cx: p.x,
          cy: p.y,
          r: isRace ? 26 : 21,
          fill,
          stroke: isSel ? "#e84fa8" : "#4d23cf",
          "stroke-width": isRace ? "3" : "2",
        }),
        svgEl("text", {
          x: p.x,
          y: p.y - 2,
          fill: "#4d23cf",
          "font-size": "11",
          "font-weight": "700",
          "text-anchor": "middle",
        }, [h.title.slice(0, 6)]),
        svgEl("text", {
          x: p.x,
          y: p.y + 12,
          fill: "#2a1f5e",
          "font-size": "10",
          "text-anchor": "middle",
        }, [isClosed ? "✓" : isRace ? `${h.candidates.length}方案` : `待验${h.energy}`]),
      ]);
      g.addEventListener("click", () => {
        selected = { kind: "hole", id: h.id };
        render(store.get());
      });
      svg.appendChild(g);
    }

    // Draw Outer Membrane Sparks (hovering outside the crystal — never polluting S0/S1)
    for (const sp of sparks) {
      const p = posMap.get(sp.id);
      if (!p) continue;
      const fill = sp.status === "absorbed"
        ? "#d6f7dc"
        : sp.status === "challenged"
          ? "#ffd2d2"
          : sp.status === "shed"
            ? "#e3e3e3"
            : "#cdecfd";
      svg.appendChild(
        svgEl("g", {}, [
          svgEl("rect", {
            x: p.x - 54,
            y: p.y - 14,
            width: 108,
            height: 28,
            rx: 4,
            fill,
            stroke: "#5bb4e2",
            "stroke-width": "2",
            "stroke-dasharray": sp.status === "raw" ? "4 2" : "",
          }),
          svgEl("text", {
            x: p.x,
            y: p.y + 4,
            fill: "#2a1f5e",
            "font-size": "11",
            "text-anchor": "middle",
          }, [sp.text.slice(0, 9)]),
        ])
      );
    }

    // Active / Recent Impulses legend on right edge of SVG
    const recentImp = impulses.slice(-5);
    recentImp.forEach((imp, idx) => {
      const y = 34 + idx * 34;
      const x = 760;
      const lbl = speciesLabel.get(imp.speciesId) || imp.speciesId;
      const statusColor = imp.status === "running" ? "#fffb83" : imp.status === "done" ? "#d6f7dc" : "#ffd2d2";
      svg.appendChild(
        svgEl("g", {}, [
          svgEl("rect", { x, y, width: 210, height: 26, fill: statusColor, stroke: "#4d23cf", "stroke-width": "2" }),
          svgEl("text", { x: x + 8, y: y + 17, fill: "#2a1f5e", "font-size": "11" }, [
            `${lbl} · ${imp.status === "running" ? "进行中" : imp.status === "done" ? "完成" : imp.status}`,
          ]),
        ])
      );
    });

    // Inspector floating card
    cardSlot.innerHTML = "";
    if (selected) {
      let title = "";
      let bodyKids = [];
      if (selected.kind === "cell" && ks.cells[selected.id]) {
        const c = ks.cells[selected.id];
        title = c.kind === "axiom" ? "规矩" : "语义节点";
        bodyKids = [
          el("p", { class: "om-selectable", text: c.statement }),
          el("p", { text: `状态：${c.status} · 来源：${speciesLabel.get(c.author) || c.author}` }),
        ];
        if (c.anchor && c.anchor.path) {
          bodyKids.push(
            el("button", {
              class: "ngo-btn primary",
              type: "button",
              text: `去预览 ${c.anchor.path}`,
              onClick: () => actions.jumpToFile(c.anchor.path),
            })
          );
        }
      } else if (selected.kind === "hole" && ks.holes[selected.id]) {
        const h = ks.holes[selected.id];
        title = h.title;
        bodyKids = [
          el("p", { class: "om-selectable", text: h.intent }),
          el("p", { text: `状态：${h.state} · 未通过项：${h.energy}` }),
        ];
        if (h.candidates && h.candidates.length > 0) {
          for (const cand of h.candidates) {
            bodyKids.push(
              el("div", { style: { display: "flex", gap: "6px", marginTop: "6px", alignItems: "center" } }, [
                el("span", { text: `${speciesLabel.get(cand.speciesId) || cand.speciesId} (${cand.energy === 0 ? "✓" : `待验${cand.energy}`})` }),
                el("button", {
                  class: "ngo-btn",
                  type: "button",
                  text: "看画面",
                  onClick: () => actions.previewWorldAndStage(cand.worldId),
                }),
                el("button", {
                  class: "ngo-btn primary",
                  type: "button",
                  text: "就用这个",
                  onClick: () => actions.collapseWorld(h.id, cand.worldId),
                }),
              ])
            );
          }
        }
      } else if (selected.kind === "world" && ks.worlds[selected.id]) {
        const w = ks.worlds[selected.id];
        title = `世界 ${w.id.slice(0, 7)}`;
        bodyKids = [
          el("p", { text: `来源：${w.cause}${w.speciesId ? ` · ${speciesLabel.get(w.speciesId) || w.speciesId}` : ""}` }),
          el("p", { text: `改动文件：${(w.changedPaths || []).length} 个` }),
          el("div", { style: { display: "flex", gap: "6px", marginTop: "8px" } }, [
            el("button", {
              class: "ngo-btn",
              type: "button",
              text: "预览此版本",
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

    // Bottom Reality World Tree / Time-Travel Scrubber
    scrubber.innerHTML = "";
    scrubber.appendChild(el("img", { src: "/ui/ngo/img/clock.png", width: "16", height: "16", alt: "" }));
    for (let i = 0; i < worlds.length; i++) {
      const w = worlds[i];
      const isHead = w.id === ks.headWorldId;
      const isSel = (app.previewWorldId || ks.headWorldId) === w.id;
      const label = w.label || (w.speciesId ? `${speciesLabel.get(w.speciesId) || w.speciesId}` : `版本 ${i}`);
      scrubber.appendChild(
        el("button", {
          class: `om-world-chip${isHead ? " head" : ""}${isSel ? " selected" : ""}`,
          type: "button",
          text: `${label} · ${w.id.slice(0, 6)}`,
          onClick: () => {
            selected = { kind: "world", id: w.id };
            render(store.get());
          },
        })
      );
    }
  }

  return {
    render,
    focus(kind, id) {
      selected = { kind, id };
      render(store.get());
    },
  };
}
