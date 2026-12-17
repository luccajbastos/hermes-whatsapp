import type { ChatSkin, mountChatView } from "../ui/chatView";
import type { VoiceStore } from "../ui/voice";
import { createRemoteConversation, type PortLike } from "./bridge";
import type { PublicAgent } from "./config";
import { startInjector, type Injector } from "./wa/injector";
import { startMessageMenu } from "./wa/messageMenu";
import type { ForwardedMessage } from "./wa/messages";

export type AgentsDeps = {
  mount: typeof mountChatView;
  skin?: ChatSkin;
  /** each time an agent's panel is shown (e.g. copy WhatsApp's wallpaper) */
  onShow?(panel: HTMLElement): void;
  /** where voice recordings are kept so the chat can play them */
  voiceStore?: VoiceStore;
};

/**
 * One WhatsApp contact per agent (settings order), each with its own worker conversation, plus
 * "Comentar com o <agente>" in the message menu. Opening one agent closes the others.
 */
export function startAgents(doc: Document, agents: PublicAgent[], connect: (agentId: string) => PortLike, deps: AgentsDeps) {
  const injectors = new Map<string, Injector>();
  const conversations: { close(): void }[] = [];

  agents.forEach((a, order) => {
    try {
      const conversation = createRemoteConversation(() => connect(a.id));
      conversations.push(conversation);
      injectors.set(a.id, startInjector(doc, {
        mount: (root, conv, o) => deps.mount(root, conv, { ...o, voiceStore: deps.voiceStore }, deps.skin),
        conversation,
        agentName: a.name,
        agentId: a.id,
        order,
        avatarUrl: a.avatarUrl,
        color: a.color,
        description: a.description,
        loadAbout: () => conversation.about(),
        onVisibility: (v) => {
          conversation.setVisible(v);
          if (v) for (const [id, other] of injectors) if (id !== a.id) other.close();
        },
        onShow: deps.onShow,
      }));
    } catch (e) {
      console.warn(`[hermes-wa] não consegui pôr o agente "${a.name}" no WhatsApp`, e);
    }
  });

  const comment = (agentId: string, m: ForwardedMessage) => injectors.get(agentId)?.forward(m, "comment");
  let menu: { stop(): void } | null = null;
  try {
    menu = startMessageMenu(doc, { agents: agents.filter((a) => injectors.has(a.id)).map((a) => ({ id: a.id, name: a.name })), onComment: comment });
  } catch (e) {
    console.warn("[hermes-wa] não consegui ligar o comentar pelo menu", e);
  }

  return {
    /** keys shielded from WhatsApp go to whichever agent panel is open */
    routeEvent: (e: Event) => { for (const i of injectors.values()) i.routeEvent(e); },
    comment,
    stop() {
      menu?.stop();
      for (const i of injectors.values()) i.stop();
      for (const c of conversations) c.close();
      injectors.clear();
    },
  };
}
