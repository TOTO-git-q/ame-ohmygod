/**
 * NGO 2-Tab Sticky Window: 规矩 | 决定 (`ui/rules.js`).
 *
 * Adheres strictly to PRODUCT_RULES.md rule 10 & 12:
 *  - Toggled open/closed ONLY by top bar `规矩` button (no X button inside).
 *  - Shows active axioms (`规矩`, with `需复核` badge when perturbed) and
 *    recorded decisions/facts (`决定`) with hover-revealed actions.
 */

import { el } from "./rx.js";

export function mountRules(drawerBody, tabsWrap, store, actions) {
  let activeTab = "axioms"; // "axioms" | "decisions"

  tabsWrap.addEventListener("click", (ev) => {
    const btn = ev.target.closest("button[data-tab]");
    if (!btn) return;
    activeTab = btn.dataset.tab;
    for (const t of tabsWrap.querySelectorAll("button[data-tab]")) {
      t.classList.toggle("active", t.dataset.tab === activeTab);
    }
    render(store.get());
  });

  function render(app) {
    const ks = app.kernel;
    drawerBody.innerHTML = "";
    if (!ks) return;

    const cells = (ks.cellOrder || [])
      .map((id) => ks.cells[id])
      .filter((c) => c && (c.status === "live" || c.status === "perturbed"));

    const axioms = cells.filter((c) => c.kind === "axiom");
    const decisions = cells.filter((c) => c.kind !== "axiom");
    const speciesLabel = new Map((app.species || []).map((s) => [s.id, s.label || s.id]));

    if (activeTab === "axioms") {
      const inp = el("input", { class: "ngo-input", type: "text", placeholder: "记一条规矩…" });
      const add = () => {
        const s = inp.value.trim();
        if (!s) return;
        inp.value = "";
        actions.pinRule({ statement: s });
      };
      inp.addEventListener("keydown", (ev) => { if (ev.key === "Enter") add(); });
      drawerBody.appendChild(
        el("div", { class: "om-pin-form" }, [
          inp,
          el("button", { class: "ngo-btn primary", type: "button", text: "钉上", onClick: add }),
        ])
      );

      for (const c of axioms) {
        drawerBody.appendChild(
          el("div", { class: `om-rule-item${c.status === "perturbed" ? " perturbed" : ""}` }, [
            el("div", { class: "om-rule-head" }, [
              el("span", { text: c.status === "perturbed" ? "需复核" : "生效" }),
              c.anchor && c.anchor.path
                ? el("button", {
                    class: "ngo-btn text",
                    type: "button",
                    text: c.anchor.path,
                    onClick: () => actions.jumpToFile(c.anchor.path),
                  })
                : null,
            ]),
            el("div", { class: "om-rule-text", text: c.statement }),
            el("div", { class: "om-rule-acts" }, [
              el("button", {
                class: "ngo-btn danger",
                type: "button",
                text: "撤掉",
                onClick: () => actions.retireCell(c.id),
              }),
            ]),
          ])
        );
      }
    } else {
      const statusMap = { raw: "外层待消化", absorbed: "已提纯吸收", challenged: "已用实测反证", shed: "已滤除噪声" };
      const sparks = (ks.membraneOrder || []).map((id) => ks.membrane && ks.membrane[id]).filter(Boolean);
      for (const sp of sparks) {
        drawerBody.appendChild(
          el("div", { class: `om-rule-item${sp.status === "challenged" ? " perturbed" : ""}` }, [
            el("div", { class: "om-rule-head" }, [
              el("span", { text: `外部想法 · ${statusMap[sp.status] || sp.status}` }),
            ]),
            el("div", { class: "om-rule-text", text: sp.text }),
            sp.note ? el("div", { style: { fontSize: "11px", color: "var(--ngo-muted)" }, text: sp.note }) : null,
          ])
        );
      }

      for (const c of decisions) {
        const kindTxt = c.kind === "perceptual" ? "画面测得" : c.kind === "falsification" ? "查出问题" : "决定";
        drawerBody.appendChild(
          el("div", { class: "om-rule-item" }, [
            el("div", { class: "om-rule-head" }, [
              el("span", { text: `${kindTxt} · ${speciesLabel.get(c.author) || c.author}` }),
              c.anchor && c.anchor.path
                ? el("button", {
                    class: "ngo-btn text",
                    type: "button",
                    text: c.anchor.path,
                    onClick: () => actions.jumpToFile(c.anchor.path),
                  })
                : null,
            ]),
            el("div", { class: "om-rule-text", text: c.statement }),
            el("div", { class: "om-rule-acts" }, [
              el("button", {
                class: "ngo-btn",
                type: "button",
                text: "设为规矩",
                onClick: () => actions.pinRule({ statement: c.statement, anchor: c.anchor }),
              }),
              el("button", {
                class: "ngo-btn danger",
                type: "button",
                text: "推翻",
                onClick: () => actions.retireCell(c.id),
              }),
            ]),
          ])
        );
      }
    }
  }

  return { render };
}
