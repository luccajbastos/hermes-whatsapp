import { mountChatView, type ChatSkin } from "../../src/ui/chatView";
import type { Conversation, ViewState } from "../../src/core/conversation";
import type { Dictation, DictationHandlers } from "../../src/ui/dictation";

const base: ViewState = { messages: [], pending: null, streamingText: "", typing: false, toolStatus: null, activity: null, approval: null, error: null, activeRunId: null, lastSeq: -1, failedSend: null };

function fakeConv(initial: Partial<ViewState> = {}) {
  let s: ViewState = { ...base, ...initial };
  const subs = new Set<(s: ViewState) => void>();
  const calls: Record<string, unknown[][]> = {};
  const rec = (n: string) => async (...a: unknown[]) => { (calls[n] ??= []).push(a); };
  const conv: Conversation = {
    state: () => s,
    subscribe: (fn) => { subs.add(fn); return () => subs.delete(fn); },
    refresh: rec("refresh"), send: rec("send"), resume: rec("resume"), answerApproval: rec("answerApproval"), stop: rec("stop"),
  };
  return { conv, calls, push: (p: Partial<ViewState>) => { s = { ...s, ...p }; subs.forEach((f) => f(s)); } };
}

let skin: ChatSkin | undefined;
function fakeDictation() {
  const calls: string[] = [];
  let h: DictationHandlers | null = null;
  const d: Dictation = { start: (x) => { calls.push("start"); h = x; }, stop: () => calls.push("stop"), cancel: () => calls.push("cancel") };
  return { d, calls, say: (t: string) => h!.onText(t), end: (e?: string) => h!.onEnd(e) };
}

function mount(initial: Partial<ViewState> = {}, extra: { onHeaderClick?: () => void; dictation?: () => Dictation | null } = {}) {
  const host = document.createElement("div");
  document.body.append(host);
  const root = host.attachShadow({ mode: "open" });
  const f = fakeConv(initial);
  const view = mountChatView(root, f.conv, { agentName: "Clipador", theme: "light", ...extra }, skin);
  return { root, ...f, view };
}


/** Behaviour every skin must keep (runs once per skin). */
export function chatViewContract(name: string, s: ChatSkin | undefined) {
  describe(name, () => {
    beforeEach(() => { skin = s; });

    describe("dictation", () => {
      const q = (root: ShadowRoot, sel: string) => root.querySelector(sel) as HTMLElement;
      const shown = (e: HTMLElement | null) => !!e && !e.hidden && !e.closest("[hidden]");
      const setup = (text = "") => {
        const fd = fakeDictation();
        const m = mount({}, { dictation: () => fd.d });
        const ta = m.root.querySelector<HTMLTextAreaElement>("textarea.hwa-input")!;
        if (text) { ta.value = text; ta.dispatchEvent(new Event("input")); }
        return { ...m, fd, ta, mic: q(m.root, ".hwa-mic"), send: q(m.root, ".hwa-send") };
      };

      test("an empty box shows the mic instead of send; typing swaps them back", () => {
        const { mic, send, ta } = setup();
        expect(shown(mic)).toBe(true);
        expect(shown(send)).toBe(false);
        ta.value = "a";
        ta.dispatchEvent(new Event("input"));
        expect(shown(mic)).toBe(false);
        expect(shown(send)).toBe(true);
      });

      test("without speech recognition there is no mic and send stays", () => {
        const { root } = mount({}, { dictation: () => null });
        expect(shown(q(root, ".hwa-mic"))).toBe(false);
        expect(shown(q(root, ".hwa-send"))).toBe(true);
      });

      test("the mic starts once; clicking it again stops", () => {
        const { root, mic, fd } = setup();
        mic.click();
        expect(fd.calls).toEqual(["start"]);
        expect(mic.classList.contains("hwa-recording")).toBe(true);
        expect(shown(q(root, ".hwa-rec"))).toBe(true);
        expect(q(root, ".hwa-rec-time").textContent).toBe("0:00");
        mic.click();
        expect(fd.calls).toEqual(["start", "stop"]);
      });

      test("dictated text goes after what was typed and stays when it ends", () => {
        const { root, mic, send, fd, ta } = setup();
        ta.value = "veja";
        mic.click();
        fd.say("isso aqui");
        expect(ta.value).toBe("veja isso aqui");
        fd.end();
        expect(mic.classList.contains("hwa-recording")).toBe(false);
        expect(shown(q(root, ".hwa-rec"))).toBe(false);
        expect(ta.value).toBe("veja isso aqui");
        expect(shown(send)).toBe(true);
      });

      test("cancel puts the box back as it was", () => {
        const { root, mic, fd, ta } = setup();
        ta.value = "veja";
        mic.click();
        fd.say("isso aqui");
        (q(root, ".hwa-rec-cancel") as HTMLButtonElement).click();
        expect(fd.calls).toEqual(["start", "cancel"]);
        expect(ta.value).toBe("veja");
        expect(shown(q(root, ".hwa-rec"))).toBe(false);
      });

      test("an error shows above the box and clears when dictating again", () => {
        const { root, mic, fd } = setup();
        mic.click();
        fd.end("Sem permissão para usar o microfone.");
        expect(q(root, ".hwa-rec-error")?.textContent).toBe("Sem permissão para usar o microfone.");
        mic.click();
        expect(q(root, ".hwa-rec-error")).toBeNull();
      });

      test("sending clears a dictation error", () => {
        const { root, mic, fd, ta } = setup();
        mic.click();
        fd.end("Não ouvi nada. Tente de novo.");
        ta.value = "oi";
        ta.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter" }));
        expect(q(root, ".hwa-rec-error")).toBeNull();
      });

      test("the timer counts seconds while recording", () => {
        vi.useFakeTimers();
        try {
          const { root, mic } = setup();
          mic.click();
          vi.advanceTimersByTime(3000);
          expect(q(root, ".hwa-rec-time").textContent).toBe("0:03");
        } finally { vi.useRealTimers(); }
      });

      test("closing the view while recording cancels the dictation", () => {
        const { mic, fd, view } = setup();
        mic.click();
        view.destroy();
        expect(fd.calls).toEqual(["start", "cancel"]);
      });
    });

    test("clicking the header name or avatar calls onHeaderClick", () => {
      let n = 0;
      const { root } = mount({}, { onHeaderClick: () => n++ });
      (root.querySelector(".hwa-name") as HTMLElement).click();
      (root.querySelector(".hwa-avatar") as HTMLElement).click();
      expect(n).toBe(2);
    });

    test("messages render on the right side by role, with time and ticks", () => {
      const { root } = mount({ messages: [
        { id: "1", role: "user", text: "oi", images: [], at: new Date(2026, 11, 16, 9, 5).getTime() },
        { id: "2", role: "assistant", text: "olá", images: [], at: new Date(2026, 11, 16, 9, 6).getTime() },
      ] });
      const out = root.querySelector(".hwa-msg.hwa-out")!;
      const inc = root.querySelector(".hwa-msg.hwa-in")!;
      expect(out.querySelector(".hwa-text")!.textContent).toBe("oi");
      expect(out.querySelector(".hwa-time")!.textContent).toBe("09:05");
      expect(out.querySelector(".hwa-ticks")!.textContent).toBe("✓✓");
      expect(inc.querySelector(".hwa-text")!.textContent).toBe("olá");
      expect(inc.querySelector(".hwa-ticks")).toBeNull();
    });
    
    test("header shows name, then typing, then tool status", () => {
      const { root, push } = mount();
      expect(root.querySelector(".hwa-name")!.textContent).toBe("Clipador");
      expect(root.querySelector(".hwa-sub")!.textContent).toBe("online");
      push({ typing: true });
      expect(root.querySelector(".hwa-sub")!.textContent).toBe("digitando…");
      push({ toolStatus: "usando: terminal" });
      expect(root.querySelector(".hwa-sub")!.textContent).toBe("usando: terminal");
    });
    
    test("while the agent works an agent bubble shows the activity with three dots, and goes away after", () => {
      const { root, push } = mount();
      expect(root.querySelector(".hwa-typing")).toBeNull();
      push({ typing: true, activity: "Pensando…" });
      const b = root.querySelector(".hwa-msg.hwa-in.hwa-typing")!;
      expect(b.querySelector(".hwa-typing-label")!.textContent).toBe("Pensando…");
      expect(b.querySelectorAll(".hwa-dots > span")).toHaveLength(3);
      push({ activity: "Usando terminal…" });
      expect(root.querySelector(".hwa-typing-label")!.textContent).toBe("Usando terminal…");
      expect(root.querySelectorAll(".hwa-typing")).toHaveLength(1);
      push({ typing: false, activity: null });
      expect(root.querySelector(".hwa-typing")).toBeNull();
    });

    test("the activity bubble sits after the pending message and gives way to an approval request", () => {
      const { root, push } = mount({ pending: { text: "vai", images: [] }, typing: true, activity: "Pensando…" });
      const all = [...root.querySelectorAll(".hwa-msg")];
      expect(all.at(-1)!.classList.contains("hwa-typing")).toBe(true);
      push({ approval: { runId: "r", choices: ["once", "deny"] } });
      expect(root.querySelector(".hwa-typing")).toBeNull();
    });

    test("pending message shows a single tick and streaming text shows as an agent bubble", () => {
      const { root } = mount({ pending: { text: "vai", images: [] }, typing: true, streamingText: "parcial" });
      expect(root.querySelector(".hwa-pending .hwa-ticks")!.textContent).toBe("✓");
      expect(root.querySelector(".hwa-streaming .hwa-text")!.textContent).toBe("parcial");
    });
    
    test("Enter sends and clears; Shift+Enter does not send", () => {
      const { root, calls } = mount();
      const ta = root.querySelector<HTMLTextAreaElement>("textarea.hwa-input")!;
      ta.value = "linha";
      ta.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", shiftKey: true, bubbles: true }));
      expect(calls.send).toBeUndefined();
      ta.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
      expect(calls.send[0]).toEqual(["linha", []]);
      expect(ta.value).toBe("");
    });
    
    test("empty input does not send", () => {
      const { root, calls } = mount();
      const ta = root.querySelector<HTMLTextAreaElement>("textarea.hwa-input")!;
      ta.value = "   ";
      ta.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
      expect(calls.send).toBeUndefined();
    });
    
    test("approval shows one button per choice and Negar answers deny", () => {
      const { root, calls } = mount({ approval: { runId: "r", requestId: "q", command: "rm x", description: "Apagar", choices: ["once", "session", "always", "deny"] } });
      const box = root.querySelector(".hwa-approval")!;
      expect(box.textContent).toContain("rm x");
      const labels = [...box.querySelectorAll("button")].map((b) => b.textContent);
      expect(labels).toEqual(["Aprovar uma vez", "Aprovar nesta conversa", "Sempre aprovar", "Negar"]);
      (box.querySelector('button[data-choice="deny"]') as HTMLButtonElement).click();
      expect(calls.answerApproval[0]).toEqual(["deny"]);
    });
    
    test("error shows a banner", () => {
      const { root, push } = mount();
      expect(root.querySelector(".hwa-error")).toBeNull();
      push({ error: "Sem conexão com o Hermes. O Tailscale está ligado?" });
      expect(root.querySelector(".hwa-error")!.textContent).toContain("Tailscale");
    });
    
    test("agent HTML is literal text inside the bubble", () => {
      const { root } = mount({ messages: [{ id: "1", role: "assistant", text: "<b>x</b><img src=x onerror=alert(1)>", images: [], at: 0 }] });
      expect(root.querySelector(".hwa-msg b, .hwa-msg img")).toBeNull();
      expect(root.querySelector(".hwa-text")!.textContent).toBe("<b>x</b><img src=x onerror=alert(1)>");
    });
    
    test("stop button appears while typing and calls stop", () => {
      const { root, calls, push } = mount();
      expect(root.querySelector<HTMLButtonElement>(".hwa-stop")!.hidden).toBe(true);
      push({ typing: true, activeRunId: "r" });
      const stop = root.querySelector<HTMLButtonElement>(".hwa-stop")!;
      expect(stop.hidden).toBe(false);
      stop.click();
      expect(calls.stop).toHaveLength(1);
    });
    
    test("setTheme switches the theme attribute; destroy unsubscribes and clears", () => {
      const { root, view, push } = mount();
      view.setTheme("dark");
      expect(root.querySelector(".hwa-app")!.getAttribute("data-theme")).toBe("dark");
      view.destroy();
      push({ error: "x" });
      expect(root.querySelector(".hwa-app")).toBeNull();
    });
    
    test("I3: a failed send is put back in the empty composer", () => {
      const { root, push } = mount();
      push({ failedSend: { text: "não foi", images: [] }, error: "Sem conexão" });
      expect(root.querySelector<HTMLTextAreaElement>("textarea.hwa-input")!.value).toBe("não foi");
    });
    
    test("I3: a failed send does not overwrite what the user is already typing", () => {
      const { root, push } = mount();
      const ta = root.querySelector<HTMLTextAreaElement>("textarea.hwa-input")!;
      ta.value = "novo texto";
      push({ failedSend: { text: "velho", images: [] } });
      expect(ta.value).toBe("novo texto");
    });
    
    test("I6: history bubbles are not rebuilt when only the status changes", () => {
      const msgs = [{ id: "1", role: "user" as const, text: "oi", images: [], at: 0 }];
      const { root, push } = mount({ messages: msgs });
      const first = root.querySelector(".hwa-msg");
      push({ typing: true, toolStatus: "usando: terminal" });
      push({ messages: [...msgs] }); // same content, new array (every 30 s refresh)
      expect(root.querySelector(".hwa-msg")).toBe(first);
    });
    
    test("handleEvent: Enter routed from outside sends; Shift+Enter is left to the browser", () => {
      const { root, calls, view } = mount();
      const ta = root.querySelector<HTMLTextAreaElement>("textarea.hwa-input")!;
      ta.focus();
      ta.value = "via escudo";
      const shiftEnter = new KeyboardEvent("keydown", { key: "Enter", shiftKey: true, cancelable: true });
      view.handleEvent(shiftEnter);
      expect(shiftEnter.defaultPrevented).toBe(false);
      expect(calls.send).toBeUndefined();
      const enter = new KeyboardEvent("keydown", { key: "Enter", cancelable: true });
      view.handleEvent(enter);
      expect(enter.defaultPrevented).toBe(true);
      expect(calls.send[0]).toEqual(["via escudo", []]);
    });
    
    test("setQuote shows the forwarded message above the composer and sends it with the comment", () => {
      const { root, calls, view } = mount();
      view.setQuote({ author: "Ana", when: "16/12/2026 21:50", chat: "Grupo", text: "Viu?" });
      const q = root.querySelector<HTMLElement>(".hwa-quote")!;
      expect(q.hidden).toBe(false);
      expect(q.textContent).toContain("Ana");
      expect(q.textContent).toContain("Viu?");
      const ta = root.querySelector<HTMLTextAreaElement>("textarea.hwa-input")!;
      ta.value = "o que acha?";
      root.querySelector<HTMLButtonElement>(".hwa-send")!.click();
      expect(calls.send[0][0]).toBe("Mensagem encaminhada de Ana (conversa \"Grupo\", 16/12/2026 21:50):\n> Viu?\n\nMeu comentário: o que acha?");
      expect(q.hidden).toBe(true);
    });
    
    test("a quote can be sent without a comment, and ✕ removes it", () => {
      const { root, calls, view } = mount();
      view.setQuote({ author: "Ana", when: "x", chat: "Ana", text: "Viu?" });
      root.querySelector<HTMLButtonElement>(".hwa-quote-close")!.click();
      expect(root.querySelector<HTMLElement>(".hwa-quote")!.hidden).toBe(true);
      view.setQuote({ author: "Ana", when: "x", chat: "Ana", text: "Viu?" });
      root.querySelector<HTMLButtonElement>(".hwa-send")!.click();
      expect(calls.send[0][0]).toBe("Mensagem encaminhada de Ana (x):\n> Viu?");
    });
    
  });
}
