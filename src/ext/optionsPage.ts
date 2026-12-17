import { createHermesClient } from "../core/hermesClient";
import { errorText } from "../core/conversation";
import { DEFAULT_AGENT, loadAgents, newAgentId, PALETTE, saveAgents, textOn, validateAgent, type AgentConfig } from "./config";
import { ORIGIN_RULE_ID, originRule } from "./originRule";

const TEXT_FIELDS = ["name", "baseUrl", "apiKey", "avatarUrl", "description", "sessionTitle"] as const;
const DEFAULT_BUBBLE = "#242626"; // WhatsApp's dark incoming bubble

/** The options page: a list of agents and a form for the selected one. Edits stay in memory until Salvar. */
export async function startOptions(doc: Document): Promise<void> {
  const $ = <T extends HTMLElement = HTMLInputElement>(id: string) => doc.getElementById(id) as T;
  const el = (tag: string, cls = "", text?: string) => {
    const e = doc.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined) e.textContent = text;
    return e;
  };
  const status = (text: string, ok: boolean) => { const s = $("status"); s.textContent = text; s.className = ok ? "ok" : "err"; };

  let agents: AgentConfig[] = (await loadAgents()).map((a) => ({ ...a }));
  let selected = agents[0].id;
  const current = () => agents.find((a) => a.id === selected)!;

  const clean = (a: AgentConfig): AgentConfig => {
    const out: AgentConfig = { ...a, name: a.name.trim(), baseUrl: a.baseUrl.trim().replace(/\/+$/, ""), apiKey: a.apiKey.trim(), sessionTitle: a.sessionTitle.trim() || DEFAULT_AGENT.sessionTitle };
    for (const k of ["avatarUrl", "description", "color"] as const) if (!out[k]?.trim()) delete out[k];
    return out;
  };

  function renderList() {
    const list = $("agents");
    list.replaceChildren(...agents.map((a) => {
      const li = el("li", "hwa-agent-item" + (a.id === selected ? " selected" : ""));
      const dot = el("span", "dot");
      if (a.color) dot.style.background = a.color;
      const text = el("div");
      let where = "";
      try { where = new URL(a.baseUrl).pathname; } catch { /* not a URL yet */ }
      text.append(el("span", "", a.name || "(sem nome)"), el("small", "", where));
      li.append(dot, text);
      li.addEventListener("click", () => select(a.id));
      return li;
    }));
    $<HTMLButtonElement>("remove").disabled = agents.length < 2;
  }

  function renderColor() {
    const color = current().color ?? "";
    for (const b of doc.querySelectorAll<HTMLElement>(".swatch")) b.classList.toggle("selected", b.dataset.color === color);
    if (color) $("customColor").value = color;
    const bg = color || DEFAULT_BUBBLE;
    const p = $("preview");
    p.style.background = bg;
    p.style.color = textOn(bg);
  }

  function renderForm() {
    const a = current();
    for (const f of TEXT_FIELDS) $(f).value = a[f] ?? "";
    renderColor();
    $("confirm").hidden = true;
  }

  function select(id: string) {
    selected = id;
    renderList();
    renderForm();
  }

  function setColor(color: string) {
    current().color = color || undefined;
    renderColor();
    renderList();
  }

  // colour choices: the palette, WhatsApp's default, and any colour
  const swatches = $("swatches");
  for (const c of PALETTE) {
    const b = el("button", "swatch");
    b.dataset.color = c;
    b.style.background = c;
    b.title = c;
    b.addEventListener("click", () => setColor(c));
    swatches.append(b);
  }
  const def = el("button", "swatch", "Padrão do WhatsApp");
  def.dataset.color = "";
  def.addEventListener("click", () => setColor(""));
  const custom = el("input") as HTMLInputElement;
  custom.type = "color";
  custom.id = "customColor";
  custom.title = "Outra cor";
  custom.addEventListener("input", () => setColor(custom.value));
  swatches.append(def, custom);

  for (const f of TEXT_FIELDS) {
    $(f).addEventListener("input", () => {
      (current() as Record<string, unknown>)[f] = $(f).value;
      if (f === "name" || f === "baseUrl") renderList();
    });
  }

  $("add").addEventListener("click", () => {
    const a: AgentConfig = { id: newAgentId(agents), name: "", baseUrl: "", apiKey: "", sessionTitle: DEFAULT_AGENT.sessionTitle };
    agents.push(a);
    select(a.id);
    $("name").focus();
  });

  $("remove").addEventListener("click", () => { if (agents.length > 1) $("confirm").hidden = false; });
  $("cancelRemove").addEventListener("click", () => { $("confirm").hidden = true; });
  $("confirmRemove").addEventListener("click", () => {
    const gone = current();
    agents = agents.filter((a) => a.id !== gone.id);
    select(agents[0].id);
    status(`“${gone.name || "Agente"}” removido. Clique em Salvar para confirmar.`, true);
  });

  $("save").addEventListener("click", async () => {
    const list = agents.map(clean);
    for (const a of list) {
      const problem = validateAgent(a);
      if (problem) {
        select(a.id);
        status(`${a.name || "Agente sem nome"}: ${problem}`, false);
        return;
      }
    }
    await saveAgents(list);
    agents = list.map((a) => ({ ...a }));
    renderList();
    renderForm();
    status("Salvo. Recarregue a aba do WhatsApp Web.", true);
  });

  $("test").addEventListener("click", async () => {
    status("Testando…", true);
    const a = clean(current());
    try {
      await chrome.declarativeNetRequest.updateDynamicRules({
        removeRuleIds: [ORIGIN_RULE_ID],
        addRules: [originRule(chrome.runtime.id, agents.map((x) => x.baseUrl).concat(a.baseUrl))],
      });
      const models = await createHermesClient({ baseUrl: a.baseUrl, apiKey: a.apiKey }).listModels();
      status(`Conectado. Modelo: ${models.join(", ") || "—"}`, true);
    } catch (e) {
      status(errorText(e), false);
    }
  });

  renderList();
  renderForm();
}
