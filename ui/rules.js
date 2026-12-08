/**
 * Compact 2-Tab NGO Sticky Window: 晶体 | 免疫膜 (`ui/rules.js`).
 *
 * Adheres strictly to PRODUCT_RULES.md #10 & #12:
 *  - Toggled open/closed ONLY by top bar `印记` button (zero internal X button).
 *  - Clean, scannable distilled crystal truths (`晶体`) and immune membrane
 *    quarantine status (`免疫膜`) — zero bloated admin prose.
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

    if (activeTab === "axioms") {
      const inp = el("input", { class: "ngo-input", type: "text", placeholder: "留一条印记…" });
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

      for (const c of [...axioms, ...decisions]) {
        const tag = c.kind === "axiom"
          ? (c.status === "perturbed" ? "需复核" : "已定")
          : c.kind === "perceptual"
            ? "实测"
            : c.kind === "falsification"
              ? "反证"
              : "决定";
        drawerBody.appendChild(
          el("div", { class: `om-rule-item${c.status === "perturbed" ? " perturbed" : ""}` }, [
            el("div", { class: "om-rule-head" }, [
              el("span", { class: "om-rule-tag", text: tag }),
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
      const statusMap = { raw: "隔离", absorbed: "提纯", challenged: "反证", shed: "滤除" };
      const sparks = (ks.membraneOrder || []).map((id) => ks.membrane && ks.membrane[id]).filter(Boolean);
      for (const sp of sparks) {
        drawerBody.appendChild(
          el("div", { class: `om-rule-item om-mem-${sp.status}` }, [
            el("div", { class: "om-rule-head" }, [
              el("span", { class: `om-mem-badge ${sp.status}`, text: statusMap[sp.status] || sp.status }),
            ]),
            el("div", { class: "om-rule-text", text: sp.text }),
            sp.note ? el("div", { class: "om-mem-note", text: sp.note }) : null,
          ])
        );
      }
    }
  }

  return { render };
}
