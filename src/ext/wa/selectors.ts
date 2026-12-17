// The ONLY place that knows WhatsApp Web's DOM. When WhatsApp changes its HTML, fix it here.
// Verified anchors: #side (sidebar), #pane-side (chat list scroller), #main (open chat).
// Last checked against the real WhatsApp Web: (pending first manual check)

export type Anchors = { side: HTMLElement; sidePane: HTMLElement; mainHost: HTMLElement };

function isRightOf(a: HTMLElement, b: HTMLElement): boolean {
  const ra = a.getBoundingClientRect(), rb = b.getBoundingClientRect();
  if (!ra.width && !rb.width) return true; // no layout (tests): trust DOM order
  return ra.left >= rb.right - 2 && ra.width > 200;
}

export function findAnchors(doc: Document): Anchors | null {
  const side = doc.getElementById("side");
  const sidePane = doc.getElementById("pane-side");
  if (!side || !sidePane || !side.contains(sidePane)) return null;
  const main = doc.getElementById("main");
  // Walk up from #side to the column whose next sibling is the right-hand (conversation) column.
  for (let col: HTMLElement | null = side; col && col !== doc.body; col = col.parentElement) {
    for (let sib = col.nextElementSibling as HTMLElement | null; sib; sib = sib.nextElementSibling as HTMLElement | null) {
      if (sib.id?.startsWith("hwa-")) continue;
      if (main ? sib.contains(main) : isRightOf(sib, col)) return { side, sidePane, mainHost: sib };
    }
  }
  return main?.parentElement ? { side, sidePane, mainHost: main.parentElement } : null;
}

export function detectTheme(doc: Document): "light" | "dark" {
  const { body, documentElement: html } = doc;
  if (body.classList.contains("dark") || html.classList.contains("dark") || html.dataset.theme === "dark") return "dark";
  const bg = doc.defaultView?.getComputedStyle(body).backgroundColor ?? "";
  const rgb = bg.match(/\d+/g)?.map(Number);
  if (rgb && rgb.length >= 3 && (rgb[3] === undefined || rgb[3] > 0)) {
    const lum = (0.299 * rgb[0] + 0.587 * rgb[1] + 0.114 * rgb[2]) / 255;
    if (lum < 0.35) return "dark";
  }
  return "light";
}

export type Box = { top: number; left: number; width: number; height: number };

/**
 * The visible area to the right of the chat list, computed from geometry rather than from a
 * DOM column (WhatsApp's column boxes can be wider/taller than what is on screen).
 */
export function mainArea(a: Anchors, win: Window): Box {
  const sideBox = a.side.getBoundingClientRect();
  if (!sideBox.width) {
    const r = a.mainHost.getBoundingClientRect();
    return { top: r.top, left: r.left, width: r.width, height: r.height };
  }
  // the column holding the chat list: climb while the parent is no wider
  let col: HTMLElement = a.side;
  while (col.parentElement && col.parentElement !== win.document.body && col.parentElement.getBoundingClientRect().width <= sideBox.width + 2) col = col.parentElement;
  const colBox = col.getBoundingClientRect();
  const layout = (col.parentElement ?? win.document.body).getBoundingClientRect();
  const right = Math.min(layout.right || win.innerWidth, win.innerWidth || layout.right);
  const top = Math.max(layout.top, 0);
  const bottom = Math.min(layout.bottom || win.innerHeight, win.innerHeight || layout.bottom);
  return { top, left: colBox.right, width: Math.max(0, right - colBox.right), height: Math.max(0, bottom - top) };
}
