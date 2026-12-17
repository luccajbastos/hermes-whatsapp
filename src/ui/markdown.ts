// Safe, minimal WhatsApp-flavoured markdown. Builds DOM nodes with textContent only:
// agent text never reaches innerHTML (this UI lives inside the WhatsApp page).

const INLINE = /(\*\*[^*\n]+\*\*|\*[^*\n]+\*|_[^_\n]+_|~[^~\n]+~|`[^`\n]+`|https?:\/\/[^\s<>"']+)/g;

function inline(text: string, parent: Node) {
  let last = 0;
  for (const m of text.matchAll(INLINE)) {
    const tok = m[0];
    const at = m.index ?? 0;
    // `_` / `*` must start at a word boundary, like WhatsApp (avoid snake_case_words)
    const prev = text[at - 1];
    if (/[*_~]/.test(tok[0]) && prev && /\w/.test(prev)) continue;
    if (at > last) parent.appendChild(document.createTextNode(text.slice(last, at)));
    let el: HTMLElement;
    if (tok.startsWith("http")) {
      const url = tok.replace(/[.,;:!?)]+$/, "");
      el = document.createElement("a");
      el.setAttribute("href", url);
      el.setAttribute("target", "_blank");
      el.setAttribute("rel", "noopener noreferrer");
      el.textContent = url;
      parent.appendChild(el);
      last = at + url.length;
      continue;
    }
    if (tok.startsWith("**")) { el = document.createElement("strong"); el.textContent = tok.slice(2, -2); }
    else if (tok[0] === "*") { el = document.createElement("strong"); el.textContent = tok.slice(1, -1); }
    else if (tok[0] === "_") { el = document.createElement("em"); el.textContent = tok.slice(1, -1); }
    else if (tok[0] === "~") { el = document.createElement("s"); el.textContent = tok.slice(1, -1); }
    else { el = document.createElement("code"); el.textContent = tok.slice(1, -1); }
    parent.appendChild(el);
    last = at + tok.length;
  }
  if (last < text.length) parent.appendChild(document.createTextNode(text.slice(last)));
}

function paragraph(lines: string[], frag: DocumentFragment) {
  lines.forEach((line, i) => {
    if (i) frag.appendChild(document.createElement("br"));
    inline(line, frag);
  });
}

export function renderMarkdown(text: string): DocumentFragment {
  const frag = document.createDocumentFragment();
  const lines = text.replace(/\r\n/g, "\n").split("\n");
  let buf: string[] = [];
  let blanks = 0; // blank lines since the last text: each one shows as an empty line, like WhatsApp
  const isBlock = (n: Node | null) => !!n && (n.nodeName === "UL" || n.nodeName === "OL" || n.nodeName === "PRE");
  const flush = () => {
    if (!buf.length) return;
    if (frag.lastChild && !isBlock(frag.lastChild)) for (let k = 0; k <= blanks; k++) frag.appendChild(document.createElement("br"));
    paragraph(buf, frag);
    buf = [];
    blanks = 0;
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (line.trim().startsWith("```")) {
      flush();
      blanks = 0;
      const code: string[] = [];
      for (i++; i < lines.length && !lines[i].trim().startsWith("```"); i++) code.push(lines[i]);
      const pre = document.createElement("pre");
      pre.textContent = code.join("\n");
      frag.appendChild(pre);
      continue;
    }
    const ul = /^\s*[-•]\s+(.*)$/.exec(line);
    const ol = /^\s*\d+[.)]\s+(.*)$/.exec(line);
    if (ul || ol) {
      flush();
      blanks = 0;
      const tag = ul ? "UL" : "OL";
      let list = frag.lastChild as HTMLElement | null;
      if (!list || list.nodeName !== tag) { list = document.createElement(tag.toLowerCase()); frag.appendChild(list); }
      const li = document.createElement("li");
      inline((ul ?? ol)![1], li);
      list.appendChild(li);
      continue;
    }
    if (line.trim() === "") {
      flush();
      if (frag.lastChild) blanks++;
      continue;
    }
    buf.push(line);
  }
  flush();
  while (frag.lastChild?.nodeName === "BR") frag.removeChild(frag.lastChild);
  return frag;
}
