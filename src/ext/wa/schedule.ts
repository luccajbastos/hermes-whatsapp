// Hermes shows cron expressions ("*/5 * * * *") and one-off runs ("once at 2026-12-17 10:00").
// Turn the common shapes into Portuguese; anything else is shown as it came.

const pad = (n: number) => String(n).padStart(2, "0");
const DAYS = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];
const SHORT = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];
const EVERY_DAY = ["todo", "toda", "toda", "toda", "toda", "toda", "todo"]; // todo domingo/sábado, toda segunda…

const num = (s: string) => (/^\d+$/.test(s) ? Number(s) : NaN);
const list = (s: string) => {
  const parts = s.split(",").map(num);
  return parts.every(Number.isFinite) ? parts : null;
};
const and = (xs: string[]) => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} e ${xs.at(-1)}`);

/** Minutes of the hour, evenly spaced over the whole hour → the step (e.g. 4,19,34,49 → 15). */
function evenStep(mins: number[]): number | null {
  if (mins.length < 2) return null;
  const step = mins[1] - mins[0];
  if (step <= 0 || 60 % step !== 0 || mins.length * step !== 60) return null;
  return mins.every((m, i) => m === mins[0] + i * step) ? step : null;
}

export function scheduleLabel(raw: string): string {
  const s = raw.trim();
  const once = /^once at (\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})/.exec(s);
  if (once) return `uma vez, ${once[3]}/${once[2]}/${once[1]} às ${once[4]}:${once[5]}`;

  const f = s.split(/\s+/);
  if (f.length !== 5) return s;
  const [min, hour, dom, mon, dow] = f;
  if (mon !== "*") return s;

  if (hour === "*" && dom === "*" && dow === "*") {
    if (min === "*") return "a cada minuto";
    const every = /^\*\/(\d+)$/.exec(min);
    if (every) return `a cada ${every[1]} min`;
    const mins = list(min);
    if (!mins) return s;
    if (mins.length === 1) return `a cada hora (min ${pad(mins[0])})`;
    const step = evenStep(mins);
    return step ? `a cada ${step} min` : `nos min ${and(mins.map(pad))} de cada hora`;
  }

  const m = num(min);
  if (!Number.isFinite(m)) return s;

  const everyH = /^\*\/(\d+)$/.exec(hour);
  if (everyH && dom === "*" && dow === "*") return `a cada ${everyH[1]} h${m ? ` (min ${pad(m)})` : ""}`;

  const hours = list(hour);
  if (!hours) return s;
  const at = `às ${and(hours.map((h) => `${pad(h)}:${pad(m)}`))}`;

  if (dom === "*" && dow === "*") return `todo dia ${at}`;
  if (dom === "*") {
    const days = list(dow);
    if (!days || days.some((d) => d < 0 || d > 7)) return s;
    const ds = days.map((d) => d % 7);
    return ds.length === 1 ? `${EVERY_DAY[ds[0]]} ${DAYS[ds[0]]} ${at}` : `${ds.map((d) => SHORT[d]).join(", ")} ${at}`;
  }
  if (dow === "*") {
    const d = num(dom);
    return Number.isFinite(d) ? `todo dia ${d} ${at}` : s;
  }
  return s;
}
