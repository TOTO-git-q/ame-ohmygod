/**
 * Minimal Zero-Dependency Reactive State Store (`ui/rx.js`).
 */

export function createStore(initial) {
  let state = { ...initial };
  const listeners = new Set();

  return {
    get() {
      return state;
    },
    set(patch) {
      state = typeof patch === "function" ? patch(state) : { ...state, ...patch };
      for (const fn of listeners) fn(state);
    },
    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
  };
}

export function el(tag, attrs = {}, children = []) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === null || v === undefined || v === false) continue;
    if (k === "class") node.className = String(v);
    else if (k === "text") node.textContent = String(v);
    else if (k === "style" && typeof v === "object") Object.assign(node.style, v);
    else if (k.startsWith("on") && typeof v === "function") node.addEventListener(k.slice(2).toLowerCase(), v);
    else if (v === true) node.setAttribute(k, "");
    else node.setAttribute(k, String(v));
  }
  const list = Array.isArray(children) ? children : [children];
  for (const c of list) {
    if (c === null || c === undefined || c === false) continue;
    node.appendChild(typeof c === "string" || typeof c === "number" ? document.createTextNode(String(c)) : c);
  }
  return node;
}

export function matchLensClient(lenses, filePath) {
  const lower = String(filePath || "").replace(/\\/g, "/").toLowerCase();
  for (const l of lenses || []) {
    const exts = (l.match && l.match.ext) || [];
    for (const ext of exts) {
      if (lower.endsWith(ext.toLowerCase())) return l;
    }
  }
  return (lenses || []).find((l) => l.id === "fallback") || (lenses || [])[0] || null;
}

export function pickDefaultArtifact(files, lenses) {
  if (!files || files.length === 0) return null;
  // Prefer high-priority visual/document files over raw config files
  let best = null;
  let bestScore = -1;
  for (const f of files) {
    const lower = f.toLowerCase();
    if (lower.includes("node_modules/") || lower.startsWith(".")) continue;
    const lens = matchLensClient(lenses, f);
    let score = lens ? lens.priority : 0;
    if (lower === "index.html" || lower.endsWith("/index.html")) score += 30;
    if (score > bestScore) {
      bestScore = score;
      best = f;
    }
  }
  return best || files[0];
}
