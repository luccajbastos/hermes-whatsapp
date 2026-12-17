import type { PortLike } from "../../src/ext/bridge";

export function portPair(): [PortLike, PortLike] {
  const mk = () => ({ msg: new Set<(m: any) => void>(), disc: new Set<() => void>() });
  const a = mk(), b = mk();
  const port = (self: ReturnType<typeof mk>, other: ReturnType<typeof mk>): PortLike => ({
    postMessage: (m: unknown) => queueMicrotask(() => other.msg.forEach((f) => f(structuredClone(m)))),
    onMessage: { addListener: (f) => self.msg.add(f), removeListener: (f) => self.msg.delete(f) },
    onDisconnect: { addListener: (f) => self.disc.add(f), removeListener: (f) => self.disc.delete(f) },
    disconnect: () => { other.disc.forEach((f) => f()); },
  });
  return [port(a, b), port(b, a)];
}
