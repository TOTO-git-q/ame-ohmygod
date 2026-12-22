/**
 * One-Way Obsidian Glass Dialogue & Silicon Pantheon Console (`ui/jine.js`).
 *
 * Craft highlights:
 *   - Powered by custom WebGL2 relativistic caustic shader (`shader-field.js`)
 *   - Solo Observatory Crest when space is empty (workspace pill, live online fleet count)
 *   - Safe DOM Markdown rendering with syntax-highlighted code blocks + 1-click copy
 *   - KV-Cache Hit Ratio Jewels on impulses (`⚡ 98% KV`) so radial forking is viscerally tangible
 *   - Rolling Live Tool-Trail timeline inside running impulses (never overwrites history)
 *   - Multimodal Sparks: Ctrl+V screenshot paste, drag-and-drop image veil, file picker, reticle crops
 */

import { el } from "./rx.js";
import { renderMarkdown } from "./md.js";
import { mountObsidianField } from "./shader-field.js";

function harnessGlyph(harnessId) {
  const h = String(harnessId || "").toLowerCase();
  if (h.includes("agy") || h.includes("gemini")) return "◆";
  if (h.includes("codex") || h.includes("openai")) return "▲";
  if (h.includes("claude") || h.includes("anthropic")) return "★";
  return "◇";
}

function harnessAccent(harnessId) {
  const h = String(harnessId || "").toLowerCase();
  if (h.includes("agy") || h.includes("gemini")) return "#6ef7e6";
  if (h.includes("codex") || h.includes("openai")) return "#a87dff";
  if (h.includes("claude") || h.includes("anthropic")) return "#ffba49";
  return "#7fd4ff";
}

function humanizeTool(raw) {
  const s = String(raw || "").trim();
  if (!s) return "正在推演…";
  if (s === "read_file" || s.startsWith("Read")) return "读取工作区…";
  if (s === "write_file" || s.startsWith("Write") || s.startsWith("Edit")) {
    return `写入 ${s.split(" ").slice(1).join(" ")}`.trim();
  }
  if (s === "call_mcp_tool") return "同步语义晶格…";
  if (s.startsWith("command")) return `执行 ${s.slice(7).trim()}`.trim();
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

function formatKvBadge(imp) {
  if (!imp || !imp.usage) return "";
  const cr = imp.usage.cacheReadTokens || 0;
  const inp = imp.usage.inputTokens || 0;
  const out = imp.usage.outputTokens || 0;
  const parts = [];
  if (cr > 0 && cr + inp > 0) {
    const pct = Math.round((cr / (cr + inp)) * 100);
    parts.push(`⚡ ${pct}% KV`);
  }
  if (out > 0) {
    parts.push(`${out} tok`);
  }
  return parts.join(" · ");
}

function readFileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result || ""));
    r.onerror = () => reject(new Error("读取图片失败"));
    r.readAsDataURL(file);
  });
}

export function mountJine(container, store, actions) {
  const glassCanvas = el("canvas", { class: "om-glass-canvas" });
  const dropVeil = el("div", { class: "om-drop-veil", hidden: true }, [
    el("div", { class: "om-drop-veil-card" }, [
      el("span", { text: "◈" }),
      el("span", { text: "松手投喂参考图" }),
    ]),
  ]);

  const soloCrest = el("div", { class: "om-solo-crest", hidden: true });
  const feed = el("div", { class: "om-jine-feed" });

  // Pantheon Mind Summoning Dock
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
    title: "附参考图（支持 Ctrl+V 贴图或拖拽）",
    text: "＋",
    onClick: () => fileInput.click(),
  });

  const textarea = el("textarea", {
    class: "om-spark-input",
    rows: "1",
    placeholder: "丢进火种，或 Ctrl+V 贴图…",
  });

  function autoResize() {
    textarea.style.height = "auto";
    const h = Math.min(132, Math.max(32, textarea.scrollHeight));
    textarea.style.height = `${h}px`;
    textarea.style.overflowY = textarea.scrollHeight > 132 ? "auto" : "hidden";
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
    class: "om-spark-send",
    type: "button",
    text: "↵",
    title: "发送 (Enter)",
    onClick: () => submit(),
  });

  const composeShell = el("div", { class: "om-compose-shell" }, [fileInput, attachBtn, textarea, sendBtn]);
  const composerInner = el("div", { class: "om-composer-inner" }, [pantheonBar, anchorChips, composeShell]);
  const composer = el("div", { class: "om-jine-composer" }, [pantheonTip, composerInner]);

  function submit() {
    const text = textarea.value.trim();
    const st = store.get();
    if (!text && (!st.pendingAnchors || st.pendingAnchors.length === 0)) return;
    const selected = st.selectedSpecies || [];
    const superposeCount = selected.length >= 2 ? selected.length : (st.duelMode ? 2 : 1);
    const sparkText = text || "请结合附带的参考图与锚点进行优化";
    textarea.value = "";
    autoResize();
    field.pulseShockwave(superposeCount >= 2);
    actions.say({
      text: sparkText,
      anchors: st.pendingAnchors || [],
      preferredSpecies: selected.length > 0 ? selected : undefined,
      superposeCount,
    });
  }

  const glassStage = el("div", { class: "om-jine-glass" }, [glassCanvas, soloCrest, feed, dropVeil]);

  // Drag-and-drop image support onto the glass pane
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

  const field = mountObsidianField(glassCanvas);

  // Live 1s stopwatch tick for running impulses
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
    pantheonTip.style.borderColor = accent || "#6ef7e6";
    pantheonTip.hidden = false;
  }

  function renderPantheon(app) {
    const species = app.species || [];
    const selected = app.selectedSpecies || [];
    const duelArmed = selected.length >= 2 || (selected.length === 0 && app.duelMode);

    pantheonBar.innerHTML = "";
    const mindsGroup = el("div", { class: "om-pantheon-minds" });

    const isAuto = selected.length === 0;
    const autoBtn = el("button", {
      class: `om-mind-pill auto${isAuto ? " active" : ""}`,
      type: "button",
      onClick: () => actions.clearSpeciesSelection(),
    }, [
      el("span", { class: "om-mind-glyph", text: "◎" }),
      el("span", { text: "自动" }),
    ]);
    autoBtn.addEventListener("mouseenter", () => showTip("自动路由 · 无偏轮转已就绪的本地写引擎", "#6ef7e6"));
    autoBtn.addEventListener("mouseleave", () => showTip(""));
    mindsGroup.appendChild(autoBtn);

    for (const sp of species) {
      const active = selected.includes(sp.id);
      const accent = harnessAccent(sp.harness);
      const pill = el("button", {
        class: `om-mind-pill${active ? " active" : ""}${sp.available === false ? " offline" : ""}${duelArmed && active ? " duel" : ""}`,
        type: "button",
        onClick: () => actions.toggleSpecies(sp.id),
      }, [
        el("span", { class: `om-mind-led ${sp.available === false ? "off" : "on"}` }),
        el("span", { class: "om-mind-glyph", text: harnessGlyph(sp.harness) }),
        el("span", { text: sp.label || sp.id }),
        sp.quotaGuard ? el("span", { class: "om-quota-dot", title: "独立配额" }) : null,
      ]);

      const tipText = [
        sp.hint || `${sp.vendor} · ${sp.model}`,
        sp.access === "read" ? "只读" : "可写",
        sp.available === false ? "未检测到 CLI" : "就绪",
        sp.quotaGuard ? "· 独立配额" : "",
      ].filter(Boolean).join(" · ");

      pill.addEventListener("mouseenter", () => showTip(tipText, accent));
      pill.addEventListener("mouseleave", () => showTip(""));
      mindsGroup.appendChild(pill);
    }
    pantheonBar.appendChild(mindsGroup);

    const duelLabel = selected.length >= 2 ? `⚔ ${selected.length}路` : "⚔ 对决";
    const duelBtn = el("button", {
      class: `om-mind-pill duel-toggle${duelArmed ? " active duel" : ""}`,
      type: "button",
      onClick: () => actions.toggleDuelMode(),
    }, [el("span", { text: duelLabel })]);
    duelBtn.addEventListener("mouseenter", () =>
      showTip("量子拉帘对决 · 同时唤起多路引擎并行构建，现场直接拉帘留 A / 留 B / 融合", "#ff3d9a")
    );
    duelBtn.addEventListener("mouseleave", () => showTip(""));
    pantheonBar.appendChild(duelBtn);

    composeShell.classList.toggle("duel-armed", duelArmed);
    sendBtn.textContent = duelArmed ? "⚔" : "↵";
    sendBtn.classList.toggle("duel-fire", duelArmed);
    sendBtn.title = duelArmed ? "点燃量子双脑对决 (Enter)" : "点燃火种 (Enter)";
  }

  function render(app) {
    renderPantheon(app);

    // Attached visual crops & code/line anchors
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
    if (!ks) {
      feed.innerHTML = "";
      soloCrest.hidden = true;
      return;
    }

    const speciesMap = new Map((app.species || []).map((s) => [s.id, s]));
    const speciesLabel = new Map((app.species || []).map((s) => [s.id, s.label || s.id]));
    const impulsesByWorld = new Map();
    for (const imp of Object.values(ks.impulses || {})) {
      if (imp.resultWorldId) impulsesByWorld.set(imp.resultWorldId, imp);
    }

    const runningImpulses = Object.values(ks.impulses || {}).filter(
      (i) => i.status === "running" || i.status === "starting"
    );
    const selected = app.selectedSpecies || [];
    const duelArmed = selected.length >= 2 || (selected.length === 0 && app.duelMode) || runningImpulses.length >= 2;
    const primaryAccent = selected.length === 1
      ? harnessAccent(speciesMap.get(selected[0])?.harness)
      : "#6ef7e6";

    field.setState({
      intensity: runningImpulses.length > 0 ? 0.96 : 0.24,
      duelArmed,
      accentHex: primaryAccent,
    });

    const utterances = ks.utterances || [];
    const hasOpenError = Object.values(ks.holes || {}).some((h) => {
      if (h.state === "closed" || h.state === "dropped") return false;
      const latest = Object.values(ks.impulses || {})
        .filter((i) => i.holeId === h.id)
        .sort((a, b) => (b.startedAt || "").localeCompare(a.startedAt || ""))[0];
      return latest && (latest.status === "failed" || latest.status === "timeout");
    });

    const isVirgin = utterances.length === 0 && runningImpulses.length === 0 && !app.pendingPrompt && !hasOpenError;
    soloCrest.hidden = !isVirgin;
    feed.hidden = isVirgin;

    if (isVirgin) {
      const onlineCount = (app.species || []).filter((s) => s.available !== false).length;
      const wsFolder = (ks.workspacePath || "").split(/[\\/]/).filter(Boolean).pop() || ks.workspacePath || "";
      soloCrest.innerHTML = "";
      soloCrest.appendChild(el("div", { class: "om-crest-sigil", text: `AME-Ω · EPOCH ${ks.epoch ?? 0}` }));
      soloCrest.appendChild(el("h1", { class: "om-crest-title", text: ks.title || "新空间" }));
      soloCrest.appendChild(
        el("div", { class: "om-crest-meta" }, [
          wsFolder
            ? el("button", {
                class: "om-crest-pill",
                type: "button",
                title: ks.workspacePath,
                onClick: () => actions.openFolder(ks.workspacePath),
              }, [
                el("span", { text: ks.workspaceKind === "git" ? "⎇" : "◇" }),
                el("span", { text: wsFolder }),
              ])
            : null,
          el("button", {
            class: "om-crest-pill",
            type: "button",
            onClick: () => store.set({ showFleet: true, showProjects: false, showRules: false }),
          }, [
            el("span", { class: "om-dot-ok" }),
            el("span", { text: `${onlineCount} 硅基在线` }),
          ]),
          el("button", {
            class: "om-crest-pill",
            type: "button",
            onClick: () => actions.toggleDuelMode(),
          }, [
            el("span", { text: duelArmed ? "⚔ 对决已就绪" : "⚔ 双脑拉帘" }),
          ]),
        ])
      );
      return;
    }

    // Preserve scroll intent (auto-scroll only if near bottom or new content arrived)
    const wasAtBottom = feed.scrollHeight - feed.scrollTop - feed.clientHeight < 64;
    feed.innerHTML = "";

    for (const u of utterances) {
      const isYou = u.from === "you";
      const sp = !isYou ? speciesMap.get(u.from) : null;
      const who = isYou ? "你" : (speciesLabel.get(u.from) || u.from);
      const accent = isYou ? "#4af2a1" : harnessAccent(sp?.harness);
      const linkedImp = u.worldId ? impulsesByWorld.get(u.worldId) : null;
      const kvText = formatKvBadge(linkedImp);

      const bubbleKids = [];

      if (isYou && u.anchors && u.anchors.length > 0) {
        const attRow = el("div", { class: "om-msg-anchors" });
        for (const a of u.anchors) {
          attRow.appendChild(
            el("span", { class: "om-msg-anchor-pill", text: a.locator ? `${a.path} · ${a.locator}` : a.path })
          );
        }
        bubbleKids.push(attRow);
      }

      bubbleKids.push(renderMarkdown(u.text, (t) => actions.toast(t, "ok")));

      if (!isYou && u.worldId && ks.worlds && ks.worlds[u.worldId]) {
        const w = ks.worlds[u.worldId];
        const rowKids = [
          el("button", {
            class: "om-btn accent xs",
            type: "button",
            text: w.label ? `◈ ${w.label}` : "◈ 看现场",
            onClick: () => actions.previewWorldAndStage(u.worldId, "preview"),
          }),
          el("button", {
            class: "om-btn xs",
            type: "button",
            text: "Δ 改动",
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
              class: "om-btn accent sm",
              type: "button",
              text: opt,
              onClick: () => actions.say({ text: opt, holeId: u.holeId }),
            })
          );
        }
        bubbleKids.push(optsWrap);
      }

      const headKids = [
        el("span", { class: "om-msg-who", style: !isYou ? { color: accent } : undefined }, [
          !isYou && sp ? el("span", { text: harnessGlyph(sp.harness) }) : null,
          el("span", { text: who }),
        ]),
        kvText ? el("span", { class: "om-kv-jewel", text: kvText }) : null,
        el("button", {
          class: "om-msg-copy",
          type: "button",
          text: "复制",
          onClick: async () => {
            try {
              await navigator.clipboard.writeText(u.text || "");
              actions.toast("已复制内容", "ok");
            } catch {}
          },
        }),
      ];

      feed.appendChild(
        el("div", { class: `om-msg ${isYou ? "you" : "ai"}` }, [
          el("div", { class: "om-msg-head" }, headKids),
          el("div", { class: "om-bubble", style: { "--msg-accent": accent } }, bubbleKids),
        ])
      );
    }

    // Failure Recovery Cards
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
            el("div", { class: "om-msg-head" }, [
              el("span", { class: "om-msg-who error", text: `${who} · ${latest.status === "timeout" ? "超时" : "中断"}` }),
            ]),
            el("div", { class: "om-bubble error" }, [
              el("div", { class: "om-selectable", text: latest.error || "执行未能完成，可重试或切换引擎。" }),
              el("div", { class: "om-world-jump-row" }, [
                el("button", {
                  class: "om-btn xs",
                  type: "button",
                  text: "↻ 重试",
                  onClick: () => actions.retryHole(h.id, latest.speciesId),
                }),
                alt
                  ? el("button", {
                      class: "om-btn accent xs",
                      type: "button",
                      text: `⇄ 换 ${alt.label} 重跑`,
                      onClick: () => actions.retryHole(h.id, alt.id),
                    })
                  : null,
              ]),
            ]),
          ])
        );
      }
    }

    // Optimistic prompt while /say is in flight
    if (app.pendingPrompt) {
      feed.appendChild(
        el("div", { class: "om-msg you" }, [
          el("div", { class: "om-msg-head" }, [el("span", { class: "om-msg-who", text: "你" })]),
          el("div", { class: "om-bubble" }, [renderMarkdown(app.pendingPrompt.text)]),
        ])
      );
      feed.appendChild(
        el("div", { class: "om-msg ai stream" }, [
          el("div", { class: "om-msg-head" }, [el("span", { class: "om-msg-who", text: "唤醒硅基" })]),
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

    // Live Hunting Neural Pulse Cards with Rolling Tool-Trail
    const streams = app.liveStreams || {};
    const shownImpIds = new Set();

    for (const imp of runningImpulses) {
      shownImpIds.add(imp.id);
      const s = streams[imp.id] || { speciesId: imp.speciesId, text: "", tool: "", trail: [] };
      const who = speciesLabel.get(imp.speciesId) || imp.speciesId;
      const sp = speciesMap.get(imp.speciesId);
      const kids = [
        el("div", { class: "om-pulse-head" }, [
          el("span", { class: "om-eq" }, [el("i"), el("i"), el("i"), el("i")]),
          el("span", { class: "om-tool-pulse", text: humanizeTool(s.tool) }),
          el("span", { class: "om-pulse-timer", "data-started-at": imp.startedAt, text: formatElapsed(imp.startedAt) }),
        ]),
      ];
      if (s.trail && s.trail.length > 1) {
        kids.push(
          el("div", { class: "om-tool-trail" },
            s.trail.slice(-4).map((step) => el("div", { class: "om-tool-step", text: `› ${humanizeTool(step)}` }))
          )
        );
      }
      if (s.text) kids.push(renderMarkdown(s.text));
      feed.appendChild(
        el("div", { class: "om-msg ai stream", "data-imp": imp.id }, [
          el("div", { class: "om-msg-head" }, [
            el("span", { class: "om-msg-who", style: { color: harnessAccent(sp?.harness) } }, [
              sp ? el("span", { text: harnessGlyph(sp.harness) }) : null,
              el("span", { text: who }),
            ]),
          ]),
          el("div", { class: "om-bubble" }, kids),
        ])
      );
    }

    for (const [impId, s] of Object.entries(streams)) {
      if (shownImpIds.has(impId) || !s || (!s.text && !s.tool)) continue;
      const who = speciesLabel.get(s.speciesId) || s.speciesId;
      const kids = [];
      if (s.tool) kids.push(el("div", { class: "om-tool-pulse", text: humanizeTool(s.tool) }));
      if (s.text) kids.push(renderMarkdown(s.text));
      feed.appendChild(
        el("div", { class: "om-msg ai stream", "data-imp": impId }, [
          el("div", { class: "om-msg-head" }, [el("span", { class: "om-msg-who", text: who })]),
          el("div", { class: "om-bubble" }, kids),
        ])
      );
    }

    if (wasAtBottom) {
      feed.scrollTop = feed.scrollHeight;
    }
  }

  return {
    render,
    focusInput() {
      textarea.focus();
    },
  };
}
