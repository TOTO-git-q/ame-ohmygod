/**
 * One-Way Obsidian Glass, Silicon Pantheon Dock & Multimodal Spark Console (`ui/jine.js`).
 *
 * Human Builder Craft:
 *   - Reactive 60fps Obsidian Field: pulses with armed/active minds + shockwave on spark launch.
 *   - Silicon Pantheon Dock: zero-friction mind summoning (`自动` | tap 1 mind = solo | tap 2+ minds = live Quantum Duel | `⚔` quick A/B toggle).
 *   - 100% data-driven from `/api/species` (`kit/species.json`) — live CLI online LEDs, quotaGuard amber ring, crisp 1-line hover role whispers.
 *   - Multimodal Sparks: Ctrl+V screenshot paste, drag-and-drop image veil, file picker, and Stage Reticle pixel crops — rendered as crisp thumbnails!
 *   - Live Hunting HUD: real ticking stopwatch + animated waveform + live tool status BEFORE first token even arrives, plus 1-click failure retry / switch-mind recovery.
 */

import { el } from "./rx.js";

function harnessGlyph(harnessId) {
  const h = String(harnessId || "").toLowerCase();
  if (h.includes("agy") || h.includes("gemini")) return "◆";
  if (h.includes("codex") || h.includes("openai")) return "▲";
  if (h.includes("claude") || h.includes("anthropic")) return "★";
  return "◇";
}

function harnessAccent(harnessId) {
  const h = String(harnessId || "").toLowerCase();
  if (h.includes("agy") || h.includes("gemini")) return "#90f4e4";
  if (h.includes("codex") || h.includes("openai")) return "#b38eff";
  if (h.includes("claude") || h.includes("anthropic")) return "#ffd166";
  return "#7fd4ff";
}

function humanizeTool(raw) {
  const s = String(raw || "").trim();
  if (!s) return "正在推演…";
  if (s === "read_file" || s.startsWith("Read")) return "读取工作区…";
  if (s === "write_file" || s.startsWith("Write") || s.startsWith("Edit")) return `写入文件 ${s.split(" ").slice(1).join(" ")}`.trim();
  if (s === "call_mcp_tool") return "同步语义晶格…";
  if (s.startsWith("command")) return `执行命令 ${s.slice(7).trim()}`.trim();
  return s;
}
function formatElapsed(startedAt) {
  if (!startedAt) return "0s";
  const sec = Math.max(0, Math.floor((Date.now() - Date.parse(startedAt)) / 1000));
  if (sec < 60) return `${sec}s`;
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}m${String(s).padStart(2, "0")}s`;
}

function readFileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result || ""));
    r.onerror = () => reject(new Error("读取图片失败"));
    r.readAsDataURL(file);
  });
}

function mountGlassField(canvas) {
  const ctx = canvas.getContext("2d");
  if (!ctx) return { setState() {}, pulseShockwave() {} };

  let intensity = 0.25;
  let duelArmed = false;
  let accentHex = "#90f4e4";
  let pointerX = 0.5;
  let pointerY = 0.44;
  let t = 0;
  const ripples = [];

  const nodes = Array.from({ length: 20 }, (_, i) => {
    const ring = i < 6 ? 0.17 : i < 13 ? 0.31 : 0.45;
    const groupSize = i < 6 ? 6 : i < 13 ? 7 : 7;
    const baseAng = ((i % groupSize) / groupSize) * Math.PI * 2 + (i >= 13 ? 0.55 : i >= 6 ? 0.28 : 0);
    const speed = (i % 2 === 0 ? 1 : -1) * (0.0017 + (i % 5) * 0.00045);
    return { ring, baseAng, speed, size: i < 6 ? 3.4 : i < 13 ? 2.5 : 2.0, hue: i % 3 };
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
    t += 1 + intensity * 2.4;

    // Deep pitch obsidian atmospheric gradient
    const bg = ctx.createRadialGradient(w * pointerX, h * pointerY, 10, w * 0.5, h * 0.44, Math.max(w, h) * 0.8);
    bg.addColorStop(0, duelArmed ? "#230f34" : intensity > 0.6 ? "#1b1038" : "#120c27");
    bg.addColorStop(0.52, "#080514");
    bg.addColorStop(1, "#04030a");
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    // Subtle crisp architectural blueprint grid behind glass
    ctx.strokeStyle = duelArmed ? "rgba(255, 79, 168, 0.09)" : "rgba(129, 92, 221, 0.085)";
    ctx.lineWidth = 1;
    const step = 36;
    ctx.beginPath();
    for (let x = (w * 0.5) % step; x < w; x += step) {
      ctx.moveTo(x + 0.5, 0);
      ctx.lineTo(x + 0.5, h);
    }
    for (let y = (h * 0.44) % step; y < h; y += step) {
      ctx.moveTo(0, y + 0.5);
      ctx.lineTo(w, y + 0.5);
    }
    ctx.stroke();

    const cx = w * 0.5 + (pointerX - 0.5) * 16;
    const cy = h * 0.44 + (pointerY - 0.5) * 12;
    const baseR = Math.min(w, h) * 0.86;

    // Breathing concentric harmonic rings + outer immune membrane barrier
    const rings = [
      { r: baseR * 0.13, color: duelArmed ? "rgba(255, 79, 168, 0.38)" : "rgba(144, 244, 228, 0.30)", dash: [] },
      { r: baseR * 0.25, color: "rgba(139, 98, 255, 0.24)", dash: [4, 6] },
      { r: baseR * 0.37, color: duelArmed ? "rgba(255, 79, 168, 0.32)" : "rgba(232, 79, 168, 0.20)", dash: [2, 7] },
      { r: baseR * 0.48, color: "rgba(91, 180, 226, 0.32)", dash: [8, 5] },
    ];
    for (let i = 0; i < rings.length; i++) {
      const rg = rings[i];
      const breathe = Math.sin(t * 0.018 + i * 1.1) * (2.5 + intensity * 4.5);
      ctx.save();
      ctx.strokeStyle = rg.color;
      ctx.lineWidth = i === 3 ? 1.5 : 1.1;
      ctx.setLineDash(rg.dash);
      ctx.beginPath();
      ctx.arc(cx, cy, Math.max(12, rg.r + breathe), 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Dual plasma orbital arcs when Duel Mode is armed or active
    if (duelArmed || intensity > 0.65) {
      ctx.save();
      ctx.lineWidth = 2;
      const a0 = t * 0.014;
      ctx.strokeStyle = "rgba(144, 244, 228, 0.55)";
      ctx.beginPath();
      ctx.arc(cx, cy, baseR * 0.20, a0, a0 + Math.PI * 0.65);
      ctx.stroke();

      ctx.strokeStyle = "rgba(255, 79, 168, 0.62)";
      ctx.beginPath();
      ctx.arc(cx, cy, baseR * 0.20, a0 + Math.PI, a0 + Math.PI * 1.65);
      ctx.stroke();
      ctx.restore();
    }

    // Expanding shockwave ripples fired when human launches a spark
    for (let i = ripples.length - 1; i >= 0; i--) {
      const rp = ripples[i];
      rp.r += 7.5;
      rp.alpha *= 0.94;
      if (rp.alpha < 0.02 || rp.r > Math.max(w, h)) {
        ripples.splice(i, 1);
        continue;
      }
      ctx.save();
      ctx.strokeStyle = rp.color;
      ctx.globalAlpha = rp.alpha;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(cx, cy, rp.r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Orbiting silicon nodes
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
        ctx.strokeStyle = duelArmed ? "rgba(255, 79, 168, 0.22)" : "rgba(144, 244, 228, 0.17)";
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(a.x, a.y);
        ctx.stroke();
      }
      const next = pts[(i + 1) % pts.length];
      const dist = Math.hypot(a.x - next.x, a.y - next.y);
      if (dist < baseR * 0.34) {
        ctx.strokeStyle = i % 2 === 0 ? "rgba(139, 98, 255, 0.17)" : "rgba(232, 79, 168, 0.15)";
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(next.x, next.y);
        ctx.stroke();
      }
    }

    // Center faceted silicon crystal core
    const pulse = 1 + Math.sin(t * 0.036) * (0.09 + intensity * 0.13);
    const coreR = Math.max(11, Math.min(24, baseR * 0.048)) * pulse;
    const glow = ctx.createRadialGradient(cx, cy, 2, cx, cy, coreR * 3.5);
    glow.addColorStop(0, duelArmed ? "rgba(255, 79, 168, 0.65)" : "rgba(144, 244, 228, 0.62)");
    glow.addColorStop(0.42, "rgba(129, 92, 221, 0.26)");
    glow.addColorStop(1, "rgba(0, 0, 0, 0)");
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(cx, cy, coreR * 3.5, 0, Math.PI * 2);
    ctx.fill();

    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(t * 0.004);
    ctx.strokeStyle = duelArmed ? "#ff4fa8" : accentHex;
    ctx.fillStyle = duelArmed ? "rgba(255, 79, 168, 0.16)" : "rgba(144, 244, 228, 0.16)";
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

    for (const p of pts) {
      ctx.fillStyle = p.hue === 0 ? accentHex : p.hue === 1 ? "#ff4fa8" : "#9b7bff";
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      ctx.fill();
    }

    requestAnimationFrame(frame);
  }

  (canvas.parentElement || canvas).addEventListener("pointermove", (ev) => {
    const r = canvas.getBoundingClientRect();
    if (r.width > 0 && r.height > 0) {
      pointerX = Math.max(0.1, Math.min(0.9, (ev.clientX - r.left) / r.width));
      pointerY = Math.max(0.1, Math.min(0.9, (ev.clientY - r.top) / r.height));
    }
  });

  frame();

  return {
    setState(opts) {
      intensity = Math.max(0.2, Math.min(1, opts.intensity ?? 0.28));
      duelArmed = Boolean(opts.duelArmed);
      accentHex = opts.accentHex || "#90f4e4";
    },
    pulseShockwave(color = "#90f4e4") {
      ripples.push({ r: 16, alpha: 0.9, color });
    },
  };
}

export function mountJine(container, store, actions) {
  const glassCanvas = el("canvas", { class: "om-glass-canvas" });
  const dropVeil = el("div", { class: "om-drop-veil", hidden: true }, [
    el("div", { class: "om-drop-veil-card" }, [
      el("span", { class: "om-drop-glyph", text: "◈" }),
      el("span", { text: "松手投喂参考图" }),
    ]),
  ]);
  const feed = el("div", { class: "om-jine-feed" });

  // Pantheon Mind Summoning Dock (zero clutter, instant solo/multi-mind duel control)
  const pantheonBar = el("div", { class: "om-pantheon" });
  const pantheonTip = el("div", { class: "om-pantheon-tip", hidden: true });
  const anchorChips = el("div", { class: "om-anchor-chips" });

  const fileInput = el("input", {
    type: "file",
    accept: "image/*",
    multiple: true,
    hidden: true,
  });

  async function ingestImageFiles(fileList) {
    const files = Array.from(fileList || []).filter((f) => f && f.type && f.type.startsWith("image/"));
    if (files.length === 0) return;
    for (const f of files) {
      try {
        const dataUrl = await readFileAsDataUrl(f);
        await actions.attachImageDataUrl(dataUrl, f.name || "参考图.png");
      } catch (err) {
        actions.toast(String(err?.message || "图片上传失败"), "error");
      }
    }
  }

  fileInput.addEventListener("change", async () => {
    await ingestImageFiles(fileInput.files);
    fileInput.value = "";
  });

  const attachBtn = el("button", {
    class: "om-attach-btn",
    type: "button",
    title: "附参考图（也可直接 Ctrl+V 粘贴截图或拖拽进来）",
    text: "+图",
    onClick: () => fileInput.click(),
  });

  const textarea = el("textarea", {
    class: "ngo-textarea om-spark-input",
    rows: "1",
    placeholder: "丢进火种，或 Ctrl+V 贴图…",
  });

  function autoResize() {
    textarea.style.height = "auto";
    const h = Math.min(120, Math.max(36, textarea.scrollHeight));
    textarea.style.height = `${h}px`;
    textarea.style.overflowY = textarea.scrollHeight > 120 ? "auto" : "hidden";
  }
  textarea.addEventListener("input", autoResize);
  textarea.addEventListener("keydown", (ev) => {
    if (ev.key === "Enter" && !ev.shiftKey && !ev.isComposing) {
      ev.preventDefault();
      submit();
    }
  });
  textarea.addEventListener("paste", async (ev) => {
    const items = Array.from(ev.clipboardData?.items || []);
    const imgFiles = items
      .filter((it) => it.kind === "file" && it.type.startsWith("image/"))
      .map((it) => it.getAsFile())
      .filter(Boolean);
    if (imgFiles.length > 0) {
      ev.preventDefault();
      await ingestImageFiles(imgFiles);
    }
  });

  const sendBtn = el("button", {
    class: "ngo-btn primary om-spark-send",
    type: "button",
    text: "↵",
    title: "发送 (Enter)",
    onClick: () => submit(),
  });

  function submit() {
    const text = textarea.value.trim();
    const st = store.get();
    if (!text && (!st.pendingAnchors || st.pendingAnchors.length === 0)) return;
    const selected = st.selectedSpecies || [];
    const superposeCount = selected.length >= 2 ? selected.length : (st.duelMode ? 2 : 1);
    const sparkText = text || "请结合附带的参考图与锚点进行优化";
    textarea.value = "";
    autoResize();
    field.pulseShockwave(superposeCount >= 2 ? "#ff4fa8" : "#90f4e4");
    actions.say({
      text: sparkText,
      anchors: st.pendingAnchors || [],
      preferredSpecies: selected.length > 0 ? selected : undefined,
      superposeCount,
    });
  }

  const composer = el("div", { class: "om-jine-composer" }, [
    pantheonTip,
    pantheonBar,
    anchorChips,
    el("div", { class: "om-compose-row" }, [fileInput, attachBtn, textarea, sendBtn]),
  ]);

  const glassStage = el("div", { class: "om-jine-glass" }, [glassCanvas, feed, dropVeil]);

  // Drag-and-drop image support directly onto the glass pane
  let dragDepth = 0;
  container.addEventListener("dragenter", (ev) => {
    if (ev.dataTransfer && Array.from(ev.dataTransfer.types || []).includes("Files")) {
      dragDepth++;
      dropVeil.hidden = false;
    }
  });
  container.addEventListener("dragover", (ev) => {
    if (ev.dataTransfer && Array.from(ev.dataTransfer.types || []).includes("Files")) {
      ev.preventDefault();
    }
  });
  container.addEventListener("dragleave", () => {
    dragDepth = Math.max(0, dragDepth - 1);
    if (dragDepth === 0) dropVeil.hidden = true;
  });
  container.addEventListener("drop", async (ev) => {
    ev.preventDefault();
    dragDepth = 0;
    dropVeil.hidden = true;
    if (ev.dataTransfer?.files?.length) {
      await ingestImageFiles(ev.dataTransfer.files);
    }
  });

  container.innerHTML = "";
  container.appendChild(glassStage);
  container.appendChild(composer);

  const field = mountGlassField(glassCanvas);

  // Live 1s stopwatch tick while any impulse is running
  const tickTimer = setInterval(() => {
    const timers = feed.querySelectorAll("[data-started-at]");
    for (const node of timers) {
      node.textContent = formatElapsed(node.getAttribute("data-started-at"));
    }
  }, 1000);
  window.addEventListener("beforeunload", () => clearInterval(tickTimer));

  function showTip(text, accent) {
    if (!text) {
      pantheonTip.hidden = true;
      return;
    }
    pantheonTip.textContent = text;
    pantheonTip.style.borderColor = accent || "#90f4e4";
    pantheonTip.hidden = false;
  }

  function renderPantheon(app) {
    const species = app.species || [];
    const selected = app.selectedSpecies || [];
    const duelArmed = selected.length >= 2 || (selected.length === 0 && app.duelMode);

    pantheonBar.innerHTML = "";

    // 1. Auto sigil
    const isAuto = selected.length === 0;
    const autoBtn = el("button", {
      class: `om-mind-pill auto${isAuto ? " active" : ""}`,
      type: "button",
      onClick: () => actions.clearSpeciesSelection(),
    }, [
      el("span", { class: "om-mind-glyph", text: "◎" }),
      el("span", { text: "自动" }),
    ]);
    autoBtn.addEventListener("mouseenter", () => showTip("自动路由 · 无偏轮转已安装的本地写引擎", "#90f4e4"));
    autoBtn.addEventListener("mouseleave", () => showTip(""));
    pantheonBar.appendChild(autoBtn);

    // 2. Dynamic Species Sigils from `/api/species` (ZERO hardcoded vendor names!)
    for (const sp of species) {
      const active = selected.includes(sp.id);
      const accent = harnessAccent(sp.harness);
      const pill = el("button", {
        class: `om-mind-pill${active ? " active" : ""}${sp.available === false ? " offline" : ""}${sp.quotaGuard ? " quota" : ""}${duelArmed && active ? " duel" : ""}`,
        type: "button",
        onClick: () => actions.toggleSpecies(sp.id),
      }, [
        el("span", { class: `om-mind-led ${sp.available === false ? "off" : "on"}` }),
        el("span", { class: "om-mind-glyph", text: harnessGlyph(sp.harness) }),
        el("span", { text: sp.label || sp.id }),
        sp.quotaGuard ? el("span", { class: "om-quota-dot", title: "消耗独立配额" }) : null,
      ]);

      const tipText = [
        sp.hint || `${sp.vendor} · ${sp.model}`,
        sp.access === "read" ? "只读" : "可写",
        sp.available === false ? "（本机未检测到 CLI）" : "已就绪",
        sp.quotaGuard ? "· 注意配额" : "",
      ].filter(Boolean).join(" ");

      pill.addEventListener("mouseenter", () => showTip(tipText, accent));
      pill.addEventListener("mouseleave", () => showTip(""));
      pantheonBar.appendChild(pill);
    }

    // 3. Duel quick-ignite toggle (`⚔ 对决` / `⚔ 2路`)
    const duelLabel = selected.length >= 2 ? `⚔ ${selected.length}路` : "⚔ 对决";
    const duelBtn = el("button", {
      class: `om-mind-pill duel-toggle${duelArmed ? " active duel" : ""}`,
      type: "button",
      onClick: () => actions.toggleDuelMode(),
    }, [
      el("span", { text: duelLabel }),
    ]);
    duelBtn.addEventListener("mouseenter", () =>
      showTip("量子拉帘对决 · 同时唤起多路引擎并行构建，现场直接拉帘留 A / 留 B / 融合", "#ff4fa8")
    );
    duelBtn.addEventListener("mouseleave", () => showTip(""));
    pantheonBar.appendChild(duelBtn);

    // Update send button visual state
    sendBtn.textContent = duelArmed ? "⚔" : "↵";
    sendBtn.classList.toggle("duel-fire", duelArmed);
    sendBtn.title = duelArmed ? "点燃双脑拉帘对决 (Enter)" : "点燃火种 (Enter)";
  }

  function render(app) {
    renderPantheon(app);

    // Render attached visual thumbnails & spatial file/line anchors
    anchorChips.innerHTML = "";
    const anchors = app.pendingAnchors || [];
    for (let i = 0; i < anchors.length; i++) {
      const a = anchors[i];
      const label = a.locator ? `${a.path} · ${a.locator}` : a.path;
      const thumbUrl = a.previewUrl || "";
      anchorChips.appendChild(
        el("span", { class: `om-chip${thumbUrl ? " has-thumb" : ""}` }, [
          thumbUrl ? el("img", { class: "om-chip-thumb", src: thumbUrl, alt: "" }) : null,
          el("span", { class: "om-chip-label", text: label }),
          el("button", { type: "button", text: "×", onClick: () => actions.removeAnchor(i) }),
        ])
      );
    }

    const ks = app.kernel;
    feed.innerHTML = "";
    if (!ks) return;

    const speciesMap = new Map((app.species || []).map((s) => [s.id, s]));
    const speciesLabel = new Map((app.species || []).map((s) => [s.id, s.label || s.id]));

    const runningImpulses = Object.values(ks.impulses || {}).filter(
      (i) => i.status === "running" || i.status === "starting"
    );
    const selected = app.selectedSpecies || [];
    const duelArmed = selected.length >= 2 || (selected.length === 0 && app.duelMode) || runningImpulses.length >= 2;
    const primaryAccent = selected.length === 1
      ? harnessAccent(speciesMap.get(selected[0])?.harness)
      : "#90f4e4";

    field.setState({
      intensity: runningImpulses.length > 0 ? 0.94 : 0.28,
      duelArmed,
      accentHex: primaryAccent,
    });

    // Render historical utterances
    for (const u of ks.utterances || []) {
      const isYou = u.from === "you";
      const sp = !isYou ? speciesMap.get(u.from) : null;
      const who = isYou ? "你" : (speciesLabel.get(u.from) || u.from);
      const bubbleKids = [];

      // Render attached anchors/crops inside human bubble
      if (isYou && u.anchors && u.anchors.length > 0) {
        const attRow = el("div", { class: "om-msg-anchors" });
        for (const a of u.anchors) {
          attRow.appendChild(
            el("span", { class: "om-msg-anchor-pill", text: a.locator ? `${a.path} · ${a.locator}` : a.path })
          );
        }
        bubbleKids.push(attRow);
      }

      bubbleKids.push(el("div", { class: "om-bubble-text", text: u.text }));

      // World artifacts & quick Diff jump on silicon conclusion bubbles
      if (!isYou && u.worldId && ks.worlds && ks.worlds[u.worldId]) {
        const w = ks.worlds[u.worldId];
        const rowKids = [
          el("button", {
            class: "ngo-btn om-mini-btn",
            type: "button",
            text: w.label ? `看 ${w.label}` : "看现场",
            onClick: () => actions.previewWorldAndStage(u.worldId, "preview"),
          }),
          el("button", {
            class: "ngo-btn om-mini-btn",
            type: "button",
            text: "看改动",
            onClick: () => actions.previewWorldAndStage(u.worldId, "diff"),
          }),
        ];
        const changed = (w.changedPaths || []).slice(0, 3);
        for (const cp of changed) {
          rowKids.push(
            el("button", {
              class: "om-file-pill-btn",
              type: "button",
              text: cp.split("/").pop() || cp,
              title: cp,
              onClick: () => actions.jumpToFile(cp),
            })
          );
        }
        bubbleKids.push(el("div", { class: "om-world-jump-row" }, rowKids));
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

      const metaKids = [];
      if (!isYou && sp) {
        metaKids.push(el("span", { class: "om-meta-glyph", text: harnessGlyph(sp.harness) }));
      }
      metaKids.push(el("span", { text: who }));

      feed.appendChild(
        el("div", { class: `om-msg ${isYou ? "you" : "ai"}` }, [
          el("div", { class: "om-msg-meta" }, metaKids),
          el("div", { class: "om-bubble" }, bubbleKids),
        ])
      );
    }

    // Crystal-Clear Failure Recovery Cards for open holes whose latest impulse failed/timed out
    for (const h of Object.values(ks.holes || {})) {
      if (h.state === "closed" || h.state === "dropped") continue;
      const holeImps = Object.values(ks.impulses || {})
        .filter((i) => i.holeId === h.id)
        .sort((a, b) => (b.startedAt || "").localeCompare(a.startedAt || ""));
      const latest = holeImps[0];
      if (latest && (latest.status === "failed" || latest.status === "timeout")) {
        const who = speciesLabel.get(latest.speciesId) || latest.speciesId;
        const alt = (app.species || []).find((s) => s.id !== latest.speciesId && s.available !== false && s.access === "write");
        feed.appendChild(
          el("div", { class: "om-msg ai error" }, [
            el("div", { class: "om-msg-meta error", text: `${who} · ${latest.status === "timeout" ? "超时" : "中断"}` }),
            el("div", { class: "om-bubble error" }, [
              el("div", { class: "om-bubble-text", text: latest.error || "执行未能完成，请重试或切换其他引擎。" }),
              el("div", { class: "om-world-jump-row" }, [
                el("button", {
                  class: "ngo-btn om-mini-btn",
                  type: "button",
                  text: "重试",
                  onClick: () => actions.retryHole(h.id, latest.speciesId),
                }),
                alt
                  ? el("button", {
                      class: "ngo-btn primary om-mini-btn",
                      type: "button",
                      text: `换 ${alt.label} 重跑`,
                      onClick: () => actions.retryHole(h.id, alt.id),
                    })
                  : null,
              ]),
            ]),
          ])
        );
      }
    }

    // Optimistic prompt + instant waking pulse while /say is in flight
    if (app.pendingPrompt) {
      feed.appendChild(
        el("div", { class: "om-msg you" }, [
          el("div", { class: "om-msg-meta", text: "你" }),
          el("div", { class: "om-bubble" }, [
            el("div", { class: "om-bubble-text", text: app.pendingPrompt.text }),
          ]),
        ])
      );
      feed.appendChild(
        el("div", { class: "om-msg ai stream" }, [
          el("div", { class: "om-msg-meta", text: "唤醒硅基" }),
          el("div", { class: "om-bubble" }, [
            el("div", { class: "om-pulse-head" }, [
              el("span", { class: "om-eq" }, [el("i"), el("i"), el("i"), el("i")]),
              el("span", { class: "om-tool-pulse", text: "正在分配沙盒与连接引擎…" }),
              el("span", { class: "om-pulse-timer", "data-started-at": app.pendingPrompt.startedAt, text: "0s" }),
            ]),
          ]),
        ])
      );
    }

    // Live Hunting Neural Pulse Cards (shows IMMEDIATELY when running, even before first token!)
    const streams = app.liveStreams || {};
    const shownImpIds = new Set();

    for (const imp of runningImpulses) {
      shownImpIds.add(imp.id);
      const s = streams[imp.id] || { speciesId: imp.speciesId, text: "", tool: "" };
      const who = speciesLabel.get(imp.speciesId) || imp.speciesId;
      const sp = speciesMap.get(imp.speciesId);
      const kids = [
        el("div", { class: "om-pulse-head" }, [
          el("span", { class: "om-eq" }, [el("i"), el("i"), el("i"), el("i")]),
          el("span", { class: "om-tool-pulse", text: humanizeTool(s.tool) }),
          el("span", { class: "om-pulse-timer", "data-started-at": imp.startedAt, text: formatElapsed(imp.startedAt) }),
        ]),
      ];
      if (s.text) kids.push(el("div", { class: "om-bubble-text", text: s.text }));
      feed.appendChild(
        el("div", { class: "om-msg ai stream", "data-imp": imp.id }, [
          el("div", { class: "om-msg-meta" }, [
            sp ? el("span", { class: "om-meta-glyph", text: harnessGlyph(sp.harness) }) : null,
            el("span", { text: who }),
          ]),
          el("div", { class: "om-bubble" }, kids),
        ])
      );
    }

    for (const [impId, s] of Object.entries(streams)) {
      if (shownImpIds.has(impId) || !s || (!s.text && !s.tool)) continue;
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

  return {
    render,
    focusInput() {
      textarea.focus();
    },
  };
}
