/**
 * Safe Zero-Dependency DOM Markdown Renderer (`ui/md.js`).
 *
 * Constructs pure DOM nodes (never innerHTML) with:
 *   - Syntax-highlighted fenced code blocks + language badge + 1-click Copy
 *   - Inline code, bold, italic, strikethrough, safe links
 *   - Headings, blockquotes, ordered/unordered lists, horizontal rules
 */

import { detectLang, highlightLine } from "./highlight.js";

function renderInline(text) {
  const frag = document.createDocumentFragment();
  const re =
    /(`[^`\n]+`)|(\*\*[^*\n]+?\*\*)|(__[^_\n]+?__)|(\*[^*\n]+?\*)|(~~[^~\n]+?~~)|(\[([^\]]+)\]\((https?:\/\/[^\s)]+)\))/g;
  let last = 0;
  let m;
  while ((m = re.exec(text)) !== null) {
    if (m.index > last) frag.appendChild(document.createTextNode(text.slice(last, m.index)));
    if (m[1]) {
      const code = document.createElement("code");
      code.className = "om-inline-code";
      code.textContent = m[1].slice(1, -1);
      frag.appendChild(code);
    } else if (m[2] || m[3]) {
      const strong = document.createElement("strong");
      strong.textContent = (m[2] || m[3]).slice(2, -2);
      frag.appendChild(strong);
    } else if (m[4]) {
      const em = document.createElement("em");
      em.textContent = m[4].slice(1, -1);
      frag.appendChild(em);
    } else if (m[5]) {
      const del = document.createElement("del");
      del.textContent = m[5].slice(2, -2);
      frag.appendChild(del);
    } else if (m[6]) {
      const a = document.createElement("a");
      a.className = "om-md-link";
      a.href = m[8];
      a.target = "_blank";
      a.rel = "noopener noreferrer";
      a.textContent = m[7];
      frag.appendChild(a);
    }
    last = re.lastIndex;
  }
  if (last < text.length) frag.appendChild(document.createTextNode(text.slice(last)));
  return frag;
}

export function renderMarkdown(rawText, onCopy) {
  const root = document.createElement("div");
  root.className = "om-md om-selectable";
  const text = String(rawText || "");
  if (!text) return root;

  const lines = text.split(/\r?\n/);
  let i = 0;
  let paraBuf = [];

  const flushPara = () => {
    if (!paraBuf.length) return;
    const p = document.createElement("p");
    paraBuf.forEach((ln, idx) => {
      if (idx > 0) p.appendChild(document.createElement("br"));
      p.appendChild(renderInline(ln));
    });
    root.appendChild(p);
    paraBuf = [];
  };

  while (i < lines.length) {
    const line = lines[i];

    // Fenced code block
    const fence = /^```([\w+-]*)\s*$/.exec(line);
    if (fence) {
      flushPara();
      const langHint = fence[1] || "";
      const lang = detectLang("", langHint);
      const codeLines = [];
      i++;
      while (i < lines.length && !/^```\s*$/.test(lines[i])) {
        codeLines.push(lines[i]);
        i++;
      }
      i++; // skip closing fence

      const block = document.createElement("div");
      block.className = "om-md-codeblock";

      const head = document.createElement("div");
      head.className = "om-md-codehead";
      const langTag = document.createElement("span");
      langTag.className = "om-md-codelang";
      langTag.textContent = langHint || "code";
      const copyBtn = document.createElement("button");
      copyBtn.className = "om-md-copy";
      copyBtn.type = "button";
      copyBtn.textContent = "复制";
      const rawCode = codeLines.join("\n");
      copyBtn.addEventListener("click", async () => {
        try {
          await navigator.clipboard.writeText(rawCode);
          copyBtn.textContent = "已复制";
          if (onCopy) onCopy("已复制代码块");
          setTimeout(() => { copyBtn.textContent = "复制"; }, 1400);
        } catch {}
      });
      head.appendChild(langTag);
      head.appendChild(copyBtn);

      const pre = document.createElement("pre");
      const codeEl = document.createElement("code");
      codeLines.forEach((cl, idx) => {
        if (idx > 0) codeEl.appendChild(document.createTextNode("\n"));
        codeEl.appendChild(highlightLine(cl, lang));
      });
      pre.appendChild(codeEl);
      block.appendChild(head);
      block.appendChild(pre);
      root.appendChild(block);
      continue;
    }

    // Blank line
    if (!line.trim()) {
      flushPara();
      i++;
      continue;
    }

    // Heading
    const hMatch = /^(#{1,3})\s+(.+)$/.exec(line);
    if (hMatch) {
      flushPara();
      const h = document.createElement(`h${Math.min(4, hMatch[1].length + 2)}`);
      h.className = "om-md-h";
      h.appendChild(renderInline(hMatch[2]));
      root.appendChild(h);
      i++;
      continue;
    }

    // Horizontal rule
    if (/^[-*_]{3,}\s*$/.test(line)) {
      flushPara();
      const hr = document.createElement("hr");
      hr.className = "om-md-hr";
      root.appendChild(hr);
      i++;
      continue;
    }

    // Blockquote
    if (line.startsWith("> ")) {
      flushPara();
      const bq = document.createElement("blockquote");
      bq.className = "om-md-quote";
      const qLines = [];
      while (i < lines.length && lines[i].startsWith("> ")) {
        qLines.push(lines[i].slice(2));
        i++;
      }
      qLines.forEach((ql, idx) => {
        if (idx > 0) bq.appendChild(document.createElement("br"));
        bq.appendChild(renderInline(ql));
      });
      root.appendChild(bq);
      continue;
    }

    // Unordered / Ordered list
    const ulMatch = /^\s*[-*•]\s+(.+)$/.exec(line);
    const olMatch = /^\s*\d+\.\s+(.+)$/.exec(line);
    if (ulMatch || olMatch) {
      flushPara();
      const isOl = Boolean(olMatch);
      const listEl = document.createElement(isOl ? "ol" : "ul");
      listEl.className = "om-md-list";
      while (i < lines.length) {
        const m = isOl ? /^\s*\d+\.\s+(.+)$/.exec(lines[i]) : /^\s*[-*•]\s+(.+)$/.exec(lines[i]);
        if (!m) break;
        const li = document.createElement("li");
        li.appendChild(renderInline(m[1]));
        listEl.appendChild(li);
        i++;
      }
      root.appendChild(listEl);
      continue;
    }

    paraBuf.push(line);
    i++;
  }
  flushPara();
  return root;
}
