/**
 * One-Way Glass & Whisper Slot (`ui/jine.js`).
 *
 * ZERO model dropdowns. ZERO parallel-mode toggles. ZERO tutorial prose.
 * Behind the tinted obsidian glass lives a silent breathing silicon field
 * (generative lattice canvas). Humans throw a spark through the single bottom
 * slot and step back; when the beast replies or delivers a reality, crisp
 * high-contrast NGO bubbles surface over the dark glass.
 */

import { el } from "./rx.js";

function mountGlassField(canvas) {
  const ctx = canvas.getContext("2d");
  if (!ctx) return { setIntensity() {} };
  let intensity = 0.25;
  let pointerX = 0.5;
  let pointerY = 0.46;
  let t = 0;

  const nodes = Array.from({ length: 18 }, (_, i) => {
    const ring = i < 6 ? 0.19 : i < 12 ? 0.34 : 0.48;
    const baseAng = (i / (i < 6 ? 6 : 6)) * Math.PI * 2 + (i >= 12 ? 0.55 : i >= 6 ? 0.28 : 0);
    const speed = (i % 2 === 0 ? 1 : -1) * (0.0018 + (i % 5) * 0.0005);
    return { ring, baseAng, speed, size: i < 6 ? 3.5 : i < 12 ? 2.6 : 2.1, hue: i % 3 };
  });

  function resize() {
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = Math.round(rect.width * dpr);
    const h = Math.round(rect.height * dpr);
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function frame() {
    resize();
    const w = canvas.clientWidth || 1;
    const h = canvas.clientHeight || 1;
    t += 1 + intensity * 2.2;

    // Pitch obsidian gradient
    const bg = ctx.createRadialGradient(w * pointerX, h * pointerY, 10, w * 0.5, h * 0.46, Math.max(w, h) * 0.78);
    bg.addColorStop(0, intensity > 0.6 ? "#1b1038" : "#130d29");
    bg.addColorStop(0.52, "#090615");
    bg.addColorStop(1, "#04030a");
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    // Subtle crisp architectural grid behind one-way glass
    ctx.strokeStyle = "rgba(129, 92, 221, 0.09)";
    ctx.lineWidth = 1;
    const step = 36;
    ctx.beginPath();
    for (let x = (w * 0.5) % step; x < w; x += step) {
      ctx.moveTo(x + 0.5, 0);
      ctx.lineTo(x + 0.5, h);
    }
    for (let y = (h * 0.46) % step; y < h; y += step) {
      ctx.moveTo(0, y + 0.5);
      ctx.lineTo(w, y + 0.5);
    }
    ctx.stroke();

    const cx = w * 0.5 + (pointerX - 0.5) * 18;
    const cy = h * 0.46 + (pointerY - 0.5) * 14;
    const baseR = Math.min(w, h) * 0.88;

    // Breathing concentric harmonic rings + outer immune membrane barrier
    const rings = [
      { r: baseR * 0.14, color: "rgba(144, 244, 228, 0.30)", dash: [] },
      { r: baseR * 0.27, color: "rgba(139, 98, 255, 0.24)", dash: [4, 6] },
      { r: baseR * 0.40, color: "rgba(232, 79, 168, 0.22)", dash: [2, 7] },
      { r: baseR * 0.50, color: "rgba(91, 180, 226, 0.34)", dash: [8, 5] },
    ];
    for (let i = 0; i < rings.length; i++) {
      const rg = rings[i];
      const breathe = Math.sin(t * 0.018 + i * 1.1) * (2.5 + intensity * 4);
      ctx.save();
      ctx.strokeStyle = rg.color;
      ctx.lineWidth = i === 3 ? 1.5 : 1.1;
      ctx.setLineDash(rg.dash);
      ctx.beginPath();
      ctx.arc(cx, cy, Math.max(12, rg.r + breathe), 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Compute orbiting silicon nodes
    const pts = nodes.map((n, idx) => {
      const ang = n.baseAng + t * n.speed;
      const rad = baseR * n.ring + Math.sin(t * 0.02 + idx) * 5;
      return {
        x: cx + Math.cos(ang) * rad,
        y: cy + Math.sin(ang) * rad,
        size: n.size,
        hue: n.hue,
      };
    });

    // Synaptic filaments
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i];
      if (i < 6) {
        ctx.strokeStyle = "rgba(144, 244, 228, 0.18)";
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(a.x, a.y);
        ctx.stroke();
      }
      const next = pts[(i + 1) % pts.length];
      const dist = Math.hypot(a.x - next.x, a.y - next.y);
      if (dist < baseR * 0.34) {
        ctx.strokeStyle = i % 2 === 0 ? "rgba(139, 98, 255, 0.18)" : "rgba(232, 79, 168, 0.16)";
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(next.x, next.y);
        ctx.stroke();
      }
    }

    // Center faceted silicon eye / core
    const pulse = 1 + Math.sin(t * 0.035) * (0.09 + intensity * 0.12);
    const coreR = Math.max(11, Math.min(24, baseR * 0.048)) * pulse;
    const glow = ctx.createRadialGradient(cx, cy, 2, cx, cy, coreR * 3.4);
    glow.addColorStop(0, "rgba(144, 244, 228, 0.65)");
    glow.addColorStop(0.42, "rgba(129, 92, 221, 0.28)");
    glow.addColorStop(1, "rgba(0, 0, 0, 0)");
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(cx, cy, coreR * 3.4, 0, Math.PI * 2);
    ctx.fill();

    // Crisp rotating diamond core
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(t * 0.004);
    ctx.strokeStyle = "#90f4e4";
    ctx.fillStyle = "rgba(144, 244, 228, 0.16)";
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(0, -coreR);
    ctx.lineTo(coreR, 0);
    ctx.lineTo(0, coreR);
    ctx.lineTo(-coreR, 0);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    // Node jewels
    for (const p of pts) {
      ctx.fillStyle = p.hue === 0 ? "#90f4e4" : p.hue === 1 ? "#e84fa8" : "#9b7bff";
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      ctx.fill();
    }

    requestAnimationFrame(frame);
  }

  canvas.addEventListener("pointermove", (ev) => {
    const r = canvas.getBoundingClientRect();
    if (r.width > 0 && r.height > 0) {
      pointerX = Math.max(0.1, Math.min(0.9, (ev.clientX - r.left) / r.width));
      pointerY = Math.max(0.1, Math.min(0.9, (ev.clientY - r.top) / r.height));
    }
  });

  // Render first frame synchronously so even instant headless screenshots show the living abyss!
  frame();

  return {
    setIntensity(v) {
      intensity = Math.max(0.2, Math.min(1, v));
    },
  };
}

export function mountJine(container, store, actions) {
  const glassCanvas = el("canvas", { class: "om-glass-canvas" });
  const feed = el("div", { class: "om-jine-feed" });
  const anchorChips = el("div", { class: "om-anchor-chips" });

  const textarea = el("textarea", {
    class: "ngo-textarea om-spark-input",
    rows: "1",
    placeholder: "…",
  });
  textarea.addEventListener("keydown", (ev) => {
    if (ev.key === "Enter" && !ev.shiftKey && !ev.isComposing) {
      ev.preventDefault();
      submit();
    }
  });

  const sendBtn = el("button", {
    class: "ngo-btn primary om-spark-send",
    type: "button",
    text: "↵",
    title: "发送",
    onClick: () => submit(),
  });

  function submit() {
    const text = textarea.value.trim();
    if (!text) return;
    const st = store.get();
    textarea.value = "";
    actions.say({
      text,
      anchors: st.pendingAnchors || [],
    });
  }

  const composer = el("div", { class: "om-jine-composer" }, [
    anchorChips,
    el("div", { class: "om-compose-row" }, [textarea, sendBtn]),
  ]);

  const glassStage = el("div", { class: "om-jine-glass" }, [glassCanvas, feed]);
  container.innerHTML = "";
  container.appendChild(glassStage);
  container.appendChild(composer);

  const field = mountGlassField(glassCanvas);

  function render(app) {
    anchorChips.innerHTML = "";
    for (let i = 0; i < (app.pendingAnchors || []).length; i++) {
      const a = app.pendingAnchors[i];
      const label = a.locator ? `${a.path} · ${a.locator}` : a.path;
      anchorChips.appendChild(
        el("span", { class: "om-chip" }, [
          el("span", { text: label }),
          el("button", { type: "button", text: "×", onClick: () => actions.removeAnchor(i) }),
        ])
      );
    }

    const ks = app.kernel;
    feed.innerHTML = "";
    if (!ks) return;

    const runningCount = Object.values(ks.impulses || {}).filter((i) => i.status === "running").length;
    field.setIntensity(runningCount > 0 ? 0.92 : 0.28);

    const speciesLabel = new Map((app.species || []).map((s) => [s.id, s.label || s.id]));

    for (const u of ks.utterances || []) {
      const isYou = u.from === "you";
      const who = isYou ? "你" : (speciesLabel.get(u.from) || u.from);
      const bubbleKids = [el("div", { class: "om-bubble-text", text: u.text })];

      if (!isYou && u.worldId && ks.worlds && ks.worlds[u.worldId]) {
        const w = ks.worlds[u.worldId];
        bubbleKids.push(
          el("div", { class: "om-world-jump-row" }, [
            el("button", {
              class: "ngo-btn om-mini-btn",
              type: "button",
              text: w.label ? `看 ${w.label}` : "看现场",
              onClick: () => actions.previewWorldAndStage(u.worldId),
            }),
          ])
        );
      }

      if (u.kind === "ask" && u.options && u.options.length > 0 && !u.resolved) {
        const optsWrap = el("div", { class: "om-ask-opts" });
        for (const opt of u.options) {
          optsWrap.appendChild(
            el("button", {
              class: "ngo-btn",
              type: "button",
              text: opt,
              onClick: () => actions.say({ text: opt, holeId: u.holeId }),
            })
          );
        }
        bubbleKids.push(optsWrap);
      }

      feed.appendChild(
        el("div", { class: `om-msg ${isYou ? "you" : "ai"}` }, [
          el("div", { class: "om-msg-meta", text: who }),
          el("div", { class: "om-bubble" }, bubbleKids),
        ])
      );
    }

    // Live streaming / hunting impulses
    const streams = app.liveStreams || {};
    for (const [impId, s] of Object.entries(streams)) {
      if (!s || (!s.text && !s.tool)) continue;
      const who = speciesLabel.get(s.speciesId) || s.speciesId;
      const kids = [];
      if (s.tool) kids.push(el("div", { class: "om-tool-pulse", text: s.tool }));
      if (s.text) kids.push(el("div", { class: "om-bubble-text", text: s.text }));
      feed.appendChild(
        el("div", { class: "om-msg ai stream", "data-imp": impId }, [
          el("div", { class: "om-msg-meta", text: who }),
          el("div", { class: "om-bubble" }, kids),
        ])
      );
    }

    feed.scrollTop = feed.scrollHeight;
  }

  return { render };
}
