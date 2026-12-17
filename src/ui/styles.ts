// Kept as a TS string so both bundles (extension, PWA) inline it without a CSS loader.
export const CHAT_CSS = `
:host { all: initial; }
.hwa-app {
  --hwa-bg: #efeae2; --hwa-header: #f0f2f5; --hwa-in: #ffffff; --hwa-out: #d9fdd3;
  --hwa-text: #111b21; --hwa-muted: #667781; --hwa-accent: #00a884; --hwa-tick: #53bdeb;
  --hwa-input: #ffffff; --hwa-border: #d1d7db; --hwa-error: #fde2e1; --hwa-error-text: #8a1c1c;
  --hwa-code: rgba(0,0,0,.06);
  position: absolute; inset: 0; display: flex; flex-direction: column;
  background: var(--hwa-bg); color: var(--hwa-text);
  font: 14.2px/19px "Segoe UI", "Helvetica Neue", Helvetica, Arial, sans-serif;
}
.hwa-app[data-theme="dark"] {
  --hwa-bg: #0b141a; --hwa-header: #202c33; --hwa-in: #202c33; --hwa-out: #005c4b;
  --hwa-text: #e9edef; --hwa-muted: #8696a0; --hwa-input: #2a3942; --hwa-border: #2a3942;
  --hwa-error: #3b1f22; --hwa-error-text: #ffb4ab; --hwa-code: rgba(255,255,255,.08);
}
.hwa-header { display: flex; align-items: center; gap: 12px; height: 59px; padding: 0 16px; background: var(--hwa-header); flex: none; }
.hwa-avatar { width: 40px; height: 40px; border-radius: 50%; flex: none; display: grid; place-items: center; color: #fff; font-weight: 600; overflow: hidden; background: #25a18e; }
.hwa-avatar img { width: 100%; height: 100%; object-fit: cover; }
.hwa-name { font-size: 16px; line-height: 21px; }
.hwa-sub { font-size: 13px; color: var(--hwa-muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.hwa-header-text { min-width: 0; flex: 1; }
.hwa-error { background: var(--hwa-error); color: var(--hwa-error-text); padding: 8px 16px; font-size: 13px; flex: none; }
.hwa-list { flex: 1; overflow-y: auto; padding: 12px 7% 8px; display: flex; flex-direction: column; gap: 2px; }
.hwa-msg { max-width: 65%; padding: 6px 7px 8px 9px; border-radius: 7.5px; box-shadow: 0 1px .5px rgba(11,20,26,.13); position: relative; margin-top: 10px; word-wrap: break-word; }
.hwa-msg + .hwa-msg.hwa-same { margin-top: 2px; }
.hwa-in { align-self: flex-start; background: var(--hwa-in); border-top-left-radius: 0; }
.hwa-out { align-self: flex-end; background: var(--hwa-out); border-top-right-radius: 0; }
.hwa-text { white-space: normal; }
.hwa-text pre { background: var(--hwa-code); padding: 6px 8px; border-radius: 6px; overflow-x: auto; white-space: pre; font: 12.5px/17px Consolas, Menlo, monospace; margin: 4px 0; }
.hwa-text code { background: var(--hwa-code); padding: 0 3px; border-radius: 3px; font: 12.5px Consolas, Menlo, monospace; }
.hwa-text ul, .hwa-text ol { margin: 2px 0; padding-left: 22px; }
.hwa-text a { color: #027eb5; }
.hwa-meta { position: absolute; right: 7px; bottom: 3px; font-size: 11px; color: var(--hwa-muted); display: flex; gap: 3px; align-items: center; }
.hwa-spacer { display: inline-block; height: 1px; }
.hwa-ticks { color: var(--hwa-tick); letter-spacing: -3px; padding-right: 3px; }
.hwa-pending .hwa-ticks { color: var(--hwa-muted); }
.hwa-img { display: block; max-width: 260px; max-height: 260px; border-radius: 6px; margin-bottom: 4px; }
.hwa-approval { align-self: flex-start; max-width: 65%; background: var(--hwa-in); border-radius: 7.5px; padding: 8px 10px; margin-top: 10px; box-shadow: 0 1px .5px rgba(11,20,26,.13); }
.hwa-approval pre { background: var(--hwa-code); padding: 6px 8px; border-radius: 6px; white-space: pre-wrap; font: 12.5px Consolas, Menlo, monospace; }
.hwa-approval .hwa-choices { display: flex; flex-direction: column; border-top: 1px solid var(--hwa-border); margin: 8px -10px -8px; }
.hwa-approval button { background: none; border: 0; border-bottom: 1px solid var(--hwa-border); color: var(--hwa-accent); padding: 10px; font: inherit; cursor: pointer; }
.hwa-approval button:last-child { border-bottom: 0; }
.hwa-approval button[data-choice="deny"] { color: #ea0038; }
.hwa-composer { display: flex; align-items: flex-end; gap: 8px; padding: 5px 16px; background: var(--hwa-header); min-height: 62px; box-sizing: border-box; flex: none; }
.hwa-input { flex: 1; resize: none; border: 0; outline: 0; border-radius: 8px; padding: 9px 12px; margin: 5px 0; max-height: 120px; background: var(--hwa-input); color: var(--hwa-text); font: inherit; }
.hwa-btn { background: none; border: 0; color: var(--hwa-muted); width: 42px; height: 42px; margin: 5px 0; border-radius: 50%; cursor: pointer; font-size: 22px; display: grid; place-items: center; }
.hwa-btn:hover { background: rgba(0,0,0,.05); }
.hwa-send { color: var(--hwa-accent); }
.hwa-mic.hwa-recording { color: #e5484d; }
.hwa-quote { display: flex; align-items: flex-start; gap: 8px; padding: 6px 16px 0; background: var(--hwa-header); flex: none; }
.hwa-quote[hidden] { display: none; }
.hwa-quote-body { flex: 1; min-width: 0; border-left: 4px solid #06cf9c; border-radius: 6px; padding: 6px 10px; background: var(--hwa-input); max-height: 96px; overflow: auto; }
.hwa-quote-author { color: #06cf9c; font-weight: 600; font-size: 12.5px; margin-bottom: 2px; }
.hwa-quote-text { white-space: pre-wrap; font-size: 13px; color: var(--hwa-muted); }
.hwa-quote-close { all: unset; cursor: pointer; padding: 4px 6px; color: var(--hwa-muted); }
.hwa-preview { display: flex; gap: 8px; padding: 6px 16px; background: var(--hwa-header); flex-wrap: wrap; }
.hwa-preview[hidden], .hwa-btn[hidden] { display: none; }
.hwa-thumb { position: relative; }
.hwa-thumb img { height: 64px; border-radius: 6px; display: block; }
.hwa-thumb button { position: absolute; top: -6px; right: -6px; width: 20px; height: 20px; border-radius: 50%; border: 0; background: #000a; color: #fff; cursor: pointer; font-size: 12px; line-height: 20px; padding: 0; }
.hwa-day { align-self: center; background: var(--hwa-in); color: var(--hwa-muted); font-size: 12.5px; padding: 5px 12px; border-radius: 7.5px; margin: 12px 0 4px; box-shadow: 0 1px .5px rgba(11,20,26,.13); }
`;
