export type ChatMessage = {
  id: string;
  role: "user" | "assistant";
  text: string;
  images: string[];
  at: number; // epoch ms
};

export type RunEvent = { seq: number; event: string; data: Record<string, unknown> };

export type ApiConfig = { baseUrl: string; apiKey: string };

export type HermesErrorKind = "auth" | "forbidden" | "network" | "server" | "not_found" | "bad_request";

export class HermesError extends Error {
  constructor(public kind: HermesErrorKind, message: string, public status?: number) {
    super(message);
    this.name = "HermesError";
  }
}

/** A Hermes cron job as the "Sobre" panel shows it (dates in epoch ms). */
export type AgentJob = {
  id: string;
  name: string;
  schedule: string;
  nextRunAt: number | null;
  lastRunAt: number | null;
  lastStatus: string | null;
  paused: boolean;
};
export type AgentSkill = { name: string; description: string };
export type AgentAbout = { model: string | null; jobs: AgentJob[]; skills: AgentSkill[] };
