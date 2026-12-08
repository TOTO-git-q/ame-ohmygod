/**
 * JINE Conversation Surface (`ui/jine.js`).
 *
 * Clean NGO JINE bubbles (human green right, model ice-blue left), live leaf
 * streaming, inline `[ask]` option buttons, Stage anchor chips, and a clean
 * data-driven species / parallel-race selector. Zero tutorial prose.
 */

import { el } from "./rx.js";

export function mountJine(container, store, actions) {
  let draft = "";
  let selectedSpecies = "";
  let raceMode = false;

  const feed = el("div", { class: "om-jine-feed" });
  const anchorChips = el("div", { class: "om-anchor-chips" });

  const textarea = el("textarea", {
    class: "ngo-textarea",
    rows: "2",
    placeholder: "说点什么…",
  });
  textarea.addEventListener("input", () => { draft = textarea.value; });
  textarea.addEventListener("keydown", (ev) => {
    if (ev.key === "Enter" && !ev.shiftKey && !ev.isComposing) {
      ev.preventDefault();
      submit();
    }
  });

  const speciesSelect = el("select", { class: "ngo-select", "aria-label": "模型" });
  speciesSelect.addEventListener("change", () => { selectedSpecies = speciesSelect.value; });

  const raceBtn = el("button", {
    class: "ngo-btn",
    type: "button",
    "aria-pressed": "false",
    text: "多方案",
    onClick: () => {
      raceMode = !raceMode;
      raceBtn.setAttribute("aria-pressed", raceMode ? "true" : "false");
    },
  });

  const sendBtn = el("button", {
    class: "ngo-btn primary",
    type: "button",
    text: "发送",
    onClick: () => submit(),
  });

  function submit() {
    const text = textarea.value.trim();
    if (!text) return;
    const st = store.get();
    textarea.value = "";
    draft = "";
    actions.say({
      text,
      anchors: st.pendingAnchors || [],
      superposeCount: raceMode ? 2 : 1,
      speciesId: !raceMode && selectedSpecies ? selectedSpecies : undefined,
    });
  }

  const composer = el("div", { class: "om-jine-composer" }, [
    anchorChips,
    el("div", { class: "om-compose-row" }, [textarea, sendBtn]),
    el("div", { class: "om-compose-bar" }, [
      el("div", { class: "om-compose-tools" }, [speciesSelect, raceBtn]),
    ]),
  ]);

  container.innerHTML = "";
  container.appendChild(feed);
  container.appendChild(composer);

  let lastSpeciesKey = "";

  function render(app) {
    // Sync data-driven species dropdown
    const spList = app.species || [];
    const spKey = spList.map((s) => `${s.id}:${s.label}`).join("|");
    if (spKey !== lastSpeciesKey) {
      lastSpeciesKey = spKey;
      speciesSelect.innerHTML = "";
      speciesSelect.appendChild(el("option", { value: "", text: "自动" }));
      for (const sp of spList) {
        speciesSelect.appendChild(el("option", { value: sp.id, text: sp.label || sp.id }));
      }
      speciesSelect.value = selectedSpecies;
    }

    // Pending spatial anchors from Stage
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

    const speciesLabel = new Map((app.species || []).map((s) => [s.id, s.label || s.id]));

    for (const u of ks.utterances || []) {
      const isYou = u.from === "you";
      const who = isYou ? "你" : (speciesLabel.get(u.from) || u.from);
      const bubbleKids = [el("div", { class: "om-bubble-text", text: u.text })];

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

    // Active live streaming impulses
    const streams = app.liveStreams || {};
    for (const [impId, s] of Object.entries(streams)) {
      if (!s || !s.text) continue;
      const who = speciesLabel.get(s.speciesId) || s.speciesId;
      feed.appendChild(
        el("div", { class: "om-msg ai stream", "data-imp": impId }, [
          el("div", { class: "om-msg-meta", text: `${who} · 进行中` }),
          el("div", { class: "om-bubble" }, [el("div", { class: "om-bubble-text", text: s.text })]),
        ])
      );
    }

    feed.scrollTop = feed.scrollHeight;
  }

  return { render };
}
