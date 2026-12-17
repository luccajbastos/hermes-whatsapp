export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] ?? "?") + (parts.length > 1 ? parts[parts.length - 1][0] : "")).toUpperCase();
}

export function makeAvatar(name: string, url?: string, className = "hwa-avatar", color?: string): HTMLElement {
  const el = document.createElement("div");
  el.className = className;
  if (color) el.style.background = color;
  if (url) {
    const img = document.createElement("img");
    img.src = url;
    img.alt = "";
    img.onerror = () => { img.remove(); el.textContent = initials(name); };
    el.append(img);
  } else {
    el.textContent = initials(name);
  }
  return el;
}
