// WhatsApp Web listens to keys at window/document level and swallows Backspace/Enter when focus
// is not in one of ITS inputs (our textarea lives in a shadow root, so focus looks "outside").
// Installed at document_start, these capture listeners run before WhatsApp's: events coming from
// our panel are handed to our view and stopped there. Default actions are NOT prevented, so the
// browser still types, deletes and inserts newlines.

const PANEL_CLASS = "hwa-panel"; // one panel per agent
const EVENTS = ["keydown", "keyup", "keypress", "paste", "copy", "cut", "drop", "dragover", "dragenter"];

export function installKeyShield(win: Window, route: (e: Event) => void) {
  const fromPanel = (e: Event) => e.composedPath().some((n) => (n as Element).classList?.contains(PANEL_CLASS));
  const onEvent = (e: Event) => {
    if (!fromPanel(e)) return;
    e.stopImmediatePropagation();
    if (e.type === "drop" || e.type === "dragover") e.preventDefault();
    try { route(e); } catch (err) { console.warn("[hermes-wa] falha ao tratar tecla", err); }
  };
  for (const t of EVENTS) win.addEventListener(t, onEvent, true);
  return { uninstall: () => { for (const t of EVENTS) win.removeEventListener(t, onEvent, true); } };
}
