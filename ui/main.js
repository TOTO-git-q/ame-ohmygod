/**
 * AME-Ω One-Way Glass Workbench Controller (`ui/main.js`).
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
  speciesStats: [],
  activeFile: null,
  previewWorldId: null,
  pendingAnchors: [],
  liveStreams: {},
  // Morphological surfaces
  showChat: true,
  showStage: false,
  showSpace: false,
  showRules: false,
  showProjects: false,
  deleteTarget: null,
});

const $ = (id) => document.getElementById(id);

const paneJine = $("pane-jine");
const paneStage = $("pane-stage");
const paneSpace = $("pane-space");
const mainGrid = $("main-grid");
const drawerRules = $("drawer-rules");
const popProjects = $("pop-projects");
const modalDelete = $("modal-delete");

const btnProjects = $("btn-projects");
const projTitle = $("proj-title");
const statusPill = $("status-pill");
const btnChat = $("btn-chat");
const btnStage = $("btn-stage");
const btnSpace = $("btn-space");
const btnRules = $("btn-rules");
const rulesCount = $("rules-count");
const btnStop = $("btn-stop");
const btnCarry = $("btn-carry");

let refreshTimer = null;
function scheduleRefresh(pid) {
  clearTimeout(refreshTimer);
  refreshTimer = setTimeout(() => {
    if (store.get().projectId === pid) loadProjectState(pid);
  }, 40);
}

const socket = new DeltaSocket((msg) => {
  const cur = store.get();
  if (msg.type === "delta" && msg.projectId === cur.projectId) {
    scheduleRefresh(msg.projectId);
  } else if (msg.type === "stream" && msg.projectId === cur.projectId) {
    const ev = msg.ev || {};
    if ((ev.ev === "delta" || ev.ev === "text") && ev.text) {
      store.set((s) => {
        const prev = s.liveStreams[msg.impulseId] || { speciesId: msg.speciesId, text: "", tool: "" };
        return {
          ...s,
          liveStreams: {
            ...s.liveStreams,
            [msg.impulseId]: { ...prev, speciesId: msg.speciesId, text: prev.text + ev.text },
          },
        };
      });
    } else if (ev.ev === "tool" && ev.name) {
      store.set((s) => {
        const prev = s.liveStreams[msg.impulseId] || { speciesId: msg.speciesId, text: "", tool: "" };
        return {
          ...s,
          liveStreams: {
            ...s.liveStreams,
            [msg.impulseId]: { ...prev, speciesId: msg.speciesId, tool: ev.target ? `${ev.name} ${ev.target}` : ev.name },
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
  async say(payload) {
    const pid = store.get().projectId;
    if (!pid) return;
    store.set({ pendingAnchors: [] });
    await api("POST", `/api/projects/${encodeURIComponent(pid)}/say`, payload);
    await loadProjectState(pid);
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
      await loadProjectState(pid);
    } catch {
      // If clean 3-way merge conflicts on same lines, let the silicon beast resolve it autonomously
      await api("POST", `/api/projects/${encodeURIComponent(pid)}/say`, {
        text: `将方案 ${worldA.slice(0, 6)} 与 ${worldB.slice(0, 6)} 的最强部分融合为一个无冲突现实`,
      });
      await loadProjectState(pid);
    }
  },
  async branchWorld(worldId) {
    const pid = store.get().projectId;
    if (!pid) return;
    await api("POST", `/api/projects/${encodeURIComponent(pid)}/branch`, { worldId });
    store.set({ previewWorldId: null });
    await loadProjectState(pid);
  },
  selectFile(f) {
    store.set({ activeFile: f });
  },
  jumpToFile(f) {
    store.set({ activeFile: f, showStage: true, showSpace: false });
  },
  previewWorld(wid) {
    store.set({ previewWorldId: wid });
  },
  previewWorldAndStage(wid) {
    store.set({ previewWorldId: wid, showStage: true, showSpace: false });
  },
  addAnchor(anchor) {
    store.set((s) => ({ ...s, pendingAnchors: [...s.pendingAnchors, anchor], showChat: true }));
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

/* ----------------------------------------------------------- Top Bar Controls */

btnProjects.addEventListener("click", () => {
  store.set((s) => ({ ...s, showProjects: !s.showProjects, showRules: false }));
});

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
  store.set((s) => ({ ...s, showRules: !s.showRules, showProjects: false }));
});

btnStop.addEventListener("click", async () => {
  const pid = store.get().projectId;
  if (!pid) return;
  await api("POST", `/api/projects/${encodeURIComponent(pid)}/stop`, {});
  await loadProjectState(pid);
});

btnCarry.addEventListener("click", async () => {
  const pid = store.get().projectId;
  if (!pid) return;
  await api("POST", `/api/projects/${encodeURIComponent(pid)}/carry-on`, {});
  await loadProjectState(pid);
});

/* ----------------------------------------------------------- Project Popover */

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

/* ----------------------------------------------------------- Delete Modal */

$("del-input").addEventListener("input", () => {
  const t = store.get().deleteTarget;
  $("del-confirm").disabled = !t || $("del-input").value.trim() !== t.title;
});
$("del-cancel").addEventListener("click", () => {
  store.set({ deleteTarget: null });
});
$("del-confirm").addEventListener("click", async () => {
  const t = store.get().deleteTarget;
  if (!t) return;
  await api("DELETE", `/api/projects/${encodeURIComponent(t.id)}?confirm=${encodeURIComponent(t.title)}`);
  store.set({ deleteTarget: null, projectId: null });
  await loadProjects();
});

/* ----------------------------------------------------------- Master Render */

function renderAll(app) {
  const ks = app.kernel;
  const hasArtifacts = (app.files || []).length > 0;

  projTitle.textContent = ks ? ks.title : "Ame OhMyGod";
  btnProjects.setAttribute("aria-expanded", app.showProjects ? "true" : "false");
  popProjects.hidden = !app.showProjects;
  drawerRules.hidden = !app.showRules;

  btnStage.hidden = !hasArtifacts;
  btnChat.setAttribute("aria-pressed", app.showChat ? "true" : "false");
  btnStage.setAttribute("aria-pressed", app.showStage ? "true" : "false");
  btnSpace.setAttribute("aria-pressed", app.showSpace ? "true" : "false");
  btnRules.setAttribute("aria-pressed", app.showRules ? "true" : "false");

  // Distilled crystal count badge
  const liveAxioms = ks
    ? (ks.cellOrder || []).map((id) => ks.cells[id]).filter((c) => c && c.kind === "axiom" && (c.status === "live" || c.status === "perturbed")).length
    : 0;
  rulesCount.hidden = liveAxioms === 0;
  rulesCount.textContent = String(liveAxioms);

  // Heartbeat indicator (pure visual pulse, no engineer chatter)
  const runningImp = ks ? Object.values(ks.impulses || {}).filter((i) => i.status === "running").length : 0;
  const openHoles = ks ? Object.values(ks.holes || {}).filter((h) => h.state === "open").length : 0;
  btnStop.hidden = runningImp === 0;
  btnCarry.hidden = !(ks && ks.heldByHuman && openHoles > 0);

  if (runningImp > 0) {
    statusPill.hidden = false;
    statusPill.className = "om-heartbeat live";
    statusPill.title = `${runningImp}`;
  } else if (ks && ks.heldByHuman) {
    statusPill.hidden = false;
    statusPill.className = "om-heartbeat held";
    statusPill.title = "已停";
  } else {
    statusPill.hidden = true;
  }

  // Morphological layout calculation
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
              class: "ngo-btn",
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
              class: "ngo-btn danger",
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
