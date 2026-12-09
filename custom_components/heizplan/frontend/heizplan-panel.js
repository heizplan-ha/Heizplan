/* Heizplan – Seite „Heizung“ für Home Assistant.
 * Ohne Build-Schritt: ein Web Component, DOM wird per h() gebaut (kein innerHTML mit Daten).
 */
(() => {
  const DAYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];
  const DAY_SHORT = { mon: "Mo", tue: "Di", wed: "Mi", thu: "Do", fri: "Fr", sat: "Sa", sun: "So" };
  const DAY_LONG = {
    mon: "Montag", tue: "Dienstag", wed: "Mittwoch", thu: "Donnerstag",
    fri: "Freitag", sat: "Samstag", sun: "Sonntag",
  };
  const LEVELS = ["komfort", "eco", "nacht"];
  const LEVEL_NAME = { komfort: "Komfort", eco: "Eco", nacht: "Nacht" };
  const BOOST_MINUTES = [30, 60, 120, 180];
  const DEFAULT_LEVELS = { komfort: 21, eco: 18, nacht: 17 };

  // ---------------------------------------------------------------- Helfer
  function h(tag, props = {}, ...children) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(props || {})) {
      if (v === undefined || v === null || v === false) continue;
      if (k === "class") el.className = v;
      else if (k === "text") el.textContent = v;
      else if (k === "style") el.setAttribute("style", v);
      else if (k.startsWith("on") && typeof v === "function") el.addEventListener(k.slice(2), v);
      else if (k === "dataset") Object.assign(el.dataset, v);
      else if (v === true) el.setAttribute(k, "");
      else el.setAttribute(k, v);
    }
    for (const c of children.flat()) {
      if (c === null || c === undefined || c === false) continue;
      el.append(c instanceof Node ? c : document.createTextNode(String(c)));
    }
    return el;
  }

  const svgIcon = (path) => {
    const ns = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(ns, "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("aria-hidden", "true");
    const p = document.createElementNS(ns, "path");
    p.setAttribute("d", path);
    svg.append(p);
    return svg;
  };
  const ICON = {
    close: "M19 6.41 17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z",
    gear: "M12 15.5A3.5 3.5 0 0 1 8.5 12 3.5 3.5 0 0 1 12 8.5a3.5 3.5 0 0 1 3.5 3.5 3.5 3.5 0 0 1-3.5 3.5m7.43-2.53c.04-.32.07-.64.07-.97s-.03-.66-.07-1l2.11-1.63c.19-.15.24-.42.12-.64l-2-3.46c-.12-.22-.39-.31-.61-.22l-2.49 1c-.52-.39-1.06-.73-1.69-.98l-.37-2.65A.506.506 0 0 0 14 2h-4c-.25 0-.46.18-.5.42l-.37 2.65c-.63.25-1.17.59-1.69.98l-2.49-1c-.22-.09-.49 0-.61.22l-2 3.46c-.13.22-.07.49.12.64L4.57 11c-.04.34-.07.67-.07 1s.03.65.07.97l-2.11 1.66c-.19.15-.25.42-.12.64l2 3.46c.12.22.39.3.61.22l2.49-1.01c.52.4 1.06.74 1.69.99l.37 2.65c.04.24.25.42.5.42h4c.25 0 .46-.18.5-.42l.37-2.65c.63-.26 1.17-.59 1.69-.99l2.49 1.01c.22.08.49 0 .61-.22l2-3.46c.12-.22.07-.49-.12-.64z",
    edit: "M20.71 7.04c.39-.39.39-1.04 0-1.41l-2.34-2.34c-.37-.39-1.02-.39-1.41 0l-1.84 1.83 3.75 3.75M3 17.25V21h3.75L17.81 9.93l-3.75-3.75z",
    window: "M6 2h12a2 2 0 0 1 2 2v16a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2m0 2v7h5V4H6m7 0v7h5V4h-5m-7 9v7h5v-7H6m7 0v7h5v-7h-5z",
    minus: "M19 13H5v-2h14z",
    plus: "M19 13h-6v6h-2v-6H5v-2h6V5h2v6h6z",
  };

  const fmtTemp = (t, digits = 1) =>
    t === null || t === undefined || isNaN(t) ? "–" : Number(t).toLocaleString("de-DE", { minimumFractionDigits: digits, maximumFractionDigits: digits });
  const toMin = (hhmm) => { const [a, b] = hhmm.split(":").map(Number); return a * 60 + b; };
  const fromMin = (m) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
  const clone = (o) => JSON.parse(JSON.stringify(o));
  const dayKey = (date) => DAYS[(date.getDay() + 6) % 7];

  function fmtUntil(iso) {
    if (!iso) return "";
    const d = new Date(iso);
    const now = new Date();
    const time = d.toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" });
    const sameDay = d.toDateString() === now.toDateString();
    const tomorrow = new Date(now.getTime() + 864e5).toDateString() === d.toDateString();
    if (sameDay) return time;
    if (tomorrow) return `morgen ${time}`;
    return `${d.toLocaleDateString("de-DE", { weekday: "short", day: "numeric", month: "numeric" })} ${time}`;
  }

  function fmtMinutes(m) {
    if (m < 60) return `${m} Min.`;
    const hours = m / 60;
    return `${hours.toLocaleString("de-DE")} Std.`;
  }

  // ------------------------------------------------------------------ CSS
  const CSS = `
  :host {
    --hp-komfort: #e8843c; --hp-komfort-ink: #2d1404;
    --hp-eco: #a3cdea; --hp-eco-ink: #0c2a3e;
    --hp-nacht: #34508f; --hp-nacht-ink: #ffffff;
    --hp-off: #c7d0d8; --hp-off-ink: #1d2730;
    --hp-bg: var(--primary-background-color, #fafafa);
    --hp-surface: var(--card-background-color, #fff);
    --hp-text: var(--primary-text-color, #1f1f1f);
    --hp-muted: var(--secondary-text-color, #6b6b6b);
    --hp-line: var(--divider-color, rgba(0,0,0,.12));
    --hp-accent: var(--primary-color, #03a9f4);
    --hp-safe-bottom: max(env(safe-area-inset-bottom, 0px), env(safe-area-max-inset-bottom, 0px));
    display: block; height: 100%; overflow-y: auto; background: var(--hp-bg); color: var(--hp-text);
    font-family: var(--ha-font-family-body, var(--primary-font-family, Roboto, system-ui, sans-serif));
    -webkit-font-smoothing: antialiased;
  }
  @media (prefers-color-scheme: dark) { :host { --hp-komfort: #e98f4c; --hp-eco: #8dbbdc; --hp-nacht: #4a68b0; --hp-off: #5a6670; --hp-off-ink: #f1f4f6; } }
  :host([dark]) { --hp-komfort: #e98f4c; --hp-eco: #8dbbdc; --hp-nacht: #4a68b0; --hp-off: #5a6670; --hp-off-ink: #f1f4f6; }
  * { box-sizing: border-box; }
  button { font: inherit; color: inherit; cursor: pointer; }
  button:focus-visible, input:focus-visible, select:focus-visible { outline: 2px solid var(--hp-accent); outline-offset: 2px; }
  .toolbar { position: sticky; top: 0; z-index: 2; display: flex; align-items: center; gap: 4px; height: var(--header-height, 56px);
    padding: 0 8px 0 4px; background: var(--app-header-background-color, var(--hp-surface)); color: var(--app-header-text-color, var(--hp-text));
    border-bottom: 1px solid var(--app-header-border-bottom, var(--hp-line)); }
  .toolbar h1 { flex: 1; margin: 0 0 0 12px; font-size: 20px; font-weight: 400; }
  .icon-btn { width: 44px; height: 44px; border: 0; background: none; border-radius: 50%; display: grid; place-items: center; }
  .icon-btn svg { width: 22px; height: 22px; fill: currentColor; }
  .icon-btn:hover { background: color-mix(in srgb, currentColor 8%, transparent); }
  main { max-width: 760px; margin: 0 auto; padding: 16px 16px 40px; }

  .mode-bar { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 4px 0 8px; }
  .mode-bar .txt { font-size: 14px; color: var(--hp-muted); line-height: 1.45; }
  .mode-bar.away { background: var(--hp-surface); border: 1px solid var(--hp-line); border-left: 4px solid var(--hp-nacht); border-radius: 12px; padding: 12px 12px 12px 14px; align-items: center; flex-wrap: wrap; }
  .mode-bar.away .txt { color: var(--hp-text); }
  .mode-bar.away .txt b { display: block; font-size: 16px; font-weight: 500; margin-bottom: 2px; }
  .mode-bar .acts { display: flex; gap: 8px; margin-left: auto; }
  .mode-note { margin: 10px 2px 0; font-size: 14px; color: var(--hp-muted); line-height: 1.45; }
  .levels-card { margin: 14px 0 4px; border: 1px solid var(--hp-line); border-radius: 14px; background: var(--hp-surface); overflow: hidden; }
  .lv-tabs { display: grid; grid-template-columns: repeat(3, 1fr); }
  .lv-tab { border: 0; padding: 12px 12px 10px; text-align: left; display: flex; flex-direction: column; gap: 2px; min-height: 60px; background: var(--hp-surface); opacity: .72; border-bottom: 1px solid var(--hp-line); }
  .lv-tab .nm { font-size: 14px; font-weight: 500; }
  .lv-tab .rg { font-size: 18px; font-weight: 300; font-variant-numeric: tabular-nums; }
  .lv-tab.komfort { background: var(--hp-komfort); color: var(--hp-komfort-ink); }
  .lv-tab.eco { background: var(--hp-eco); color: var(--hp-eco-ink); }
  .lv-tab.nacht { background: var(--hp-nacht); color: var(--hp-nacht-ink); }
  .lv-tab[aria-selected="true"] { opacity: 1; box-shadow: inset 0 -3px 0 var(--hp-text); }
  .lv-rows { padding: 0 14px; }
  .lv-rows .stepper:last-child { border-bottom: 0; }
  .stack { grid-column: 1; list-style: none; margin: 0; padding: 0; font-size: 14px; line-height: 1.4; }
  .stack li { display: flex; align-items: baseline; gap: 8px; }
  .stack li .dot { width: 10px; height: 10px; border-radius: 3px; flex: none; align-self: center; }
  .stack li.on { color: var(--hp-text); }
  .stack li.on.alert { color: var(--error-color, #c62828); }
  .stack li.off { color: var(--hp-muted); font-size: 13px; padding-left: 18px; }
  .stack li.off s { text-decoration-thickness: 1px; }
  .stack li.off .why { font-style: normal; }

  .room { padding: 22px 0 20px; border-bottom: 1px solid var(--hp-line); }
  .room:first-of-type { margin-top: 8px; }
  .room-head { display: grid; grid-template-columns: 1fr auto; gap: 4px 16px; align-items: end; }
  .room-name { margin: 0; font-size: 18px; font-weight: 500; }
  .temps { grid-column: 2; grid-row: 1 / span 2; text-align: right; }
  .temp-now { font-size: 44px; font-weight: 300; line-height: 1; letter-spacing: -0.02em; font-variant-numeric: tabular-nums; }
  .temp-now small { font-size: 22px; font-weight: 300; vertical-align: top; margin-left: 1px; }
  .temp-target { font-size: 13px; color: var(--hp-muted); margin-top: 4px; font-variant-numeric: tabular-nums; }
  .room-actions { display: flex; flex-wrap: wrap; gap: 8px; margin: 14px 0 16px; }
  .btn { border: 1px solid var(--hp-line); background: var(--hp-surface); border-radius: 10px; padding: 0 14px; min-height: 40px; font-size: 14px; display: inline-flex; align-items: center; gap: 6px; }
  .btn svg { width: 18px; height: 18px; fill: currentColor; }
  .btn.primary { background: var(--hp-text); color: var(--hp-surface); border-color: transparent; font-weight: 500; }
  .btn.danger { color: var(--error-color, #c62828); }
  .btn[disabled] { opacity: .5; cursor: default; }
  .btn.quiet { border-color: transparent; background: none; padding: 0 8px; color: var(--hp-muted); }

  .week { display: grid; grid-template-columns: 26px 1fr; gap: 4px 8px; align-items: center; }
  .week .dl { font-size: 12px; color: var(--hp-muted); }
  .week .dl.today { color: var(--hp-text); font-weight: 600; }
  .band { position: relative; height: 18px; border-radius: 4px; overflow: hidden; background: var(--hp-off); border: 0; padding: 0; display: block; width: 100%; }
  .band:hover { filter: brightness(1.04); }
  .week.paused .band { opacity: .38; }
  .week .band { transition: opacity .2s; }
  .band.today { height: 26px; }
  .seg { position: absolute; top: 0; bottom: 0; }
  .seg.komfort { background: var(--hp-komfort); } .seg.eco { background: var(--hp-eco); } .seg.nacht { background: var(--hp-nacht); }
  .now { position: absolute; top: -2px; bottom: -2px; width: 2px; margin-left: -1px; background: var(--hp-text); box-shadow: 0 0 0 1.5px var(--hp-surface); }
  .ticks { grid-column: 2; display: flex; justify-content: space-between; font-size: 11px; color: var(--hp-muted); font-variant-numeric: tabular-nums; margin-top: 2px; }
  .legend { display: flex; gap: 14px; margin-top: 10px; font-size: 12px; color: var(--hp-muted); flex-wrap: wrap; }
  .legend span { display: inline-flex; align-items: center; gap: 6px; }
  .legend i { width: 12px; height: 12px; border-radius: 3px; display: inline-block; }

  .empty { padding: 32px 4px; }
  .empty h2 { font-size: 20px; font-weight: 400; margin: 0 0 8px; }
  .empty p { color: var(--hp-muted); margin: 0 0 16px; line-height: 1.5; max-width: 52ch; }
  .add-room { margin-top: 20px; }
  footer { text-align: center; font-size: 12px; color: var(--hp-muted); padding: 24px 0 calc(8px + var(--hp-safe-bottom)); }

  /* Blatt (eigener Dialog) */
  .scrim { position: fixed; inset: 0; z-index: 10; background: rgba(0,0,0,.42); display: flex; align-items: flex-end; justify-content: center; }
  .sheet { background: var(--hp-surface); color: var(--hp-text); width: 100%; max-width: 640px; max-height: 92vh; max-height: 92dvh; display: flex; flex-direction: column;
    border-radius: 18px 18px 0 0; animation: rise .22s cubic-bezier(.2,.8,.2,1); }
  @media (min-width: 700px) { .scrim { align-items: center; } .sheet { border-radius: 16px; max-height: 86vh; } }
  @media (prefers-reduced-motion: reduce) { .sheet { animation: none; } }
  @keyframes rise { from { transform: translateY(24px); opacity: .4; } to { transform: none; opacity: 1; } }
  .sheet-head { display: flex; align-items: center; gap: 8px; padding: 10px 8px 6px 20px; }
  .sheet-head h2 { flex: 1; margin: 0; font-size: 18px; font-weight: 500; }
  .sheet-body { overflow-y: auto; padding: 4px 20px 20px; flex: 1; overscroll-behavior: contain; }
  .sheet-foot { display: flex; gap: 10px; justify-content: flex-end; padding: 12px 20px calc(12px + var(--hp-safe-bottom)); border-top: 1px solid var(--hp-line); }
  .sheet-foot .btn { min-height: 44px; }
  .field { display: block; margin: 18px 0 0; }
  .field > .lbl { display: block; font-size: 14px; color: var(--hp-muted); margin-bottom: 8px; }
  .field input[type=text], .field input[type=date], .field input[type=time], .field select {
    width: 100%; min-height: 44px; padding: 0 12px; border-radius: 10px; border: 1px solid var(--hp-line); background: var(--hp-bg); color: var(--hp-text); font: inherit; font-size: 16px; }
  .row2 { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
  .hint { font-size: 13px; color: var(--hp-muted); line-height: 1.45; margin: 6px 0 0; }
  .stepper { display: flex; align-items: center; justify-content: space-between; gap: 10px; min-height: 52px; border-bottom: 1px solid var(--hp-line); }
  .stepper .name { display: flex; align-items: center; gap: 10px; font-size: 15px; }
  .stepper .ctrl { display: flex; align-items: center; gap: 4px; }
  .stepper .val { min-width: 64px; text-align: center; font-size: 18px; font-variant-numeric: tabular-nums; }
  .round { width: 40px; height: 40px; border-radius: 50%; border: 1px solid var(--hp-line); background: var(--hp-surface); display: grid; place-items: center; padding: 0; }
  .round svg { width: 18px; height: 18px; fill: currentColor; }
  .swatch { width: 14px; height: 14px; border-radius: 4px; display: inline-block; }
  .swatch.komfort { background: var(--hp-komfort); } .swatch.eco { background: var(--hp-eco); } .swatch.nacht { background: var(--hp-nacht); }
  .choices { display: flex; flex-wrap: wrap; gap: 8px; }
  .chip { border: 1px solid var(--hp-line); background: var(--hp-surface); border-radius: 10px; min-height: 44px; padding: 0 14px; font-size: 15px; }
  .chip[aria-pressed="true"] { border-color: var(--hp-text); box-shadow: inset 0 0 0 1px var(--hp-text); font-weight: 500; }
  .check { display: flex; align-items: center; gap: 12px; min-height: 48px; border-bottom: 1px solid var(--hp-line); font-size: 15px; }
  .check input { width: 20px; height: 20px; accent-color: var(--hp-accent); }

  /* Tageseditor */
  .editor-bar { position: relative; height: 84px; margin: 22px 0 0; border-radius: 10px; overflow: visible; touch-action: none; user-select: none; -webkit-user-select: none; }
  .editor-bar .blk { position: absolute; top: 0; bottom: 0; border: 0; padding: 0 0 0 8px; text-align: left; display: flex; flex-direction: column; justify-content: center; overflow: hidden; font-size: 13px; line-height: 1.25; }
  .editor-bar .blk:first-child { border-radius: 10px 0 0 10px; }
  .editor-bar .blk.last { border-radius: 0 10px 10px 0; }
  .editor-bar .blk:first-child.last { border-radius: 10px; }
  .blk.komfort { background: var(--hp-komfort); color: var(--hp-komfort-ink); }
  .blk.eco { background: var(--hp-eco); color: var(--hp-eco-ink); }
  .blk.nacht { background: var(--hp-nacht); color: var(--hp-nacht-ink); }
  .blk b { font-weight: 600; font-size: 14px; }
  .blk[aria-pressed="true"] { box-shadow: inset 0 0 0 3px var(--hp-text); z-index: 1; }
  .handle { position: absolute; top: -10px; bottom: -10px; width: 36px; margin-left: -18px; z-index: 3; display: flex; justify-content: center; cursor: ew-resize; touch-action: none; }
  .handle::before { content: ""; width: 4px; border-radius: 2px; background: var(--hp-text); box-shadow: 0 0 0 2px var(--hp-surface); }
  .handle .tip { position: absolute; top: -26px; font-size: 12px; background: var(--hp-text); color: var(--hp-surface); padding: 2px 6px; border-radius: 6px; font-variant-numeric: tabular-nums; white-space: nowrap; opacity: 0; transition: opacity .12s; pointer-events: none; }
  .handle.drag .tip, .handle:focus-visible .tip { opacity: 1; }
  .editor-ticks { display: flex; justify-content: space-between; font-size: 11px; color: var(--hp-muted); margin-top: 8px; font-variant-numeric: tabular-nums; }
  .detail { margin-top: 22px; padding-top: 16px; border-top: 1px solid var(--hp-line); }
  .detail-time { display: flex; align-items: center; justify-content: space-between; gap: 8px; font-size: 22px; font-weight: 300; font-variant-numeric: tabular-nums; }
  .detail-time .start { display: flex; align-items: center; gap: 6px; }
  .levels { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; margin-top: 14px; }
  .levels button { border: 0; border-radius: 12px; min-height: 64px; display: flex; flex-direction: column; align-items: flex-start; justify-content: center; padding: 8px 12px; font-size: 14px; }
  .levels button span { font-size: 18px; font-weight: 300; font-variant-numeric: tabular-nums; }
  .levels button.komfort { background: var(--hp-komfort); color: var(--hp-komfort-ink); }
  .levels button.eco { background: var(--hp-eco); color: var(--hp-eco-ink); }
  .levels button.nacht { background: var(--hp-nacht); color: var(--hp-nacht-ink); }
  .levels button[aria-pressed="true"] { box-shadow: 0 0 0 3px var(--hp-surface), 0 0 0 5px var(--hp-text); }
  .detail-actions { display: flex; gap: 8px; margin-top: 14px; flex-wrap: wrap; }
  .days { display: grid; grid-template-columns: repeat(7, 1fr); gap: 6px; }
  .days button { min-height: 44px; border-radius: 10px; border: 1px solid var(--hp-line); background: var(--hp-surface); padding: 0; font-size: 14px; }
  .days button[aria-pressed="true"] { background: var(--hp-text); color: var(--hp-surface); border-color: transparent; }
  .days button[disabled] { opacity: 1; background: color-mix(in srgb, var(--hp-text) 10%, var(--hp-surface)); color: var(--hp-muted); border-color: transparent; cursor: default; text-decoration: underline; text-underline-offset: 3px; }

  .confirm { max-width: 420px; border-radius: 16px; margin: 16px; }
  .confirm .sheet-body p { margin: 4px 0 0; line-height: 1.5; }
  .toast { position: fixed; left: 50%; bottom: calc(20px + var(--hp-safe-bottom)); transform: translateX(-50%); z-index: 20; background: var(--hp-text); color: var(--hp-surface);
    padding: 12px 16px; border-radius: 12px; font-size: 14px; max-width: calc(100% - 32px); box-shadow: 0 6px 24px rgba(0,0,0,.25); }
  `;

  // ------------------------------------------------------------ Komponente
  class HeizplanPanel extends HTMLElement {
    constructor() {
      super();
      this.attachShadow({ mode: "open" });
      this._data = null;
      this._roomsKey = "";
      this._roomEls = new Map();
      this._sheet = null;
    }

    set hass(hass) {
      const first = !this._hass;
      this._hass = hass;
      if (first) this._init();
      if (hass.themes && hass.themes.darkMode !== undefined) this.toggleAttribute("dark", !!hass.themes.darkMode);
      if (this._menuBtn) { this._menuBtn.hass = hass; }
      // Raumtemperaturen kommen über hass, nicht über den Heizplan-Kanal
      if (this._data && this._built) {
        const key = this._data.rooms.map((r) => hass.states[r.climate]).filter(Boolean)
          .map((s) => `${s.attributes.current_temperature}/${s.attributes.temperature}`).join("|");
        if (key !== this._statesKey) { this._statesKey = key; this._updateStatus(); }
      }
    }
    get hass() { return this._hass; }
    set narrow(v) { this._narrow = v; if (this._menuBtn) this._menuBtn.narrow = v; }
    set panel(v) { this._panel = v; }

    connectedCallback() {
      this._timer = setInterval(() => this._updateStatus(), 30000);
    }
    disconnectedCallback() {
      clearInterval(this._timer);
      if (this._unsub) { this._unsub.then((u) => u()).catch(() => {}); this._unsub = null; this._initDone = false; }
    }

    _init() {
      if (this._initDone) return;
      this._initDone = true;
      const root = this.shadowRoot;
      root.replaceChildren();
      root.append(h("style", { text: CSS }));
      this._menuBtn = document.createElement("ha-menu-button");
      this._menuBtn.hass = this._hass;
      this._menuBtn.narrow = this._narrow;
      const toolbar = h("div", { class: "toolbar" },
        this._menuBtn,
        h("h1", { text: "Heizung" }),
        h("button", { class: "icon-btn", title: "Einstellungen", "aria-label": "Einstellungen", onclick: () => this._openSettings() }, svgIcon(ICON.gear)),
      );
      this._main = h("main");
      root.append(toolbar, this._main);
      this._main.append(h("p", { class: "mode-note", text: "Lade Heizplan …" }));
      this._unsub = this._hass.connection.subscribeMessage((msg) => this._onData(msg), { type: "heizplan/subscribe" });
      this._unsub.catch((err) => {
        this._main.replaceChildren(h("div", { class: "empty" },
          h("h2", { text: "Heizplan antwortet nicht" }),
          h("p", { text: `Die Erweiterung ist nicht geladen (${err && err.message ? err.message : err}). Einstellungen → Geräte & Dienste → Heizplan prüfen und Home Assistant neu starten.` })));
      });
    }

    _onData(data) {
      this._data = data;
      const key = JSON.stringify([data.rooms, data.settings]);
      if (key !== this._roomsKey || !this._built) {
        this._roomsKey = key;
        const scroll = this.scrollTop;
        this._build();
        this.scrollTop = scroll;
      } else {
        this._updateStatus();
      }
    }

    // ---------------------------------------------------------- Aufbau
    _build() {
      const d = this._data;
      this._built = true;
      this._roomEls.clear();
      const main = this._main;
      main.replaceChildren();

      this._modeBar = h("div", { class: "mode-bar" });
      main.append(this._modeBar);
      if (d.rooms.length) main.append(this._buildLevels());

      if (!d.rooms.length) {
        main.append(h("div", { class: "empty" },
          h("h2", { text: "Noch kein Raum angelegt" }),
          h("p", { text: "Lege für jedes Thermostat einen Raum an. Du bekommst einen fertigen Wochenplan, den du danach anpasst." }),
          h("button", { class: "btn primary", onclick: () => this._openRoom(null) }, "Raum anlegen")));
      } else {
        for (const room of d.rooms) main.append(this._buildRoom(room));
        main.append(h("button", { class: "btn add-room", onclick: () => this._openRoom(null) }, svgIcon(ICON.plus), "Raum hinzufügen"));
      }
      main.append(h("footer", { text: `Heizplan ${d.version}` }));
      this._updateStatus();
    }

    _buildLevels() {
      const d = this._data;
      if (!this._levelTab) this._levelTab = "komfort";
      const rows = h("div", { class: "lv-rows" });
      const tabs = LEVELS.map((l) => {
        const temps = d.rooms.map((r) => r.levels[l]);
        const lo = Math.min(...temps), hi = Math.max(...temps);
        const range = lo === hi ? `${fmtTemp(lo)}°` : `${fmtTemp(lo)}–${fmtTemp(hi)}°`;
        return h("button", { class: `lv-tab ${l}`, role: "tab", "aria-selected": String(l === this._levelTab), onclick: () => {
          this._levelTab = l;
          tabs.forEach((t, i) => t.setAttribute("aria-selected", String(LEVELS[i] === l)));
          fill();
        } }, h("span", { class: "nm", text: LEVEL_NAME[l] }), h("span", { class: "rg", text: range }));
      });
      const fill = () => {
        const l = this._levelTab;
        rows.replaceChildren(...d.rooms.map((room) => this._stepper(room.name, room.levels[l], {}, (v) => this._queueLevel(room, l, v))));
      };
      fill();
      return h("section", { class: "levels-card", "aria-label": "Temperaturen der Stufen" },
        h("div", { class: "lv-tabs", role: "tablist" }, tabs), rows);
    }

    _queueLevel(room, level, value) {
      this._pendingLevels = this._pendingLevels || {};
      const cur = this._pendingLevels[room.id] || { ...room.levels };
      cur[level] = value;
      this._pendingLevels[room.id] = cur;
      clearTimeout(this._levelTimer);
      this._levelTimer = setTimeout(async () => {
        const pending = this._pendingLevels; this._pendingLevels = {};
        for (const [id, levels] of Object.entries(pending)) {
          const r = this._data.rooms.find((x) => x.id === id);
          if (r) await this._call({ type: "heizplan/room/save", room: { ...r, levels } }).catch(() => {});
        }
      }, 700);
    }

    _buildRoom(room) {
      const els = {};
      els.state = h("ul", { class: "stack", "aria-label": "Was gerade gilt" });
      els.now = h("div", { class: "temp-now" });
      els.target = h("div", { class: "temp-target" });
      els.actions = h("div", { class: "room-actions" });
      els.bands = {};
      els.labels = {};
      const week = h("div", { class: "week" });
      els.week = week;
      for (const day of DAYS) {
        const label = h("div", { class: "dl", text: DAY_SHORT[day] });
        const band = h("button", { class: "band", "aria-label": `${DAY_LONG[day]} bearbeiten`, onclick: () => this._openDay(room.id, day) });
        for (const seg of this._segments(room.week[day])) {
          band.append(h("div", { class: `seg ${seg.level}`, style: `left:${seg.from / 14.4}%;width:${(seg.to - seg.from) / 14.4}%` }));
        }
        els.bands[day] = band;
        els.labels[day] = label;
        week.append(label, band);
      }
      week.append(h("div"), h("div", { class: "ticks" }, ["0", "6", "12", "18", "24"].map((t) => h("span", { text: t }))));
      const section = h("section", { class: "room" },
        h("div", { class: "room-head" },
          h("h2", { class: "room-name", text: room.name }),
          h("div", { class: "temps" }, els.now, els.target),
          els.state),
        els.actions,
        week,
        h("div", { class: "legend" }, LEVELS.map((l) => h("span", {}, h("i", { style: `background:var(--hp-${l})` }), `${LEVEL_NAME[l]} ${fmtTemp(room.levels[l])}°`))));
      els.section = section;
      this._roomEls.set(room.id, els);
      return section;
    }

    _segments(blocks) {
      return blocks.map((b, i) => ({
        level: b.level,
        from: toMin(b.start),
        to: i + 1 < blocks.length ? toMin(blocks[i + 1].start) : 1440,
      }));
    }

    _updateStatus() {
      const d = this._data;
      if (!d || !this._built) return;
      this._renderModeBar();

      const now = new Date();
      const today = dayKey(now);
      const nowPct = (now.getHours() * 60 + now.getMinutes()) / 14.4;
      for (const room of d.rooms) {
        const els = this._roomEls.get(room.id);
        if (!els) continue;
        const st = d.status[room.id] || {};
        const climate = this._hass.states[room.climate];
        const current = climate ? climate.attributes.current_temperature : st.current;
        const target = climate ? climate.attributes.temperature : st.target;
        if (current === null || current === undefined) {
          els.now.replaceChildren(document.createTextNode("–"));
        } else {
          els.now.replaceChildren(document.createTextNode(fmtTemp(current)), h("small", { text: "°" }));
        }
        els.target.textContent = target === undefined || target === null ? "" : `Ziel ${fmtTemp(target)} °C`;

        els.state.replaceChildren(...this._stackItems(st));

        els.actions.replaceChildren(
          ["boost", "manual"].includes(st.kind)
            ? h("button", { class: "btn primary", onclick: (e) => this._resume(room, e.currentTarget) }, "Zurück zum Plan")
            : h("button", { class: "btn", onclick: () => this._openBoost(room), disabled: !st.available || ["window", "away"].includes(st.kind) }, "Boost"),
          h("button", { class: "btn quiet", onclick: () => this._openRoom(room) }, svgIcon(ICON.edit), "Raum bearbeiten"));

        els.week.classList.toggle("paused", st.kind !== "plan" && st.available !== false);
        for (const day of DAYS) {
          const isToday = day === today;
          els.bands[day].classList.toggle("today", isToday);
          els.labels[day].classList.toggle("today", isToday);
          let line = els.bands[day].querySelector(".now");
          if (isToday) {
            if (!line) { line = h("div", { class: "now" }); els.bands[day].append(line); }
            line.style.left = `${nowPct}%`;
          } else if (line) line.remove();
        }
      }
    }

    _renderModeBar() {
      const m = this._data.mode;
      const bar = this._modeBar;
      if (m.type === "away") {
        bar.className = "mode-bar away";
        const end = m.until ? `bis ${fmtUntil(m.until)}, danach wieder nach Plan` : "bis auf Weiteres";
        bar.replaceChildren(
          h("div", { class: "txt" }, h("b", { text: `Abwesend: alle Räume ${fmtTemp(m.temp)} °C` }), end),
          h("div", { class: "acts" },
            h("button", { class: "btn", onclick: () => this._openAway() }, "Ändern"),
            h("button", { class: "btn primary", onclick: (e) => this._call({ type: "heizplan/mode", mode: "plan" }, e.currentTarget) }, "Beenden")));
      } else {
        bar.className = "mode-bar";
        bar.replaceChildren(
          h("div", { class: "txt", text: "Alle Räume folgen ihrem Wochenplan." }),
          h("div", { class: "acts" }, h("button", { class: "btn", onclick: () => this._openAway() }, "Abwesend …")));
      }
    }

    _layerText(l) {
      const until = l.until ? ` bis ${fmtUntil(l.until)}` : "";
      switch (l.kind) {
        case "window": return "Fenster offen: Heizung aus";
        case "away": return `Abwesend ${fmtTemp(l.temp)} °C${l.until ? until : ", bis auf Weiteres"}`;
        case "boost": return `Boost ${fmtTemp(l.temp)} °C${until}`;
        case "manual": return `Von Hand ${fmtTemp(l.temp)} °C${until}`;
        default: return `${LEVEL_NAME[l.level] || "Plan"} ${fmtTemp(l.temp)} °C${until}`;
      }
    }

    _layerColor(l) {
      if (l.kind === "plan") return `var(--hp-${l.level})`;
      if (l.kind === "window") return "var(--error-color, #c62828)";
      if (l.kind === "boost") return "var(--hp-komfort)";
      if (l.kind === "away") return "var(--hp-off)";
      return "var(--hp-muted)";
    }

    _stackItems(st) {
      if (!st || st.available === undefined) return [];
      if (!st.available) return [h("li", { class: "on alert" }, h("span", { text: "Thermostat nicht erreichbar" }))];
      const active = { kind: st.kind, temp: st.desired, level: st.level, until: st.until };
      const items = [h("li", { class: `on ${st.kind === "window" ? "alert" : ""}` },
        h("span", { class: "dot", style: `background:${this._layerColor(active)}` }),
        h("span", { text: this._layerText(active) + (st.window_pending ? " (Fenster offen, gleich aus)" : "") }))];
      for (const l of st.below || []) {
        items.push(h("li", { class: "off", text: `ruht: ${this._layerText(l)}` }));
      }
      return items;
    }

    // ---------------------------------------------------------- Aktionen
    async _call(msg, btn) {
      if (btn) btn.disabled = true;
      try {
        return await this._hass.callWS(msg);
      } catch (err) {
        this._toast(err && err.message ? err.message : "Das hat nicht geklappt.");
        throw err;
      } finally {
        if (btn && btn.isConnected) btn.disabled = false;
      }
    }

    _toast(text) {
      if (this._toastEl) this._toastEl.remove();
      this._toastEl = h("div", { class: "toast", role: "status", text });
      if (this._sheet) this._toastEl.style.bottom = "calc(84px + var(--hp-safe-bottom))";
      this.shadowRoot.append(this._toastEl);
      const el = this._toastEl;
      setTimeout(() => el.remove(), 3500);
    }

    async _resume(room, btn) {
      await this._call({ type: "heizplan/resume", room_id: room.id }, btn);
    }

    // ------------------------------------------------------------ Blätter
    _openSheet({ title, body, foot, guard, cls }) {
      this._closeSheet(true);
      if (this._toastEl) { this._toastEl.remove(); this._toastEl = null; }
      const close = async () => {
        if (guard && guard()) {
          const ok = await this._confirm("Änderungen verwerfen?", "Du hast etwas geändert, das noch nicht gespeichert ist.", "Verwerfen");
          if (!ok) return;
        }
        this._closeSheet(true);
      };
      const sheet = h("div", { class: `sheet ${cls || ""}`, role: "dialog", "aria-modal": "true", "aria-label": title },
        h("div", { class: "sheet-head" },
          h("h2", { text: title }),
          h("button", { class: "icon-btn", "aria-label": "Schließen", onclick: close }, svgIcon(ICON.close))),
        h("div", { class: "sheet-body" }, body),
        foot ? h("div", { class: "sheet-foot" }, foot) : null);
      const scrim = h("div", { class: "scrim" }, sheet);
      scrim.addEventListener("click", (e) => { if (e.target === scrim) { if (guard) close(); else this._closeSheet(true); } });
      this._keyHandler = (e) => { if (e.key === "Escape") close(); };
      window.addEventListener("keydown", this._keyHandler);
      this.shadowRoot.append(scrim);
      this._sheet = scrim;
      this._sheetClose = close;
      const focusable = sheet.querySelector(".sheet-body button, .sheet-body input, .sheet-body select");
      if (focusable && !("ontouchstart" in window)) focusable.focus({ preventScroll: true });
      return close;
    }

    _closeSheet() {
      if (this._sheet) { this._sheet.remove(); this._sheet = null; }
      if (this._keyHandler) { window.removeEventListener("keydown", this._keyHandler); this._keyHandler = null; }
    }

    _confirm(title, text, okLabel = "OK", danger = false) {
      return new Promise((resolve) => {
        const done = (v) => { scrim.remove(); resolve(v); };
        const sheet = h("div", { class: "sheet confirm", role: "alertdialog", "aria-modal": "true", "aria-label": title },
          h("div", { class: "sheet-head" }, h("h2", { text: title })),
          h("div", { class: "sheet-body" }, h("p", { text })),
          h("div", { class: "sheet-foot" },
            h("button", { class: "btn", onclick: () => done(false) }, "Abbrechen"),
            h("button", { class: `btn primary ${danger ? "danger" : ""}`, onclick: () => done(true) }, okLabel)));
        const scrim = h("div", { class: "scrim", style: "align-items:center;z-index:15" }, sheet);
        scrim.addEventListener("click", (e) => { if (e.target === scrim) done(false); });
        this.shadowRoot.append(scrim);
        sheet.querySelector(".btn.primary").focus();
      });
    }

    _stepper(label, value, { step = 0.5, min = 5, max = 30, unit = "°C", swatch, format } = {}, onChange) {
      let v = value;
      const fmt = format || ((x) => `${fmtTemp(x)} ${unit}`);
      const val = h("span", { class: "val", text: fmt(v) });
      const set = (nv) => { v = Math.min(max, Math.max(min, Math.round(nv / step) * step)); val.textContent = fmt(v); onChange(v); };
      return h("div", { class: "stepper" },
        h("span", { class: "name" }, swatch ? h("span", { class: `swatch ${swatch}` }) : null, label),
        h("span", { class: "ctrl" },
          h("button", { class: "round", "aria-label": `${label} verringern`, onclick: () => set(v - step) }, svgIcon(ICON.minus)),
          val,
          h("button", { class: "round", "aria-label": `${label} erhöhen`, onclick: () => set(v + step) }, svgIcon(ICON.plus))));
    }

    // ---- Boost
    _openBoost(room) {
      const st = { minutes: 60, temp: room.levels.komfort };
      const chips = BOOST_MINUTES.map((m) => {
        const b = h("button", { class: "chip", "aria-pressed": String(m === st.minutes), onclick: () => {
          st.minutes = m; chips.forEach((c) => c.setAttribute("aria-pressed", String(c === b)));
        } }, fmtMinutes(m));
        return b;
      });
      const start = h("button", { class: "btn primary", onclick: async (e) => {
        await this._call({ type: "heizplan/boost", room_id: room.id, minutes: st.minutes, temp: st.temp }, e.currentTarget);
        this._closeSheet();
      } }, "Boost starten");
      this._openSheet({
        title: `Boost: ${room.name}`,
        body: [
          h("div", { class: "field" }, h("span", { class: "lbl", text: "Wie lange?" }), h("div", { class: "choices" }, chips)),
          h("div", { class: "field" }, this._stepper("Temperatur", st.temp, {}, (v) => { st.temp = v; })),
          h("p", { class: "hint", text: "Danach gilt wieder der Wochenplan." }),
        ],
        foot: [h("button", { class: "btn", onclick: () => this._closeSheet() }, "Abbrechen"), start],
      });
    }

    // ---- Abwesend
    _openAway() {
      const m = this._data.mode;
      const active = m.type === "away";
      const st = {
        temp: active ? m.temp : this._data.settings.away_temp,
        how: active && m.until ? "until" : "open",
        hours: 24,
      };
      const pad = (n) => String(n).padStart(2, "0");
      const dflt = active && m.until ? new Date(m.until) : new Date(Date.now() + 864e5 * 7);
      if (!(active && m.until)) dflt.setHours(16, 0, 0, 0);
      const dateIn = h("input", { type: "date", value: `${dflt.getFullYear()}-${pad(dflt.getMonth() + 1)}-${pad(dflt.getDate())}`, autocomplete: "off", "data-lpignore": "true" });
      const timeIn = h("input", { type: "time", value: `${pad(dflt.getHours())}:${pad(dflt.getMinutes())}`, step: "900", autocomplete: "off", "data-lpignore": "true" });
      const initial = () => JSON.stringify([st, dateIn.value, timeIn.value]);
      const start0 = initial();

      const DUR = [[3, "3 Std."], [6, "6 Std."], [24, "1 Tag"], [72, "3 Tage"], [168, "1 Woche"], [336, "2 Wochen"]];
      const durEnd = h("p", { class: "hint" });
      const showDurEnd = () => { durEnd.textContent = `Endet ${fmtUntil(new Date(Date.now() + st.hours * 36e5).toISOString())}.`; };
      const durChips = DUR.map(([hrs, label]) => {
        const b = h("button", { class: "chip", "aria-pressed": String(hrs === st.hours), onclick: () => {
          st.hours = hrs; durChips.forEach((c) => c.setAttribute("aria-pressed", String(c === b))); showDurEnd();
        } }, label);
        return b;
      });
      showDurEnd();
      const panes = {
        open: h("p", { class: "hint", text: "Gilt, bis du es beendest." }),
        duration: h("div", {}, h("div", { class: "choices" }, durChips), durEnd),
        until: h("div", { class: "row2" },
          h("label", { class: "field", style: "margin-top:0" }, h("span", { class: "lbl", text: "Zurück am" }), dateIn),
          h("label", { class: "field", style: "margin-top:0" }, h("span", { class: "lbl", text: "um" }), timeIn)),
      };
      const paneBox = h("div", { style: "margin-top:12px" });
      const howOpts = [["open", "Bis auf Weiteres"], ["duration", "Für eine Dauer"], ["until", "Bis Zeitpunkt"]];
      const howBtns = howOpts.map(([k, label]) => h("button", { class: "chip", "aria-pressed": String(k === st.how), onclick: () => {
        st.how = k; howBtns.forEach((b, i) => b.setAttribute("aria-pressed", String(howOpts[i][0] === k))); paneBox.replaceChildren(panes[k]);
      } }, label));
      paneBox.replaceChildren(panes[st.how]);

      const go = h("button", { class: "btn primary", onclick: async (e) => {
        let until = null;
        if (st.how === "duration") until = new Date(Date.now() + st.hours * 36e5);
        if (st.how === "until") {
          if (!dateIn.value || !timeIn.value) { this._toast("Bitte Datum und Uhrzeit angeben."); return; }
          until = new Date(`${dateIn.value}T${timeIn.value}`);
          if (until <= new Date()) { this._toast("Der Zeitpunkt muss in der Zukunft liegen."); return; }
        }
        await this._call({ type: "heizplan/mode", mode: "away", temp: st.temp, until: until ? until.toISOString() : null }, e.currentTarget);
        this._closeSheet();
      } }, active ? "Übernehmen" : "Abwesend starten");

      this._openSheet({
        title: "Abwesend",
        guard: () => initial() !== start0,
        body: [
          h("div", { class: "field" },
            this._stepper("Alle Räume auf", st.temp, {}, (v) => { st.temp = v; }),
            h("p", { class: "hint", text: "15 bis 16 °C für ein paar Tage, 14 °C für längere Zeit. 7 °C nur als Frostschutz, wenn die Wohnung länger leer steht." })),
          h("div", { class: "field" }, h("span", { class: "lbl", text: "Wie lange?" }), h("div", { class: "choices" }, howBtns), paneBox),
          h("p", { class: "hint", text: "Ein offenes Fenster schaltet die Heizung trotzdem aus. Boost und Hand-Änderungen ruhen, solange Abwesend gilt." }),
        ],
        foot: [h("button", { class: "btn", onclick: () => this._sheetClose() }, "Abbrechen"), go],
      });
    }

    // ---- Einstellungen
    _openSettings() {
      if (!this._data) return;
      const s = clone(this._data.settings);
      const initial = JSON.stringify(s);
      const save = h("button", { class: "btn primary", onclick: async (e) => {
        await this._call({ type: "heizplan/settings", settings: { manual_hours: s.manual_hours, window_delay: s.window_delay } }, e.currentTarget);
        this._closeSheet();
        this._toast("Einstellungen gespeichert");
      } }, "Speichern");
      this._openSheet({
        title: "Einstellungen",
        guard: () => JSON.stringify(s) !== initial,
        body: [
          h("div", { class: "field" },
            this._stepper("Hand-Änderung gilt", s.manual_hours, { step: 0.5, min: 0.5, max: 12, format: (x) => `${x.toLocaleString("de-DE")} Std.` }, (v) => { s.manual_hours = v; }),
            h("p", { class: "hint", text: "Dreht jemand am Thermostat, gilt diese Temperatur so lange. Danach wieder der Wochenplan." })),
          h("div", { class: "field" },
            this._stepper("Fenster-Wartezeit", s.window_delay, { step: 15, min: 0, max: 600, format: (x) => `${x} s` }, (v) => { s.window_delay = v; }),
            h("p", { class: "hint", text: "So lange muss ein Fenster offen sein, bis die Heizung im Raum ausgeht. Kurzes Lüften bleibt so ohne Wirkung." })),
        ],
        foot: [h("button", { class: "btn", onclick: () => this._sheetClose() }, "Abbrechen"), save],
      });
    }

    // ---- Raum anlegen / bearbeiten
    _openRoom(room) {
      const isNew = !room;
      const used = new Set(this._data.rooms.filter((r) => !room || r.id !== room.id).map((r) => r.climate));
      const climates = Object.values(this._hass.states)
        .filter((s) => s.entity_id.startsWith("climate.") && !used.has(s.entity_id))
        .sort((a, b) => (a.attributes.friendly_name || "").localeCompare(b.attributes.friendly_name || "", "de"));
      if (isNew && !climates.length) { this._toast("Alle Thermostate sind schon einem Raum zugeordnet."); return; }
      const windows = Object.values(this._hass.states)
        .filter((s) => s.entity_id.startsWith("binary_sensor.") && ["window", "door", "opening", "garage_door"].includes(s.attributes.device_class))
        .sort((a, b) => (a.attributes.friendly_name || "").localeCompare(b.attributes.friendly_name || "", "de"));
      const r = room ? clone(room) : {
        id: null, name: "", climate: climates[0].entity_id, windows: [], levels: { ...(this._data.rooms[0] ? this._data.rooms[0].levels : DEFAULT_LEVELS) }, week: null,
      };
      const nameOf = (id) => { const s = this._hass.states[id]; return (s && s.attributes.friendly_name) || id; };
      if (isNew) r.name = nameOf(r.climate).replace(/^(Heizung|Thermostat)\s+/i, "");
      const initial = JSON.stringify(r);

      const nameIn = h("input", { type: "text", value: r.name, maxlength: "40", autocomplete: "off", "data-lpignore": "true", "data-1p-ignore": "true", spellcheck: "false" });
      nameIn.addEventListener("input", () => { r.name = nameIn.value; });
      const sel = h("select", {}, climates.map((c) => h("option", { value: c.entity_id, selected: c.entity_id === r.climate }, nameOf(c.entity_id))));
      sel.addEventListener("change", () => {
        const auto = nameOf(r.climate).replace(/^(Heizung|Thermostat)\s+/i, "");
        r.climate = sel.value;
        if (!r.name || r.name === auto) { r.name = nameOf(r.climate).replace(/^(Heizung|Thermostat)\s+/i, ""); nameIn.value = r.name; }
      });
      const winList = windows.length
        ? windows.map((w) => {
          const cb = h("input", { type: "checkbox", checked: r.windows.includes(w.entity_id) });
          cb.addEventListener("change", () => {
            r.windows = cb.checked ? [...r.windows, w.entity_id] : r.windows.filter((x) => x !== w.entity_id);
          });
          return h("label", { class: "check" }, cb, nameOf(w.entity_id));
        })
        : [h("p", { class: "hint", text: "Noch keine Fenstersensoren in Home Assistant. Sobald sie gekoppelt sind, kannst du sie hier zuordnen." })];

      const save = h("button", { class: "btn primary", onclick: async (e) => {
        if (!r.name.trim()) { this._toast("Bitte einen Namen eingeben."); nameIn.focus(); return; }
        const payload = { ...r, name: r.name.trim() };
        if (!payload.week) delete payload.week;
        if (!payload.id) delete payload.id;
        await this._call({ type: "heizplan/room/save", room: payload }, e.currentTarget);
        this._closeSheet();
        this._toast(isNew ? `${payload.name} angelegt` : "Gespeichert");
      } }, isNew ? "Raum anlegen" : "Speichern");

      const remove = !isNew ? h("button", { class: "btn danger", style: "margin-top:24px", onclick: async () => {
        const ok = await this._confirm(`${room.name} entfernen?`, "Der Wochenplan dieses Raums wird gelöscht. Das Thermostat bleibt auf der zuletzt gesetzten Temperatur.", "Entfernen", true);
        if (!ok) return;
        await this._call({ type: "heizplan/room/delete", room_id: room.id });
        this._closeSheet();
      } }, "Raum entfernen") : null;

      this._openSheet({
        title: isNew ? "Raum anlegen" : `${room.name} bearbeiten`,
        guard: () => JSON.stringify(r) !== initial,
        body: [
          h("label", { class: "field" }, h("span", { class: "lbl", text: "Name" }), nameIn),
          h("label", { class: "field" }, h("span", { class: "lbl", text: "Thermostat" }), sel),
          h("div", { class: "field" }, h("span", { class: "lbl", text: "Fenster in diesem Raum" }), winList),
          remove,
        ],
        foot: [h("button", { class: "btn", onclick: () => this._sheetClose() }, "Abbrechen"), save],
      });
    }

    // ---- Tag bearbeiten
    _openDay(roomId, day) {
      const room = this._data.rooms.find((r) => r.id === roomId);
      if (!room) return;
      const blocks = clone(room.week[day]);
      const initial = JSON.stringify(blocks);
      const copyTo = new Set();
      let selected = this._blockAt(blocks, day === dayKey(new Date()) ? new Date().getHours() * 60 + new Date().getMinutes() : 8 * 60);

      const bar = h("div", { class: "editor-bar" });
      const detail = h("div", { class: "detail" });
      const ends = (i) => (i + 1 < blocks.length ? toMin(blocks[i + 1].start) : 1440);

      const render = () => {
        bar.replaceChildren();
        blocks.forEach((b, i) => {
          const from = toMin(b.start), to = ends(i);
          const wide = to - from >= 210;
          const blk = h("button", {
            class: `blk ${b.level} ${i === blocks.length - 1 ? "last" : ""}`,
            style: `left:${from / 14.4}%;width:${(to - from) / 14.4}%`,
            "aria-pressed": String(i === selected),
            "aria-label": `${b.start} bis ${fromMin(to)}, ${LEVEL_NAME[b.level]}`,
            onclick: () => { selected = i; render(); },
          }, wide ? h("b", { text: LEVEL_NAME[b.level] }) : null, wide ? `${fmtTemp(room.levels[b.level])}°` : null);
          bar.append(blk);
        });
        for (let i = 1; i < blocks.length; i++) bar.append(handle(i));
        renderDetail();
      };

      const handle = (i) => {
        const m = toMin(blocks[i].start);
        const tip = h("span", { class: "tip", text: blocks[i].start });
        const el = h("div", { class: "handle", style: `left:${m / 14.4}%`, tabindex: "0", role: "slider",
          "aria-label": `Wechsel um ${blocks[i].start}`, "aria-valuemin": "0", "aria-valuemax": "1440", "aria-valuenow": String(m), "aria-valuetext": blocks[i].start }, tip);
        const limits = () => [toMin(blocks[i - 1].start) + 15, ends(i) - 15];
        const move = (nm) => {
          const [lo, hi] = limits();
          nm = Math.min(hi, Math.max(lo, Math.round(nm / 15) * 15));
          blocks[i].start = fromMin(nm);
          el.style.left = `${nm / 14.4}%`;
          tip.textContent = blocks[i].start;
          el.setAttribute("aria-valuenow", String(nm));
          el.setAttribute("aria-valuetext", blocks[i].start);
          const prev = bar.children[i - 1], cur = bar.children[i];
          const pf = toMin(blocks[i - 1].start);
          prev.style.width = `${(nm - pf) / 14.4}%`;
          cur.style.left = `${nm / 14.4}%`;
          cur.style.width = `${(ends(i) - nm) / 14.4}%`;
        };
        el.addEventListener("pointerdown", (e) => {
          e.preventDefault();
          el.setPointerCapture(e.pointerId);
          el.classList.add("drag");
          const rect = bar.getBoundingClientRect();
          const onMove = (ev) => move(((ev.clientX - rect.left) / rect.width) * 1440);
          const onUp = () => {
            el.classList.remove("drag");
            el.removeEventListener("pointermove", onMove);
            el.removeEventListener("pointerup", onUp);
            el.removeEventListener("pointercancel", onUp);
            render();
          };
          el.addEventListener("pointermove", onMove);
          el.addEventListener("pointerup", onUp);
          el.addEventListener("pointercancel", onUp);
        });
        el.addEventListener("keydown", (e) => {
          if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
            e.preventDefault();
            move(toMin(blocks[i].start) + (e.key === "ArrowLeft" ? -15 : 15));
            renderDetail();
          }
        });
        return el;
      };

      const renderDetail = () => {
        const i = Math.min(selected, blocks.length - 1);
        selected = i;
        const b = blocks[i];
        const from = toMin(b.start), to = ends(i);
        const shift = (delta) => {
          if (i === 0) return;
          const nm = from + delta;
          if (nm < toMin(blocks[i - 1].start) + 15 || nm > to - 15) return;
          blocks[i].start = fromMin(nm);
          render();
        };
        const startEl = i === 0
          ? h("span", { text: "00:00" })
          : h("span", { class: "start" },
            h("button", { class: "round", "aria-label": "Beginn 15 Minuten früher", onclick: () => shift(-15) }, svgIcon(ICON.minus)),
            h("span", { text: b.start }),
            h("button", { class: "round", "aria-label": "Beginn 15 Minuten später", onclick: () => shift(15) }, svgIcon(ICON.plus)));
        detail.replaceChildren(
          h("div", { class: "detail-time" }, startEl, h("span", { text: `bis ${fromMin(to) === "24:00" ? "24:00" : fromMin(to)}` })),
          h("div", { class: "levels" }, LEVELS.map((l) => h("button", {
            class: l, "aria-pressed": String(b.level === l),
            onclick: () => { b.level = l; render(); },
          }, LEVEL_NAME[l], h("span", { text: `${fmtTemp(room.levels[l])}°` })))),
          h("div", { class: "detail-actions" },
            h("button", { class: "btn", disabled: to - from < 30, onclick: () => {
              const mid = Math.round((from + (to - from) / 2) / 15) * 15;
              const other = LEVELS.find((l) => l !== b.level && (i + 1 >= blocks.length || blocks[i + 1].level !== l)) || LEVELS.find((l) => l !== b.level);
              blocks.splice(i + 1, 0, { start: fromMin(mid), level: other });
              selected = i + 1;
              render();
            } }, "Block teilen"),
            h("button", { class: "btn", disabled: blocks.length < 2, onclick: () => {
              if (i === 0) { blocks.splice(1, 1); blocks[0].start = "00:00"; blocks[0].level = blocks[0].level; }
              else blocks.splice(i, 1);
              selected = Math.max(0, i - 1);
              render();
            } }, "Block entfernen")));
      };

      const dayBtns = DAYS.map((dd) => {
        const b = h("button", { "aria-pressed": String(dd === day), disabled: dd === day, "aria-label": DAY_LONG[dd], onclick: () => {
          if (copyTo.has(dd)) copyTo.delete(dd); else copyTo.add(dd);
          b.setAttribute("aria-pressed", String(copyTo.has(dd)));
        } }, DAY_SHORT[dd]);
        return b;
      });
      const quick = h("div", { class: "choices", style: "margin-top:10px" },
        h("button", { class: "chip", onclick: () => setCopy(["mon", "tue", "wed", "thu", "fri"]) }, "Mo–Fr"),
        h("button", { class: "chip", onclick: () => setCopy(["sat", "sun"]) }, "Sa–So"),
        h("button", { class: "chip", onclick: () => setCopy(DAYS) }, "Alle Tage"));
      const setCopy = (list) => {
        copyTo.clear();
        list.filter((x) => x !== day).forEach((x) => copyTo.add(x));
        dayBtns.forEach((b, idx) => { if (DAYS[idx] !== day) b.setAttribute("aria-pressed", String(copyTo.has(DAYS[idx]))); });
      };

      const save = h("button", { class: "btn primary", onclick: async (e) => {
        const week = clone(room.week);
        const merged = [];
        for (const b of blocks) if (!merged.length || merged[merged.length - 1].level !== b.level) merged.push({ ...b });
        week[day] = merged;
        for (const dd of copyTo) week[dd] = clone(merged);
        await this._call({ type: "heizplan/room/save", room: { ...room, week } }, e.currentTarget);
        this._closeSheet();
        this._toast(copyTo.size ? `Gespeichert, auch für ${[...copyTo].map((x) => DAY_SHORT[x]).join(", ")}` : "Gespeichert");
      } }, "Speichern");

      render();
      this._openSheet({
        title: `${DAY_LONG[day]}: ${room.name}`,
        guard: () => JSON.stringify(blocks) !== initial || copyTo.size > 0,
        body: [
          h("p", { class: "hint", text: "Block antippen und Stufe wählen. Die schwarzen Striche zwischen den Blöcken lassen sich ziehen." }),
          bar,
          h("div", { class: "editor-ticks" }, ["0", "3", "6", "9", "12", "15", "18", "21", "24"].map((t) => h("span", { text: t }))),
          detail,
          h("div", { class: "field" }, h("span", { class: "lbl", text: "Diesen Tag auch übernehmen für" }), h("div", { class: "days" }, dayBtns), quick),
        ],
        foot: [h("button", { class: "btn", onclick: () => this._sheetClose() }, "Abbrechen"), save],
      });
    }

    _blockAt(blocks, minute) {
      let idx = 0;
      blocks.forEach((b, i) => { if (toMin(b.start) <= minute) idx = i; });
      return idx;
    }
  }

  if (!customElements.get("heizplan-panel")) customElements.define("heizplan-panel", HeizplanPanel);
})();
