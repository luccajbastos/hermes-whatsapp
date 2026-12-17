/**
 * Show/hide our elements that live in WhatsApp's light DOM. The `hidden` attribute alone loses
 * to any page CSS that sets `display` (author styles beat the browser's [hidden] rule), so the
 * hidden state is also forced with an inline !important declaration.
 */
export function setShown(el: HTMLElement, shown: boolean) {
  el.hidden = !shown;
  if (shown) el.style.removeProperty("display");
  else el.style.setProperty("display", "none", "important");
}
