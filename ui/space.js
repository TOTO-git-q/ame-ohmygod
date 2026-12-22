/**
 * Interactive 2.5D Living Semantic Abyss & Phylogenetic World River (`ui/space.js` — `深渊`).
 *
 * 60fps Retina Canvas2D Optical Astrolabe:
 *   - Animated faceted HEAD crystal singularity with real Epoch & World telemetry
 *   - Readable obsidian-glass crystal labels (zero cryptic 6-char truncation)
 *   - Live Semipermeable Immune Membrane force-field with flowing emerald distillation
 *     packets, crimson deflection impact ripples, and drifting shed noise
 *   - Orbiting binary candidate satellites on active Superposition Holes
 *   - Drag-to-reposition nodes, wheel zoom + drag pan, layer filters, 1-click LSM Epoch Compact
 */

import { el } from "./rx.js";

function compactText(text, maxChars = 15) {
  const clean = String(text || "").replace(/\s+/g, " ").trim();
  if (clean.length <= maxChars) return clean;
  return clean.slice(0, maxChars - 1) + "…";
}

function drawRoundedRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function drawPolygon(ctx, cx, cy, r, sides, rot = 0) {
  ctx.beginPath();
  for (let i = 0; i < sides; i++) {
    const a = rot + (i / sides) * Math.PI * 2;
    const x = cx + Math.cos(a) * r;
    const y = cy + Math.sin(a) * r;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
}

export function mountSpace(container, store, actions) {
  let selected = null; // { kind: 'cell'|'hole'|'world'|'spark', id }
  let hovered = null; // { kind, id }
  let filterLayer = "all"; // "all" | "cells" | "holes" | "membrane"

  // Smooth camera with inertia
  let zoom = 1;
  let targetZoom = 1;
  let panX = 0;
  let panY = 0;
  let targetPanX = 0;
  let targetPanY = 0;

  // Custom user-dragged node offsets (in world space)
  const customPos = new Map();

  let latestApp = null;
  let hitNodes = []; // [{ kind, id, x, y, r, box }]

  const canvasWrap = el("div", { class: "om-space-canvas-wrap" });
  const canvas = el("canvas", { class: "om-space-canvas" });
  const hudTop = el("div", { class: "om-space-hud-top" });
  const cardSlot = el("div");

  const zoomControls = el("div", { class: "om-space-zoom" }, [
    el("button", { class: "om-btn icon sm", type: "button", title: "放大", text: "+", onClick: () => { targetZoom = Math.min(2.4, targetZoom * 1.2); } }),
    el("button", { class: "om-btn icon sm", type: "button", title: "缩小", text: "−", onClick: () => { targetZoom = Math.max(0.58, targetZoom / 1.2); } }),
    el("button", {
      class: "om-btn sm",
      type: "button",
      title: "重置视角",
      text: "◎ 重置",
      onClick: () => {
        targetZoom = 1;
        targetPanX = 0;
        targetPanY = 0;
        customPos.clear();
      },
    }),
  ]);

  const legend = el("div", { class: "om-space-legend" }, [
    el("span", { class: "om-leg-dot" }, [el("i", { style: { background: "#6ef7e6" } }), "晶体"]),
    el("span", { class: "om-leg-dot" }, [el("i", { style: { background: "#4af2a1" } }), "实测/提纯"]),
    el("span", { class: "om-leg-dot" }, [el("i", { style: { background: "#ff3d9a" } }), "空洞/对决"]),
    el("span", { class: "om-leg-dot" }, [el("i", { style: { background: "#ff5470" } }), "反证"]),
  ]);

  canvasWrap.appendChild(canvas);
  canvasWrap.appendChild(hudTop);
  canvasWrap.appendChild(zoomControls);
  canvasWrap.appendChild(legend);
  canvasWrap.appendChild(cardSlot);

  const scrubber = el("div", { class: "om-scrubber" });

  container.innerHTML = "";
  container.appendChild(canvasWrap);
  container.appendChild(scrubber);

  const ctx = canvas.getContext("2d");

  function screenToWorld(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    const sx = clientX - rect.left;
    const sy = clientY - rect.top;
    const cx = rect.width * 0.5;
    const cy = rect.height * 0.5;
    return {
      x: (sx - cx) / zoom - panX,
      y: (sy - cy) / zoom - panY,
    };
  }

  function pickNodeAt(wx, wy) {
    for (let i = hitNodes.length - 1; i >= 0; i--) {
      const n = hitNodes[i];
      if (n.box) {
        if (wx >= n.box.x && wx <= n.box.x + n.box.w && wy >= n.box.y && wy <= n.box.y + n.box.h) {
          return n;
        }
      }
      if (Math.hypot(wx - n.x, wy - n.y) <= (n.r || 18)) {
        return n;
      }
    }
    return null;
  }

  canvas.addEventListener("wheel", (ev) => {
    ev.preventDefault();
    const factor = ev.deltaY < 0 ? 1.12 : 0.89;
    targetZoom = Math.max(0.58, Math.min(2.4, targetZoom * factor));
  }, { passive: false });

  let dragMode = null; // "pan" | "node"
  let dragNode = null;
  let dragMoved = false;
  let lastClient = null;

  canvas.addEventListener("pointerdown", (ev) => {
    const wpt = screenToWorld(ev.clientX, ev.clientY);
    const hit = pickNodeAt(wpt.x, wpt.y);
    dragMoved = false;
    lastClient = { x: ev.clientX, y: ev.clientY };
    if (hit && hit.kind !== "world") {
      dragMode = "node";
      dragNode = hit;
    } else {
      dragMode = "pan";
      dragNode = hit;
    }
    canvas.setPointerCapture(ev.pointerId);
  });

  canvas.addEventListener("pointermove", (ev) => {
    const wpt = screenToWorld(ev.clientX, ev.clientY);
    if (!dragMode) {
      const hit = pickNodeAt(wpt.x, wpt.y);
      hovered = hit ? { kind: hit.kind, id: hit.id } : null;
      canvas.style.cursor = hit ? "pointer" : "grab";
      return;
    }
    const dx = ev.clientX - lastClient.x;
    const dy = ev.clientY - lastClient.y;
    if (Math.abs(dx) + Math.abs(dy) > 2) dragMoved = true;
    lastClient = { x: ev.clientX, y: ev.clientY };

    if (dragMode === "pan") {
      targetPanX += dx / zoom;
      targetPanY += dy / zoom;
      panX = targetPanX;
      panY = targetPanY;
    } else if (dragMode === "node" && dragNode) {
      customPos.set(`${dragNode.kind}:${dragNode.id}`, { x: wpt.x, y: wpt.y });
    }
  });

  function finishPointer(ev) {
    if (!dragMode) return;
    const wasClick = !dragMoved;
    const clickedNode = dragNode;
    dragMode = null;
    dragNode = null;
    if (wasClick) {
      const wpt = screenToWorld(ev.clientX, ev.clientY);
      const hit = clickedNode || pickNodeAt(wpt.x, wpt.y);
      if (hit) {
        selected = { kind: hit.kind, id: hit.id };
      } else {
        selected = null;
      }
      renderCardAndHud(latestApp);
    }
  }
  canvas.addEventListener("pointerup", finishPointer);
  canvas.addEventListener("pointercancel", () => {
    dragMode = null;
    dragNode = null;
  });

  // Static subtle background starfield in world coords
  const stars = Array.from({ length: 70 }, (_, i) => {
    const a = (i * 2.39996) % (Math.PI * 2);
    const d = 140 + ((i * 73) % 520);
    return { x: Math.cos(a) * d, y: Math.sin(a) * d, r: 0.7 + (i % 3) * 0.45, phase: i * 0.7 };
  });

  function computeLayout(ks) {
    const liveCells = (ks.cellOrder || [])
      .map((id) => ks.cells[id])
      .filter((c) => c && (c.status === "live" || c.status === "perturbed"));
    const holes = Object.values(ks.holes || {}).filter((h) => h.state !== "dropped");
    const sparks = (ks.membraneOrder || []).map((id) => ks.membrane && ks.membrane[id]).filter(Boolean);

    const pos = new Map();
    pos.set("CORE", { x: 0, y: 0 });

    const axioms = liveCells.filter((c) => c.kind === "axiom");
    const deltas = liveCells.filter((c) => c.kind !== "axiom");

    axioms.forEach((c, i) => {
      const custom = customPos.get(`cell:${c.id}`);
      if (custom) {
        pos.set(c.id, custom);
        return;
      }
      const ang = (i / Math.max(1, axioms.length)) * Math.PI * 2 - Math.PI * 0.68;
      pos.set(c.id, { x: Math.cos(ang) * 106, y: Math.sin(ang) * 106 });
    });

    deltas.forEach((c, i) => {
      const custom = customPos.get(`cell:${c.id}`);
      if (custom) {
        pos.set(c.id, custom);
        return;
      }
      const ang = (i / Math.max(1, deltas.length)) * Math.PI * 2 + Math.PI * 0.65;
      pos.set(c.id, { x: Math.cos(ang) * 172, y: Math.sin(ang) * 172 });
    });

    holes.forEach((h, i) => {
      const custom = customPos.get(`hole:${h.id}`);
      if (custom) {
        pos.set(h.id, custom);
        return;
      }
      const ang = -Math.PI * 0.28 + i * 0.88;
      pos.set(h.id, { x: Math.cos(ang) * 168, y: Math.sin(ang) * 168 });
    });

    sparks.forEach((sp, i) => {
      const custom = customPos.get(`spark:${sp.id}`);
      if (custom) {
        pos.set(sp.id, { ...custom, side: custom.x < 0 ? -1 : 1 });
        return;
      }
      const side = i % 2 === 0 ? -1 : 1;
      const rank = Math.floor(i / 2);
      const totalOnSide = Math.ceil(sparks.length / 2);
      const span = Math.min(1.0, 0.44 * Math.max(1, totalOnSide - 1));
      const base = side < 0 ? Math.PI : 0;
      const offset = totalOnSide <= 1 ? 0 : (-span / 2 + (rank / Math.max(1, totalOnSide - 1)) * span);
      const ang = base + offset;
      pos.set(sp.id, { x: Math.cos(ang) * 356, y: Math.sin(ang) * 208, side });
    });

    return { liveCells, holes, sparks, pos };
  }

  function drawPill(x, y, text, borderColor, textColor = "#ecf2ff", highlight = false) {
    ctx.font = highlight ? '600 12px "Segoe UI", "Microsoft YaHei UI", sans-serif' : '500 11.5px "Segoe UI", "Microsoft YaHei UI", sans-serif';
    const tw = ctx.measureText(text).width;
    const pw = tw + 18;
    const ph = 24;
    const px = x - pw / 2;
    const py = y - ph / 2;

    drawRoundedRect(ctx, px, py, pw, ph, 5);
    ctx.fillStyle = highlight ? "rgba(18, 17, 40, 0.96)" : "rgba(9, 9, 22, 0.90)";
    ctx.fill();
    ctx.lineWidth = highlight ? 1.5 : 1;
    ctx.strokeStyle = borderColor;
    ctx.stroke();

    ctx.fillStyle = textColor;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(text, x, y + 0.5);

    return { x: px, y: py, w: pw, h: ph };
  }

  function drawFrame(now) {
    requestAnimationFrame(drawFrame);
    if (!ctx || !latestApp || !latestApp.kernel) return;
    const rect = canvas.getBoundingClientRect();
    if (rect.width < 10 || rect.height < 10) return;

    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = Math.round(rect.width * dpr);
    const h = Math.round(rect.height * dpr);
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }

    zoom += (targetZoom - zoom) * 0.14;
    panX += (targetPanX - panX) * 0.14;
    panY += (targetPanY - panY) * 0.14;

    const t = now * 0.001;
    const ks = latestApp.kernel;
    const { liveCells, holes, sparks, pos } = computeLayout(ks);

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const cw = rect.width;
    const ch = rect.height;

    // Deep obsidian nebula background
    const bg = ctx.createRadialGradient(cw * 0.5, ch * 0.5, 16, cw * 0.5, ch * 0.5, Math.max(cw, ch) * 0.72);
    bg.addColorStop(0, "#150f30");
    bg.addColorStop(0.45, "#090816");
    bg.addColorStop(1, "#040409");
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, cw, ch);

    ctx.save();
    ctx.translate(cw * 0.5, ch * 0.5);
    ctx.scale(zoom, zoom);
    ctx.translate(panX, panY);

    // Ambient depth stars
    for (const s of stars) {
      const alpha = 0.16 + 0.22 * Math.sin(t * 1.1 + s.phase);
      ctx.fillStyle = `rgba(180, 210, 255, ${alpha.toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
      ctx.fill();
    }

    // Subtle astrolabe polar crosshairs
    ctx.strokeStyle = "rgba(145, 136, 212, 0.07)";
    ctx.lineWidth = 1;
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * -460, Math.sin(a) * -460);
      ctx.lineTo(Math.cos(a) * 460, Math.sin(a) * 460);
      ctx.stroke();
    }

    // Concentric Strata Orbits (S1=106, S2=172, Immune Membrane=242)
    const orbits = [
      { r: 106, color: "rgba(110, 247, 230, 0.22)", dash: [3, 6], label: "S1 · 晶体" },
      { r: 172, color: "rgba(168, 125, 255, 0.22)", dash: [5, 7], label: "S2 · 实测增量" },
    ];
    for (const o of orbits) {
      ctx.save();
      ctx.strokeStyle = o.color;
      ctx.lineWidth = 1;
      ctx.setLineDash(o.dash);
      ctx.beginPath();
      ctx.arc(0, 0, o.r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();

      ctx.font = '500 9.5px "Cascadia Code", Consolas, monospace';
      ctx.fillStyle = "rgba(166, 174, 208, 0.42)";
      ctx.textAlign = "center";
      ctx.fillText(o.label, 0, -o.r - 6);
    }

    // Semipermeable Silicon Immune Membrane Force-Field (r = 242)
    const memR = 242;
    ctx.save();
    const memGlow = ctx.createRadialGradient(0, 0, memR - 14, 0, 0, memR + 14);
    memGlow.addColorStop(0, "rgba(110, 247, 230, 0)");
    memGlow.addColorStop(0.5, "rgba(110, 247, 230, 0.07)");
    memGlow.addColorStop(1, "rgba(110, 247, 230, 0)");
    ctx.fillStyle = memGlow;
    ctx.beginPath();
    ctx.arc(0, 0, memR + 14, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = "rgba(105, 198, 240, 0.56)";
    ctx.lineWidth = 1.6;
    ctx.setLineDash([12, 6]);
    ctx.lineDashOffset = -t * 14;
    ctx.beginPath();
    ctx.arc(0, 0, memR, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    // Precision degree ticks around Immune Membrane
    ctx.strokeStyle = "rgba(110, 247, 230, 0.26)";
    ctx.lineWidth = 1;
    for (let i = 0; i < 48; i++) {
      const a = (i / 48) * Math.PI * 2;
      const len = i % 4 === 0 ? 7 : 3;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * (memR - len), Math.sin(a) * (memR - len));
      ctx.lineTo(Math.cos(a) * memR, Math.sin(a) * memR);
      ctx.stroke();
    }

    ctx.font = '600 10.5px "Cascadia Code", Consolas, monospace';
    ctx.fillStyle = "rgba(127, 212, 255, 0.82)";
    ctx.textAlign = "center";
    ctx.fillText("IMMUNE MEMBRANE · 硅基免疫膜", 0, -memR - 14);

    // Core Halo
    const coreGlow = ctx.createRadialGradient(0, 0, 4, 0, 0, 92);
    coreGlow.addColorStop(0, "rgba(110, 247, 230, 0.42)");
    coreGlow.addColorStop(0.45, "rgba(130, 82, 255, 0.16)");
    coreGlow.addColorStop(1, "rgba(0, 0, 0, 0)");
    ctx.fillStyle = coreGlow;
    ctx.beginPath();
    ctx.arc(0, 0, 92, 0, Math.PI * 2);
    ctx.fill();

    const showCells = filterLayer === "all" || filterLayer === "cells";
    const showHoles = filterLayer === "all" || filterLayer === "holes";
    const showMem = filterLayer === "all" || filterLayer === "membrane";

    // Radial synaptic tethers from Core to Cells
    if (showCells) {
      for (const c of liveCells) {
        const p = pos.get(c.id);
        if (!p) continue;
        const grad = ctx.createLinearGradient(0, 0, p.x, p.y);
        grad.addColorStop(0, "rgba(110, 247, 230, 0.45)");
        grad.addColorStop(1, c.kind === "axiom" ? "rgba(110, 247, 230, 0.25)" : "rgba(168, 125, 255, 0.25)");
        ctx.strokeStyle = grad;
        ctx.lineWidth = c.kind === "axiom" ? 1.4 : 1;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(p.x, p.y);
        ctx.stroke();
      }

      // Explicit Causal / Falsification Lattice Edges
      for (const e of Object.values(ks.edges || {})) {
        const a = pos.get(e.from);
        const b = pos.get(e.to);
        if (!a || !b) continue;
        ctx.strokeStyle = e.rel === "falsifies" ? "rgba(255, 84, 112, 0.72)" : "rgba(110, 247, 230, 0.55)";
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
      }
    }

    // Immune Membrane Beams & Live Light-Packet Flow
    if (showMem) {
      for (const sp of sparks) {
        const p = pos.get(sp.id);
        if (!p) continue;
        if (sp.status === "absorbed" && sp.distilledCellId && pos.has(sp.distilledCellId)) {
          const target = pos.get(sp.distilledCellId);
          ctx.save();
          ctx.strokeStyle = "rgba(74, 242, 161, 0.52)";
          ctx.lineWidth = 1.5;
          ctx.setLineDash([6, 4]);
          ctx.lineDashOffset = -t * 28;
          ctx.beginPath();
          ctx.moveTo(p.x, p.y);
          ctx.lineTo(target.x, target.y);
          ctx.stroke();
          ctx.restore();

          // Travelling luminous distillation photon packet
          const prog = (t * 0.48) % 1;
          const fx = p.x + (target.x - p.x) * prog;
          const fy = p.y + (target.y - p.y) * prog;
          ctx.fillStyle = "#4af2a1";
          ctx.beginPath();
          ctx.arc(fx, fy, 3.2, 0, Math.PI * 2);
          ctx.fill();
        } else if (sp.status === "challenged") {
          const ang = Math.atan2(p.y, p.x);
          const mx = Math.cos(ang) * memR;
          const my = Math.sin(ang) * memR;
          ctx.strokeStyle = "rgba(255, 84, 112, 0.72)";
          ctx.lineWidth = 1.8;
          ctx.beginPath();
          ctx.moveTo(p.x, p.y);
          ctx.lineTo(mx, my);
          ctx.stroke();

          // Pulsing deflection impact ripple on the Membrane wall
          const pulseR = 4 + ((t * 14) % 10);
          ctx.strokeStyle = `rgba(255, 84, 112, ${(1 - (pulseR - 4) / 10).toFixed(2)})`;
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.arc(mx, my, pulseR, 0, Math.PI * 2);
          ctx.stroke();

          ctx.fillStyle = "#ff5470";
          ctx.beginPath();
          ctx.arc(mx, my, 4, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }

    hitNodes = [];

    // 1. Center Faceted Singularity Core (`HEAD`)
    const coreR = 46 + Math.sin(t * 2.2) * 1.5;
    const isCoreSel = selected && selected.kind === "world" && selected.id === ks.headWorldId;
    const isCoreHov = hovered && hovered.kind === "world" && hovered.id === ks.headWorldId;
    drawPolygon(ctx, 0, 0, coreR, 4, 0);
    ctx.fillStyle = "#0b1726";
    ctx.fill();
    ctx.lineWidth = isCoreSel || isCoreHov ? 2.6 : 1.9;
    ctx.strokeStyle = isCoreSel ? "#ffffff" : "#6ef7e6";
    ctx.stroke();

    drawPolygon(ctx, 0, 0, coreR * 0.72, 4, t * 0.22);
    ctx.fillStyle = "rgba(110, 247, 230, 0.12)";
    ctx.fill();
    ctx.lineWidth = 1;
    ctx.strokeStyle = "rgba(110, 247, 230, 0.52)";
    ctx.stroke();

    ctx.font = '700 12px "Segoe UI", "Microsoft YaHei UI", sans-serif';
    ctx.fillStyle = "#f2fffd";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(compactText(ks.title || "现实", 6), 0, -6);
    ctx.font = '600 9.5px "Cascadia Code", Consolas, monospace';
    ctx.fillStyle = "rgba(110, 247, 230, 0.88)";
    ctx.fillText(`E${ks.epoch ?? 0} · HEAD`, 0, 9);

    hitNodes.push({ kind: "world", id: ks.headWorldId, x: 0, y: 0, r: coreR + 6 });

    // 2. Semantic Cells (S1 Axioms & S2 Perceptual/Decisions/Falsifications)
    if (showCells) {
      for (const c of liveCells) {
        const p = pos.get(c.id);
        if (!p) continue;
        const isSel = selected && selected.kind === "cell" && selected.id === c.id;
        const isHov = hovered && hovered.kind === "cell" && hovered.id === c.id;
        const color = c.status === "perturbed"
          ? "#ffba49"
          : c.kind === "axiom"
            ? "#6ef7e6"
            : c.kind === "falsification"
              ? "#ff5470"
              : c.kind === "perceptual"
                ? "#4af2a1"
                : "#a87dff";

        if (isHov || isSel) {
          ctx.fillStyle = "rgba(110, 247, 230, 0.16)";
          ctx.beginPath();
          ctx.arc(p.x, p.y, 22, 0, Math.PI * 2);
          ctx.fill();
        }

        drawPolygon(ctx, p.x, p.y, c.kind === "axiom" ? 13 : 11, c.kind === "axiom" ? 4 : 6, c.kind === "axiom" ? Math.PI / 4 : Math.PI / 6);
        ctx.fillStyle = "#0c0b1e";
        ctx.fill();
        ctx.lineWidth = isSel || isHov ? 2.4 : 1.7;
        ctx.strokeStyle = isSel ? "#ffffff" : color;
        ctx.stroke();

        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, 3.6, 0, Math.PI * 2);
        ctx.fill();

        const labelY = p.y >= 0 ? p.y + 27 : p.y - 27;
        const txt = compactText(c.statement, isHov || isSel ? 22 : 13);
        const box = drawPill(p.x, labelY, txt, isSel || isHov ? "#ffffff" : color, "#ecf2ff", isSel || isHov);
        hitNodes.push({ kind: "cell", id: c.id, x: p.x, y: p.y, r: 18, box });
      }
    }

    // 3. Excitatory Holes & Orbiting Superposition Candidate Satellites
    if (showHoles) {
      for (const h of holes) {
        const p = pos.get(h.id);
        if (!p) continue;
        const isClosed = h.state === "closed";
        const isRace = h.candidates && h.candidates.length >= 2;
        const isSel = selected && selected.kind === "hole" && selected.id === h.id;
        const isHov = hovered && hovered.kind === "hole" && hovered.id === h.id;
        const color = isClosed ? "#4af2a1" : "#ff3d9a";

        if (!isClosed) {
          const hg = ctx.createRadialGradient(p.x, p.y, 4, p.x, p.y, 38);
          hg.addColorStop(0, "rgba(255, 61, 154, 0.45)");
          hg.addColorStop(1, "rgba(255, 61, 154, 0)");
          ctx.fillStyle = hg;
          ctx.beginPath();
          ctx.arc(p.x, p.y, 38, 0, Math.PI * 2);
          ctx.fill();

          ctx.save();
          ctx.strokeStyle = "rgba(255, 61, 154, 0.72)";
          ctx.lineWidth = 1.2;
          ctx.setLineDash([4, 4]);
          ctx.lineDashOffset = t * 18;
          ctx.beginPath();
          ctx.arc(p.x, p.y, 26, 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
        }

        ctx.fillStyle = "#160a24";
        ctx.beginPath();
        ctx.arc(p.x, p.y, 15, 0, Math.PI * 2);
        ctx.fill();
        ctx.lineWidth = isSel || isHov ? 2.6 : 2;
        ctx.strokeStyle = isSel ? "#ffffff" : color;
        ctx.stroke();

        ctx.font = '700 11.5px "Cascadia Code", Consolas, monospace';
        ctx.fillStyle = "#ffffff";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(isClosed ? "✓" : isRace ? String(h.candidates.length) : "●", p.x, p.y + 0.5);

        if (isRace) {
          h.candidates.forEach((cand, idx) => {
            const sa = t * 0.75 + (idx / h.candidates.length) * Math.PI * 2;
            const sx = p.x + Math.cos(sa) * 28;
            const sy = p.y + Math.sin(sa) * 28;
            ctx.fillStyle = cand.energy === 0 ? "#6ef7e6" : "#ffba49";
            ctx.beginPath();
            ctx.arc(sx, sy, 5.5, 0, Math.PI * 2);
            ctx.fill();
            ctx.strokeStyle = "#080714";
            ctx.lineWidth = 1.5;
            ctx.stroke();
          });
        }

        const holeLabelY = p.y < 0 ? p.y - 42 : p.y + 42;
        const box = drawPill(p.x, holeLabelY, compactText(h.title, isHov || isSel ? 22 : 12), isSel || isHov ? "#ffffff" : color, "#ffd9ee", isSel || isHov);
        hitNodes.push({ kind: "hole", id: h.id, x: p.x, y: p.y, r: 22, box });
      }
    }

    // 4. Outer Membrane Sparks
    if (showMem) {
      for (const sp of sparks) {
        const p = pos.get(sp.id);
        if (!p) continue;
        const isSel = selected && selected.kind === "spark" && selected.id === sp.id;
        const isHov = hovered && hovered.kind === "spark" && hovered.id === sp.id;
        const color = sp.status === "absorbed"
          ? "#4af2a1"
          : sp.status === "challenged"
            ? "#ff5470"
            : sp.status === "shed"
              ? "#6b7296"
              : "#7fd4ff";
        const tagPrefix = sp.status === "absorbed" ? "✦ " : sp.status === "challenged" ? "✕ " : sp.status === "shed" ? "· " : "○ ";
        ctx.save();
        ctx.globalAlpha = sp.status === "shed" && !isHov && !isSel ? 0.5 : 1;
        const box = drawPill(
          p.x,
          p.y,
          tagPrefix + compactText(sp.text, isHov || isSel ? 24 : 14),
          isSel || isHov ? "#ffffff" : color,
          sp.status === "shed" ? "#9ba2c4" : "#eaf6ff",
          isSel || isHov
        );
        ctx.restore();
        hitNodes.push({ kind: "spark", id: sp.id, x: p.x, y: p.y, r: 20, box });
      }
    }

    ctx.restore();
  }

  requestAnimationFrame(drawFrame);

  function renderCardAndHud(app) {
    if (!app || !app.kernel) return;
    const ks = app.kernel;
    const speciesLabel = new Map((app.species || []).map((s) => [s.id, s.label || s.id]));

    // Top Floating HUD (Filter + Real Kernel Actions)
    hudTop.innerHTML = "";
    hudTop.appendChild(
      el("div", { class: "om-space-hud-group" }, [
        el("div", { class: "om-seg" }, [
          el("button", { type: "button", "aria-checked": filterLayer === "all" ? "true" : "false", text: "全部", onClick: () => { filterLayer = "all"; renderCardAndHud(latestApp); } }),
          el("button", { type: "button", "aria-checked": filterLayer === "cells" ? "true" : "false", text: "晶体", onClick: () => { filterLayer = "cells"; renderCardAndHud(latestApp); } }),
          el("button", { type: "button", "aria-checked": filterLayer === "holes" ? "true" : "false", text: "空洞", onClick: () => { filterLayer = "holes"; renderCardAndHud(latestApp); } }),
          el("button", { type: "button", "aria-checked": filterLayer === "membrane" ? "true" : "false", text: "免疫膜", onClick: () => { filterLayer = "membrane"; renderCardAndHud(latestApp); } }),
        ]),
      ])
    );

    hudTop.appendChild(
      el("div", { class: "om-space-hud-group" }, [
        el("button", {
          class: "om-btn sm",
          type: "button",
          title: "0-LLM 确定性 LSM 压缩 S2 增量至新纪元 S1",
          text: `◈ 压缩纪元 (E${ks.epoch ?? 0})`,
          onClick: () => actions.compactEpoch(),
        }),
      ])
    );

    // Inspector Card
    cardSlot.innerHTML = "";
    if (selected) {
      let title = "";
      let glyph = "◇";
      let bodyKids = [];

      if (selected.kind === "cell" && ks.cells[selected.id]) {
        const c = ks.cells[selected.id];
        glyph = "❖";
        title = `${c.kind === "axiom" ? "晶体" : c.kind === "falsification" ? "反证" : "实测"} · S${c.stratum ?? 1}`;
        bodyKids = [el("p", { class: "om-selectable", text: c.statement })];
        const row = [];
        if (c.anchor && c.anchor.path) {
          row.push(
            el("button", { class: "om-btn accent sm", type: "button", text: `去现场 · ${c.anchor.path}`, onClick: () => actions.jumpToFile(c.anchor.path) })
          );
        }
        row.push(
          el("button", {
            class: "om-btn danger sm",
            type: "button",
            text: "撤掉",
            onClick: () => {
              selected = null;
              actions.retireCell(c.id);
            },
          })
        );
        bodyKids.push(el("div", { class: "om-card-row" }, row));
      } else if (selected.kind === "spark" && ks.membrane && ks.membrane[selected.id]) {
        const sp = ks.membrane[selected.id];
        const sMap = { raw: "隔离中", absorbed: "已提纯", challenged: "已反证", shed: "已滤除" };
        glyph = "◎";
        title = `免疫膜 · ${sMap[sp.status] || sp.status}`;
        bodyKids = [el("p", { class: "om-selectable", text: sp.text })];
        if (sp.note) bodyKids.push(el("p", { class: "om-muted-note", text: sp.note }));
        if (sp.counterWorldId && ks.worlds && ks.worlds[sp.counterWorldId]) {
          bodyKids.push(
            el("div", { class: "om-card-row" }, [
              el("button", {
                class: "om-btn accent sm",
                type: "button",
                text: "◈ 看反证现场",
                onClick: () => actions.previewWorldAndStage(sp.counterWorldId, "preview"),
              }),
            ])
          );
        }
      } else if (selected.kind === "hole" && ks.holes[selected.id]) {
        const h = ks.holes[selected.id];
        glyph = "✦";
        title = compactText(h.title, 16);
        bodyKids = [el("p", { class: "om-selectable", text: h.intent })];
        if (h.candidates && h.candidates.length > 0) {
          const letters = ["A", "B", "C", "D"];
          h.candidates.forEach((cand, idx) => {
            const spName = speciesLabel.get(cand.speciesId) || "";
            bodyKids.push(
              el("div", { class: "om-card-row" }, [
                el("span", { style: { fontWeight: "600" }, text: `方案 ${letters[idx] || idx + 1}${spName ? ` · ${spName}` : ""}` }),
                el("button", { class: "om-btn xs", type: "button", text: "看现场", onClick: () => actions.previewWorldAndStage(cand.worldId, "preview") }),
                el("button", { class: "om-btn accent xs", type: "button", text: "留这个", onClick: () => actions.collapseWorld(h.id, cand.worldId) }),
              ])
            );
          });
        }
      } else if (selected.kind === "world" && ks.worlds[selected.id]) {
        const w = ks.worlds[selected.id];
        glyph = "⎇";
        title = w.label || "现实快照";
        bodyKids = [
          w.changedPaths && w.changedPaths.length
            ? el("p", { class: "om-muted-note", text: `改动：${w.changedPaths.slice(0, 5).join("、")}` })
            : el("p", { class: "om-muted-note", text: w.id === ks.headWorldId ? "当前生效 HEAD 现实" : "历史现实快照" }),
          el("div", { class: "om-card-row" }, [
            el("button", { class: "om-btn sm", type: "button", text: "◈ 看现场", onClick: () => actions.previewWorldAndStage(w.id, "preview") }),
            el("button", { class: "om-btn sm", type: "button", text: "Δ 看改动", onClick: () => actions.previewWorldAndStage(w.id, "diff") }),
            w.id !== ks.headWorldId
              ? el("button", { class: "om-btn accent sm", type: "button", text: "回退到此版", onClick: () => actions.branchWorld(w.id) })
              : null,
          ]),
        ];
      }

      if (title) {
        cardSlot.appendChild(
          el("div", { class: "om-node-card om-glass-panel" }, [
            el("div", { class: "om-panel-head" }, [
              el("span", { class: "om-panel-glyph", text: glyph }),
              el("span", { class: "om-panel-title", text: title }),
              el("button", {
                class: "om-panel-close",
                type: "button",
                text: "×",
                onClick: () => {
                  selected = null;
                  renderCardAndHud(latestApp);
                },
              }),
            ]),
            el("div", { class: "om-node-card-body" }, bodyKids),
          ])
        );
      }
    }

    // Bottom Phylogenetic World River
    const worlds = Object.values(ks.worlds || {}).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    scrubber.innerHTML = "";
    worlds.forEach((w, i) => {
      if (i > 0) {
        scrubber.appendChild(el("span", { class: "om-river-arrow", text: w.parents && w.parents.length > 1 ? "⑂" : "→" }));
      }
      const isHead = w.id === ks.headWorldId;
      const isSel = selected && selected.kind === "world" && selected.id === w.id;
      const fallbackName = i === 0 ? "初始" : w.speciesId ? (speciesLabel.get(w.speciesId) || `分支 ${i}`) : `现实 ${i}`;
      const label = w.label || fallbackName;
      scrubber.appendChild(
        el("button", {
          class: `om-world-chip${isHead ? " head" : ""}${isSel ? " selected" : ""}`,
          type: "button",
          onClick: () => {
            selected = { kind: "world", id: w.id };
            renderCardAndHud(latestApp);
          },
        }, [
          el("span", { text: isHead ? `◈ ${label}` : label }),
          w.changedPaths && w.changedPaths.length ? el("small", { text: `${w.changedPaths.length}f` }) : null,
        ])
      );
    });
  }

  function render(app) {
    latestApp = app;
    renderCardAndHud(app);
  }

  return {
    render,
    focus(kind, id) {
      selected = { kind, id };
      renderCardAndHud(latestApp);
    },
  };
}
