/**
 * Reality-First Stage Lens Surface + Quantum Curtain Superposition (`ui/stage.js`).
 *
 * Mounts any of the 8 Stage Lenses (`lenses/<id>/view.html`) directly over
 * immutable Shadow-Git WorldStore HTTP URLs (`/api/projects/:id/worlds/:wid/fs/*`).
 *
 * When a Hole has 2+ competing candidate worlds, renders the Quantum Curtain
 * switcher right in the stage bar:
 *   `方案 A | 方案 B | 拉帘对比 | 就用这个`
 * allowing instant draggable side-by-side live comparison and 1-click collapse to disk.
 */

import { el, matchLensClient, pickDefaultArtifact } from "./rx.js";

export function mountStage(container, store, actions) {
  let fileFilter = "";
  let showFiles = true;
  let annotateMode = false;
  let curtainMode = "curtain"; // "a" | "b" | "curtain"
  let wipePct = 50;
  let lastLoadedKeyA = "";
  let lastLoadedKeyB = "";

  const bar = el("div", { class: "om-stage-bar" });
  const fileRail = el("div", { class: "om-file-rail" });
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
    el("div", { class: "om-curtain-knob", text: "⇄" }),
  ]);
  const pinLayer = el("div", { class: "om-pin-layer" });

  // Draggable Quantum Curtain pointer handling
  let dragging = false;
  handle.addEventListener("pointerdown", (ev) => {
    dragging = true;
    handle.setPointerCapture(ev.pointerId);
    ev.preventDefault();
  });
  handle.addEventListener("pointermove", (ev) => {
    if (!dragging) return;
    const rect = viewport.getBoundingClientRect();
    if (rect.width <= 0) return;
    wipePct = Math.max(5, Math.min(95, ((ev.clientX - rect.left) / rect.width) * 100));
    viewport.style.setProperty("--wipe", `${wipePct}%`);
  });
  const endDrag = () => { dragging = false; };
  handle.addEventListener("pointerup", endDrag);
  handle.addEventListener("pointercancel", endDrag);

  viewport.appendChild(frameA);
  viewport.appendChild(frameB);
  viewport.appendChild(tagLeft);
  viewport.appendChild(tagRight);
  viewport.appendChild(handle);
  viewport.appendChild(pinLayer);

  const body = el("div", { class: "om-stage-body" }, [fileRail, viewport]);
  container.innerHTML = "";
  container.appendChild(bar);
  container.appendChild(body);

  // Listen to Stage Lens SDK messages from frameA / frameB
  const pendingLoad = new WeakMap();
  window.addEventListener("message", (ev) => {
    const m = ev.data;
    if (!m || m.hb !== 1 || typeof m.type !== "string") return;
    const src = ev.source;
    if (src !== frameA.contentWindow && src !== frameB.contentWindow) return;

    if (m.type === "stage:ready") {
      const payload = pendingLoad.get(src === frameA.contentWindow ? frameA : frameB);
      if (payload) {
        src.postMessage(payload, "*");
      }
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

  function loadIntoFrame(frame, keyRef, pid, worldId, prevWorldId, filePath, lens) {
    const key = `${pid}|${worldId}|${prevWorldId || ""}|${filePath}|${lens.id}`;
    if (keyRef.val === key) return;
    keyRef.val = key;

    const targetUrl = `${location.origin}/api/projects/${encodeURIComponent(pid)}/worlds/${encodeURIComponent(worldId)}/fs/${filePath.split("/").map(encodeURIComponent).join("/")}`;
    const prevUrl = prevWorldId
      ? `${location.origin}/api/projects/${encodeURIComponent(pid)}/worlds/${encodeURIComponent(prevWorldId)}/fs/${filePath.split("/").map(encodeURIComponent).join("/")}`
      : null;

    const loadMsg = {
      hb: 1,
      type: "stage:load",
      chrome: "compact",
      theme: "ngo",
      target: { url: targetUrl, path: filePath },
      prev: prevUrl ? { url: prevUrl, path: filePath } : null,
      step: { n: 1 },
      mode: { annotate: annotateMode },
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
    const speciesLabel = new Map((app.species || []).map((s) => [s.id, s.label || s.id]));

    // Stage Top Bar
    bar.innerHTML = "";
    const leftGroup = el("div", { class: "om-stage-bar-group" }, [
      el("button", {
        class: "ngo-btn",
        type: "button",
        "aria-pressed": showFiles ? "true" : "false",
        text: "文件",
        onClick: () => { showFiles = !showFiles; render(store.get()); },
      }),
      el("button", {
        class: "ngo-btn",
        type: "button",
        "aria-pressed": annotateMode ? "true" : "false",
        text: "钉成规矩",
        onClick: () => {
          annotateMode = !annotateMode;
          const m = { hb: 1, type: "stage:mode", annotate: annotateMode };
          try { frameA.contentWindow?.postMessage(m, "*"); } catch {}
          try { frameB.contentWindow?.postMessage(m, "*"); } catch {}
          render(store.get());
        },
      }),
    ]);

    if (activeFile) {
      const lens = matchLensClient(lenses, activeFile);
      leftGroup.appendChild(
        el("span", { class: "om-metric", text: `${activeFile}${lens ? ` · ${lens.name}` : ""}` })
      );
    }

    const rightGroup = el("div", { class: "om-stage-bar-group" });
    if (raceHole) {
      const cA = raceHole.candidates[0];
      const cB = raceHole.candidates[1];
      const lblA = `方案 A (${speciesLabel.get(cA.speciesId) || cA.speciesId})`;
      const lblB = `方案 B (${speciesLabel.get(cB.speciesId) || cB.speciesId})`;

      const seg = el("div", { class: "ngo-seg" }, [
        el("button", {
          type: "button",
          "aria-checked": curtainMode === "a" ? "true" : "false",
          text: "方案 A",
          onClick: () => { curtainMode = "a"; render(store.get()); },
        }),
        el("button", {
          type: "button",
          "aria-checked": curtainMode === "b" ? "true" : "false",
          text: "方案 B",
          onClick: () => { curtainMode = "b"; render(store.get()); },
        }),
        el("button", {
          type: "button",
          "aria-checked": curtainMode === "curtain" ? "true" : "false",
          text: "拉帘对比",
          onClick: () => { curtainMode = "curtain"; render(store.get()); },
        }),
      ]);
      rightGroup.appendChild(seg);

      const pickWorld = curtainMode === "b" ? cB : cA;
      rightGroup.appendChild(
        el("button", {
          class: "ngo-btn primary",
          type: "button",
          text: curtainMode === "curtain" ? "用方案 A" : "就用这个",
          onClick: () => actions.collapseWorld(raceHole.id, pickWorld.worldId),
        })
      );
      if (curtainMode === "curtain") {
        rightGroup.appendChild(
          el("button", {
            class: "ngo-btn primary",
            type: "button",
            text: "用方案 B",
            onClick: () => actions.collapseWorld(raceHole.id, cB.worldId),
          })
        );
      }

      tagLeft.textContent = `${lblA}${cA.energy === 0 ? " ✓" : ""}`;
      tagRight.textContent = `${lblB}${cB.energy === 0 ? " ✓" : ""}`;
    } else if (app.previewWorldId && app.previewWorldId !== ks.headWorldId) {
      rightGroup.appendChild(
        el("span", { class: "om-metric", text: `回看 ${app.previewWorldId.slice(0, 7)}` })
      );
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

    // File Rail
    fileRail.hidden = !showFiles;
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

    // Mount active Stage Lens(es)
    if (activeFile) {
      const lens = matchLensClient(lenses, activeFile);
      if (lens) {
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
            loadIntoFrame(frameA, refA, pid, cB.worldId, raceHole.worldId, activeFile, lens);
          } else {
            loadIntoFrame(frameA, refA, pid, cA.worldId, raceHole.worldId, activeFile, lens);
          }
          if (isCurtain) {
            loadIntoFrame(frameB, refB, pid, cB.worldId, raceHole.worldId, activeFile, lens);
          }
        } else {
          frameB.hidden = true;
          handle.hidden = true;
          tagLeft.hidden = true;
          tagRight.hidden = true;
          const wid = app.previewWorldId || ks.headWorldId;
          const wNode = ks.worlds && ks.worlds[wid];
          const prevWid = wNode && wNode.parents && wNode.parents[0] ? wNode.parents[0] : null;
          loadIntoFrame(frameA, refA, pid, wid, prevWid, activeFile, lens);
        }
        lastLoadedKeyA = refA.val;
        lastLoadedKeyB = refB.val;
      }
    }

    // Floating Stage Pixel Pins for active holes / perturbed rules anchored to this file
    pinLayer.innerHTML = "";
    const pinItems = [];
    for (const h of Object.values(ks.holes || {})) {
      if (h.state === "closed" || h.state === "dropped") continue;
      const cls = h.candidates && h.candidates.length >= 2
        ? "superposed"
        : h.activeImpulses && h.activeImpulses.length > 0
          ? "active"
          : h.kind === "contradiction"
            ? "problem"
            : "active";
      pinItems.push({ label: h.title.slice(0, 18), cls, onClick: () => actions.openSpaceNode("hole", h.id) });
    }
    for (const cid of ks.cellOrder || []) {
      const c = ks.cells[cid];
      if (!c || (c.status !== "live" && c.status !== "perturbed")) continue;
      if (c.anchor && c.anchor.path && activeFile && c.anchor.path.replace(/\\/g, "/") === activeFile.replace(/\\/g, "/")) {
        pinItems.push({
          label: c.statement.slice(0, 18),
          cls: c.status === "perturbed" ? "problem" : "proven",
          onClick: () => actions.toggleRules(true),
        });
      }
    }
    pinItems.slice(0, 6).forEach((p) => {
      pinLayer.appendChild(
        el("button", {
          class: `om-stage-pin ${p.cls}`,
          type: "button",
          onClick: p.onClick,
        }, [
          el("span", { class: "dot" }),
          el("span", { text: p.label }),
        ])
      );
    });
  }

  return {
    render,
    setCurtainMode(m) {
      curtainMode = m;
      render(store.get());
    },
  };
}
