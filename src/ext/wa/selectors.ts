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
