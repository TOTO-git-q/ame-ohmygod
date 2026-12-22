/**
 * Ame OhMyGod · Obsidian Astrolabe Workbench Controller (`ui/main.js`).
 *
 * Orchestrates:
 *   - One-Way Obsidian Glass Dialogue & WebGL2 Singularity Field (`jine.js`)
 *   - Reality-First Stage, 4-Mode Quantum Curtain, Reticle, Code, Diff & Proof (`stage.js`)
 *   - Interactive 2.5D Living Semantic Abyss & Phylogenetic World River (`space.js`)
 *   - Slide-Over Crystal & Immune Membrane Drawer (`rules.js`)
 *   - Draggable Split-Pane Resizer, Live CLI Fleet Popover & Universal `Ctrl+K` Palette
 */

import { api, DeltaSocket } from "./net.js";
import { createStore, el, pickDefaultArtifact } from "./rx.js";
import { mountJine } from "./jine.js";
import { mountStage } from "./stage.js";
import { mountSpace } from "./space.js";
import { mountRules } from "./rules.js";

const store = createStore({
  projects: [],
  projectId: null,
  kernel: null,
  files: [],
  lenses: [],
  species: [],
  harnesses: [],
  hubDir: "",
  speciesStats: [],
  activeFile: null,
  previewWorldId: null,
  pendingAnchors: [],
  pendingPrompt: null,
  liveStreams: {},
  selectedSpecies: [],
  duelMode: false,
  showChat: true,
  showStage: false,
  showSpace: false,
  showRules: false,
  showProjects: false,
  showFleet: false,
  showPalette: false,
  deleteTarget: null,
});

const $ = (id) => document.getElementById(id);

const paneJine = $("pane-jine");
const paneStage = $("pane-stage");
const paneSpace = $("pane-space");
const splitResizer = $("split-resizer");
const mainGrid = $("main-grid");
const drawerRules = $("drawer-rules");
const popProjects = $("pop-projects");
const popFleet = $("pop-fleet");
const fleetBody = $("fleet-body");
const modalPalette = $("modal-palette");
const paletteInput = $("palette-input");
const paletteList = $("palette-list");
const modalDelete = $("modal-delete");
const toastStack = $("toast-stack");

const btnProjects = $("btn-projects");
const projTitle = $("proj-title");
const epochPill = $("epoch-pill");
const statusPill = $("status-pill");
const btnChat = $("btn-chat");
const btnStage = $("btn-stage");
const btnSpace = $("btn-space");
const btnRules = $("btn-rules");
const rulesCount = $("rules-count");
const btnStop = $("btn-stop");
const btnCarry = $("btn-carry");
const btnPalette = $("btn-palette");
const btnFleet = $("btn-fleet");
const fleetLed = $("fleet-led");
const fleetCount = $("fleet-count");

function toast(text, tone = "info") {
  if (!toastStack || !text) return;
  const item = el("div", { class: `om-toast ${tone}`, text });
  toastStack.appendChild(item);
  setTimeout(() => {
    item.classList.add("fade");
    setTimeout(() => item.remove(), 220);
  }, 2600);
}

/* ---- Draggable Split-Pane Resizer ---- */
const savedSplit = Number(localStorage.getItem("om:split-w"));
if (savedSplit >= 280 && savedSplit <= 640) {
  document.documentElement.style.setProperty("--split-w", `${savedSplit}px`);
}

let resizingSplit = false;
splitResizer.addEventListener("pointerdown", (ev) => {
  resizingSplit = true;
  splitResizer.classList.add("dragging");
  document.body.style.cursor = "col-resize";
  splitResizer.setPointerCapture(ev.pointerId);
  ev.preventDefault();
});
splitResizer.addEventListener("pointermove", (ev) => {
  if (!resizingSplit) return;
  const maxW = Math.min(640, Math.floor(window.innerWidth * 0.52));
  const nextW = Math.max(280, Math.min(maxW, Math.round(ev.clientX)));
  document.documentElement.style.setProperty("--split-w", `${nextW}px`);
  localStorage.setItem("om:split-w", String(nextW));
});
const endSplitResize = () => {
  if (!resizingSplit) return;
  resizingSplit = false;
  splitResizer.classList.remove("dragging");
  document.body.style.cursor = "";
};
splitResizer.addEventListener("pointerup", endSplitResize);
splitResizer.addEventListener("pointercancel", endSplitResize);
splitResizer.addEventListener("dblclick", () => {
  document.documentElement.style.removeProperty("--split-w");
  localStorage.removeItem("om:split-w");
});

/* ---- DeltaSocket Live Stream with Rolling Tool-Trail ---- */
let refreshTimer = null;
function scheduleRefresh(pid) {
  clearTimeout(refreshTimer);
  refreshTimer = setTimeout(() => {
    if (store.get().projectId === pid) loadProjectState(pid);
  }, 40);
}

function appendTrail(prevTrail, step) {
  const list = Array.isArray(prevTrail) ? [...prevTrail] : [];
  if (step && list[list.length - 1] !== step) {
    list.push(step);
  }
  return list.slice(-12);
}

const socket = new DeltaSocket((msg) => {
  const cur = store.get();
  if (msg.type === "delta" && msg.projectId === cur.projectId) {
    scheduleRefresh(msg.projectId);
  } else if (msg.type === "stream" && msg.projectId === cur.projectId) {
    const ev = msg.ev || {};
    if ((ev.ev === "delta" || ev.ev === "text") && ev.text) {
      store.set((s) => {
        const prev = s.liveStreams[msg.impulseId] || { speciesId: msg.speciesId, text: "", tool: "", trail: [] };
        return {
          ...s,
          liveStreams: {
            ...s.liveStreams,
            [msg.impulseId]: { ...prev, speciesId: msg.speciesId, text: prev.text + ev.text },
          },
        };
      });
    } else if (ev.ev === "thinking") {
      store.set((s) => {
        const prev = s.liveStreams[msg.impulseId] || { speciesId: msg.speciesId, text: "", tool: "", trail: [] };
        const step = "深度思考中…";
        return {
          ...s,
          liveStreams: {
            ...s.liveStreams,
            [msg.impulseId]: { ...prev, speciesId: msg.speciesId, tool: step, trail: appendTrail(prev.trail, step) },
          },
        };
      });
    } else if (ev.ev === "init") {
      store.set((s) => {
        const prev = s.liveStreams[msg.impulseId] || { speciesId: msg.speciesId, text: "", tool: "", trail: [] };
        const step = prev.tool || "已连接引擎，开始推演…";
        return {
          ...s,
          liveStreams: {
            ...s.liveStreams,
            [msg.impulseId]: { ...prev, speciesId: msg.speciesId, tool: step, trail: appendTrail(prev.trail, step) },
          },
        };
      });
    } else if (ev.ev === "tool" && ev.name) {
      store.set((s) => {
        const prev = s.liveStreams[msg.impulseId] || { speciesId: msg.speciesId, text: "", tool: "", trail: [] };
        const step = ev.target ? `${ev.name} ${ev.target}` : ev.name;
        return {
          ...s,
          liveStreams: {
            ...s.liveStreams,
            [msg.impulseId]: { ...prev, speciesId: msg.speciesId, tool: step, trail: appendTrail(prev.trail, step) },
          },
        };
      });
    } else if (ev.ev === "result" || ev.ev === "error") {
      store.set((s) => {
        const next = { ...s.liveStreams };
        delete next[msg.impulseId];
        return { ...s, liveStreams: next };
      });
      scheduleRefresh(msg.projectId);
    }
  }
});

async function loadProjects() {
  const [projRes, spRes, lensRes] = await Promise.all([
    api("GET", "/api/projects"),
    api("GET", "/api/species"),
    api("GET", "/api/lenses"),
  ]);
  const projects = projRes.projects || [];
  store.set({
    projects,
    species: spRes.species || [],
    harnesses: spRes.harnesses || [],
    hubDir: spRes.hubDir || "",
    speciesStats: spRes.stats || [],
    lenses: lensRes.lenses || [],
  });

  const urlPid = new URLSearchParams(location.search).get("project");
  const want = urlPid && projects.some((p) => p.id === urlPid)
    ? urlPid
    : store.get().projectId && projects.some((p) => p.id === store.get().projectId)
      ? store.get().projectId
      : (projects.find((p) => p.status !== "archived") || projects[0])?.id || null;

  if (want) {
    await loadProjectState(want);
  } else {
    const created = await api("POST", "/api/projects", { title: "新空间" });
    await loadProjects();
    if (created.project) await loadProjectState(created.project.projectId);
  }
}

async function loadProjectState(pid) {
  const res = await api("GET", `/api/projects/${encodeURIComponent(pid)}/state`);
  const files = res.files || [];
  const lenses = res.lenses || store.get().lenses || [];
  const prev = store.get();
  const isSameProject = prev.projectId === pid;
  const hasArtifacts = files.length > 0;
  const activeFile = prev.activeFile && files.includes(prev.activeFile)
    ? prev.activeFile
    : pickDefaultArtifact(files, lenses);

  store.set({
    projectId: pid,
    kernel: res.state,
    files,
    lenses,
    speciesStats: res.speciesStats || prev.speciesStats,
    activeFile,
    showStage: isSameProject ? (prev.showStage || (hasArtifacts && !prev.showSpace && prev.files.length === 0)) : hasArtifacts,
    showSpace: isSameProject ? prev.showSpace : false,
  });
  socket.connect(pid);
}

const actions = {
  toast,
  async say(payload) {
    const pid = store.get().projectId;
    if (!pid) return;
    const cleanAnchors = (payload.anchors || []).map((a) => {
      const { previewUrl, ...rest } = a;
      return rest;
    });
    store.set({
      pendingAnchors: [],
      pendingPrompt: { text: payload.text, startedAt: new Date().toISOString() },
    });
    try {
      await api("POST", `/api/projects/${encodeURIComponent(pid)}/say`, {
        ...payload,
        anchors: cleanAnchors,
      });
      store.set({ pendingPrompt: null });
      await loadProjectState(pid);
    } catch (err) {
      store.set({ pendingPrompt: null });
      toast(`发送失败：${String(err?.message || err)}`, "error");
    }
  },
  async retryHole(holeId, speciesId) {
    const pid = store.get().projectId;
    if (!pid) return;
    await api("POST", `/api/projects/${encodeURIComponent(pid)}/retry-hole`, { holeId, speciesId });
    toast("已重新唤醒硅基推演", "ok");
    await loadProjectState(pid);
  },
  async attachImageDataUrl(dataUrl, name) {
    const pid = store.get().projectId;
    if (!pid) return;
    const up = await api("POST", `/api/projects/${encodeURIComponent(pid)}/media`, {
      dataUrl,
      name: name || "参考图.png",
    });
    actions.addAnchor({
      kind: "lens",
      lensId: "image-ref",
      path: up.name || "参考图",
      locator: "参考图",
      anchor: {},
      cropRef: up.absPath,
      previewUrl: up.url,
    });
    toast(`已附参考图：${up.name || "图片"}`, "ok");
  },
  async syncWorkspace() {
    const pid = store.get().projectId;
    if (!pid) return;
    try {
      const res = await api("POST", `/api/projects/${encodeURIComponent(pid)}/sync-workspace`, {});
      if (res.changed) {
        toast("已捕获你的本地改动到现实分支", "ok");
        await loadProjectState(pid);
      } else {
        toast("本地目录与当前现实完全一致", "info");
      }
    } catch (err) {
      toast(String(err?.message || "本地同步失败"), "error");
    }
  },
  async compactEpoch() {
    const pid = store.get().projectId;
    if (!pid) return;
    try {
      const res = await api("POST", `/api/projects/${encodeURIComponent(pid)}/compact`, {});
      toast(`0-LLM LSM 压缩完成 · 纪元 E${res.epoch ?? ""}`, "ok");
      await loadProjectState(pid);
    } catch (err) {
      toast(String(err?.message || "压缩失败"), "error");
    }
  },
  async runProbe(worldId, probe) {
    const pid = store.get().projectId;
    if (!pid) return;
    try {
      const res = await api("POST", `/api/projects/${encodeURIComponent(pid)}/probe`, { worldId, probe });
      const verdict = res.proof?.verdict;
      toast(
        verdict === "proven" ? "实测通过 · 能量归零" : verdict === "violated" ? "实测发现违例" : "实测完成",
        verdict === "proven" ? "ok" : verdict === "violated" ? "error" : "info"
      );
      await loadProjectState(pid);
    } catch (err) {
      toast(`实测失败：${String(err?.message || err)}`, "error");
    }
  },
  async openFolder(dirPath) {
    const target = dirPath || store.get().kernel?.workspacePath;
    if (!target) return;
    if (window.hbShell && typeof window.hbShell.openPath === "function") {
      await window.hbShell.openPath(target);
      return;
    }
    try {
      await navigator.clipboard.writeText(target);
      toast(`已复制路径：${target}`, "ok");
    } catch {
      toast(target, "info");
    }
  },
  toggleSpecies(speciesId) {
    store.set((s) => {
      const exists = s.selectedSpecies.includes(speciesId);
      const next = exists
        ? s.selectedSpecies.filter((id) => id !== speciesId)
        : [...s.selectedSpecies, speciesId];
      return {
        ...s,
        selectedSpecies: next,
        duelMode: next.length >= 2 ? true : next.length === 1 ? false : s.duelMode,
      };
    });
  },
  clearSpeciesSelection() {
    store.set((s) => ({ ...s, selectedSpecies: [], duelMode: false }));
  },
  toggleDuelMode() {
    store.set((s) => {
      if (s.selectedSpecies.length >= 2) {
        return { ...s, selectedSpecies: [s.selectedSpecies[0]], duelMode: false };
      }
      if (s.selectedSpecies.length === 1) {
        const first = s.selectedSpecies[0];
        const firstSp = (s.species || []).find((sp) => sp.id === first);
        const partner =
          (s.species || []).find((sp) => sp.id !== first && sp.available !== false && sp.access === "write" && sp.vendor !== firstSp?.vendor) ||
          (s.species || []).find((sp) => sp.id !== first && sp.available !== false);
        if (partner) {
          return { ...s, selectedSpecies: [first, partner.id], duelMode: true };
        }
      }
      return { ...s, duelMode: !s.duelMode };
    });
  },
  async pinRule({ statement, anchor }) {
    const pid = store.get().projectId;
    if (!pid) return;
    await api("POST", `/api/projects/${encodeURIComponent(pid)}/pin`, { statement, anchor });
    await loadProjectState(pid);
  },
  async retireCell(cellId) {
    const pid = store.get().projectId;
    if (!pid) return;
    await api("POST", `/api/projects/${encodeURIComponent(pid)}/retire-cell`, { cellId });
    await loadProjectState(pid);
  },
  async collapseWorld(holeId, worldId) {
    const pid = store.get().projectId;
    if (!pid) return;
    await api("POST", `/api/projects/${encodeURIComponent(pid)}/collapse`, { holeId, worldId });
    store.set({ previewWorldId: null });
    toast("已落盘选定现实", "ok");
    await loadProjectState(pid);
  },
  async fuseWorlds(holeId, baseWorldId, worldA, worldB) {
    const pid = store.get().projectId;
    if (!pid) return;
    try {
      await api("POST", `/api/projects/${encodeURIComponent(pid)}/fuse`, {
        holeId,
        baseWorldId,
        worldA,
        worldB,
        collapse: true,
      });
      store.set({ previewWorldId: null });
      toast("两路现实已无冲突融合落盘", "ok");
      await loadProjectState(pid);
    } catch {
      await api("POST", `/api/projects/${encodeURIComponent(pid)}/say`, {
        text: `将方案 ${worldA.slice(0, 6)} 与 ${worldB.slice(0, 6)} 的最强部分融合为一个无冲突现实`,
      });
      toast("存在同行冲突，已交由硅基自主融合", "info");
      await loadProjectState(pid);
    }
  },
  async branchWorld(worldId) {
    const pid = store.get().projectId;
    if (!pid) return;
    await api("POST", `/api/projects/${encodeURIComponent(pid)}/branch`, { worldId });
    store.set({ previewWorldId: null });
    toast("已回退并切换到该现实分支", "ok");
    await loadProjectState(pid);
  },
  selectFile(f) {
    store.set({ activeFile: f });
  },
  jumpToFile(f, mode = "preview") {
    store.set({ activeFile: f, showStage: true, showSpace: false });
    stageView.setMode(mode);
  },
  previewWorld(wid) {
    store.set({ previewWorldId: wid });
  },
  previewWorldAndStage(wid, mode = "preview") {
    store.set({ previewWorldId: wid, showStage: true, showSpace: false });
    stageView.setMode(mode);
  },
  addAnchor(anchor) {
    store.set((s) => ({ ...s, pendingAnchors: [...s.pendingAnchors, anchor], showChat: true }));
    jineView.focusInput();
  },
  removeAnchor(idx) {
    store.set((s) => ({ ...s, pendingAnchors: s.pendingAnchors.filter((_, i) => i !== idx) }));
  },
  toggleRules(open) {
    store.set((s) => ({ ...s, showRules: typeof open === "boolean" ? open : !s.showRules }));
  },
  openSpaceNode(kind, id) {
    store.set({ showSpace: true, showStage: false });
    spaceView.focus(kind, id);
  },
};

const jineView = mountJine(paneJine, store, actions);
const stageView = mountStage(paneStage, store, actions);
const spaceView = mountSpace(paneSpace, store, actions);
const rulesView = mountRules($("rules-body"), $("rules-tabs"), store, actions);

/* ---- Top Rail Controls ---- */
btnProjects.addEventListener("click", () => {
  store.set((s) => ({ ...s, showProjects: !s.showProjects, showRules: false, showFleet: false }));
});
epochPill.addEventListener("click", () => {
  store.set((s) => ({ ...s, showSpace: true, showStage: false }));
});
btnFleet.addEventListener("click", () => {
  store.set((s) => ({ ...s, showFleet: !s.showFleet, showProjects: false, showRules: false }));
});
btnPalette.addEventListener("click", () => openPalette());

btnChat.addEventListener("click", () => {
  store.set((s) => {
    const nextChat = !s.showChat;
    if (!nextChat && !s.showStage && !s.showSpace) return s;
    return { ...s, showChat: nextChat };
  });
});
btnStage.addEventListener("click", () => {
  store.set((s) => {
    const next = !s.showStage;
    return { ...s, showStage: next, showSpace: next ? false : s.showSpace, showChat: next ? s.showChat : true };
  });
});
btnSpace.addEventListener("click", () => {
  store.set((s) => {
    const next = !s.showSpace;
    return { ...s, showSpace: next, showStage: next ? false : s.showStage };
  });
});
btnRules.addEventListener("click", () => {
  store.set((s) => ({ ...s, showRules: !s.showRules, showProjects: false, showFleet: false }));
});
btnStop.addEventListener("click", async () => {
  const pid = store.get().projectId;
  if (!pid) return;
  await api("POST", `/api/projects/${encodeURIComponent(pid)}/stop`, {});
  toast("已暂停全部硅基推演", "warn");
  await loadProjectState(pid);
});
btnCarry.addEventListener("click", async () => {
  const pid = store.get().projectId;
  if (!pid) return;
  await api("POST", `/api/projects/${encodeURIComponent(pid)}/carry-on`, {});
  await loadProjectState(pid);
});

// Click outside closes popovers cleanly
document.addEventListener("pointerdown", (ev) => {
  const st = store.get();
  if (st.showProjects && !popProjects.contains(ev.target) && !btnProjects.contains(ev.target)) {
    store.set({ showProjects: false });
  }
  if (st.showFleet && !popFleet.contains(ev.target) && !btnFleet.contains(ev.target)) {
    store.set({ showFleet: false });
  }
});

/* ---- Command Palette (Ctrl+K) ---- */
let paletteItems = [];
let paletteCursor = 0;

function buildPaletteItems(query) {
  const app = store.get();
  const q = String(query || "").trim().toLowerCase();
  const items = [];

  items.push({ group: "动作", title: "同步本地文件夹改动", hint: "Ctrl+Shift+S", run: () => actions.syncWorkspace() });
  items.push({ group: "动作", title: "打开当前项目文件夹", hint: app.kernel?.workspacePath || "", run: () => actions.openFolder() });
  items.push({ group: "动作", title: app.duelMode ? "关闭量子双脑对决" : "开启量子双脑对决 (A/B 拉帘)", hint: "⚔", run: () => actions.toggleDuelMode() });
  items.push({ group: "内核", title: "压缩语义晶格至新纪元 (0-LLM LSM)", hint: `E${app.kernel?.epoch ?? 0}`, run: () => actions.compactEpoch() });

  if ((app.files || []).length > 0) {
    items.push({ group: "现场", title: "开启光学瞄准框选 (指哪改哪)", hint: "⌖", run: () => { store.set({ showStage: true, showSpace: false }); stageView.toggleReticle(true); } });
    items.push({ group: "现场", title: "查看源码 (语法高亮 + 行号锚定)", hint: "Code", run: () => { store.set({ showStage: true, showSpace: false }); stageView.setMode("code"); } });
    items.push({ group: "现场", title: "查看现实改动差分 (Diff)", hint: "Diff", run: () => { store.set({ showStage: true, showSpace: false }); stageView.setMode("diff"); } });
    items.push({ group: "现场", title: "打开实测验证面板 (光学皮层 / Shell)", hint: "Proof", run: () => { store.set({ showStage: true, showSpace: false }); stageView.setMode("proof"); } });
  }

  items.push({ group: "视图", title: "切换到深渊星图", hint: "深渊", run: () => store.set({ showSpace: true, showStage: false }) });
  items.push({ group: "视图", title: "打开 / 收起印记抽屉", hint: "晶体 · 免疫膜", run: () => actions.toggleRules() });
  items.push({ group: "视图", title: "查看本地硅基引擎实况", hint: "CLI", run: () => store.set({ showFleet: true, showProjects: false, showRules: false }) });

  for (const sp of app.species || []) {
    items.push({
      group: "唤起引擎",
      title: `${sp.label} · ${sp.hint || sp.model}`,
      hint: sp.available === false ? "未安装" : "就绪",
      run: () => actions.toggleSpecies(sp.id),
    });
  }
  for (const f of app.files || []) {
    items.push({ group: "文件", title: f, hint: "跳现场", run: () => actions.jumpToFile(f, "preview") });
  }
  for (const p of app.projects || []) {
    if (p.id === app.projectId) continue;
    items.push({ group: "切空间", title: p.title, hint: p.workspacePath, run: () => loadProjectState(p.id) });
  }

  if (!q) return items.slice(0, 14);
  return items.filter((it) => `${it.group} ${it.title} ${it.hint}`.toLowerCase().includes(q)).slice(0, 14);
}

function renderPalette() {
  paletteItems = buildPaletteItems(paletteInput.value);
  paletteCursor = Math.min(paletteCursor, Math.max(0, paletteItems.length - 1));
  paletteList.innerHTML = "";
  if (paletteItems.length === 0) {
    paletteList.appendChild(el("div", { class: "om-palette-empty", text: "没有匹配的指令或文件" }));
    return;
  }
  paletteItems.forEach((it, idx) => {
    paletteList.appendChild(
      el("button", {
        class: `om-palette-item${idx === paletteCursor ? " active" : ""}`,
        type: "button",
        onClick: () => {
          closePalette();
          it.run();
        },
      }, [
        el("span", { class: "om-palette-group", text: it.group }),
        el("span", { class: "om-palette-title", text: it.title }),
        el("span", { class: "om-palette-hint", text: it.hint || "" }),
      ])
    );
  });
}

function openPalette() {
  store.set({ showPalette: true, showProjects: false, showFleet: false });
  paletteInput.value = "";
  paletteCursor = 0;
  renderPalette();
  requestAnimationFrame(() => paletteInput.focus());
}

function closePalette() {
  store.set({ showPalette: false });
}

paletteInput.addEventListener("input", () => {
  paletteCursor = 0;
  renderPalette();
});
paletteInput.addEventListener("keydown", (ev) => {
  if (ev.key === "ArrowDown") {
    ev.preventDefault();
    paletteCursor = Math.min(paletteItems.length - 1, paletteCursor + 1);
    renderPalette();
  } else if (ev.key === "ArrowUp") {
    ev.preventDefault();
    paletteCursor = Math.max(0, paletteCursor - 1);
    renderPalette();
  } else if (ev.key === "Enter" && paletteItems[paletteCursor]) {
    ev.preventDefault();
    const chosen = paletteItems[paletteCursor];
    closePalette();
    chosen.run();
  } else if (ev.key === "Escape") {
    ev.preventDefault();
    closePalette();
  }
});
modalPalette.addEventListener("click", (ev) => {
  if (ev.target === modalPalette) closePalette();
});

window.addEventListener("keydown", (ev) => {
  const tag = (ev.target && ev.target.tagName) || "";
  const inInput = tag === "INPUT" || tag === "TEXTAREA";

  if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === "k") {
    ev.preventDefault();
    if (store.get().showPalette) closePalette();
    else openPalette();
  } else if ((ev.ctrlKey || ev.metaKey) && ev.shiftKey && ev.key.toLowerCase() === "s") {
    ev.preventDefault();
    actions.syncWorkspace();
  } else if (ev.key === "Escape") {
    const st = store.get();
    if (st.showPalette) closePalette();
    else if (st.deleteTarget) store.set({ deleteTarget: null });
    else if (st.showFleet || st.showProjects) store.set({ showFleet: false, showProjects: false });
    else stageView.closeOverlays();
  } else if (!inInput && store.get().showStage && (ev.key === "ArrowLeft" || ev.key === "ArrowRight")) {
    stageView.nudgeWipe(ev.key === "ArrowLeft" ? -4 : 4);
  }
});

/* ---- Project Popover ---- */
$("btn-pick-dir").addEventListener("click", async () => {
  if (window.hbShell && window.hbShell.pickDirectory) {
    const picked = await window.hbShell.pickDirectory({ title: "选择文件夹" });
    if (picked) {
      $("new-proj-path").value = picked;
      if (!$("new-proj-title").value.trim()) {
        const parts = picked.replace(/[\\/]+$/, "").split(/[\\/]/);
        $("new-proj-title").value = parts[parts.length - 1] || "新空间";
      }
    }
  }
});

$("btn-create-proj").addEventListener("click", async () => {
  const title = $("new-proj-title").value.trim() || "新空间";
  const workspacePath = $("new-proj-path").value.trim();
  const res = await api("POST", "/api/projects", { title, workspacePath: workspacePath || undefined });
  $("new-proj-title").value = "";
  $("new-proj-path").value = "";
  store.set({ showProjects: false });
  await loadProjects();
  if (res.project) await loadProjectState(res.project.projectId);
});

/* ---- Delete Modal ---- */
$("del-input").addEventListener("input", () => {
  const t = store.get().deleteTarget;
  $("del-confirm").disabled = !t || $("del-input").value.trim() !== t.title;
});
$("del-cancel").addEventListener("click", () => store.set({ deleteTarget: null }));
$("del-confirm").addEventListener("click", async () => {
  const t = store.get().deleteTarget;
  if (!t) return;
  await api("DELETE", `/api/projects/${encodeURIComponent(t.id)}?confirm=${encodeURIComponent(t.title)}`);
  store.set({ deleteTarget: null, projectId: null });
  await loadProjects();
});

/* ---- Silicon Fleet Popover ---- */
function renderFleet(app) {
  fleetBody.innerHTML = "";
  const harnesses = app.harnesses || [];
  const species = app.species || [];
  const statsBySpecies = new Map((app.speciesStats || []).map((st) => [st.speciesId, st]));

  const harnessSec = el("div", { class: "om-fleet-section" });
  harnessSec.appendChild(el("div", { class: "om-fleet-label", text: "本地 CLI 驱动" }));
  for (const h of harnesses) {
    if (h.id === "gemini-web") continue;
    harnessSec.appendChild(
      el("div", { class: `om-fleet-row${h.available ? " online" : " offline"}` }, [
        el("div", { class: "om-fleet-row-top" }, [
          el("span", { class: `om-mind-led ${h.available ? "on" : "off"}` }),
          el("strong", { text: h.label || h.id }),
          el("span", { class: "om-fleet-tag", text: h.available ? "就绪" : "未检测到" }),
          h.canFork ? el("span", { class: "om-fleet-cap", text: "KV分叉" }) : null,
          h.supportsMcp ? el("span", { class: "om-fleet-cap", text: "MCP" }) : null,
        ]),
        h.resolved ? el("div", { class: "om-fleet-path om-selectable", text: h.resolved }) : null,
      ])
    );
  }
  fleetBody.appendChild(harnessSec);

  const spSec = el("div", { class: "om-fleet-section" });
  spSec.appendChild(el("div", { class: "om-fleet-label", text: "可唤硅基物种" }));
  for (const sp of species) {
    const stat = statsBySpecies.get(sp.id);
    const statText = stat && stat.runs > 0
      ? `实测 ${stat.runs} 次 · 平均 ${Math.round((stat.avgDurationMs || 0) / 1000)}s${stat.avgCacheHit != null ? ` · 缓存 ${Math.round(stat.avgCacheHit * 100)}%` : ""}`
      : sp.model;
    spSec.appendChild(
      el("div", { class: "om-fleet-sp-row" }, [
        el("div", { class: "om-fleet-sp-main" }, [
          el("span", { class: `om-mind-led ${sp.available === false ? "off" : "on"}` }),
          el("strong", { text: sp.label }),
          el("span", { class: "om-fleet-sp-hint", text: sp.hint || sp.vendor }),
        ]),
        el("div", { class: "om-fleet-sp-sub", text: statText }),
      ])
    );
  }
  fleetBody.appendChild(spSec);

  if (app.hubDir) {
    fleetBody.appendChild(
      el("div", { class: "om-fleet-foot" }, [
        el("span", { class: "om-fleet-path om-selectable", text: app.hubDir }),
        el("button", {
          class: "om-btn xs",
          type: "button",
          text: "打开配置仓",
          onClick: () => actions.openFolder(app.hubDir),
        }),
      ])
    );
  }
}

/* ---- Master Render ---- */
function renderAll(app) {
  const ks = app.kernel;
  const hasArtifacts = (app.files || []).length > 0;

  projTitle.textContent = ks ? ks.title : "Ame OhMyGod";
  btnProjects.setAttribute("aria-expanded", app.showProjects ? "true" : "false");
  btnFleet.setAttribute("aria-expanded", app.showFleet ? "true" : "false");
  popProjects.hidden = !app.showProjects;
  popFleet.hidden = !app.showFleet;
  drawerRules.hidden = !app.showRules;
  modalPalette.hidden = !app.showPalette;

  if (ks) {
    const wCount = Object.keys(ks.worlds || {}).length;
    epochPill.hidden = false;
    epochPill.textContent = `E${ks.epoch ?? 0} · ${wCount}版`;
    epochPill.title = "点击进入深渊星图";
  } else {
    epochPill.hidden = true;
  }

  const onlineCount = (app.species || []).filter((s) => s.available !== false).length;
  fleetLed.classList.toggle("off", onlineCount === 0);
  fleetCount.textContent = onlineCount > 0 ? String(onlineCount) : "";

  btnStage.hidden = !hasArtifacts;
  btnChat.setAttribute("aria-pressed", app.showChat ? "true" : "false");
  btnStage.setAttribute("aria-pressed", app.showStage ? "true" : "false");
  btnSpace.setAttribute("aria-pressed", app.showSpace ? "true" : "false");
  btnRules.setAttribute("aria-pressed", app.showRules ? "true" : "false");

  const liveAxioms = ks
    ? (ks.cellOrder || []).map((id) => ks.cells[id]).filter((c) => c && c.kind === "axiom" && (c.status === "live" || c.status === "perturbed")).length
    : 0;
  rulesCount.hidden = liveAxioms === 0;
  rulesCount.textContent = String(liveAxioms);

  const runningImp = ks ? Object.values(ks.impulses || {}).filter((i) => i.status === "running" || i.status === "starting").length : 0;
  const openHoles = ks ? Object.values(ks.holes || {}).filter((h) => h.state === "open").length : 0;
  btnStop.hidden = runningImp === 0;
  btnCarry.hidden = !(ks && ks.heldByHuman && openHoles > 0);

  if (runningImp > 0) {
    statusPill.hidden = false;
    statusPill.className = "om-heartbeat live";
    statusPill.title = `${runningImp} 路推演中`;
  } else if (ks && ks.heldByHuman) {
    statusPill.hidden = false;
    statusPill.className = "om-heartbeat held";
    statusPill.title = "已停";
  } else {
    statusPill.hidden = true;
  }

  // Morphological layout
  let layout = "solo";
  if (app.showSpace) {
    layout = app.showChat ? "space-split" : "space";
  } else if (app.showStage && hasArtifacts) {
    layout = app.showChat ? "split" : "stage";
  } else {
    layout = "solo";
  }
  mainGrid.dataset.layout = layout;
  paneJine.hidden = layout === "stage" || layout === "space";
  paneStage.hidden = !(layout === "split" || layout === "stage");
  paneSpace.hidden = !(layout === "space" || layout === "space-split");
  splitResizer.hidden = !(layout === "split" || layout === "space-split");

  if (app.showProjects) {
    const list = $("proj-list");
    list.innerHTML = "";
    for (const p of app.projects || []) {
      const isCur = p.id === app.projectId;
      list.appendChild(
        el("div", { class: `om-proj-row${isCur ? " active" : ""}` }, [
          el("div", {
            class: "om-proj-row-meta",
            onClick: () => {
              store.set({ showProjects: false });
              loadProjectState(p.id);
            },
          }, [
            el("div", { class: "om-proj-row-name", text: p.status === "archived" ? `${p.title}（归档）` : p.title }),
            el("div", { class: "om-proj-row-sub", text: p.workspacePath }),
          ]),
          el("div", { class: "om-proj-row-acts" }, [
            el("button", {
              class: "om-btn xs",
              type: "button",
              text: "打开",
              onClick: (ev) => {
                ev.stopPropagation();
                actions.openFolder(p.workspacePath);
              },
            }),
            el("button", {
              class: "om-btn xs",
              type: "button",
              text: p.status === "archived" ? "恢复" : "归档",
              onClick: async (ev) => {
                ev.stopPropagation();
                await api("POST", `/api/projects/${encodeURIComponent(p.id)}/archive`, {
                  status: p.status === "archived" ? "active" : "archived",
                });
                await loadProjects();
              },
            }),
            el("button", {
              class: "om-btn danger xs",
              type: "button",
              text: "删除",
              onClick: (ev) => {
                ev.stopPropagation();
                $("del-prompt").textContent = `输入「${p.title}」以永久删除`;
                $("del-input").value = "";
                $("del-confirm").disabled = true;
                store.set({ deleteTarget: p, showProjects: false });
              },
            }),
          ]),
        ])
      );
    }
  }

  if (app.showFleet) renderFleet(app);

  modalDelete.hidden = !app.deleteTarget;

  jineView.render(app);
  if (!paneStage.hidden) stageView.render(app);
  if (!paneSpace.hidden) spaceView.render(app);
  if (!drawerRules.hidden) rulesView.render(app);
}

store.subscribe(renderAll);

if (window.hbShell && window.hbShell.headless) {
  window.__OMEGA_TEST = {
    store,
    stageView,
    spaceView,
    actions,
    openPalette,
    closePalette,
    loadProjectState,
    setView(opts) {
      store.set(opts);
    },
  };
}

loadProjects()
  .then(() => {
    window.__OMEGA_READY = true;
  })
  .catch((err) => {
    console.error("[omega-ui] boot failed:", err);
  });
