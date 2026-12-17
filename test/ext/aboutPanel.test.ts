// @vitest-environment jsdom
import { mountAbout } from "../../src/ext/wa/aboutPanel";
import type { AgentAbout, AgentJob } from "../../src/core/types";

const flush = () => new Promise((r) => setTimeout(r, 0));
const NOW = new Date(2026, 11, 16, 12, 0).getTime();
const at = (d: number, h: number, m = 0) => new Date(2026, 11, d, h, m).getTime();
const job = (o: Partial<AgentJob>): AgentJob => ({ id: "j", name: "Job", schedule: "todo dia 09:00", nextRunAt: null, lastRunAt: null, lastStatus: null, paused: false, ...o });
const ABOUT: AgentAbout = {
  model: "hermes-4-405b",
  jobs: [
    job({ id: "1", name: "Cortes do dia", nextRunAt: at(17, 9), lastRunAt: at(16, 9, 2), lastStatus: "ok" }),
    job({ id: "2", name: "Postar reels", schedule: "a cada 2h", nextRunAt: at(16, 14, 5), lastRunAt: at(15, 22, 10), lastStatus: "error" }),
    job({ id: "3", name: "Relatório", schedule: "toda segunda", nextRunAt: null, lastRunAt: null, lastStatus: null, paused: true }),
  ],
  skills: [{ name: "clip-cutter", description: "Corta vídeos" }, { name: "scheduler", description: "Agenda" }],
};

function setup(load: () => Promise<AgentAbout> = async () => ABOUT, info: Partial<Parameters<typeof mountAbout>[1]> = {}) {
  document.body.innerHTML = "";
  const host = document.createElement("div");
  document.body.append(host);
  let calls = 0;
  const about = mountAbout(host, { name: "Clipador", description: "Corta e agenda vídeos", ...info }, () => { calls++; return load(); }, () => NOW);
  return { host, about, calls: () => calls, $: (s: string) => host.querySelector(s) as HTMLElement | null, $$: (s: string) => [...host.querySelectorAll<HTMLElement>(s)] };
}

test("closed until opened; shows name and description at once, a loading line, then model and data", async () => {
  const { about, $ } = setup();
  expect(about.isOpen()).toBe(false);
  expect($(".hwa-about")?.hidden ?? true).toBe(true);
  about.open();
  expect(about.isOpen()).toBe(true);
  expect($(".hwa-about-name")!.textContent).toBe("Clipador");
  expect($(".hwa-about-desc")!.textContent).toBe("Corta e agenda vídeos");
  expect($(".hwa-about-loading")).not.toBeNull();
  await flush();
  expect($(".hwa-about-loading")).toBeNull();
  expect($(".hwa-about-model")!.textContent).toContain("hermes-4-405b");
});

test("jobs list: name, schedule, next run, last run with ✓/✗, paused tag", async () => {
  const { about, $$ } = setup();
  about.open();
  await flush();
  const rows = $$(".hwa-job");
  expect(rows.map((r) => r.querySelector(".hwa-job-name")!.textContent)).toEqual(["Cortes do dia", "Postar reels", "Relatório"]);
  expect(rows[0].textContent).toContain("todo dia 09:00");
  expect(rows[1].querySelector(".hwa-job-when")!.textContent).toBe("a cada 2h");
  expect(rows[0].querySelector(".hwa-job-next")!.textContent).toBe("Próxima: amanhã 09:00");
  expect(rows[0].querySelector(".hwa-job-last")!.textContent).toBe("Última: hoje 09:02 ✓");
  expect(rows[1].querySelector(".hwa-job-next")!.textContent).toBe("Próxima: hoje 14:05");
  expect(rows[1].querySelector(".hwa-job-last")!.textContent).toBe("Última: ontem 22:10 ✗");
  expect(rows[2].querySelector(".hwa-job-paused")).not.toBeNull();
  expect(rows[0].querySelector(".hwa-job-paused")).toBeNull();
});

test("null dates show — and an empty list says so", async () => {
  const a = setup();
  a.about.open();
  await flush();
  const paused = a.$$(".hwa-job")[2];
  expect(paused.querySelector(".hwa-job-next")!.textContent).toBe("Próxima: —");
  expect(paused.querySelector(".hwa-job-last")!.textContent).toBe("Última: —");
  const b = setup(async () => ({ model: null, jobs: [], skills: [] }));
  b.about.open();
  await flush();
  expect(b.$(".hwa-about-jobs")!.textContent).toContain("Nenhum agendamento");
  expect(b.$(".hwa-about-model")!.textContent).toContain("—");
});

test("dates further away show dd/mm hh:mm", async () => {
  const { about, $ } = setup(async () => ({ ...ABOUT, jobs: [job({ nextRunAt: at(25, 8, 30) })] }));
  about.open();
  await flush();
  expect($(".hwa-job-next")!.textContent).toBe("Próxima: 25/12 08:30");
});

test("skills start collapsed with their count and expand on click", async () => {
  const { about, $, $$ } = setup();
  about.open();
  await flush();
  const toggle = $(".hwa-skills-toggle")!;
  expect(toggle.textContent).toContain("2");
  expect($(".hwa-skills-list")!.hidden).toBe(true);
  toggle.click();
  expect($(".hwa-skills-list")!.hidden).toBe(false);
  expect($$(".hwa-skill").map((s) => s.textContent)).toEqual(["clip-cutterCorta vídeos", "schedulerAgenda"]);
});

test("a load error shows a message and Tentar de novo loads again", async () => {
  let fail = true;
  const { about, $, calls } = setup(async () => { if (fail) throw new Error("O Hermes parou de responder."); return ABOUT; });
  about.open();
  await flush();
  expect($(".hwa-about-error")!.textContent).toContain("Não consegui carregar");
  expect($(".hwa-about-error")!.textContent).toContain("O Hermes parou de responder.");
  fail = false;
  ($(".hwa-about-retry") as HTMLElement).click();
  await flush();
  expect($(".hwa-about-error")).toBeNull();
  expect(calls()).toBe(2);
});

test("text from Hermes is never parsed as HTML", async () => {
  const evil = '<img src=x onerror="window.__pwned=1">';
  const { about, host } = setup(async () => ({ model: evil, jobs: [job({ name: evil, schedule: evil })], skills: [{ name: evil, description: evil }] }), { description: evil });
  about.open();
  await flush();
  expect(host.querySelector("img")).toBeNull();
  expect(host.textContent).toContain(evil);
});

test("reopening fetches again; close() reports whether it was open; ✕ closes", async () => {
  const { about, $, calls } = setup();
  about.open();
  await flush();
  expect(about.close()).toBe(true);
  expect(about.close()).toBe(false);
  about.open();
  await flush();
  expect(calls()).toBe(2);
  ($(".hwa-about-close") as HTMLElement).click();
  expect(about.isOpen()).toBe(false);
});
