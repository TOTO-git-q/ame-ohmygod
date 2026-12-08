/**
 * Reality-First Full-Bleed Stage & Quantum Curtain (`ui/stage.js`).
 *
 * Zero button salad. Zero file-tree waste by default. Zero truncated bottom pills.
 * Zero sliced double-toolbars.
 *
 * - HTML realities mount full-bleed directly from Shadow-Git WorldStore HTTP URLs
 *   (`/api/projects/:id/worlds/:wid/fs/*`) so the Quantum Curtain laser slices
 *   cleanly across two pure living realities edge-to-edge.
 * - Non-HTML realities (DOCX / XLSX / PPTX / 3D / Image / Video) mount through
 *   their registered Stage Lens (`chrome: "bare"` in curtain mode, `"compact"` solo).
 * - Competing worlds present ONE unmistakable scepter: `留 A | 留 B | 融合`.
 */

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

export function mountStage(container, store, actions) {
  let fileFilter = "";
  let showFiles = false; // Collapsed by default — reality takes 100% of the frame
  let useDeviceLens = false; // Optional toggle for desktop-web device bezel; default is pure full-bleed live reality
  let curtainMode = "curtain"; // "a" | "b" | "curtain"
  let wipePct = 50;
  let lastLoadedKeyA = "";
  let lastLoadedKeyB = "";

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

  const viewport = el("div", { class: "om-stage-viewport" });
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

  // Smooth full-viewport pointer drag for Quantum Curtain
  let dragging = false;
  function setWipeFromClientX(clientX) {
    const rect = viewport.getBoundingClientRect();
    if (rect.width <= 0) return;
    wipePct = Math.max(4, Math.min(96, ((clientX - rect.left) / rect.width) * 100));
    viewport.style.setProperty("--wipe", `${wipePct}%`);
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

  viewport.appendChild(frameA);
  viewport.appendChild(frameB);
  viewport.appendChild(tagLeft);
  viewport.appendChild(tagRight);
  viewport.appendChild(handle);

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

  function loadIntoFrame(frame, keyRef, pid, worldId, prevWorldId, filePath, lens, bareMode) {
    const directHtml = isHtmlPath(filePath) && (bareMode || !useDeviceLens);
    const chrome = bareMode ? "bare" : "compact";
    const key = `${pid}|${worldId}|${prevWorldId || ""}|${filePath}|${directHtml ? "direct" : lens.id}|${chrome}`;
    if (keyRef.val === key) return;
    keyRef.val = key;

    const targetUrl = worldFileUrl(pid, worldId, filePath);
    if (directHtml) {
      pendingLoad.delete(frame);
      if (frame.getAttribute("src") !== targetUrl) {
        frame.setAttribute("src", targetUrl);
      }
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
    if (frame.getAttribute("src") !== lensUrl) {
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

  function render(app) {
    const ks = app.kernel;
    if (!ks) return;
    const pid = ks.projectId;
    const files = app.files || [];
    const lenses = app.lenses || [];

    const activeFile = app.activeFile && files.includes(app.activeFile)
      ? app.activeFile
      : pickDefaultArtifact(files, lenses);

    if (activeFile && activeFile !== app.activeFile) {
      actions.selectFile(activeFile);
      return;
    }

    const raceHole = findSuperpositionHole(ks);
    const isHtml = isHtmlPath(activeFile);

    // Minimal Razor-Clean Stage Bar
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
      leftGroup.appendChild(el("span", { class: "om-stage-file-pill", text: activeFile }));
    }
    if (isHtml && !raceHole) {
      leftGroup.appendChild(
        el("button", {
          class: "ngo-btn",
          type: "button",
          "aria-pressed": useDeviceLens ? "true" : "false",
          text: "画框",
          onClick: () => {
            useDeviceLens = !useDeviceLens;
            lastLoadedKeyA = "";
            render(store.get());
          },
        })
      );
    }

    const rightGroup = el("div", { class: "om-stage-bar-group" });
    if (raceHole) {
      const cA = raceHole.candidates[0];
      const cB = raceHole.candidates[1];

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

      // Crisp obsidian-glass corner stamps (NO long strings, NO overlap)
      tagLeft.innerHTML = "";
      tagLeft.appendChild(el("span", { class: `om-dot ${cA.energy === 0 ? "ok" : "wait"}` }));
      tagLeft.appendChild(el("span", { text: "A" }));

      tagRight.innerHTML = "";
      tagRight.appendChild(el("span", { class: `om-dot ${cB.energy === 0 ? "ok" : "wait"}` }));
      tagRight.appendChild(el("span", { text: "B" }));
    } else if (app.previewWorldId && app.previewWorldId !== ks.headWorldId) {
      rightGroup.appendChild(
        el("button", {
          class: "ngo-btn primary",
          type: "button",
          text: "从此分叉",
          onClick: () => actions.branchWorld(app.previewWorldId),
        })
      );
      rightGroup.appendChild(
        el("button", {
          class: "ngo-btn",
          type: "button",
          text: "回当前",
          onClick: () => actions.previewWorld(null),
        })
      );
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
        viewport.style.setProperty("--wipe", `${wipePct}%`);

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
        const wid = app.previewWorldId || ks.headWorldId;
        const wNode = ks.worlds && ks.worlds[wid];
        const prevWid = wNode && wNode.parents && wNode.parents[0] ? wNode.parents[0] : null;
        loadIntoFrame(frameA, refA, pid, wid, prevWid, activeFile, lens, false);
      }
      lastLoadedKeyA = refA.val;
      lastLoadedKeyB = refB.val;
    }
  }

  return {
    render,
    setCurtainMode(m) {
      curtainMode = m;
      render(store.get());
    },
    setWipe(pct) {
      wipePct = Math.max(4, Math.min(96, Number(pct) || 50));
      viewport.style.setProperty("--wipe", `${wipePct}%`);
    },
  };
}
