import type { AgentAbout, AgentJob } from "../../core/types";
import { makeAvatar } from "../../ui/avatar";
import { scheduleLabel } from "./schedule";
import { WA } from "./waClasses";

export type AboutInfo = { name: string; avatarUrl?: string; color?: string; description?: string };
export type AboutPanel = { open(): void; close(): boolean; isOpen(): boolean; destroy(): void };

// The "Dados do contato" look: WhatsApp's column background (WA.main) and its colour variables;
// there is no real contact-info drawer open to copy classes from.
const CSS = `
.hwa-panel.hwa-about-open > .hwa-app { width: calc(100% - var(--hwa-about-w)); }
.hwa-panel { --hwa-about-w: min(420px, 40%); }
.hwa-panel .hwa-about { position: absolute; top: 0; right: 0; bottom: 0; width: var(--hwa-about-w); display: flex; flex-direction: column; box-sizing: border-box; border-left: 1px solid var(--WDS-systems-bubble-outline, rgba(134, 150, 160, .25)); z-index: 2; }
.hwa-panel .hwa-about[hidden] { display: none !important; }
.hwa-panel .hwa-about-head { display: flex; align-items: center; gap: 16px; height: 64px; padding: 0 16px; flex: none; font-size: 16px; }
.hwa-panel .hwa-about-close { background: none; border: 0; color: inherit; font-size: 18px; cursor: pointer; padding: 6px; border-radius: 50%; }
.hwa-panel .hwa-about-close:hover { background: rgba(134, 150, 160, .15); }
.hwa-panel .hwa-about-body { overflow-y: auto; flex: 1; padding-bottom: 24px; }
.hwa-panel .hwa-about-card { display: flex; flex-direction: column; align-items: center; text-align: center; padding: 24px 24px 20px; gap: 6px; }
.hwa-panel .hwa-about-card .hwa-avatar { width: 160px; height: 160px; font-size: 52px; margin-bottom: 10px; }
.hwa-panel .hwa-about-name { font-size: 22px; }
.hwa-panel .hwa-about-desc, .hwa-panel .hwa-about-model, .hwa-panel .hwa-job-meta, .hwa-panel .hwa-skill span, .hwa-panel .hwa-about-empty { color: var(--WDS-content-deemphasized, #8696a0); font-size: 14px; }
.hwa-panel .hwa-about-section { border-top: 8px solid rgba(134, 150, 160, .08); padding: 14px 24px; }
.hwa-panel .hwa-about-section h3 { margin: 0 0 8px; font-size: 14px; font-weight: 400; color: var(--WDS-content-deemphasized, #8696a0); }
.hwa-panel .hwa-about-loading, .hwa-panel .hwa-about-error { padding: 14px 24px; font-size: 14px; }
.hwa-panel .hwa-about-retry { margin-left: 8px; background: none; border: 0; color: #00a884; cursor: pointer; font: inherit; }
.hwa-panel .hwa-job { padding: 10px 0; border-bottom: 1px solid rgba(134, 150, 160, .15); }
.hwa-panel .hwa-job:last-child { border-bottom: 0; }
.hwa-panel .hwa-job-top { display: flex; align-items: center; gap: 8px; font-size: 15px; }
.hwa-panel .hwa-job-paused { font-size: 11px; padding: 0 6px; border-radius: 4px; background: rgba(134, 150, 160, .25); }
.hwa-panel .hwa-job-meta { display: flex; flex-direction: column; margin-top: 2px; }
.hwa-panel .hwa-skills-toggle { width: 100%; display: flex; justify-content: space-between; background: none; border: 0; padding: 0; color: inherit; font: inherit; font-size: 15px; cursor: pointer; }
.hwa-panel .hwa-skill { display: flex; flex-direction: column; padding: 8px 0; font-size: 15px; }
`;

const pad = (n: number) => String(n).padStart(2, "0");
const dayStart = (ms: number) => { const d = new Date(ms); d.setHours(0, 0, 0, 0); return d.getTime(); };

/** "hoje 14:05", "amanhã 09:00", "ontem 22:10", else "25/12 08:30"; null → "—". */
export function whenLabel(ms: number | null, now: number): string {
  if (ms === null) return "—";
  const d = new Date(ms);
  const hm = `${pad(d.getHours())}:${pad(d.getMinutes())}`;
  const days = Math.round((dayStart(ms) - dayStart(now)) / 86_400_000);
  if (days === 0) return `hoje ${hm}`;
  if (days === 1) return `amanhã ${hm}`;
  if (days === -1) return `ontem ${hm}`;
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)} ${hm}`;
}

const mark = (status: string | null) => (status === null ? "" : /^(ok|success|succeeded|completed|done)$/i.test(status) ? " ✓" : " ✗");

export function mountAbout(host: HTMLElement, info: AboutInfo, load: () => Promise<AgentAbout>, now: () => number = Date.now): AboutPanel {
  const doc = host.ownerDocument;
  const el = (tag: string, cls = "", text?: string) => {
    const e = doc.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined) e.textContent = text;
    return e;
  };

  if (!host.querySelector(":scope > style.hwa-about-style")) {
    const style = el("style", "hwa-about-style");
    style.textContent = CSS;
    host.append(style);
  }

  const root = el("section", `${WA.main} hwa-about`);
  root.hidden = true;
  const head = el("header", "hwa-about-head");
  const closeBtn = el("button", "hwa-about-close", "✕");
  closeBtn.setAttribute("aria-label", "Fechar");
  head.append(closeBtn, el("span", "", "Dados do agente"));
  const body = el("div", "hwa-about-body");
  const card = el("div", "hwa-about-card");
  card.append(makeAvatar(info.name, info.avatarUrl, "hwa-avatar", info.color), el("div", "hwa-about-name", info.name));
  if (info.description) card.append(el("div", "hwa-about-desc", info.description));
  const model = el("div", "hwa-about-model", "Modelo: …");
  card.append(model);
  const status = el("div");
  const sections = el("div");
  body.append(card, status, sections);
  root.append(head, body);
  host.append(root);

  let open = false;
  let token = 0;

  function renderJobs(jobs: AgentJob[], t: number) {
    const sec = el("div", "hwa-about-section hwa-about-jobs");
    sec.append(el("h3", "", `Agendamentos (${jobs.length})`));
    if (!jobs.length) sec.append(el("div", "hwa-about-empty", "Nenhum agendamento"));
    for (const j of jobs) {
      const row = el("div", "hwa-job");
      const top = el("div", "hwa-job-top");
      top.append(el("span", "hwa-job-name", j.name));
      if (j.paused) top.append(el("span", "hwa-job-paused", "pausado"));
      const meta = el("div", "hwa-job-meta");
      if (j.schedule) meta.append(el("span", "hwa-job-when", scheduleLabel(j.schedule)));
      meta.append(el("span", "hwa-job-next", `Próxima: ${whenLabel(j.nextRunAt, t)}`));
      meta.append(el("span", "hwa-job-last", `Última: ${whenLabel(j.lastRunAt, t)}${j.lastRunAt === null ? "" : mark(j.lastStatus)}`));
      row.append(top, meta);
      sec.append(row);
    }
    return sec;
  }

  function renderSkills(skills: AgentAbout["skills"]) {
    const sec = el("div", "hwa-about-section hwa-about-skills");
    const toggle = el("button", "hwa-skills-toggle");
    toggle.append(el("span", "", `Habilidades (${skills.length})`), el("span", "", "▾"));
    const list = el("div", "hwa-skills-list");
    list.hidden = true;
    for (const s of skills) {
      const item = el("div", "hwa-skill");
      item.append(el("b", "", s.name), el("span", "", s.description));
      list.append(item);
    }
    toggle.addEventListener("click", () => { list.hidden = !list.hidden; });
    sec.append(toggle, list);
    return sec;
  }

  async function fetchAndRender() {
    const mine = ++token;
    sections.replaceChildren();
    status.replaceChildren(el("div", "hwa-about-loading", "Carregando…"));
    try {
      const a = await load();
      if (mine !== token) return;
      status.replaceChildren();
      model.textContent = `Modelo: ${a.model ?? "—"}`;
      sections.append(renderJobs(a.jobs, now()), renderSkills(a.skills));
    } catch (e) {
      if (mine !== token) return;
      const err = el("div", "hwa-about-error", `Não consegui carregar os dados do agente. ${e instanceof Error ? e.message : String(e)}`);
      const retry = el("button", "hwa-about-retry", "Tentar de novo");
      retry.addEventListener("click", () => void fetchAndRender());
      err.append(retry);
      status.replaceChildren(err);
    }
  }

  const api: AboutPanel = {
    open() {
      open = true;
      root.hidden = false;
      host.classList.add("hwa-about-open");
      void fetchAndRender();
    },
    close() {
      if (!open) return false;
      open = false;
      token++;
      root.hidden = true;
      host.classList.remove("hwa-about-open");
      return true;
    },
    isOpen: () => open,
    destroy() {
      api.close();
      root.remove();
    },
  };
  closeBtn.addEventListener("click", () => api.close());
  return api;
}
