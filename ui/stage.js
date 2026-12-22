/**
 * Reality-First Precision Stage, 4-Mode Quantum Curtain, Reticle, Syntax Code,
 * Dual-Gutter Diff & Optical Proof Lens (`ui/stage.js`).
 */

import { api } from "./net.js";
import { el, matchLensClient, pickDefaultArtifact } from "./rx.js";
import { detectLang, highlightLine } from "./highlight.js";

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

function parseUnifiedDiff(patchText) {
  const lines = String(patchText || "").split(/\r?\n/);
  const files = [];
  const rows = [];
  let curFile = null;
  let oldLn = 0;
  let newLn = 0;

  for (const line of lines) {
    if (line.startsWith("diff --git ")) {
      const m = / b\/(.+)$/.exec(line);
      curFile = { path: m ? m[1] : line.slice(11), add: 0, del: 0, rowIndex: rows.length };
      files.push(curFile);
      rows.push({ kind: "file", text: curFile.path, fileIdx: files.length - 1 });
      continue;
    }
    if (line.startsWith("--- ") || line.startsWith("+++ ") || line.startsWith("index ")) {
      continue;
    }
    if (line.startsWith("@@")) {
      const m = /@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/.exec(line);
      if (m) {
        oldLn = Number(m[1]);
        newLn = Number(m[2]);
      }
      rows.push({ kind: "hunk", text: line });
      continue;
    }
    if (line.startsWith("+")) {
      if (curFile) curFile.add++;
      rows.push({ kind: "add", oldNo: "", newNo: String(newLn++), text: line });
    } else if (line.startsWith("-")) {
      if (curFile) curFile.del++;
      rows.push({ kind: "del", oldNo: String(oldLn++), newNo: "", text: line });
    } else if (line.length > 0 || rows.length > 0) {
      rows.push({ kind: "ctx", oldNo: oldLn ? String(oldLn++) : "", newNo: newLn ? String(newLn++) : "", text: line });
    }
  }
  return { files, rows };
}

export function mountStage(container, store, actions) {
  let fileFilter = "";
  let showFiles = false;
  let stageMode = "preview"; // "preview" | "code" | "diff" | "proof"
  let viewportPreset = "full"; // "full" | "desktop" | "mobile"
  let reticleActive = false;
  let showWorldMenu = false;
  let curtainMode = "curtain"; // "a" | "b" | "curtain" | "side" | "onion"
  let onionOpacity = 0.5;
  let onionDiffBlend = false;
  let wipePct = 50;
  let lastLoadedKeyA = "";
  let lastLoadedKeyB = "";
  let rangeAnchorStart = null;
  let codeCache = { key: "", text: "", binary: false, truncated: false, loading: false, error: "" };
  let diffCache = { key: "", patch: "", names: [], loading: false, error: "" };
  let probeBusy = false;

  const bar = el("div", { class: "om-stage-bar" });
  const fileRail = el("div", { class: "om-file-rail", hidden: true });
  const fileSearch = el("input", { class: "om-input", type: "text", placeholder: "筛文件…" });
  fileSearch.addEventListener("input", () => {
    fileFilter = fileSearch.value.trim().toLowerCase();
    render(store.get());
  });
  const fileList = el("div", { class: "om-file-list" });
  fileRail.appendChild(el("div", { class: "om-file-rail-head" }, [fileSearch]));
  fileRail.appendChild(fileList);

  const viewport = el("div", { class: "om-stage-viewport", "data-preset": "full" });
  const frameWrap = el("div", { class: "om-frame-wrap", "data-compare": "curtain" });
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
  const pctBadge = el("span", { class: "om-curtain-pct", text: "50%" });
  const handle = el("div", { class: "om-curtain-handle", hidden: true }, [
    el("div", { class: "om-curtain-laser" }),
    el("div", { class: "om-curtain-knob" }, [el("span", { text: "⇄" }), pctBadge]),
  ]);

  const scepterDock = el("div", { class: "om-scepter-dock", hidden: true });

  // Optical Laser Reticle (`瞄准`)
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

  async function finishReticle() {
    if (!rStart || !rRect) return;
    const bounds = reticleOverlay.getBoundingClientRect();
    const sel = { ...rRect };
    rStart = null;
    rRect = null;
    reticleBox.hidden = true;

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

  const codePanel = el("div", { class: "om-code-panel", hidden: true });
  const diffPanel = el("div", { class: "om-diff-panel", hidden: true });
  const proofPanel = el("div", { class: "om-proof-panel", hidden: true });
  const worldMenu = el("div", { class: "om-world-menu om-glass-panel", hidden: true });

  // Smooth Quantum Curtain Drag + Keyboard Nudge
  let dragging = false;
  function updateWipe(pct) {
    wipePct = Math.max(4, Math.min(96, pct));
    frameWrap.style.setProperty("--wipe", `${wipePct}%`);
    pctBadge.textContent = `${Math.round(wipePct)}%`;
  }
  function setWipeFromClientX(clientX) {
    const rect = frameWrap.getBoundingClientRect();
    if (rect.width <= 0) return;
    updateWipe(((clientX - rect.left) / rect.width) * 100);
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
  frameWrap.appendChild(scepterDock);
  frameWrap.appendChild(reticleOverlay);

  viewport.appendChild(frameWrap);
  viewport.appendChild(codePanel);
  viewport.appendChild(diffPanel);
  viewport.appendChild(proofPanel);
  viewport.appendChild(worldMenu);

  const body = el("div", { class: "om-stage-body" }, [fileRail, viewport]);
  container.innerHTML = "";
  container.appendChild(bar);
  container.appendChild(body);

  // Stage Lens SDK handshake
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
    rangeAnchorStart = null;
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
    const lang = detectLang(filePath);
    const lines = (codeCache.text || "").split(/\r?\n/);

    const head = el("div", { class: "om-inspector-head" }, [
      el("span", { class: "om-inspector-title", text: `${filePath} · ${lines.length} 行（点行号锚定，Shift+点选区间）` }),
      el("div", { class: "om-inspector-acts" }, [
        el("button", {
          class: "om-btn xs",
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

    const table = el("div", { class: "om-code-lines om-selectable" });
    const frag = document.createDocumentFragment();
    for (let i = 0; i < lines.length; i++) {
      const ln = i + 1;
      const codeSpan = el("span", { class: "om-line-code" });
      codeSpan.appendChild(highlightLine(lines[i], lang));
      const row = el("div", { class: "om-code-row" }, [
        el("button", {
          class: "om-line-no",
          type: "button",
          title: `点击锁定第 ${ln} 行（Shift+点击锁定区间）`,
          text: String(ln),
          onClick: (ev) => {
            if (ev.shiftKey && rangeAnchorStart !== null) {
              const a = Math.min(rangeAnchorStart, ln);
              const b = Math.max(rangeAnchorStart, ln);
              rangeAnchorStart = null;
              actions.addAnchor({ kind: "code", path: filePath, lines: [a, b], locator: `L${a}-L${b}` });
              actions.toast(`已锁定区间 ${filePath} · L${a}-L${b}`, "ok");
            } else {
              rangeAnchorStart = ln;
              actions.addAnchor({ kind: "code", path: filePath, lines: [ln, ln], locator: `L${ln}` });
              actions.toast(`已锁定 ${filePath} · L${ln}`, "ok");
            }
          },
        }),
        codeSpan,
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
    const parsed = parseUnifiedDiff(diffCache.patch);
    const totalAdd = parsed.files.reduce((a, f) => a + f.add, 0);
    const totalDel = parsed.files.reduce((a, f) => a + f.del, 0);

    const head = el("div", { class: "om-inspector-head" }, [
      el("span", { class: "om-inspector-title", text: title }),
      el("div", { class: "om-inspector-acts" }, [
        parsed.files.length > 0
          ? el("span", { class: "om-inspector-sub" }, [
              `${parsed.files.length} 文件 · `,
              el("span", { class: "om-diff-stat-add", text: `+${totalAdd}` }),
              " / ",
              el("span", { class: "om-diff-stat-del", text: `-${totalDel}` }),
            ])
          : null,
        diffCache.patch
          ? el("button", {
              class: "om-btn xs",
              type: "button",
              text: "复制 Patch",
              onClick: async () => {
                try {
                  await navigator.clipboard.writeText(diffCache.patch);
                  actions.toast("已复制差分 Patch", "ok");
                } catch {}
              },
            })
          : null,
      ]),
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

    const bodyEl = el("div", { class: "om-diff-lines om-selectable" });

    if (parsed.files.length > 0) {
      const filesStrip = el("div", { class: "om-diff-files" });
      parsed.files.forEach((f, idx) => {
        filesStrip.appendChild(
          el("button", {
            class: "om-diff-file-pill",
            type: "button",
            onClick: () => {
              const target = bodyEl.querySelector(`[data-diff-file="${idx}"]`);
              if (target) target.scrollIntoView({ behavior: "smooth", block: "start" });
            },
          }, [
            el("span", { text: f.path }),
            el("span", { class: "om-diff-stat-add", text: `+${f.add}` }),
            el("span", { class: "om-diff-stat-del", text: `-${f.del}` }),
          ])
        );
      });
      diffPanel.appendChild(filesStrip);
    }

    const frag = document.createDocumentFragment();
    for (const r of parsed.rows) {
      if (r.kind === "file") {
        frag.appendChild(el("div", { class: "om-diff-row file", "data-diff-file": r.fileIdx, text: `◈ ${r.text}` }));
      } else if (r.kind === "hunk") {
        frag.appendChild(el("div", { class: "om-diff-row hunk", text: r.text }));
      } else {
        frag.appendChild(
          el("div", { class: `om-diff-row ${r.kind}` }, [
            el("span", { class: "om-diff-gutter" }, [
              el("span", { text: r.oldNo || "" }),
              el("span", { text: r.newNo || "" }),
            ]),
            el("span", { text: r.text || " " }),
          ])
        );
      }
    }
    bodyEl.appendChild(frag);
    diffPanel.appendChild(bodyEl);
  }

  function renderProofPanel(app, activeWorldId, activeFile) {
    const ks = app.kernel;
    proofPanel.innerHTML = "";

    const head = el("div", { class: "om-inspector-head" }, [
      el("span", { class: "om-inspector-title", text: `实测验证 · 光学皮层与 Shell CAS` }),
      el("div", { class: "om-inspector-acts" }, [
        el("button", {
          class: "om-btn accent xs",
          type: "button",
          disabled: probeBusy || !activeFile,
          text: probeBusy ? "检测中…" : "◈ 运行光学实测",
          onClick: async () => {
            if (!activeFile) return;
            probeBusy = true;
            render(store.get());
            try {
              await actions.runProbe(activeWorldId, {
                kind: "optical",
                path: activeFile,
                checks: ["zero_console_errors", "non_blank", "no_overflow"],
              });
            } finally {
              probeBusy = false;
              render(store.get());
            }
          },
        }),
      ]),
    ]);
    proofPanel.appendChild(head);

    const bodyWrap = el("div", { class: "om-proof-body" });

    // Inline Shell Probe runner
    const cmdInput = el("input", { class: "om-input", type: "text", placeholder: "输入 Shell 验证命令（如 npm test）…" });
    const runShell = async () => {
      const cmd = cmdInput.value.trim();
      if (!cmd) return;
      probeBusy = true;
      render(store.get());
      try {
        await actions.runProbe(activeWorldId, { kind: "shell", command: cmd, timeoutSec: 60 });
        cmdInput.value = "";
      } finally {
        probeBusy = false;
        render(store.get());
      }
    };
    cmdInput.addEventListener("keydown", (ev) => {
      if (ev.key === "Enter") runShell();
    });
    bodyWrap.appendChild(
      el("div", { class: "om-proof-controls" }, [
        cmdInput,
        el("button", {
          class: "om-btn sm",
          type: "button",
          disabled: probeBusy,
          text: "执行 Shell 探针",
          onClick: runShell,
        }),
      ])
    );

    const proofs = Object.values(ks.proofs || {}).sort((a, b) => (b.computedAt || "").localeCompare(a.computedAt || ""));
    if (proofs.length === 0) {
      bodyWrap.appendChild(
        el("div", { class: "om-inspector-empty", text: "当前尚无实测记录。点击右上「运行光学实测」或输入命令执行验证。" })
      );
    } else {
      for (const pf of proofs) {
        const verdictLabel = pf.verdict === "proven" ? "通过" : pf.verdict === "violated" ? "违例" : "待定";
        const probeDesc = pf.probe?.kind === "optical"
          ? `光学 · ${pf.probe.path}`
          : pf.probe?.kind === "shell"
            ? `Shell · ${pf.probe.command}`
            : pf.probe?.kind || "探针";

        const imgNodes = [];
        if (pf.evidence?.screenshotRef) {
          const url = pf.evidence.screenshotRef.startsWith("/") ? pf.evidence.screenshotRef : `/media/${pf.evidence.screenshotRef}`;
          imgNodes.push(el("img", { src: url, alt: "光学实测截图" }));
        }
        if (pf.evidence?.diffHeatmapRef) {
          const url = pf.evidence.diffHeatmapRef.startsWith("/") ? pf.evidence.diffHeatmapRef : `/media/${pf.evidence.diffHeatmapRef}`;
          imgNodes.push(el("img", { src: url, alt: "像素差分热力图" }));
        }

        bodyWrap.appendChild(
          el("div", { class: `om-proof-card ${pf.verdict}` }, [
            el("div", { class: "om-proof-top" }, [
              el("span", { class: `om-proof-verdict ${pf.verdict}`, text: verdictLabel }),
              el("span", { text: probeDesc }),
              el("span", { class: "om-inspector-sub", style: { marginLeft: "auto" }, text: `E=${Number(pf.energy || 0).toFixed(2)}` }),
            ]),
            pf.evidence?.summary ? el("div", { class: "om-selectable", text: pf.evidence.summary }) : null,
            pf.evidence?.consoleErrors?.length
              ? el("div", { class: "om-inspector-empty error", style: { padding: "6px 0" }, text: pf.evidence.consoleErrors.join("\n") })
              : null,
            pf.evidence?.tail
              ? el("pre", { class: "om-md-codeblock", style: { padding: "8px 10px", margin: 0, overflowX: "auto", fontSize: "11.5px" }, text: pf.evidence.tail })
              : null,
            imgNodes.length > 0 ? el("div", { class: "om-proof-imgs" }, imgNodes) : null,
          ])
        );
      }
    }

    proofPanel.appendChild(bodyWrap);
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
    const proofCount = Object.keys(ks.proofs || {}).length;

    // ---- Single Razor-Thin Obsidian Stage Bar ----
    bar.innerHTML = "";
    const leftGroup = el("div", { class: "om-stage-bar-group" });

    if (files.length > 1) {
      leftGroup.appendChild(
        el("button", {
          class: "om-btn sm",
          type: "button",
          "aria-pressed": showFiles ? "true" : "false",
          text: `文件 ${files.length}`,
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

    // 4-Way Stage Mode: 预览 | 源码 | 改动 | 实测
    leftGroup.appendChild(
      el("div", { class: "om-seg" }, [
        el("button", {
          type: "button",
          "aria-checked": stageMode === "preview" ? "true" : "false",
          text: "预览",
          onClick: () => { stageMode = "preview"; render(store.get()); },
        }),
        el("button", {
          type: "button",
          "aria-checked": stageMode === "code" ? "true" : "false",
          text: "源码",
          onClick: () => { stageMode = "code"; reticleActive = false; render(store.get()); },
        }),
        el("button", {
          type: "button",
          "aria-checked": stageMode === "diff" ? "true" : "false",
          text: "改动",
          onClick: () => { stageMode = "diff"; reticleActive = false; render(store.get()); },
        }),
        el("button", {
          type: "button",
          "aria-checked": stageMode === "proof" ? "true" : "false",
          text: proofCount > 0 ? `实测 ${proofCount}` : "实测",
          onClick: () => { stageMode = "proof"; reticleActive = false; render(store.get()); },
        }),
      ])
    );

    if (stageMode === "preview") {
      leftGroup.appendChild(
        el("button", {
          class: `om-btn sm om-reticle-btn${reticleActive ? " active" : ""}`,
          type: "button",
          "aria-pressed": reticleActive ? "true" : "false",
          title: "框选画面任意区域直达硅基视觉",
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

      rightGroup.appendChild(
        el("div", { class: "om-seg" }, [
          el("button", { type: "button", "aria-checked": curtainMode === "a" ? "true" : "false", text: "A", onClick: () => { curtainMode = "a"; render(store.get()); } }),
          el("button", { type: "button", "aria-checked": curtainMode === "curtain" ? "true" : "false", text: "拉帘", onClick: () => { curtainMode = "curtain"; render(store.get()); } }),
          el("button", { type: "button", "aria-checked": curtainMode === "side" ? "true" : "false", text: "并排", onClick: () => { curtainMode = "side"; render(store.get()); } }),
          el("button", { type: "button", "aria-checked": curtainMode === "onion" ? "true" : "false", text: "叠影", onClick: () => { curtainMode = "onion"; render(store.get()); } }),
          el("button", { type: "button", "aria-checked": curtainMode === "b" ? "true" : "false", text: "B", onClick: () => { curtainMode = "b"; render(store.get()); } }),
        ])
      );

      // Update tags
      tagLeft.innerHTML = "";
      tagLeft.appendChild(el("span", { class: `om-dot ${cA.energy === 0 ? "ok" : "wait"}` }));
      tagLeft.appendChild(el("span", { text: `A · ${nameA}` }));

      tagRight.innerHTML = "";
      tagRight.appendChild(el("span", { class: `om-dot ${cB.energy === 0 ? "ok" : "wait"}` }));
      tagRight.appendChild(el("span", { text: `B · ${nameB}` }));

      // Floating Obsidian Decision Scepter Dock
      scepterDock.hidden = false;
      scepterDock.innerHTML = "";
      if (curtainMode === "onion") {
        const range = el("input", {
          type: "range",
          min: "0",
          max: "100",
          value: String(Math.round(onionOpacity * 100)),
        });
        range.addEventListener("input", () => {
          onionOpacity = Number(range.value) / 100;
          frameWrap.style.setProperty("--onion", String(onionOpacity));
        });
        scepterDock.appendChild(
          el("label", { class: "om-onion-slider" }, [
            el("span", { text: "透明度" }),
            range,
          ])
        );
        scepterDock.appendChild(
          el("button", {
            class: "om-btn sm",
            type: "button",
            "aria-pressed": onionDiffBlend ? "true" : "false",
            text: "像素差值",
            onClick: () => {
              onionDiffBlend = !onionDiffBlend;
              render(store.get());
            },
          })
        );
      }

      scepterDock.appendChild(
        el("button", {
          class: "om-btn accent sm",
          type: "button",
          text: `留 A · ${nameA}`,
          onClick: () => actions.collapseWorld(raceHole.id, cA.worldId),
        })
      );
      scepterDock.appendChild(
        el("button", {
          class: "om-btn emerald sm",
          type: "button",
          text: "✦ 融合 A+B",
          onClick: () => actions.fuseWorlds(raceHole.id, raceHole.worldId, cA.worldId, cB.worldId),
        })
      );
      scepterDock.appendChild(
        el("button", {
          class: "om-btn magenta sm",
          type: "button",
          text: `留 B · ${nameB}`,
          onClick: () => actions.collapseWorld(raceHole.id, cB.worldId),
        })
      );
      scepterDock.appendChild(
        el("button", {
          class: "om-btn ghost sm",
          type: "button",
          text: "Δ 差分",
          onClick: () => {
            stageMode = "diff";
            render(store.get());
          },
        })
      );
    } else {
      scepterDock.hidden = true;
      if (app.previewWorldId && app.previewWorldId !== ks.headWorldId) {
        rightGroup.appendChild(
          el("button", {
            class: "om-btn accent sm",
            type: "button",
            text: "回退到此版",
            onClick: () => actions.branchWorld(app.previewWorldId),
          })
        );
        rightGroup.appendChild(
          el("button", {
            class: "om-btn sm",
            type: "button",
            text: "回最新",
            onClick: () => actions.previewWorld(null),
          })
        );
      }

      if (isHtml && stageMode === "preview") {
        const vpLabel = viewportPreset === "mobile" ? "390px" : viewportPreset === "desktop" ? "1280px" : "满屏";
        rightGroup.appendChild(
          el("button", {
            class: "om-btn sm",
            type: "button",
            title: "切换视口（满屏 / 1280 / 390）",
            text: vpLabel,
            onClick: () => {
              viewportPreset = viewportPreset === "full" ? "desktop" : viewportPreset === "desktop" ? "mobile" : "full";
              render(store.get());
            },
          })
        );
      }

      if (worldsDesc.length > 1) {
        rightGroup.appendChild(
          el("button", {
            class: "om-btn sm",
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

      rightGroup.appendChild(
        el("button", {
          class: "om-btn sm",
          type: "button",
          title: "同步本地文件夹改动到 Shadow-Git (Ctrl+Shift+S)",
          text: "同步",
          onClick: () => actions.syncWorkspace(),
        })
      );

      if (stageMode === "preview" && activeFile) {
        rightGroup.appendChild(
          el("button", {
            class: "om-btn icon sm",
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
              class: "om-btn icon sm",
              type: "button",
              title: "在外部浏览器打开",
              text: "↗",
              onClick: () => window.open(worldFileUrl(pid, activeWorldId, activeFile), "_blank", "noopener"),
            })
          );
        }
      }
    }

    bar.appendChild(leftGroup);
    bar.appendChild(rightGroup);

    // File Rail
    fileRail.hidden = !showFiles || files.length <= 1;
    if (!fileRail.hidden) {
      fileList.innerHTML = "";
      const filtered = files.filter((f) => !fileFilter || f.toLowerCase().includes(fileFilter));
      for (const f of filtered) {
        fileList.appendChild(
          el("button", {
            class: `om-file-item${f === activeFile ? " active" : ""}`,
            type: "button",
            title: f,
            onClick: () => actions.selectFile(f),
          }, [
            el("span", { class: "om-file-ext" }),
            el("span", { text: f }),
          ])
        );
      }
    }

    // World History Dropdown
    worldMenu.hidden = !showWorldMenu;
    if (showWorldMenu) {
      worldMenu.innerHTML = "";
      worldMenu.appendChild(
        el("div", { class: "om-panel-head" }, [
          el("span", { class: "om-panel-glyph", text: "⎇" }),
          el("span", { class: "om-panel-title", text: "现实版本线" }),
        ])
      );
      const list = el("div", { class: "om-world-menu-body" });
      worldsDesc.slice(0, 16).forEach((w, idx) => {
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
              el("span", { class: "om-world-menu-name", text: isHead ? `${label} · HEAD` : label }),
              w.changedPaths && w.changedPaths.length
                ? el("span", { class: "om-world-menu-sub", text: `${w.changedPaths.length} 个文件变动` })
                : null,
            ]),
            !isHead
              ? el("button", {
                  class: "om-btn xs",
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

    // Panel visibility
    viewport.dataset.preset = stageMode === "preview" && !raceHole ? viewportPreset : "full";
    frameWrap.hidden = stageMode !== "preview";
    codePanel.hidden = stageMode !== "code";
    diffPanel.hidden = stageMode !== "diff";
    proofPanel.hidden = stageMode !== "proof";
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

    if (stageMode === "proof") {
      renderProofPanel(app, activeWorldId, activeFile);
      return;
    }

    // Mount preview / Quantum Curtain frames
    if (activeFile) {
      const lens = matchLensClient(lenses, activeFile) || { id: "fallback", entry: "view.html" };
      const refA = { val: lastLoadedKeyA };
      const refB = { val: lastLoadedKeyB };
      if (raceHole) {
        const cA = raceHole.candidates[0];
        const cB = raceHole.candidates[1];
        const dualVisible = curtainMode === "curtain" || curtainMode === "side" || curtainMode === "onion";
        frameWrap.dataset.compare = dualVisible ? curtainMode : "solo";
        frameWrap.classList.toggle("diff-blend", curtainMode === "onion" && onionDiffBlend);
        frameWrap.style.setProperty("--onion", String(onionOpacity));
        frameB.hidden = !dualVisible;
        handle.hidden = curtainMode !== "curtain";
        tagLeft.hidden = !(curtainMode === "curtain" || curtainMode === "side");
        tagRight.hidden = !(curtainMode === "curtain" || curtainMode === "side");
        updateWipe(wipePct);

        if (curtainMode === "b") {
          loadIntoFrame(frameA, refA, pid, cB.worldId, raceHole.worldId, activeFile, lens, true);
        } else {
          loadIntoFrame(frameA, refA, pid, cA.worldId, raceHole.worldId, activeFile, lens, dualVisible);
        }
        if (dualVisible) {
          loadIntoFrame(frameB, refB, pid, cB.worldId, raceHole.worldId, activeFile, lens, true);
        }
      } else {
        frameWrap.dataset.compare = "solo";
        frameWrap.classList.remove("diff-blend");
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
      updateWipe(Number(pct) || 50);
    },
    nudgeWipe(delta) {
      if (curtainMode === "curtain") updateWipe(wipePct + delta);
    },
  };
}
