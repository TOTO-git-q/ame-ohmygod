/**
 * Reality-First Precision Stage, Quantum Curtain, Optical Reticle, Code & Diff (`ui/stage.js`).
 *
 * Human Builder Superpowers with ZERO visual bloat:
 *   - `预览 | 源码 | 改动` 3-way instant switch:
 *       * `预览`: Full-bleed live reality + Quantum Curtain laser blade (`留 A | 留 B | 融合`) + viewport presets (`满屏 / 桌面 / 手机`)
 *       * `源码`: Obsidian line-numbered code viewer with 1-click Copy & click-any-line to drop a `path:line` anchor into the spark slot!
 *       * `改动`: Color-coded unified Diff (current vs parent, or B vs A during a Quantum Curtain race)
 *   - `瞄准` (Optical Laser Reticle): drag a glowing cyan box over ANY pixel region on the live app -> Electron `hbShell.capture` snaps the real PNG crop -> uploads to `/media` -> drops a visual thumbnail chip straight into the spark composer!
 *   - Instant World History dropdown (`版本 ▾`) + `同步` (captures human's local VS Code / manual disk edits into Shadow-Git!) + `↻` reload + `↗` external browser.
 */

import { api } from "./net.js";
import { el, matchLensClient, pickDefaultArtifact } from "./rx.js";

function isHtmlPath(relPath) {
  return /\.(html?|xhtml)$/i.test(String(relPath || ""));
}

function worldFileUrl(pid, worldId, filePath) {
  return `${location.origin}/api/projects/${encodeURIComponent(pid)}/worlds/${encodeURIComponent(worldId)}/fs/${filePath
    .split("/")
    .map(encodeURIComponent)
    .join("/")}`;
}

function bytesToBase64(uint8) {
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < uint8.length; i += chunk) {
    binary += String.fromCharCode.apply(null, uint8.subarray(i, i + chunk));
  }
  return btoa(binary);
}

export function mountStage(container, store, actions) {
  let fileFilter = "";
  let showFiles = false;
  let stageMode = "preview"; // "preview" | "code" | "diff"
  let viewportPreset = "full"; // "full" | "desktop" | "mobile"
  let reticleActive = false;
  let showWorldMenu = false;
  let curtainMode = "curtain"; // "a" | "b" | "curtain"
  let wipePct = 50;
  let lastLoadedKeyA = "";
  let lastLoadedKeyB = "";
  let codeCache = { key: "", text: "", binary: false, truncated: false, loading: false, error: "" };
  let diffCache = { key: "", patch: "", names: [], loading: false, error: "" };

  const bar = el("div", { class: "om-stage-bar" });
  const fileRail = el("div", { class: "om-file-rail", hidden: true });
  const fileSearch = el("input", { class: "ngo-input", type: "text", placeholder: "筛文件" });
  fileSearch.addEventListener("input", () => {
    fileFilter = fileSearch.value.trim().toLowerCase();
    render(store.get());
  });
  const fileList = el("div", { class: "om-file-list" });
  fileRail.appendChild(el("div", { class: "om-file-rail-head" }, [fileSearch]));
  fileRail.appendChild(fileList);

  const viewport = el("div", { class: "om-stage-viewport", "data-preset": "full" });
  const frameWrap = el("div", { class: "om-frame-wrap" });
  const frameA = el("iframe", {
    class: "om-lens-frame curtain-a",
    sandbox: "allow-scripts allow-same-origin allow-forms allow-modals allow-popups",
  });
  const frameB = el("iframe", {
    class: "om-lens-frame curtain-b",
    sandbox: "allow-scripts allow-same-origin allow-forms allow-modals allow-popups",
    hidden: true,
  });

  const tagLeft = el("div", { class: "om-curtain-tag left", hidden: true });
  const tagRight = el("div", { class: "om-curtain-tag right", hidden: true });
  const handle = el("div", { class: "om-curtain-handle", hidden: true }, [
    el("div", { class: "om-curtain-laser" }),
    el("div", { class: "om-curtain-knob", text: "⇄" }),
  ]);

  // Optical Laser Reticle Overlay (`瞄准` — box-select ANY pixel region on Stage!)
  const reticleOverlay = el("div", { class: "om-reticle-overlay", hidden: true });
  const reticleBox = el("div", { class: "om-reticle-box", hidden: true });
  const reticleDim = el("div", { class: "om-reticle-dim" });
  reticleBox.appendChild(reticleDim);
  const reticleBanner = el("div", { class: "om-reticle-banner", text: "框选画面任意区域直达硅基视觉 · ESC 退出" });
  reticleOverlay.appendChild(reticleBanner);
  reticleOverlay.appendChild(reticleBox);

  let rStart = null;
  let rRect = null;
  reticleOverlay.addEventListener("pointerdown", (ev) => {
    const bounds = reticleOverlay.getBoundingClientRect();
    rStart = { x: ev.clientX - bounds.left, y: ev.clientY - bounds.top };
    rRect = { x: rStart.x, y: rStart.y, w: 0, h: 0 };
    reticleBox.hidden = false;
    reticleBox.style.left = `${rStart.x}px`;
    reticleBox.style.top = `${rStart.y}px`;
    reticleBox.style.width = "0px";
    reticleBox.style.height = "0px";
    reticleDim.textContent = "0×0";
    reticleOverlay.setPointerCapture(ev.pointerId);
    ev.preventDefault();
  });
  reticleOverlay.addEventListener("pointermove", (ev) => {
    if (!rStart) return;
    const bounds = reticleOverlay.getBoundingClientRect();
    const curX = Math.max(0, Math.min(bounds.width, ev.clientX - bounds.left));
    const curY = Math.max(0, Math.min(bounds.height, ev.clientY - bounds.top));
    const x = Math.min(rStart.x, curX);
    const y = Math.min(rStart.y, curY);
    const w = Math.abs(curX - rStart.x);
    const h = Math.abs(curY - rStart.y);
    rRect = { x, y, w, h };
    reticleBox.style.left = `${x}px`;
    reticleBox.style.top = `${y}px`;
    reticleBox.style.width = `${w}px`;
    reticleBox.style.height = `${h}px`;
    reticleDim.textContent = `${Math.round(w)}×${Math.round(h)}`;
  });
  async function finishReticle(ev) {
    if (!rStart || !rRect) return;
    const bounds = reticleOverlay.getBoundingClientRect();
    const sel = { ...rRect };
    rStart = null;
    rRect = null;
    reticleBox.hidden = true;

    // Require minimum 12x12 box (or treat click as 120x80 patch centered on click)
    const box = sel.w >= 12 && sel.h >= 12
      ? sel
      : {
          x: Math.max(0, sel.x - 60),
          y: Math.max(0, sel.y - 40),
          w: Math.min(120, bounds.width),
          h: Math.min(80, bounds.height),
        };

    const absRect = {
      x: Math.round(bounds.left + box.x),
      y: Math.round(bounds.top + box.y),
      width: Math.max(16, Math.round(box.w)),
      height: Math.max(16, Math.round(box.h)),
    };

    // Hide reticle momentarily BEFORE native Electron capturePage so the cyan frame doesn't obscure pixels!
    reticleActive = false;
    reticleOverlay.hidden = true;
    render(store.get());

    const st = store.get();
    const filePath = st.activeFile || "stage";
    const locator = `框选 ${absRect.width}×${absRect.height} @ (${Math.round(box.x)},${Math.round(box.y)})`;

    if (window.hbShell && typeof window.hbShell.capture === "function") {
      try {
        await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
        const pngBytes = await window.hbShell.capture(absRect);
        if (pngBytes && pngBytes.length > 0) {
          const b64 = bytesToBase64(pngBytes instanceof Uint8Array ? pngBytes : new Uint8Array(pngBytes));
          const uploaded = await api("POST", `/api/projects/${encodeURIComponent(st.projectId)}/media`, {
            base64: b64,
            mime: "image/png",
            name: `crop-${absRect.width}x${absRect.height}.png`,
          });
          actions.addAnchor({
            kind: "lens",
            lensId: "optical-reticle",
            path: filePath,
            locator,
            anchor: { x: Math.round(box.x), y: Math.round(box.y), width: absRect.width, height: absRect.height },
            cropRef: uploaded.absPath,
            previewUrl: uploaded.url,
          });
          actions.toast("已锁定像素框选，直接输入你的要求", "ok");
          return;
        }
      } catch (err) {
        actions.toast(String(err?.message || "截图捕获失败，已回退为坐标锚点"), "warn");
      }
    }

    actions.addAnchor({
      kind: "lens",
      lensId: "optical-reticle",
      path: filePath,
      locator,
      anchor: { x: Math.round(box.x), y: Math.round(box.y), width: absRect.width, height: absRect.height },
    });
    actions.toast("已锁定区域坐标锚点", "ok");
  }
  reticleOverlay.addEventListener("pointerup", finishReticle);
  reticleOverlay.addEventListener("pointercancel", () => {
    rStart = null;
    rRect = null;
    reticleBox.hidden = true;
  });

  // Code & Diff obsidian panels
  const codePanel = el("div", { class: "om-code-panel", hidden: true });
  const diffPanel = el("div", { class: "om-diff-panel", hidden: true });
  const worldMenu = el("div", { class: "om-world-menu ngo-window", hidden: true });

  // Smooth full-viewport pointer drag for Quantum Curtain
  let dragging = false;
  function setWipeFromClientX(clientX) {
    const rect = frameWrap.getBoundingClientRect();
    if (rect.width <= 0) return;
    wipePct = Math.max(4, Math.min(96, ((clientX - rect.left) / rect.width) * 100));
    frameWrap.style.setProperty("--wipe", `${wipePct}%`);
  }
  handle.addEventListener("pointerdown", (ev) => {
    dragging = true;
    viewport.classList.add("dragging");
    handle.setPointerCapture(ev.pointerId);
    setWipeFromClientX(ev.clientX);
    ev.preventDefault();
  });
  handle.addEventListener("pointermove", (ev) => {
    if (!dragging) return;
    setWipeFromClientX(ev.clientX);
  });
  const endDrag = () => {
    dragging = false;
    viewport.classList.remove("dragging");
  };
  handle.addEventListener("pointerup", endDrag);
  handle.addEventListener("pointercancel", endDrag);

  frameWrap.appendChild(frameA);
  frameWrap.appendChild(frameB);
  frameWrap.appendChild(tagLeft);
  frameWrap.appendChild(tagRight);
  frameWrap.appendChild(handle);
  frameWrap.appendChild(reticleOverlay);

  viewport.appendChild(frameWrap);
  viewport.appendChild(codePanel);
  viewport.appendChild(diffPanel);
  viewport.appendChild(worldMenu);

  const body = el("div", { class: "om-stage-body" }, [fileRail, viewport]);
  container.innerHTML = "";
  container.appendChild(bar);
  container.appendChild(body);

  // Stage Lens SDK handshake for non-HTML artifacts (DOCX/XLSX/PPTX/3D/Image)
  const pendingLoad = new WeakMap();
  window.addEventListener("message", (ev) => {
    const m = ev.data;
    if (!m || m.hb !== 1 || typeof m.type !== "string") return;
    const src = ev.source;
    if (src !== frameA.contentWindow && src !== frameB.contentWindow) return;

    if (m.type === "stage:ready") {
      const payload = pendingLoad.get(src === frameA.contentWindow ? frameA : frameB);
      if (payload) src.postMessage(payload, "*");
    } else if (m.type === "stage:annotate" || m.type === "stage:select") {
      const st = store.get();
      const relPath = st.activeFile || "";
      const anchor = {
        kind: "lens",
        lensId: m.lens || "desktop-web",
        path: relPath,
        locator: m.locator || m.excerpt || "区域",
        anchor: m.anchor || {},
      };
      if (m.type === "stage:annotate" && m.note) {
        actions.pinRule({ statement: m.note, anchor });
      } else {
        actions.addAnchor(anchor);
      }
    }
  });

  function loadIntoFrame(frame, keyRef, pid, worldId, prevWorldId, filePath, lens, bareMode, forceReload = false) {
    const directHtml = isHtmlPath(filePath);
    const chrome = bareMode ? "bare" : "compact";
    const key = `${pid}|${worldId}|${prevWorldId || ""}|${filePath}|${directHtml ? "direct" : lens.id}|${chrome}`;
    if (!forceReload && keyRef.val === key) return;
    keyRef.val = key;

    const targetUrl = worldFileUrl(pid, worldId, filePath) + (forceReload ? `?t=${Date.now()}` : "");
    if (directHtml) {
      pendingLoad.delete(frame);
      frame.setAttribute("src", targetUrl);
      return;
    }

    const prevUrl = prevWorldId ? worldFileUrl(pid, prevWorldId, filePath) : null;
    const loadMsg = {
      hb: 1,
      type: "stage:load",
      chrome,
      theme: "ngo",
      target: { url: targetUrl, path: filePath },
      prev: prevUrl ? { url: prevUrl, path: filePath } : null,
      step: { n: 1 },
      mode: { annotate: false },
      annotations: [],
    };
    pendingLoad.set(frame, loadMsg);
    const lensUrl = `/lenses/${encodeURIComponent(lens.id)}/${lens.entry}?lens=${encodeURIComponent(lens.id)}`;
    if (forceReload || frame.getAttribute("src") !== lensUrl) {
      frame.setAttribute("src", lensUrl);
    } else if (frame.contentWindow) {
      frame.contentWindow.postMessage(loadMsg, "*");
    }
  }

  function findSuperpositionHole(ks) {
    if (!ks) return null;
    for (const h of Object.values(ks.holes || {})) {
      if (h.state !== "closed" && h.state !== "dropped" && h.candidates && h.candidates.length >= 2) {
        return h;
      }
    }
    return null;
  }

  async function ensureCodeLoaded(pid, worldId, filePath) {
    const key = `${pid}|${worldId}|${filePath}`;
    if (codeCache.key === key && !codeCache.loading) return;
    codeCache = { key, text: "", binary: false, truncated: false, loading: true, error: "" };
    renderCodePanel(filePath);
    try {
      const res = await api(
        "GET",
        `/api/projects/${encodeURIComponent(pid)}/worlds/${encodeURIComponent(worldId)}/text?path=${encodeURIComponent(filePath)}`
      );
      if (codeCache.key !== key) return;
      codeCache = {
        key,
        text: res.text || "",
        binary: Boolean(res.binary),
        truncated: Boolean(res.truncated),
        loading: false,
        error: "",
      };
    } catch (err) {
      if (codeCache.key !== key) return;
      codeCache = { key, text: "", binary: false, truncated: false, loading: false, error: String(err?.message || err) };
    }
    renderCodePanel(filePath);
  }

  function renderCodePanel(filePath) {
    codePanel.innerHTML = "";
    const head = el("div", { class: "om-inspector-head" }, [
      el("span", { class: "om-inspector-title", text: `${filePath} · 点击行号可直指该行` }),
      el("div", { class: "om-inspector-acts" }, [
        el("button", {
          class: "ngo-btn om-mini-btn",
          type: "button",
          text: "复制源码",
          onClick: async () => {
            try {
              await navigator.clipboard.writeText(codeCache.text || "");
              actions.toast("已复制源码", "ok");
            } catch {}
          },
        }),
      ]),
    ]);
    codePanel.appendChild(head);

    if (codeCache.loading) {
      codePanel.appendChild(el("div", { class: "om-inspector-empty", text: "读取源码中…" }));
      return;
    }
    if (codeCache.error) {
      codePanel.appendChild(el("div", { class: "om-inspector-empty error", text: codeCache.error }));
      return;
    }
    if (codeCache.binary) {
      codePanel.appendChild(el("div", { class: "om-inspector-empty", text: "二进制文件，请切换回「预览」查看。" }));
      return;
    }

    const lines = (codeCache.text || "").split(/\r?\n/);
    const table = el("div", { class: "om-code-lines om-selectable" });
    const frag = document.createDocumentFragment();
    for (let i = 0; i < lines.length; i++) {
      const ln = i + 1;
      const lineText = lines[i];
      const row = el("div", { class: "om-code-row" }, [
        el("button", {
          class: "om-line-no",
          type: "button",
          title: `指第 ${ln} 行给硅基`,
          text: String(ln),
          onClick: () => {
            actions.addAnchor({
              kind: "code",
              path: filePath,
              lines: [ln, ln],
              locator: `L${ln}`,
            });
            actions.toast(`已锁定 ${filePath} · L${ln}`, "ok");
          },
        }),
        el("span", { class: "om-line-code", text: lineText || " " }),
      ]);
      frag.appendChild(row);
    }
    table.appendChild(frag);
    codePanel.appendChild(table);
  }

  async function ensureDiffLoaded(pid, targetWid, baseWid, title) {
    const key = `${pid}|${baseWid || ""}|${targetWid}`;
    if (diffCache.key === key && !diffCache.loading) return;
    diffCache = { key, patch: "", names: [], loading: true, error: "" };
    renderDiffPanel(title);
    try {
      const qs = baseWid ? `?base=${encodeURIComponent(baseWid)}` : "";
      const res = await api("GET", `/api/projects/${encodeURIComponent(pid)}/worlds/${encodeURIComponent(targetWid)}/diff${qs}`);
      if (diffCache.key !== key) return;
      diffCache = {
        key,
        patch: res.patch || "",
        names: res.names || [],
        loading: false,
        error: "",
      };
    } catch (err) {
      if (diffCache.key !== key) return;
      diffCache = { key, patch: "", names: [], loading: false, error: String(err?.message || err) };
    }
    renderDiffPanel(title);
  }

  function renderDiffPanel(title) {
    diffPanel.innerHTML = "";
    const head = el("div", { class: "om-inspector-head" }, [
      el("span", { class: "om-inspector-title", text: title }),
      el("span", { class: "om-inspector-sub", text: diffCache.names.length ? `${diffCache.names.length} 个文件变动` : "" }),
    ]);
    diffPanel.appendChild(head);

    if (diffCache.loading) {
      diffPanel.appendChild(el("div", { class: "om-inspector-empty", text: "计算现实差分中…" }));
      return;
    }
    if (diffCache.error) {
      diffPanel.appendChild(el("div", { class: "om-inspector-empty error", text: diffCache.error }));
      return;
    }
    if (!diffCache.patch.trim()) {
      diffPanel.appendChild(el("div", { class: "om-inspector-empty", text: "此版本与基准现实之间无文本差异。" }));
      return;
    }

    const lines = diffCache.patch.split(/\r?\n/);
    const bodyEl = el("div", { class: "om-diff-lines om-selectable" });
    const frag = document.createDocumentFragment();
    for (const line of lines) {
      let cls = "om-diff-line";
      if (line.startsWith("+++") || line.startsWith("---") || line.startsWith("diff --git")) cls += " file";
      else if (line.startsWith("@@")) cls += " hunk";
      else if (line.startsWith("+")) cls += " add";
      else if (line.startsWith("-")) cls += " del";
      frag.appendChild(el("div", { class: cls, text: line || " " }));
    }
    bodyEl.appendChild(frag);
    diffPanel.appendChild(bodyEl);
  }

  function render(app) {
    const ks = app.kernel;
    if (!ks) return;
    const pid = ks.projectId;
    const files = app.files || [];
    const lenses = app.lenses || [];
    const speciesLabel = new Map((app.species || []).map((s) => [s.id, s.label || s.id]));

    const activeFile = app.activeFile && files.includes(app.activeFile)
      ? app.activeFile
      : pickDefaultArtifact(files, lenses);

    if (activeFile && activeFile !== app.activeFile) {
      actions.selectFile(activeFile);
      return;
    }

    const raceHole = findSuperpositionHole(ks);
    const isHtml = isHtmlPath(activeFile);
    const activeWorldId = app.previewWorldId || ks.headWorldId;
    const activeWorld = ks.worlds && ks.worlds[activeWorldId];
    const worldsDesc = Object.values(ks.worlds || {}).sort((a, b) => b.createdAt.localeCompare(a.createdAt));

    // ---- Razor-Clean Precision Stage Bar ----
    bar.innerHTML = "";
    const leftGroup = el("div", { class: "om-stage-bar-group" });

    if (files.length > 1) {
      leftGroup.appendChild(
        el("button", {
          class: "ngo-btn",
          type: "button",
          "aria-pressed": showFiles ? "true" : "false",
          text: "文件",
          onClick: () => {
            showFiles = !showFiles;
            render(store.get());
          },
        })
      );
    }

    if (activeFile) {
      leftGroup.appendChild(
        el("button", {
          class: "om-stage-file-pill",
          type: "button",
          title: `${activeFile}（点击复制路径）`,
          text: activeFile.split("/").pop() || activeFile,
          onClick: async () => {
            try {
              await navigator.clipboard.writeText(activeFile);
              actions.toast(`已复制 ${activeFile}`, "ok");
            } catch {}
          },
        })
      );
    }

    // 3-Way Reality Mode: 预览 | 源码 | 改动
    leftGroup.appendChild(
      el("div", { class: "ngo-seg" }, [
        el("button", {
          type: "button",
          "aria-checked": stageMode === "preview" ? "true" : "false",
          text: "预览",
          onClick: () => {
            stageMode = "preview";
            render(store.get());
          },
        }),
        el("button", {
          type: "button",
          "aria-checked": stageMode === "code" ? "true" : "false",
          text: "源码",
          onClick: () => {
            stageMode = "code";
            reticleActive = false;
            render(store.get());
          },
        }),
        el("button", {
          type: "button",
          "aria-checked": stageMode === "diff" ? "true" : "false",
          text: "改动",
          onClick: () => {
            stageMode = "diff";
            reticleActive = false;
            render(store.get());
          },
        }),
      ])
    );

    // Optical Laser Reticle (`瞄准` — circle ANY spot on screen for silicon vision!)
    if (stageMode === "preview") {
      leftGroup.appendChild(
        el("button", {
          class: `ngo-btn om-reticle-btn${reticleActive ? " active" : ""}`,
          type: "button",
          "aria-pressed": reticleActive ? "true" : "false",
          title: "框选画面任意区域，截图直达硅基视觉",
          text: "⌖ 瞄准",
          onClick: () => {
            reticleActive = !reticleActive;
            showWorldMenu = false;
            render(store.get());
          },
        })
      );
    }

    const rightGroup = el("div", { class: "om-stage-bar-group" });
    if (raceHole && stageMode === "preview") {
      const cA = raceHole.candidates[0];
      const cB = raceHole.candidates[1];
      const nameA = speciesLabel.get(cA.speciesId) || "A";
      const nameB = speciesLabel.get(cB.speciesId) || "B";

      const seg = el("div", { class: "ngo-seg" }, [
        el("button", {
          type: "button",
          "aria-checked": curtainMode === "a" ? "true" : "false",
          text: "A",
          onClick: () => { curtainMode = "a"; render(store.get()); },
        }),
        el("button", {
          type: "button",
          "aria-checked": curtainMode === "curtain" ? "true" : "false",
          text: "拉帘",
          onClick: () => { curtainMode = "curtain"; render(store.get()); },
        }),
        el("button", {
          type: "button",
          "aria-checked": curtainMode === "b" ? "true" : "false",
          text: "B",
          onClick: () => { curtainMode = "b"; render(store.get()); },
        }),
      ]);
      rightGroup.appendChild(seg);

      if (curtainMode === "a") {
        rightGroup.appendChild(
          el("button", {
            class: "ngo-btn primary",
            type: "button",
            text: "留 A",
            onClick: () => actions.collapseWorld(raceHole.id, cA.worldId),
          })
        );
      } else if (curtainMode === "b") {
        rightGroup.appendChild(
          el("button", {
            class: "ngo-btn primary",
            type: "button",
            text: "留 B",
            onClick: () => actions.collapseWorld(raceHole.id, cB.worldId),
          })
        );
      } else {
        rightGroup.appendChild(
          el("button", {
            class: "ngo-btn primary",
            type: "button",
            text: "留 A",
            onClick: () => actions.collapseWorld(raceHole.id, cA.worldId),
          })
        );
        rightGroup.appendChild(
          el("button", {
            class: "ngo-btn primary",
            type: "button",
            text: "留 B",
            onClick: () => actions.collapseWorld(raceHole.id, cB.worldId),
          })
        );
        rightGroup.appendChild(
          el("button", {
            class: "ngo-btn",
            type: "button",
            text: "融合",
            onClick: () => actions.fuseWorlds(raceHole.id, raceHole.worldId, cA.worldId, cB.worldId),
          })
        );
      }

      // Crisp obsidian-glass corner stamps with subtle species identity
      tagLeft.innerHTML = "";
      tagLeft.appendChild(el("span", { class: `om-dot ${cA.energy === 0 ? "ok" : "wait"}` }));
      tagLeft.appendChild(el("span", { text: `A · ${nameA}` }));

      tagRight.innerHTML = "";
      tagRight.appendChild(el("span", { class: `om-dot ${cB.energy === 0 ? "ok" : "wait"}` }));
      tagRight.appendChild(el("span", { text: `B · ${nameB}` }));
    } else {
      if (app.previewWorldId && app.previewWorldId !== ks.headWorldId) {
        rightGroup.appendChild(
          el("button", {
            class: "ngo-btn primary",
            type: "button",
            text: "回退到此版",
            onClick: () => actions.branchWorld(app.previewWorldId),
          })
        );
        rightGroup.appendChild(
          el("button", {
            class: "ngo-btn",
            type: "button",
            text: "回最新",
            onClick: () => actions.previewWorld(null),
          })
        );
      }

      // Responsive viewport preset cycler (满屏 -> 桌面 -> 手机)
      if (isHtml && stageMode === "preview") {
        const vpLabel = viewportPreset === "mobile" ? "手机" : viewportPreset === "desktop" ? "桌面" : "满屏";
        rightGroup.appendChild(
          el("button", {
            class: "ngo-btn",
            type: "button",
            title: "切换预览视口尺寸（满屏 / 桌面 / 手机）",
            text: vpLabel,
            onClick: () => {
              viewportPreset = viewportPreset === "full" ? "desktop" : viewportPreset === "desktop" ? "mobile" : "full";
              render(store.get());
            },
          })
        );
      }

      // World History Quick-Jump / Undo dropdown
      if (worldsDesc.length > 1) {
        rightGroup.appendChild(
          el("button", {
            class: "ngo-btn",
            type: "button",
            "aria-pressed": showWorldMenu ? "true" : "false",
            text: `版本 ${worldsDesc.length} ▾`,
            onClick: () => {
              showWorldMenu = !showWorldMenu;
              render(store.get());
            },
          })
        );
      }

      // Sync local human disk edits into Shadow-Git!
      rightGroup.appendChild(
        el("button", {
          class: "ngo-btn",
          type: "button",
          title: "把你在外部编辑器修改的本地文件同步进现实分支",
          text: "同步本地",
          onClick: () => actions.syncWorkspace(),
        })
      );

      // Reload & Open in Browser
      if (stageMode === "preview" && activeFile) {
        rightGroup.appendChild(
          el("button", {
            class: "ngo-btn om-icon-btn",
            type: "button",
            title: "刷新现场",
            text: "↻",
            onClick: () => {
              const lens = matchLensClient(lenses, activeFile) || { id: "fallback", entry: "view.html" };
              const refA = { val: lastLoadedKeyA };
              const prevWid = activeWorld && activeWorld.parents && activeWorld.parents[0] ? activeWorld.parents[0] : null;
              loadIntoFrame(frameA, refA, pid, activeWorldId, prevWid, activeFile, lens, false, true);
              lastLoadedKeyA = refA.val;
            },
          })
        );
        if (isHtml) {
          rightGroup.appendChild(
            el("button", {
              class: "ngo-btn om-icon-btn",
              type: "button",
              title: "在系统浏览器中打开",
              text: "↗",
              onClick: () => window.open(worldFileUrl(pid, activeWorldId, activeFile), "_blank", "noopener"),
            })
          );
        }
      }
    }

    bar.appendChild(leftGroup);
    bar.appendChild(rightGroup);

    // File Rail (collapsed by default)
    fileRail.hidden = !showFiles || files.length <= 1;
    if (!fileRail.hidden) {
      fileList.innerHTML = "";
      const filtered = files.filter((f) => !fileFilter || f.toLowerCase().includes(fileFilter));
      for (const f of filtered) {
        const lens = matchLensClient(lenses, f);
        const iconSrc = lens && lens.icon ? `/lenses/${encodeURIComponent(lens.id)}/${lens.icon}` : "/ui/ngo/img/icon_desktop_text.png";
        fileList.appendChild(
          el("button", {
            class: `om-file-item${f === activeFile ? " active" : ""}`,
            type: "button",
            title: f,
            onClick: () => actions.selectFile(f),
          }, [
            el("img", { src: iconSrc, width: "16", height: "16", alt: "" }),
            el("span", { text: f }),
          ])
        );
      }
    }

    // World History Dropdown Menu
    worldMenu.hidden = !showWorldMenu;
    if (showWorldMenu) {
      worldMenu.innerHTML = "";
      worldMenu.appendChild(
        el("div", { class: "ngo-titlebar" }, [
          el("span", { class: "ngo-title", text: "现实版本线" }),
        ])
      );
      const list = el("div", { class: "ngo-window-body om-world-menu-body" });
      worldsDesc.slice(0, 14).forEach((w, idx) => {
        const isHead = w.id === ks.headWorldId;
        const isCur = w.id === activeWorldId;
        const spName = w.speciesId ? (speciesLabel.get(w.speciesId) || w.speciesId) : "";
        const label = w.label || (w.cause === "init" ? "初始现实" : w.cause === "human_edit" ? "本地同步" : spName || `现实 #${worldsDesc.length - idx}`);
        list.appendChild(
          el("div", { class: `om-world-menu-row${isCur ? " active" : ""}` }, [
            el("div", {
              class: "om-world-menu-meta",
              onClick: () => {
                showWorldMenu = false;
                actions.previewWorld(isHead ? null : w.id);
              },
            }, [
              el("span", { class: "om-world-menu-name", text: isHead ? `${label} · 当前` : label }),
              w.changedPaths && w.changedPaths.length
                ? el("span", { class: "om-world-menu-sub", text: `${w.changedPaths.length} 个文件` })
                : null,
            ]),
            !isHead
              ? el("button", {
                  class: "ngo-btn om-mini-btn",
                  type: "button",
                  text: "回退",
                  onClick: () => {
                    showWorldMenu = false;
                    actions.branchWorld(w.id);
                  },
                })
              : null,
          ])
        );
      });
      worldMenu.appendChild(list);
    }

    // Switch active viewport panel (`preview` | `code` | `diff`)
    viewport.dataset.preset = stageMode === "preview" && !raceHole ? viewportPreset : "full";
    frameWrap.hidden = stageMode !== "preview";
    codePanel.hidden = stageMode !== "code";
    diffPanel.hidden = stageMode !== "diff";
    reticleOverlay.hidden = !reticleActive || stageMode !== "preview";

    if (stageMode === "code" && activeFile) {
      const targetWid = raceHole
        ? (curtainMode === "b" ? raceHole.candidates[1].worldId : raceHole.candidates[0].worldId)
        : activeWorldId;
      ensureCodeLoaded(pid, targetWid, activeFile);
      return;
    }

    if (stageMode === "diff") {
      if (raceHole) {
        const cA = raceHole.candidates[0];
        const cB = raceHole.candidates[1];
        const nameA = speciesLabel.get(cA.speciesId) || "方案 A";
        const nameB = speciesLabel.get(cB.speciesId) || "方案 B";
        ensureDiffLoaded(pid, cB.worldId, cA.worldId, `对决差分 · ${nameA} → ${nameB}`);
      } else {
        const parentWid = activeWorld && activeWorld.parents && activeWorld.parents[0] ? activeWorld.parents[0] : "";
        ensureDiffLoaded(pid, activeWorldId, parentWid, `改动差分 · ${activeWorld?.label || "当前现实"}`);
      }
      return;
    }

    // Mount active reality / Quantum Curtain frames
    if (activeFile) {
      const lens = matchLensClient(lenses, activeFile) || { id: "fallback", entry: "view.html" };
      const refA = { val: lastLoadedKeyA };
      const refB = { val: lastLoadedKeyB };
      if (raceHole) {
        const cA = raceHole.candidates[0];
        const cB = raceHole.candidates[1];
        const isCurtain = curtainMode === "curtain";
        frameB.hidden = !isCurtain;
        handle.hidden = !isCurtain;
        tagLeft.hidden = !isCurtain;
        tagRight.hidden = !isCurtain;
        frameWrap.style.setProperty("--wipe", `${wipePct}%`);

        if (curtainMode === "b") {
          loadIntoFrame(frameA, refA, pid, cB.worldId, raceHole.worldId, activeFile, lens, true);
        } else {
          loadIntoFrame(frameA, refA, pid, cA.worldId, raceHole.worldId, activeFile, lens, isCurtain);
        }
        if (isCurtain) {
          loadIntoFrame(frameB, refB, pid, cB.worldId, raceHole.worldId, activeFile, lens, true);
        }
      } else {
        frameB.hidden = true;
        handle.hidden = true;
        tagLeft.hidden = true;
        tagRight.hidden = true;
        const prevWid = activeWorld && activeWorld.parents && activeWorld.parents[0] ? activeWorld.parents[0] : null;
        loadIntoFrame(frameA, refA, pid, activeWorldId, prevWid, activeFile, lens, false);
      }
      lastLoadedKeyA = refA.val;
      lastLoadedKeyB = refB.val;
    }
  }

  return {
    render,
    setMode(mode) {
      stageMode = mode;
      reticleActive = false;
      render(store.get());
    },
    toggleReticle(force) {
      stageMode = "preview";
      reticleActive = typeof force === "boolean" ? force : !reticleActive;
      render(store.get());
    },
    closeOverlays() {
      reticleActive = false;
      showWorldMenu = false;
      render(store.get());
    },
    setCurtainMode(m) {
      curtainMode = m;
      render(store.get());
    },
    setWipe(pct) {
      wipePct = Math.max(4, Math.min(96, Number(pct) || 50));
      frameWrap.style.setProperty("--wipe", `${wipePct}%`);
    },
  };
}
