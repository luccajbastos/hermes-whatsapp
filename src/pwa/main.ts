import { startPwa } from "./app";

startPwa(document, { fetch: (i, init) => fetch(i, init), origin: location.origin, storage: localStorage });
if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});
