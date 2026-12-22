/**
 * Zero-Dependency Precision Syntax Tokenizer (`ui/highlight.js`).
 *
 * Produces safe DOM fragments (zero innerHTML XSS) for JS/TS, HTML/XML, CSS,
 * JSON, Python, C#, Rust, SQL, and Shell. Fast enough for 5,000+ line files.
 */

const KEYWORDS = new Set([
  "async", "await", "break", "case", "catch", "class", "const", "continue",
  "debugger", "default", "delete", "do", "else", "enum", "export", "extends",
  "finally", "for", "from", "function", "if", "implements", "import", "in",
  "instanceof", "interface", "let", "new", "of", "package", "private",
  "protected", "public", "readonly", "return", "static", "super", "switch",
  "this", "throw", "try", "type", "typeof", "var", "void", "while", "with",
  "yield", "as", "is", "keyof", "infer", "namespace", "declare", "abstract",
  "def", "elif", "except", "global", "lambda", "nonlocal", "not", "or", "and",
  "pass", "raise", "assert", "del", "None", "True", "False", "self",
  "fn", "pub", "mut", "impl", "struct", "trait", "match", "use", "mod", "crate",
  "SELECT", "FROM", "WHERE", "INSERT", "INTO", "VALUES", "UPDATE", "SET",
  "DELETE", "CREATE", "TABLE", "INDEX", "JOIN", "LEFT", "INNER", "ON", "ORDER",
  "BY", "GROUP", "LIMIT", "AS", "AND", "OR", "NOT", "NULL", "PRIMARY", "KEY",
]);

const LITERALS = new Set(["true", "false", "null", "undefined", "NaN", "Infinity"]);

const TOKEN_RE =
  /(\/\/.*$|\/\*[\s\S]*?\*\/|#.*$)|("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`)|(\b0[xXbBoO][0-9a-fA-F_]+\b|\b\d+(?:\.\d+)?(?:[eE][+-]?\d+)?\b)|(<\/?[a-zA-Z][\w:-]*|\/>|>)|(@[\w-]+|\$[a-zA-Z_]\w*)|(\b[A-Z][a-zA-Z0-9_]*\b)|(\b[a-zA-Z_$][\w$]*\b)(?=\s*\()|(\b[a-zA-Z_$][\w$]*\b)|(--[\w-]+)|([{}()[\];,.:?+-/*=<>!&|^~%]+)/gm;

export function detectLang(filePath = "", hint = "") {
  const h = String(hint || "").trim().toLowerCase();
  if (h) return h;
  const ext = String(filePath || "").split(".").pop()?.toLowerCase() || "";
  if (["ts", "tsx", "js", "jsx", "mjs", "cjs"].includes(ext)) return "js";
  if (["html", "htm", "xml", "svg"].includes(ext)) return "html";
  if (["css", "scss", "less"].includes(ext)) return "css";
  if (ext === "json" || ext === "jsonl") return "json";
  if (ext === "py") return "py";
  if (ext === "sql") return "sql";
  if (["sh", "bash", "ps1", "zsh"].includes(ext)) return "sh";
  return "plain";
}

function appendSpan(frag, cls, text) {
  if (!text) return;
  if (!cls) {
    frag.appendChild(document.createTextNode(text));
    return;
  }
  const s = document.createElement("span");
  s.className = cls;
  s.textContent = text;
  frag.appendChild(s);
}

/**
 * Tokenizes a single line of source code into a DocumentFragment.
 */
export function highlightLine(line, lang = "js") {
  const frag = document.createDocumentFragment();
  if (!line) {
    frag.appendChild(document.createTextNode(" "));
    return frag;
  }
  if (lang === "plain" || line.length > 1600) {
    frag.appendChild(document.createTextNode(line));
    return frag;
  }

  // Fast-path CSS property / hex colors
  if (lang === "css") {
    const cssRe = /(\/\*.*?\*\/)|(#[0-9a-fA-F]{3,8}\b)|("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*')|(--[\w-]+)|(@[\w-]+)|(\b\d+(?:\.\d+)?(?:px|rem|em|vh|vw|%|ms|s|deg|fr)?\b)|([a-zA-Z-]+)(?=\s*:)|([:.#{}();,>~+*])/g;
    let last = 0;
    let m;
    while ((m = cssRe.exec(line)) !== null) {
      if (m.index > last) appendSpan(frag, "", line.slice(last, m.index));
      const full = m[0];
      let cls = "";
      if (m[1]) cls = "tok-cmt";
      else if (m[2]) cls = "tok-num";
      else if (m[3]) cls = "tok-str";
      else if (m[4]) cls = "tok-var";
      else if (m[5]) cls = "tok-kw";
      else if (m[6]) cls = "tok-num";
      else if (m[7]) cls = "tok-prop";
      else if (m[8]) cls = "tok-punc";
      appendSpan(frag, cls, full);
      last = cssRe.lastIndex;
    }
    if (last < line.length) appendSpan(frag, "", line.slice(last));
    return frag;
  }

  if (lang === "json") {
    const jsonRe = /("(?:\\.|[^"\\])*")(\s*:)?|(\b(?:true|false|null)\b)|(-?\b\d+(?:\.\d+)?(?:[eE][+-]?\d+)?\b)|([{}[\]:,])/g;
    let last = 0;
    let m;
    while ((m = jsonRe.exec(line)) !== null) {
      if (m.index > last) appendSpan(frag, "", line.slice(last, m.index));
      if (m[1] && m[2]) {
        appendSpan(frag, "tok-prop", m[1]);
        appendSpan(frag, "tok-punc", m[2]);
      } else if (m[1]) {
        appendSpan(frag, "tok-str", m[1]);
      } else if (m[3]) {
        appendSpan(frag, "tok-lit", m[3]);
      } else if (m[4]) {
        appendSpan(frag, "tok-num", m[4]);
      } else if (m[5]) {
        appendSpan(frag, "tok-punc", m[5]);
      }
      last = jsonRe.lastIndex;
    }
    if (last < line.length) appendSpan(frag, "", line.slice(last));
    return frag;
  }

  TOKEN_RE.lastIndex = 0;
  let last = 0;
  let m;
  while ((m = TOKEN_RE.exec(line)) !== null) {
    if (m.index > last) appendSpan(frag, "", line.slice(last, m.index));
    const full = m[0];
    let cls = "";
    if (m[1]) {
      // Only treat '#' as comment in py/sh
      if (full.startsWith("#") && lang !== "py" && lang !== "sh") {
        cls = "tok-punc";
      } else {
        cls = "tok-cmt";
      }
    } else if (m[2]) {
      cls = "tok-str";
    } else if (m[3]) {
      cls = "tok-num";
    } else if (m[4]) {
      cls = lang === "html" ? "tok-tag" : "tok-punc";
    } else if (m[5]) {
      cls = "tok-var";
    } else if (m[6]) {
      cls = KEYWORDS.has(full) ? "tok-kw" : "tok-type";
    } else if (m[7]) {
      cls = KEYWORDS.has(full) ? "tok-kw" : "tok-fn";
    } else if (m[8]) {
      if (KEYWORDS.has(full)) cls = "tok-kw";
      else if (LITERALS.has(full)) cls = "tok-lit";
    } else if (m[9]) {
      cls = "tok-var";
    } else if (m[10]) {
      cls = "tok-punc";
    }
    appendSpan(frag, cls, full);
    last = TOKEN_RE.lastIndex;
  }
  if (last < line.length) appendSpan(frag, "", line.slice(last));
  return frag;
}
