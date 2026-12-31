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
  const BOOST_MINUTES = [30, 60, 120, 180];
  // Palette: [hell, dunkel, Schrift]
  const PALETTE = {
    rot: ["#d8473f", "#e0665e", "#ffffff"],
    orange: ["#e8843c", "#e98f4c", "#2d1404"],
    bernstein: ["#f2b632", "#e3ae3c", "#2b1d00"],
    gruen: ["#6fb36f", "#72b672", "#0d2a0d"],
    tuerkis: ["#3fa9a0", "#4bb3aa", "#04221f"],
    hellblau: ["#a3cdea", "#8dbbdc", "#0c2a3e"],
    blau: ["#4a7fd0", "#5b8ddb", "#ffffff"],
    nachtblau: ["#34508f", "#4a68b0", "#ffffff"],
    violett: ["#7d5ba6", "#9172bb", "#ffffff"],
    grau: ["#9aa5ae", "#7d8891", "#121a20"],
  };
  const PALETTE_NAME = {
    rot: "Rot", orange: "Orange", bernstein: "Bernstein", gruen: "Grün", tuerkis: "Türkis",
    hellblau: "Hellblau", blau: "Blau", nachtblau: "Nachtblau", violett: "Violett", grau: "Grau",
  };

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
    back: "M20 11H7.83l5.59-5.59L12 4l-8 8 8 8 1.41-1.41L7.83 13H20v-2z",
    away: "M9 3h6a2 2 0 0 1 2 2v2h2a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2h2V5a2 2 0 0 1 2-2m0 2v2h6V5H9M5 9v9h14V9H5m4 2h2v5H9v-5m4 0h2v5h-2v-5z",
    alert: "M12 2 1 21h22L12 2m0 4.3 7.53 13.2H4.47L12 6.3M11 10v5h2v-5h-2m0 6v2h2v-2h-2z",
    bell: "M12 22a2 2 0 0 0 2-2h-4a2 2 0 0 0 2 2m6-6v-5c0-3.07-1.64-5.64-4.5-6.32V4a1.5 1.5 0 0 0-3 0v.68C7.63 5.36 6 7.92 6 11v5l-2 2v1h16v-1l-2-2z",
    flame: "M17.66 11.2c-.23-.3-.51-.56-.77-.82-.67-.6-1.43-1.03-2.07-1.66C13.33 7.26 13 4.85 13.95 3c-.95.23-1.78.75-2.49 1.32C8.87 6.4 7.85 10.07 9.07 13.22c.04.1.08.2.08.33 0 .22-.15.42-.35.5-.23.1-.47.04-.66-.12a.58.58 0 0 1-.14-.17c-1.13-1.43-1.31-3.48-.55-5.12C5.78 10 4.87 12.3 5 14.47c.06.5.12 1 .29 1.5.14.6.41 1.2.71 1.73 1.08 1.73 2.95 2.97 4.96 3.22 2.14.27 4.43-.12 6.07-1.6 1.83-1.66 2.47-4.32 1.53-6.6l-.13-.26c-.21-.46-.77-1.26-.77-1.26m-3.16 6.3c-.28.24-.74.5-1.1.6-1.12.4-2.24-.16-2.9-.82 1.19-.28 1.9-1.16 2.11-2.05.17-.8-.15-1.46-.28-2.23-.12-.74-.1-1.37.17-2.06.19.38.39.76.63 1.06.77 1 1.98 1.44 2.24 2.8.04.14.06.28.06.43.03.82-.33 1.72-.93 2.27z",
    trash: "M9 3v1H4v2h1v13a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V6h1V4h-5V3H9m-2 3h10v13H7V6m2 2v9h2V8H9m4 0v9h2V8h-2z",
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

  // ---------------------------------------------------------- Bewegungen
  // Kurze Antworten auf eine Bedienung. Wer im System „Bewegung reduzieren“ gewählt hat, sieht sofort den Endzustand.
  const WEICH = "cubic-bezier(.22, 1, .36, 1)";
  const ruhig = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  // Markierung gleitet zum gewählten Knopf. Der letzte Ort steht in „orte“ und überlebt den Neuaufbau der Seite.
  const orte = {};
  function markieren(bar, active, key, cls = "") {
    if (!active) return;
    const old = bar.querySelector(".pill");
    if (old && old.parentNode === active) return;
    if (old) old.remove();
    const pill = h("i", { class: `pill ${cls}`, "aria-hidden": "true" });
    active.append(pill);
    const br = bar.getBoundingClientRect(), pr = pill.getBoundingClientRect();
    if (!br.width) return;
    const now = { l: pr.left - br.left + bar.scrollLeft, r: pr.right - br.left + bar.scrollLeft };
    const from = orte[key];
    orte[key] = now;
    if (!from || ruhig() || (Math.abs(from.l - now.l) < 1 && Math.abs(from.r - now.r) < 1)) return;
    const right = now.l > from.l, lead = { duration: 230, easing: WEICH }, trail = { duration: 380, easing: WEICH };
    const cs = getComputedStyle(pill), l0 = parseFloat(cs.left) || 0, r0 = parseFloat(cs.right) || 0;
    pill.animate([{ left: `${l0 + from.l - now.l}px` }, { left: `${l0}px` }], right ? trail : lead);
    pill.animate([{ right: `${r0 + now.r - from.r}px` }, { right: `${r0}px` }], right ? lead : trail);
  }

  // Nur die geänderten Ziffern rollen, nach oben bei mehr, nach unten bei weniger
  function rollen(el, text) {
    const old = el.hpZiel || el.textContent;
    if (old === text) return;
    clearTimeout(el.hpUhr);
    el.hpZiel = null;
    if (ruhig() || !/\d/.test(old) || !/\d/.test(text) || !el.offsetParent) { el.textContent = text; return; }
    const num = (x) => Number(x.replace(/[^\d,]/g, "").replace(",", "."));
    const up = num(text) >= num(old);
    const wheel = h("span", { class: "roll", "aria-hidden": "true" });
    [...text].forEach((c, i) => {
      const a = old[old.length - text.length + i] || " ";
      if (a === c) { wheel.append(h("span", { text: c })); return; }
      const cell = h("span", {}, (up ? [a, c] : [c, a]).map((x) => h("span", { text: x })));
      const top = { transform: "translateY(0)" }, down = { transform: "translateY(-1.2em)" };
      cell.animate(up ? [top, down] : [down, top], { duration: 380, delay: (text.length - 1 - i) * 40, easing: WEICH, fill: "both" });
      wheel.append(cell);
    });
    el.hpZiel = text;
    el.replaceChildren(wheel, h("span", { class: "sr", text }));
    el.hpUhr = setTimeout(() => { el.hpZiel = null; el.textContent = text; }, 400 + text.length * 40);
  }

  // Feld wächst aus dem Knopf, der es öffnet
  function aufgehen(el, trigger) {
    if (ruhig()) return;
    const f = el.getBoundingClientRect(), t = trigger && trigger.isConnected ? trigger.getBoundingClientRect() : f;
    el.style.transformOrigin = `${t.left + t.width / 2 - f.left}px 0`;
    el.animate([{ opacity: 0, transform: "scale(.92)" }, { opacity: 1, transform: "none" }], { duration: 220, easing: WEICH });
  }

  // Knopf füllt sich beim Halten, Loslassen leert ihn. Leertaste/Enter halten geht auch.
  // Ein Klick ohne Zeiger und Taste kommt von Bedienhilfen und gilt sofort.
  function halten(btn, done) {
    let on = false, level = 0, last = 0, running = false, input = 0;
    const frame = (t) => {
      if (!btn.isConnected) return;
      level = Math.max(0, Math.min(1, level + (t - last) / (on ? 850 : -200)));
      last = t;
      btn.style.setProperty("--stand", level);
      if (level >= 1) { done(); return; }
      if (on || level > 0) requestAnimationFrame(frame); else running = false;
    };
    const start = () => { input = performance.now(); on = true; if (!running) { running = true; last = performance.now(); requestAnimationFrame(frame); } };
    const stop = () => { if (on) input = performance.now(); on = false; };
    const isKey = (e) => e.key === " " || e.key === "Enter";
    btn.addEventListener("pointerdown", (e) => { if (e.button === 0) start(); });
    for (const n of ["pointerup", "pointerleave", "pointercancel", "blur"]) btn.addEventListener(n, stop);
    btn.addEventListener("keydown", (e) => { if (isKey(e)) { e.preventDefault(); if (!e.repeat) start(); } });
    btn.addEventListener("keyup", (e) => { if (isKey(e)) { e.preventDefault(); stop(); } });
    btn.addEventListener("contextmenu", (e) => e.preventDefault());
    btn.addEventListener("click", (e) => { if (e.detail === 0 && performance.now() - input > 1000) done(); });
  }

  // Zeit-Schild am Griff neigt sich beim Ziehen gegen die Bewegung und pendelt aus
  function neigen(tip) {
    let angle = 0, speed = 0, goal = 0, lastX = null, lastT = 0, id = 0;
    const frame = () => {
      if (performance.now() - lastT > 60) goal = 0;
      speed = (speed + (goal - angle) * 0.14) * 0.78;
      angle += speed;
      tip.style.transform = `rotate(${angle.toFixed(2)}deg)`;
      if (tip.isConnected && (Math.abs(angle) > 0.05 || Math.abs(speed) > 0.05 || goal)) id = requestAnimationFrame(frame);
      else { id = 0; tip.style.transform = ""; }
    };
    return (x) => {
      const t = performance.now();
      if (lastX !== null && t > lastT && !ruhig()) {
        goal = Math.max(-16, Math.min(16, ((lastX - x) / (t - lastT)) * 14));
        if (!id) id = requestAnimationFrame(frame);
      }
      lastX = x; lastT = t;
    };
  }

  // Schalter: Knopf streckt sich beim Umlegen
  function schalter(checked) {
    const s = h("input", { type: "checkbox", role: "switch", class: "schalter", checked });
    s.addEventListener("change", () => {
      if (ruhig()) return;
      const off = { left: "3px", width: "22px" }, on = { left: "21px", width: "22px" }, wide = { left: "5px", width: "36px", offset: 0.4 };
      try { s.animate(s.checked ? [off, wide, on] : [on, wide, off], { duration: 280, easing: "ease-out", pseudoElement: "::before" }); } catch (e) { /* ohne Bewegung */ }
    });
    return s;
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
  .lv-tabs { display: grid; grid-auto-flow: column; grid-auto-columns: 1fr; }
  .lv-head { display: flex; justify-content: flex-end; padding: 6px 8px 0; }
  .btn.away-btn { background: var(--hp-nacht); color: #fff; border-color: transparent; font-weight: 500; min-height: 48px; padding: 0 18px; font-size: 15px; }
  .btn.away-btn svg { width: 20px; height: 20px; }
  .plans { display: flex; align-items: center; gap: 8px; margin: 22px 0 0; overflow-x: auto; padding: 2px 2px 4px; scrollbar-width: none; }
  .plans::-webkit-scrollbar { display: none; }
  .plan-tab { flex: none; border: 1px solid var(--hp-line); background: var(--hp-surface); border-radius: 999px; min-height: 40px; padding: 0 14px; font-size: 14px; display: inline-flex; align-items: center; gap: 6px; }
  .plan-tab[aria-selected="true"] { background: none; color: var(--hp-surface); border-color: transparent; font-weight: 500; }
  .plans, .switch { position: relative; isolation: isolate; }
  .plan-tab, .switch .sw, .lv-tab { position: relative; }
  .pill { position: absolute; inset: 0; z-index: -1; border-radius: inherit; background: var(--hp-text); pointer-events: none; }
  .plan-tab .pill { inset: -1px; }
  .pill.line { inset: auto 0 -1px; height: 3px; z-index: 1; border-radius: 0; }
  .plan-tab .act { width: 8px; height: 8px; border-radius: 50%; background: #3fa34d; flex: none; }
  .plan-tab.add { padding: 0 10px; }
  .plan-tab svg, .plan-edit svg { width: 18px; height: 18px; fill: currentColor; }
  .plan-edit { flex: none; width: 40px; height: 40px; border-radius: 50%; border: 0; background: none; display: grid; place-items: center; color: var(--hp-muted); }
  .plan-note { display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap; margin: 10px 0 0; padding: 10px 12px; border-radius: 12px; background: color-mix(in srgb, var(--hp-text) 6%, var(--hp-surface)); font-size: 14px; line-height: 1.4; }
  .setup-btn { color: var(--app-header-text-color, var(--hp-text)); font-size: 14px; }
  .mode-bar.home-away { padding: 0; }
  .btn.away-btn.wide { width: 100%; justify-content: center; min-height: 56px; font-size: 16px; border-radius: 14px; }
  .switch { display: flex; gap: 4px; margin-top: 12px; padding: 4px; border-radius: 14px; background: color-mix(in srgb, var(--hp-text) 7%, var(--hp-surface)); overflow-x: auto; scrollbar-width: none; }
  .switch .sw { flex: 1 0 auto; border: 0; background: none; border-radius: 10px; min-height: 44px; padding: 0 14px; font-size: 15px; color: var(--hp-muted); }
  .switch .sw[aria-checked="true"] { color: var(--hp-surface); font-weight: 500; }
  .room.home { padding: 18px 0 16px; }
  .home-grid { display: flex; justify-content: space-between; align-items: flex-end; gap: 12px; }
  .home-left .room-name { display: flex; flex-wrap: wrap; align-items: center; column-gap: 10px; margin-bottom: 2px; }
  .home-set { display: flex; flex-direction: column; align-items: flex-end; gap: 4px; }
  .set-lbl { font-size: 12px; color: var(--hp-muted); }
  .set-ctrl { display: flex; align-items: center; gap: 6px; }
  .set-val { min-width: 62px; text-align: center; font-size: 22px; font-variant-numeric: tabular-nums; }
  .round.big { width: 48px; height: 48px; }
  .round.big svg { width: 22px; height: 22px; }
  .room.home .stack { margin-top: 8px; }
  .heating { display: inline-flex; align-items: center; gap: 2px; font-size: 14px; color: #c2500c; }
  .heating[hidden] { display: none; }
  .heating svg { width: 18px; height: 18px; fill: #ff6f22; }
  :host([dark]) .heating { color: #ff9a62; }
  .room-extra { display: flex; gap: 16px; flex-wrap: wrap; }
  .dur-btn { padding-left: 0; color: var(--hp-text); min-height: 40px; text-decoration: underline; text-underline-offset: 3px; }
  .dur { margin-top: 8px; padding: 12px; border-radius: 14px; background: color-mix(in srgb, var(--hp-text) 6%, var(--hp-surface)); }
  .dur[hidden] { display: none; }
  .dur-head { display: flex; align-items: center; justify-content: space-between; font-size: 14px; margin-bottom: 8px; }
  .icon-btn.small { width: 36px; height: 36px; }
  .icon-btn.small svg { width: 18px; height: 18px; }
  .dur .chip { min-height: 40px; font-size: 14px; }
  .dur-time { display: flex; gap: 8px; margin-top: 10px; }
  .dur-time input { min-height: 40px; border-radius: 10px; border: 1px solid var(--hp-line); background: var(--hp-surface); color: var(--hp-text); font: inherit; font-size: 16px; padding: 0 10px; }
  .back-plan { padding-left: 0; color: var(--hp-text); min-height: 40px; text-decoration: underline; text-underline-offset: 3px; }
  .strip { position: relative; height: 10px; border-radius: 5px; overflow: hidden; background: var(--hp-off); margin-top: 12px; transition: opacity .2s; }
  .strip.paused { opacity: .38; }
  .strip .now { top: 0; bottom: 0; }
  .setup-h { font-size: 18px; font-weight: 500; margin: 28px 0 0; }
  .room.setup { padding: 14px 0; }
  .setup-row { display: flex; align-items: center; justify-content: space-between; }
  .setup-row h3 { margin: 0; font-size: 16px; font-weight: 500; }
  .setup-actions { display: flex; gap: 8px; flex-wrap: wrap; margin-top: 18px; }
  .shared-week { margin-top: 14px; padding-bottom: 6px; border-bottom: 1px solid var(--hp-line); }
  .shared-week .legend { margin-bottom: 14px; }
  .own-note { margin: 0 0 6px; font-size: 13px; color: var(--hp-muted); }
  .room .legend { margin-top: 6px; }
  .plan-note.quiet { background: none; padding: 4px 2px 0; color: var(--hp-muted); }
  .lv-edit-row { border-bottom: 1px solid var(--hp-line); padding: 14px 0; }
  .lv-edit-top { display: flex; gap: 8px; align-items: center; }
  .lv-edit-top input { flex: 1; min-height: 44px; padding: 0 12px; border-radius: 10px; border: 1px solid var(--hp-line); background: var(--hp-bg); color: var(--hp-text); font: inherit; font-size: 16px; }
  .colors { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 10px; }
  .color { width: 34px; height: 34px; border-radius: 50%; border: 2px solid transparent; padding: 0; }
  .color[aria-pressed="true"] { box-shadow: 0 0 0 2px var(--hp-surface), 0 0 0 4px var(--hp-text); }
  .lv-gone { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; font-size: 14px; color: var(--hp-muted); margin-top: 8px; }
  .lv-gone select { min-height: 40px; border-radius: 10px; border: 1px solid var(--hp-line); background: var(--hp-bg); color: var(--hp-text); font: inherit; padding: 0 8px; }
  .lv-tab { border: 0; padding: 12px 12px 10px; text-align: left; display: flex; flex-direction: column; gap: 2px; min-height: 60px; background: var(--hp-surface); opacity: .72; border-bottom: 1px solid var(--hp-line); }
  .lv-tab .nm { font-size: 14px; font-weight: 500; }
  .lv-tab .rg { font-size: 18px; font-weight: 300; font-variant-numeric: tabular-nums; }
  .lv-tab[aria-selected="true"] { opacity: 1; }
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
  .blk b { font-weight: 600; font-size: 14px; }
  .blk[aria-pressed="true"] { box-shadow: inset 0 0 0 3px var(--hp-text); z-index: 1; }
  .handle { position: absolute; top: -10px; bottom: -10px; width: 36px; margin-left: -18px; z-index: 3; display: flex; justify-content: center; cursor: ew-resize; touch-action: none; }
  .handle::before { content: ""; width: 4px; border-radius: 2px; background: var(--hp-text); box-shadow: 0 0 0 2px var(--hp-surface); }
  .handle .tip { position: absolute; top: -26px; transform-origin: 50% 100%; font-size: 12px; background: var(--hp-text); color: var(--hp-surface); padding: 2px 6px; border-radius: 6px; font-variant-numeric: tabular-nums; white-space: nowrap; opacity: 0; transition: opacity .12s; pointer-events: none; }
  .handle.drag .tip, .handle:focus-visible .tip { opacity: 1; }
  .editor-ticks { display: flex; justify-content: space-between; font-size: 11px; color: var(--hp-muted); margin-top: 8px; font-variant-numeric: tabular-nums; }
  .detail { margin-top: 22px; padding-top: 16px; border-top: 1px solid var(--hp-line); }
  .detail-time { display: flex; align-items: center; justify-content: space-between; gap: 8px; font-size: 22px; font-weight: 300; font-variant-numeric: tabular-nums; }
  .detail-time .start { display: flex; align-items: center; gap: 6px; }
  .levels { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; margin-top: 14px; }
  .levels button { border: 0; border-radius: 12px; min-height: 64px; display: flex; flex-direction: column; align-items: flex-start; justify-content: center; padding: 8px 12px; font-size: 14px; }
  .levels button span { font-size: 18px; font-weight: 300; font-variant-numeric: tabular-nums; }
  .levels button[aria-pressed="true"] { box-shadow: 0 0 0 3px var(--hp-surface), 0 0 0 5px var(--hp-text); }
  .detail-actions { display: flex; gap: 8px; margin-top: 14px; flex-wrap: wrap; }
  .days { display: grid; grid-template-columns: repeat(7, 1fr); gap: 6px; }
  .days button { min-height: 44px; border-radius: 10px; border: 1px solid var(--hp-line); background: var(--hp-surface); padding: 0; font-size: 14px; }
  .days button[aria-pressed="true"] { background: var(--hp-text); color: var(--hp-surface); border-color: transparent; }
  .days button[disabled] { opacity: 1; background: color-mix(in srgb, var(--hp-text) 10%, var(--hp-surface)); color: var(--hp-muted); border-color: transparent; cursor: default; text-decoration: underline; text-underline-offset: 3px; }

  .problems { display: flex; align-items: center; gap: 12px; width: 100%; margin: 0 0 12px; padding: 12px 12px 12px 14px; text-align: left;
    background: var(--hp-surface); border: 1px solid var(--hp-line); border-left: 4px solid var(--error-color, #c62828); border-radius: 12px; }
  .problems[hidden] { display: none; }
  .problems > svg { width: 22px; height: 22px; flex: none; fill: var(--error-color, #c62828); }
  .problems .txt { flex: 1; min-width: 0; font-size: 14px; line-height: 1.4; color: var(--hp-muted); }
  .problems .txt b { display: block; font-size: 16px; font-weight: 500; color: var(--hp-text); margin-bottom: 2px; }
  .problems .more { flex: none; font-size: 14px; text-decoration: underline; text-underline-offset: 3px; }
  .room-alert { display: flex; flex-direction: column; gap: 4px; margin-top: 8px; }
  .room-alert:empty { display: none; }
  .room-alert button { display: flex; align-items: flex-start; gap: 8px; border: 0; background: none; padding: 2px 0; text-align: left; font-size: 14px; line-height: 1.4; color: var(--error-color, #c62828); min-height: 32px; }
  .room-alert svg { width: 18px; height: 18px; flex: none; fill: currentColor; margin-top: 1px; }
  .pb-item { padding: 14px 0; border-bottom: 1px solid var(--hp-line); }
  .pb-item:last-child { border-bottom: 0; }
  .pb-item b { display: block; font-size: 15px; font-weight: 500; margin-bottom: 4px; }
  .pb-item p { margin: 0; font-size: 14px; line-height: 1.45; }
  .pb-item .since { color: var(--hp-muted); font-size: 13px; margin-top: 4px; }
  .pb-none { color: var(--hp-muted); line-height: 1.5; }
  .al-kind { border-bottom: 1px solid var(--hp-line); padding: 4px 0 10px; }
  .al-kind .check { border-bottom: 0; align-items: flex-start; padding-top: 12px; min-height: 0; }
  .al-kind .check input { margin-top: 2px; flex: none; }
  .al-kind .check span b { display: block; font-weight: 500; }
  .al-kind .check span small { display: block; color: var(--hp-muted); font-size: 13px; line-height: 1.4; margin-top: 2px; }
  .al-kind .stepper { border-bottom: 0; min-height: 44px; padding-left: 58px; }
  .al-kind .stepper .name { font-size: 14px; color: var(--hp-muted); }
  .al-kind.off .stepper { display: none; }
  .notify-row { display: flex; gap: 8px; }
  .q-lbl { display: flex; flex-direction: column; gap: 4px; font-size: 13px; color: var(--hp-muted); }
  .notify-row select { flex: 1; min-width: 0; }
  .warn-note { margin: 8px 0 0; font-size: 13px; line-height: 1.45; color: var(--error-color, #c62828); }
  .confirm { max-width: 420px; border-radius: 16px; margin: 16px; }
  .confirm .sheet-body p { margin: 4px 0 0; line-height: 1.5; }
  .toasts { position: fixed; left: 50%; bottom: calc(20px + var(--hp-safe-bottom)); translate: -50% 0; z-index: 20; display: grid; width: max-content; max-width: calc(100% - 32px); pointer-events: none; }
  .toasts.over-sheet { bottom: calc(84px + var(--hp-safe-bottom)); }
  .toast { grid-area: 1 / 1; align-self: end; display: flex; align-items: center; gap: 10px; background: var(--hp-text); color: var(--hp-surface);
    padding: 12px 16px; border-radius: 12px; font-size: 14px; box-shadow: 0 6px 24px rgba(0,0,0,.25); overflow: hidden;
    transform-origin: 50% 100%; transition: transform .28s cubic-bezier(.22, 1, .36, 1), opacity .2s ease-out; }
  .toast.off { opacity: 0; transform: translateY(20px); }
  .toast > * { transition: opacity .15s; }
  .toast.behind > * { opacity: 0; }
  .toast svg { width: 20px; height: 20px; flex: none; fill: none; stroke: currentColor; stroke-width: 2.4; stroke-linecap: round; stroke-linejoin: round; }
  .toast svg path { stroke-dasharray: 1; animation: draw .32s ease-out both; }
  .toast svg path + path { animation: draw .2s .22s ease-out both; }
  @keyframes draw { from { stroke-dashoffset: 1; } to { stroke-dashoffset: 0; } }

  .sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
  .roll { display: inline-flex; overflow: clip; height: 1.2em; line-height: 1.2; margin-block: -.1em; vertical-align: baseline; white-space: pre; }
  .roll > span { display: block; }
  .roll > span > span { display: block; height: 1.2em; }

  input.schalter { appearance: none; -webkit-appearance: none; position: relative; flex: none; width: 46px; height: 28px; margin: 0; border: 0; border-radius: 14px; cursor: pointer;
    background: color-mix(in srgb, var(--hp-text) 28%, var(--hp-surface)); transition: background-color .2s ease-out; }
  .check input.schalter { width: 46px; height: 28px; }
  input.schalter::before { content: ""; position: absolute; top: 3px; left: 3px; width: 22px; height: 22px; border-radius: 11px; background: #fff; box-shadow: 0 1px 3px rgba(0,0,0,.3); }
  input.schalter:checked { background: var(--hp-accent); }
  input.schalter:checked::before { left: 21px; }
  input.schalter:active::before { width: 27px; }
  input.schalter:checked:active::before { left: 16px; }
  @media (forced-colors: active) { input.schalter { border: 1px solid ButtonText; } input.schalter::before { background: ButtonText; } }

  .btn.hold { position: relative; overflow: hidden; isolation: isolate; user-select: none; -webkit-user-select: none; -webkit-touch-callout: none; touch-action: manipulation; font-weight: 500;
    color: var(--hp-text); border-color: transparent; background: color-mix(in srgb, var(--error-color, #c62828) 12%, var(--hp-surface)); }
  .btn.hold::before { content: ""; position: absolute; inset: 0; z-index: -1; transform: scaleX(var(--stand, 0)); transform-origin: 0 50%; background: color-mix(in srgb, var(--error-color, #c62828) 55%, var(--hp-surface)); }

  .sk { animation: appear .2s .15s ease-out both; }
  .sk i { display: block; border-radius: 8px; background: linear-gradient(100deg, transparent 35%, color-mix(in srgb, var(--hp-surface) 65%, transparent) 50%, transparent 65%) 100% 0 / 300% 100%
    color-mix(in srgb, var(--hp-text) 10%, var(--hp-surface)); animation: shimmer 1.4s linear infinite; }
  .sk-room { padding: 18px 0 16px; border-bottom: 1px solid var(--hp-line); }
  .sk-room div { display: flex; justify-content: space-between; align-items: flex-end; }
  @keyframes shimmer { to { background-position: 0 0; } }
  @keyframes appear { from { opacity: 0; } }
  @media (prefers-reduced-motion: reduce) { .sk, .sk i, .toast svg path, .toast svg path + path { animation: none; } .toast { transition: none; } }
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

    // ---- Stufen und Pläne
    _isDark() {
      return this.hasAttribute("dark") || (window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches && !(this._hass && this._hass.themes && this._hass.themes.darkMode === false));
    }
    _colors(key) { const c = PALETTE[key] || PALETTE.grau; return { bg: this._isDark() ? c[1] : c[0], ink: c[2] }; }
    _lv(id) { return (this._data.levels || []).find((l) => l.id === id); }
    _lvName(id) { const l = this._lv(id); return l ? l.name : "?"; }
    _lvCol(id) { const l = this._lv(id); return this._colors(l ? l.color : "grau"); }
    _lvStyle(id) { const c = this._lvCol(id); return `background:${c.bg};color:${c.ink}`; }
    _plan(id) { return this._data.plans.find((p) => p.id === id) || this._data.plans[0]; }
    _viewed() {
      if (!this._viewPlan || !this._data.plans.some((p) => p.id === this._viewPlan)) this._viewPlan = this._data.active_plan;
      return this._plan(this._viewPlan);
    }
    _week(roomId) {
      const plan = this._viewed();
      const room = roomId ? this._data.rooms.find((r) => r.id === roomId) : null;
      if (room && room.own_week && plan.weeks[roomId]) return plan.weeks[roomId];
      return plan.week || Object.values(plan.weeks || {})[0];
    }

    // Wochenbalken (gemeinsam: roomId = null)
    _buildWeek(roomId) {
      const w = { bands: {}, labels: {} };
      w.el = h("div", { class: "week" });
      const week = this._week(roomId);
      for (const day of DAYS) {
        const label = h("div", { class: "dl", text: DAY_SHORT[day] });
        const band = h("button", { class: "band", "aria-label": `${DAY_LONG[day]} bearbeiten`, onclick: () => this._openDay(roomId, day) });
        for (const seg of this._segments(week[day])) {
          band.append(h("div", { class: "seg", style: `left:${seg.from / 14.4}%;width:${(seg.to - seg.from) / 14.4}%;background:${this._lvCol(seg.level).bg}` }));
        }
        w.bands[day] = band; w.labels[day] = label;
        w.el.append(label, band);
      }
      w.el.append(h("div"), h("div", { class: "ticks" }, ["0", "6", "12", "18", "24"].map((t) => h("span", { text: t }))));
      return w;
    }

    _nowLines(w, paused) {
      if (!w) return;
      const now = new Date();
      const today = dayKey(now);
      const pct = (now.getHours() * 60 + now.getMinutes()) / 14.4;
      const showNow = this._viewed().id === this._data.active_plan;
      w.el.classList.toggle("paused", !!paused);
      for (const day of DAYS) {
        const isToday = day === today;
        w.bands[day].classList.toggle("today", isToday);
        w.labels[day].classList.toggle("today", isToday);
        let line = w.bands[day].querySelector(".now");
        if (isToday && showNow) {
          if (!line) { line = h("div", { class: "now" }); w.bands[day].append(line); }
          line.style.left = `${pct}%`;
        } else if (line) line.remove();
      }
    }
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
      const toolbar = h("div", { class: "toolbar" });
      this._toolbar = toolbar;
      this._renderToolbar();
      this._main = h("main");
      root.append(toolbar, this._main);
      this._skelett();
      this._unsub = this._hass.connection.subscribeMessage((msg) => this._onData(msg), { type: "heizplan/subscribe" });
      this._unsub.catch((err) => {
        this._main.replaceChildren(h("div", { class: "empty" },
          h("h2", { text: "Heizplan antwortet nicht" }),
          h("p", { text: `Die Erweiterung ist nicht geladen (${err && err.message ? err.message : err}). Einstellungen → Geräte & Dienste → Heizplan prüfen und Home Assistant neu starten.` })));
      });
    }

    // Lade-Gerüst in der Form der Startseite; ist es lange genug zu sehen, wischt der Inhalt darüber
    _skelett() {
      const bar = (w, ht, m = 0) => h("i", { style: `width:${w};height:${ht}px;margin-top:${m}px` });
      this._skSeit = performance.now();
      this._main.append(h("div", { class: "sk" }, h("span", { class: "sr", text: "Lade Heizplan …" }), bar("100%", 56),
        [0, 1, 2].map(() => h("div", { class: "sk-room" }, h("div", {}, h("span", {}, bar("96px", 18), bar("110px", 40, 8)), bar("164px", 48)), bar("62%", 14, 14), bar("100%", 10, 14)))));
    }
    _uebergabe() {
      const sk = this._main.querySelector(".sk");
      if (!sk || ruhig() || performance.now() - this._skSeit < 350) return () => {};
      return () => {
        const mask = { maskImage: "linear-gradient(90deg, #000 45%, transparent 55%)", maskSize: "230% 100%", maskRepeat: "no-repeat" };
        for (const k of this._main.children) {
          Object.assign(k.style, mask);
          const an = k.animate([{ maskPosition: "100% 0" }, { maskPosition: "0% 0" }], { duration: 560, easing: "cubic-bezier(.4, 0, .2, 1)" });
          an.onfinish = an.oncancel = () => { for (const n in mask) k.style[n] = ""; };
        }
      };
    }

    _renderToolbar() {
      if (!this._toolbar) return;
      if (this._view === "setup") {
        this._toolbar.replaceChildren(
          h("button", { class: "icon-btn", "aria-label": "Zurück", onclick: () => this._show("home") }, svgIcon(ICON.back)),
          h("h1", { text: "Einrichten" }));
      } else {
        this._toolbar.replaceChildren(
          this._menuBtn,
          h("h1", { text: "Heizung" }),
          h("button", { class: "btn quiet setup-btn", onclick: () => this._show("setup") }, svgIcon(ICON.gear), "Einrichten"));
      }
    }

    _show(view) {
      this._view = view;
      this._renderToolbar();
      this._roomsKey = "";
      this._onData(this._data);
      this.scrollTop = 0;
    }

    _onData(data) {
      this._data = data;
      const key = JSON.stringify([data.rooms, data.settings, data.levels, data.plans, data.active_plan, this._viewPlan, this._view]);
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
      this._shared = null;
      this._problemKey = null;
      const main = this._main;
      const wipe = this._uebergabe();
      main.replaceChildren();
      if (this._view === "setup") this._buildSetup(main);
      else this._buildHome(main);
      main.append(h("footer", { text: `Heizplan ${d.version}` }));
      for (const [sel, on, key] of [[".switch", '[aria-checked="true"]', "home"], [".plans", '[aria-selected="true"]', "plans"], [".lv-tabs", '[aria-selected="true"]', "levels"]]) {
        const bar = main.querySelector(sel);
        if (bar) markieren(bar, bar.querySelector(on), key, key === "levels" ? "line" : "");
      }
      this._updateStatus();
      wipe();
    }

    // ---- Startseite (Alltag)
    _buildHome(main) {
      const d = this._data;
      this._problemBar = h("button", { class: "problems", hidden: true, onclick: () => this._openProblems() });
      this._modeBar = h("div", { class: "mode-bar" });
      main.append(this._problemBar, this._modeBar);
      if (d.plans.length > 1) {
        main.append(h("div", { class: "switch", role: "radiogroup", "aria-label": "Plan" },
          d.plans.map((p) => h("button", {
            class: "sw", role: "radio", "aria-checked": String(p.id === d.active_plan),
            onclick: (e) => { if (p.id !== d.active_plan) this._call({ type: "heizplan/plan/activate", plan_id: p.id }, e.currentTarget); },
          }, p.name))));
      }
      if (!d.rooms.length) {
        main.append(h("div", { class: "empty" },
          h("h2", { text: "Noch kein Raum angelegt" }),
          h("p", { text: "Lege für jedes Thermostat einen Raum an. Du bekommst einen fertigen Wochenplan, den du danach anpasst." }),
          h("button", { class: "btn primary", onclick: () => this._openRoom(null) }, "Raum anlegen")));
        return;
      }
      for (const room of d.rooms) main.append(this._buildHomeRoom(room));
    }

    _activeWeek(roomId) {
      const plan = this._plan(this._data.active_plan);
      const room = this._data.rooms.find((r) => r.id === roomId);
      if (room && room.own_week && plan.weeks[roomId]) return plan.weeks[roomId];
      return plan.week || Object.values(plan.weeks || {})[0];
    }

    _buildHomeRoom(room) {
      const els = { home: true };
      els.nowNum = h("span");
      els.now = h("div", { class: "temp-now" }, els.nowNum, h("small", { text: "°" }));
      els.state = h("ul", { class: "stack", "aria-label": "Was gerade gilt" });
      els.val = h("span", { class: "set-val" });
      els.minus = h("button", { class: "round big", "aria-label": `${room.name} kühler`, onclick: () => this._nudge(room, -1) }, svgIcon(ICON.minus));
      els.plus = h("button", { class: "round big", "aria-label": `${room.name} wärmer`, onclick: () => this._nudge(room, 1) }, svgIcon(ICON.plus));
      els.extra = h("div", { class: "room-extra" });
      els.dur = h("div", { class: "dur", hidden: true });
      els.alert = h("div", { class: "room-alert" });
      const today = dayKey(new Date());
      els.strip = h("div", { class: "strip", "aria-hidden": "true" });
      for (const seg of this._segments(this._activeWeek(room.id)[today])) {
        els.strip.append(h("div", { class: "seg", style: `left:${seg.from / 14.4}%;width:${(seg.to - seg.from) / 14.4}%;background:${this._lvCol(seg.level).bg}` }));
      }
      els.nowLine = h("div", { class: "now" });
      els.strip.append(els.nowLine);
      els.heat = h("span", { class: "heating", hidden: true }, svgIcon(ICON.flame), "heizt");
      const section = h("section", { class: "room home" },
        h("div", { class: "home-grid" },
          h("div", { class: "home-left" }, h("h2", { class: "room-name" }, room.name, els.heat), els.now),
          h("div", { class: "home-set" }, h("span", { class: "set-lbl", text: "Ziel" }), h("div", { class: "set-ctrl" }, els.minus, els.val, els.plus))),
        els.state, els.alert, els.extra, els.dur, els.strip);
      this._roomEls.set(room.id, els);
      return section;
    }

    _nudge(room, dir) {
      const els = this._roomEls.get(room.id);
      const st = this._data.status[room.id] || {};
      const climate = this._hass.states[room.climate];
      const step = (climate && climate.attributes.target_temp_step) || 0.5;
      const base = els.pending !== undefined ? els.pending : (st.desired !== undefined ? st.desired : 18);
      els.pending = Math.min(30, Math.max(5, Math.round((base + dir * step) / step) * step));
      rollen(els.val, `${fmtTemp(els.pending)}°`);
      clearTimeout(els.timer);
      els.timer = setTimeout(async () => {
        const temp = els.pending;
        const st2 = this._data.status[room.id] || {};
        const keep = st2.kind === "manual" ? this._currentEnd(room.id) : null;
        try { await this._call({ type: "heizplan/manual", room_id: room.id, temp, ...(keep || {}) }); } catch (e) { /* Hinweis kommt über _call */ }
        if (els.pending === temp) els.pending = undefined;
        if (!keep) this._openDur(room, true);
        this._updateStatus();
      }, 900);
    }

    // Ende der aktuellen Hand-Änderung so beibehalten, wie es gewählt wurde
    _currentEnd(roomId) {
      const o = (this._data.overrides || {})[roomId];
      if (!o) return null;
      if (o.end_mode === "open" || !o.until) return { mode: "open" };
      if (o.end_mode === "next") return { mode: "next" };
      return { until: o.until };
    }

    _openDur(room, open) {
      const els = this._roomEls.get(room.id);
      if (!els) return;
      const war = els.durOpen;
      els.durOpen = open === undefined ? !els.durOpen : open;
      els.dur.hidden = !els.durOpen;
      if (!els.durOpen) return;
      const st = this._data.status[room.id] || {};
      const temp = () => (els.pending !== undefined ? els.pending : st.desired);
      const o = (this._data.overrides || {})[room.id] || {};
      const planEnd = st.plan_until ? fmtUntil(st.plan_until) : "";
      const set = async (extra, btn) => {
        await this._call({ type: "heizplan/manual", room_id: room.id, temp: temp(), ...extra }, btn);
        this._openDur(room, false);
      };
      const opts = [
        ["next", `Bis Planwechsel${planEnd ? ` (${planEnd})` : ""}`, { mode: "next" }],
        ["60", "1 Std.", { minutes: 60 }],
        ["120", "2 Std.", { minutes: 120 }],
        ["240", "4 Std.", { minutes: 240 }],
        ["open", "Bis auf Weiteres", { mode: "open" }],
      ];
      const chips = opts.map(([k, label, extra]) => h("button", {
        class: "chip", "aria-pressed": String(o.end_mode === k || (k === "open" && o.kind === "manual" && !o.until)),
        onclick: (e) => set(extra, e.currentTarget),
      }, label));
      const timeIn = h("input", { type: "time", step: "900", value: "22:00", "aria-label": "Uhrzeit", autocomplete: "off", "data-lpignore": "true" });
      const timeGo = h("button", { class: "btn", onclick: (e) => {
        if (!timeIn.value) return;
        const [hh, mm] = timeIn.value.split(":").map(Number);
        const d = new Date(); d.setHours(hh, mm, 0, 0);
        if (d <= new Date()) d.setDate(d.getDate() + 1);
        set({ until: d.toISOString() }, e.currentTarget);
      } }, "Bis Uhrzeit");
      els.dur.replaceChildren(
        h("div", { class: "dur-head" }, h("span", { text: "Wie lange gilt die Temperatur?" }),
          h("button", { class: "icon-btn small", "aria-label": "Schließen", onclick: () => this._openDur(room, false) }, svgIcon(ICON.close))),
        h("div", { class: "choices" }, chips),
        h("div", { class: "dur-time" }, timeIn, timeGo));
      if (!war) aufgehen(els.dur, open ? els.val : els.extra.querySelector(".dur-btn"));
    }

    // ---- Einrichten
    _buildSetup(main) {
      const d = this._data;
      if (d.rooms.length) main.append(this._buildLevels(), this._buildPlans());
      if (d.rooms.length) main.append(h("h2", { class: "setup-h", text: "Räume" }));
      for (const room of d.rooms) main.append(this._buildRoom(room));
      main.append(h("div", { class: "setup-actions" },
        h("button", { class: "btn", onclick: () => this._openRoom(null) }, svgIcon(ICON.plus), "Raum hinzufügen"),
        h("button", { class: "btn", onclick: () => this._openAlerts() }, svgIcon(ICON.bell), "Warnungen"),
        h("button", { class: "btn", onclick: () => this._openSettings() }, svgIcon(ICON.gear), "Weitere Einstellungen")));
    }

    _buildLevels() {
      const d = this._data;
      const ids = d.levels.map((l) => l.id);
      if (!ids.includes(this._levelTab)) this._levelTab = ids[0];
      const rows = h("div", { class: "lv-rows" });
      const tabs = ids.map((l) => {
        const temps = d.rooms.map((r) => r.levels[l]);
        const lo = Math.min(...temps), hi = Math.max(...temps);
        const range = lo === hi ? `${fmtTemp(lo)}°` : `${fmtTemp(lo)}–${fmtTemp(hi)}°`;
        return h("button", { class: "lv-tab", style: this._lvStyle(l), role: "tab", "aria-selected": String(l === this._levelTab), onclick: () => {
          this._levelTab = l;
          tabs.forEach((t, i) => t.setAttribute("aria-selected", String(ids[i] === l)));
          markieren(tabs[0].parentNode, tabs[ids.indexOf(l)], "levels", "line");
          fill();
        } }, h("span", { class: "nm", text: this._lvName(l) }), h("span", { class: "rg", text: range }));
      });
      const fill = () => {
        const l = this._levelTab;
        rows.replaceChildren(...d.rooms.map((room) => this._stepper(room.name, room.levels[l], {}, (v) => this._queueLevel(room, l, v))));
      };
      fill();
      return h("section", { class: "levels-card", "aria-label": "Temperaturen der Stufen" },
        h("div", { class: "lv-tabs", role: "tablist" }, tabs), rows,
        h("div", { class: "lv-head" }, h("button", { class: "btn quiet", onclick: () => this._openLevels() }, svgIcon(ICON.edit), "Stufen bearbeiten")));
    }

    _buildPlans() {
      const d = this._data;
      const viewed = this._viewed();
      const tabs = d.plans.map((p) => h("button", {
        class: "plan-tab", role: "tab", "aria-selected": String(p.id === viewed.id),
        "aria-label": p.id === d.active_plan ? `${p.name} (aktiv)` : p.name,
        onclick: () => { this._viewPlan = p.id; this._roomsKey = ""; this._onData(this._data); },
      }, p.id === d.active_plan ? h("span", { class: "act", title: "aktiv" }) : null, p.name));
      const bar = h("div", { class: "plans", role: "tablist", "aria-label": "Pläne" },
        tabs,
        h("button", { class: "plan-edit", "aria-label": `Plan „${viewed.name}“ umbenennen oder löschen`, onclick: () => this._openPlanEdit(viewed) }, svgIcon(ICON.edit)),
        h("button", { class: "plan-tab add", "aria-label": "Neuer Plan", onclick: () => this._openPlanNew(viewed) }, svgIcon(ICON.plus), "Plan"));
      const active = this._plan(d.active_plan);
      const own = d.rooms.filter((r) => r.own_week).map((r) => r.name);
      const scope = own.length ? `Gilt für alle Räume außer ${own.join(", ")}.` : "Gilt für alle Räume.";
      const note = viewed.id === active.id
        ? h("div", { class: "plan-note quiet", text: d.plans.length > 1 ? `„${active.name}“ ist aktiv. ${scope}` : `${scope} Mit „Plan“ legst du weitere Pläne an, etwa für Urlaubstage zu Hause.` })
        : h("div", { class: "plan-note" },
          h("span", { text: `Du siehst „${viewed.name}“. Aktiv ist „${active.name}“.` }),
          h("button", { class: "btn primary", onclick: (e) => this._call({ type: "heizplan/plan/activate", plan_id: viewed.id }, e.currentTarget) }, "Diesen Plan verwenden"));
      this._shared = this._buildWeek(null);
      const legend = h("div", { class: "legend" }, d.levels.map((l) => {
        const temps = d.rooms.map((r) => r.levels[l.id]);
        const lo = Math.min(...temps), hi = Math.max(...temps);
        return h("span", {}, h("i", { style: `background:${this._colors(l.color).bg}` }), `${l.name} ${lo === hi ? fmtTemp(lo) : `${fmtTemp(lo)}–${fmtTemp(hi)}`}°`);
      }));
      return h("div", { class: "plan-block" }, bar, note, h("div", { class: "shared-week" }, this._shared.el, legend));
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
      const els = { home: false };
      els.own = room.own_week ? this._buildWeek(room.id) : null;
      const section = h("section", { class: "room setup" },
        h("div", { class: "setup-row" },
          h("h3", { class: "room-name", text: room.name }),
          h("button", { class: "btn quiet", onclick: () => this._openRoom(room) }, svgIcon(ICON.edit), "Bearbeiten")),
        els.own ? [h("p", { class: "own-note", text: "Eigene Zeiten für diesen Raum" }), els.own.el] : null,
        h("div", { class: "legend" }, this._data.levels.map((l) => h("span", {}, h("i", { style: `background:${this._colors(l.color).bg}` }), `${l.name} ${fmtTemp(room.levels[l.id])}°`))));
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
      if (this._view === "setup") {
        const activeView = this._viewed().id === d.active_plan;
        this._nowLines(this._shared, activeView && d.mode.type === "away");
        for (const room of d.rooms) {
          const els = this._roomEls.get(room.id);
          if (els && els.own) this._nowLines(els.own, false);
        }
        return;
      }
      this._renderModeBar();
      this._renderProblems();
      const now = new Date();
      const pct = (now.getHours() * 60 + now.getMinutes()) / 14.4;
      for (const room of d.rooms) {
        const els = this._roomEls.get(room.id);
        if (!els || !els.home) continue;
        const st = d.status[room.id] || {};
        const climate = this._hass.states[room.climate];
        const current = climate ? climate.attributes.current_temperature : st.current;
        const known = current !== null && current !== undefined;
        rollen(els.nowNum, known ? fmtTemp(current) : "–");
        els.now.lastChild.hidden = !known;
        els.heat.hidden = st.hvac_action !== "heating";
        if (els.pending === undefined) rollen(els.val, st.desired === undefined ? "–" : `${fmtTemp(st.desired)}°`);
        const locked = !st.available || ["window", "away"].includes(st.kind);
        els.minus.disabled = locked; els.plus.disabled = locked;
        els.state.replaceChildren(...this._stackItems(st));
        const mine = (d.problems || []).filter((p) => p.room_id === room.id && !(p.kind === "offline" && p.entity_id === room.climate));
        const alertKey = mine.map((p) => p.key + p.text).join("|");
        if (els.alertKey !== alertKey) {
          els.alertKey = alertKey;
          els.alert.replaceChildren(...mine.map((p) => h("button", { onclick: () => this._openProblems() }, svgIcon(ICON.alert), h("span", { text: p.text }))));
        }
        els.extra.replaceChildren(...(["boost", "manual"].includes(st.kind)
          ? [h("button", { class: "btn quiet back-plan", onclick: (e) => { els.pending = undefined; els.durOpen = false; els.dur.hidden = true; this._resume(room, e.currentTarget); } }, "Zurück zum Plan"),
            h("button", { class: "btn quiet dur-btn", "aria-expanded": String(!!els.durOpen), onclick: () => this._openDur(room) }, "Dauer ändern")]
          : []));
        if (!["boost", "manual"].includes(st.kind) && els.durOpen && els.pending === undefined) { els.durOpen = false; els.dur.hidden = true; }
        els.nowLine.style.left = `${pct}%`;
        els.strip.classList.toggle("paused", st.kind !== "plan" && st.available !== false);
      }
    }

    _renderModeBar() {
      const m = this._data.mode;
      const bar = this._modeBar;
      if (m.type === "away") {
        bar.className = "mode-bar away";
        const end = m.until ? `bis ${fmtUntil(m.until)}, danach wieder nach Plan` : m.auto_end ? "bis jemand nach Hause kommt, danach wieder nach Plan" : "bis auf Weiteres";
        bar.replaceChildren(
          h("div", { class: "txt" }, h("b", { text: `Abwesend: alle Räume ${fmtTemp(m.temp)} °C` }), end),
          h("div", { class: "acts" },
            h("button", { class: "btn", onclick: () => this._openAway() }, "Ändern"),
            h("button", { class: "btn primary", onclick: (e) => this._call({ type: "heizplan/mode", mode: "plan" }, e.currentTarget) }, "Beenden")));
      } else {
        bar.className = "mode-bar home-away";
        bar.replaceChildren(h("button", { class: "btn away-btn wide", onclick: () => this._openAway() }, svgIcon(ICON.away), "Abwesend"));
      }
    }

    _layerText(l) {
      const until = l.until ? ` bis ${fmtUntil(l.until)}` : "";
      switch (l.kind) {
        case "window": return l.after ? `Fenster zu: Heizung ab ${fmtUntil(l.after)} wieder an` : "Fenster offen: Heizung aus";
        case "away": return `Abwesend ${fmtTemp(l.temp)} °C${l.until ? until : this._data.mode.auto_end ? ", bis jemand nach Hause kommt" : ", bis auf Weiteres"}`;
        case "boost": return `Boost ${fmtTemp(l.temp)} °C${until}`;
        case "manual": return `Von Hand ${fmtTemp(l.temp)} °C${l.until ? until : ", bis auf Weiteres"}`;
        default: return `${this._lvName(l.level)} ${fmtTemp(l.temp)} °C${until}`;
      }
    }

    _layerColor(l) {
      if (l.kind === "plan") return this._lvCol(l.level).bg;
      if (l.kind === "window") return l.after ? "var(--hp-off)" : "var(--error-color, #c62828)";
      if (l.kind === "boost") return PALETTE.orange[0];
      if (l.kind === "away") return "var(--hp-off)";
      return "var(--hp-muted)";
    }

    _stackItems(st) {
      if (!st || st.available === undefined) return [];
      if (!st.available) return [h("li", { class: "on alert" }, h("span", { text: "Thermostat nicht erreichbar" }))];
      const active = { kind: st.kind, temp: st.desired, level: st.level, until: st.until, after: st.kind === "window" ? st.window_after_until : null };
      const items = [h("li", { class: `on ${st.kind === "window" && !active.after ? "alert" : ""}` },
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

    // Meldungen stapeln sich, die neueste liegt vorn. ok: gezeichneter Haken
    _toast(text, ok = false) {
      const list = this._toastList = this._toastList || [];
      if (!this._toastBox) this._toastBox = h("div", { class: "toasts", role: "status", "aria-live": "polite" });
      if (!this._toastBox.isConnected) this.shadowRoot.append(this._toastBox);
      this._toastBox.classList.toggle("over-sheet", !!this._sheet);
      const el = h("div", { class: "toast off" }, ok ? this._haken() : null, h("span", { text }));
      this._toastBox.append(el);
      el.getBoundingClientRect();
      el.classList.remove("off");
      list.unshift(el);
      while (list.length > 3) this._toastOff(list[list.length - 1]);
      this._toastOrder();
      setTimeout(() => this._toastOff(el), 3500);
    }
    _haken() {
      const svg = svgIcon("M12 2a10 10 0 1 1 0 20 10 10 0 1 1 0-20");
      const tick = svg.firstChild.cloneNode();
      tick.setAttribute("d", "m7.5 12.5 3 3 6-6.5");
      svg.append(tick);
      for (const p of svg.children) p.setAttribute("pathLength", "1");
      return svg;
    }
    _toastOrder() {
      const list = this._toastList || [];
      list.forEach((el) => { el.style.height = ""; });
      const front = list[0] && list[0].offsetHeight;
      list.forEach((el, i) => {
        el.classList.toggle("behind", i > 0);
        el.style.zIndex = String(9 - i);
        el.style.height = i ? `${front}px` : "";
        el.style.transform = i ? `translateY(${-i * 8}px) scale(${1 - i * 0.05})` : "";
      });
    }
    _toastOff(el) {
      const i = (this._toastList || []).indexOf(el);
      if (i < 0) return;
      this._toastList.splice(i, 1);
      el.style.transform = "";
      el.classList.add("off");
      setTimeout(() => el.remove(), 220);
      this._toastOrder();
    }

    async _resume(room, btn) {
      await this._call({ type: "heizplan/resume", room_id: room.id }, btn);
    }

    // ------------------------------------------------------------ Blätter
    _openSheet({ title, body, foot, guard, cls }) {
      this._closeSheet(true);
      this._sheetKind = null;
      for (const t of [...(this._toastList || [])]) this._toastOff(t);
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

    // hold: der rote Knopf muss gehalten werden (Löschen ganzer Pläne und Räume)
    _confirm(title, text, okLabel = "OK", hold = false) {
      return new Promise((resolve) => {
        const ok = hold ? h("button", { class: "btn hold" }, okLabel) : h("button", { class: "btn primary", onclick: () => done(true) }, okLabel);
        if (hold) halten(ok, () => done(true));
        const done = (v) => { scrim.remove(); resolve(v); };
        const sheet = h("div", { class: "sheet confirm", role: "alertdialog", "aria-modal": "true", "aria-label": title },
          h("div", { class: "sheet-head" }, h("h2", { text: title })),
          h("div", { class: "sheet-body" }, h("p", { text })),
          h("div", { class: "sheet-foot" },
            h("button", { class: "btn", onclick: () => done(false) }, "Abbrechen"), ok));
        const scrim = h("div", { class: "scrim", style: "align-items:center;z-index:15" }, sheet);
        scrim.addEventListener("click", (e) => { if (e.target === scrim) done(false); });
        this.shadowRoot.append(scrim);
        (hold ? sheet.querySelector(".btn") : ok).focus();
      });
    }

    _stepper(label, value, { step = 0.5, min = 5, max = 30, unit = "°C", swatch, format } = {}, onChange) {
      let v = value;
      const fmt = format || ((x) => `${fmtTemp(x)} ${unit}`);
      const val = h("span", { class: "val", text: fmt(v) });
      const set = (nv) => { v = Math.min(max, Math.max(min, Math.round(nv / step) * step)); rollen(val, fmt(v)); onChange(v); };
      return h("div", { class: "stepper" },
        h("span", { class: "name" }, swatch ? h("span", { class: `swatch ${swatch}` }) : null, label),
        h("span", { class: "ctrl" },
          h("button", { class: "round", "aria-label": `${label} verringern`, onclick: () => set(v - step) }, svgIcon(ICON.minus)),
          val,
          h("button", { class: "round", "aria-label": `${label} erhöhen`, onclick: () => set(v + step) }, svgIcon(ICON.plus))));
    }

    // ---- Boost
    _openBoost(room) {
      const st = { minutes: 60, temp: Math.max(...Object.values(room.levels)) };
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
        how: active && m.until ? "until" : active && m.auto_end ? "home" : "open",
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
        home: h("p", { class: "hint", text: "Endet von selbst, sobald jemand zu Hause ist." }),
        duration: h("div", {}, h("div", { class: "choices" }, durChips), durEnd),
        until: h("div", { class: "row2" },
          h("label", { class: "field", style: "margin-top:0" }, h("span", { class: "lbl", text: "Zurück am" }), dateIn),
          h("label", { class: "field", style: "margin-top:0" }, h("span", { class: "lbl", text: "um" }), timeIn)),
      };
      const paneBox = h("div", { style: "margin-top:12px" });
      const howOpts = [...(active && m.auto_end ? [["home", "Bis jemand heimkommt"]] : []), ["open", "Bis auf Weiteres"], ["duration", "Für eine Dauer"], ["until", "Bis Zeitpunkt"]];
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
        await this._call({ type: "heizplan/mode", mode: "away", temp: st.temp, until: until ? until.toISOString() : null, auto_end: st.how === "home" }, e.currentTarget);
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

    // ---- Pläne
    _nameField(value, label) {
      const input = h("input", { type: "text", value, maxlength: "30", autocomplete: "off", "data-lpignore": "true", "data-1p-ignore": "true", spellcheck: "false" });
      return { input, el: h("label", { class: "field" }, h("span", { class: "lbl", text: label }), input) };
    }

    _openPlanNew(from) {
      const f = this._nameField("", "Name des neuen Plans");
      const go = h("button", { class: "btn primary", onclick: async (e) => {
        const name = f.input.value.trim();
        if (!name) { this._toast("Bitte einen Namen eingeben."); f.input.focus(); return; }
        const plan = await this._call({ type: "heizplan/plan/create", name, copy_from: from.id }, e.currentTarget);
        this._closeSheet();
        this._viewPlan = plan.id; this._roomsKey = ""; this._onData(this._data);
        this._toast(`„${name}“ angelegt. Er ist noch nicht aktiv.`, true);
      } }, "Plan anlegen");
      this._openSheet({
        title: "Neuer Plan",
        guard: () => f.input.value.trim() !== "",
        body: [f.el, h("p", { class: "hint", text: `Startet als Kopie von „${from.name}“. Danach änderst du nur, was anders sein soll, und aktivierst ihn mit „Diesen Plan verwenden“.` })],
        foot: [h("button", { class: "btn", onclick: () => this._sheetClose() }, "Abbrechen"), go],
      });
      setTimeout(() => f.input.focus(), 50);
    }

    _openPlanEdit(plan) {
      const isActive = plan.id === this._data.active_plan;
      const f = this._nameField(plan.name, "Name");
      const save = h("button", { class: "btn primary", onclick: async (e) => {
        const name = f.input.value.trim();
        if (!name) { this._toast("Bitte einen Namen eingeben."); return; }
        if (name !== plan.name) await this._call({ type: "heizplan/plan/rename", plan_id: plan.id, name }, e.currentTarget);
        this._closeSheet();
      } }, "Speichern");
      const del = h("button", { class: "btn danger", style: "margin-top:24px", disabled: isActive || this._data.plans.length < 2, onclick: async () => {
        const ok = await this._confirm(`„${plan.name}“ löschen?`, "Die Wochenpläne aller Räume in diesem Plan werden gelöscht.", "Zum Löschen halten", true);
        if (!ok) return;
        await this._call({ type: "heizplan/plan/delete", plan_id: plan.id });
        this._closeSheet();
        this._viewPlan = this._data.active_plan;
      } }, svgIcon(ICON.trash), "Plan löschen");
      this._openSheet({
        title: "Plan bearbeiten",
        guard: () => f.input.value.trim() !== plan.name,
        body: [f.el, del, isActive ? h("p", { class: "hint", text: "Der aktive Plan lässt sich nicht löschen. Aktiviere vorher einen anderen." }) : null],
        foot: [h("button", { class: "btn", onclick: () => this._sheetClose() }, "Abbrechen"), save],
      });
    }

    // ---- Stufen bearbeiten
    _openLevels() {
      const rows = clone(this._data.levels).map((l) => ({ ...l, gone: false, replace: null }));
      const initial = JSON.stringify(rows);
      const list = h("div");
      const used = (id) => this._data.plans.some((p) => Object.values(p.weeks).some((w) => DAYS.some((dd) => w[dd].some((b) => b.level === id))));
      const render = () => {
        const alive = rows.filter((r) => !r.gone);
        list.replaceChildren(...rows.map((r) => {
          if (r.gone) {
            const sel = h("select", {}, alive.filter((a) => a.id).map((a) => h("option", { value: a.id, selected: a.id === r.replace }, a.name)));
            if (!r.replace && alive[0]) r.replace = alive.find((a) => a.id) ? alive.find((a) => a.id).id : null;
            sel.addEventListener("change", () => { r.replace = sel.value; });
            return h("div", { class: "lv-edit-row" },
              h("div", { class: "lv-gone" }, h("s", { text: r.name }),
                used(r.id) ? [h("span", { text: "wird gelöscht. In den Plänen ersetzen durch" }), sel] : h("span", { text: "wird gelöscht." }),
                h("button", { class: "btn quiet", onclick: () => { r.gone = false; r.replace = null; render(); } }, "Rückgängig")));
          }
          const name = h("input", { type: "text", value: r.name, maxlength: "20", autocomplete: "off", "data-lpignore": "true", "data-1p-ignore": "true", "aria-label": "Name der Stufe" });
          name.addEventListener("input", () => { r.name = name.value; });
          const colors = Object.keys(PALETTE).map((k) => h("button", {
            class: "color", style: `background:${this._colors(k).bg}`, "aria-label": PALETTE_NAME[k], "aria-pressed": String(r.color === k),
            onclick: () => { r.color = k; render(); },
          }));
          const del = h("button", { class: "icon-btn", "aria-label": `${r.name} löschen`, disabled: alive.length <= 1, onclick: () => {
            if (!r.id) { rows.splice(rows.indexOf(r), 1); } else { r.gone = true; }
            render();
          } }, svgIcon(ICON.trash));
          return h("div", { class: "lv-edit-row" }, h("div", { class: "lv-edit-top" }, h("span", { class: "swatch", style: `background:${this._colors(r.color).bg};width:18px;height:18px` }), name, del), h("div", { class: "colors" }, colors));
        }));
        addBtn.disabled = alive.length >= 6;
      };
      const addBtn = h("button", { class: "btn", style: "margin-top:16px", onclick: () => {
        const usedColors = rows.map((r) => r.color);
        rows.push({ id: null, name: "", color: Object.keys(PALETTE).find((k) => !usedColors.includes(k)) || "grau", gone: false, replace: null });
        render();
        const inputs = list.querySelectorAll("input[type=text]");
        if (inputs.length) inputs[inputs.length - 1].focus();
      } }, svgIcon(ICON.plus), "Stufe hinzufügen");
      render();
      const save = h("button", { class: "btn primary", onclick: async (e) => {
        const alive = rows.filter((r) => !r.gone);
        if (alive.some((r) => !r.name.trim())) { this._toast("Jede Stufe braucht einen Namen."); return; }
        const replace = {};
        for (const r of rows.filter((x) => x.gone)) {
          if (used(r.id) && !r.replace) { this._toast(`Bitte eine Ersatz-Stufe für „${r.name}“ wählen.`); return; }
          replace[r.id] = r.replace || (alive.find((a) => a.id) || {}).id;
        }
        await this._call({ type: "heizplan/levels/save", levels: alive.map((r) => ({ id: r.id, name: r.name.trim(), color: r.color })), replace }, e.currentTarget);
        this._closeSheet();
        this._toast("Stufen gespeichert", true);
      } }, "Speichern");
      this._openSheet({
        title: "Stufen bearbeiten",
        guard: () => JSON.stringify(rows) !== initial,
        body: [
          h("p", { class: "hint", text: "Bis zu 6 Stufen. Die Temperatur je Raum stellst du danach in der Stufen-Karte ein; neue Stufen starten mit den Werten von Eco." }),
          list, addBtn,
        ],
        foot: [h("button", { class: "btn", onclick: () => this._sheetClose() }, "Abbrechen"), save],
      });
    }

    // ---- Einstellungen
    // ---- Warnungen
    _renderProblems() {
      const bar = this._problemBar;
      if (!bar) return;
      const list = this._data.problems || [];
      const key = list.map((p) => p.key + p.text).join("|");
      if (key === this._problemKey) return;
      this._problemKey = key;
      bar.hidden = !list.length;
      if (!list.length) { bar.replaceChildren(); return; }
      const head = list.length === 1 ? list[0].label : `${list.length} Probleme an der Heizung`;
      const sub = list.length === 1 ? list[0].text : list.map((p) => p.label).filter((v, i, a) => a.indexOf(v) === i).join(", ");
      bar.setAttribute("aria-label", `${head}. Details anzeigen`);
      bar.replaceChildren(svgIcon(ICON.alert), h("span", { class: "txt" }, h("b", { text: head }), sub), h("span", { class: "more", text: "Details" }));
      if (this._sheetKind === "problems" && this._sheet) this._openProblems();
    }

    _openProblems() {
      const list = this._data.problems || [];
      const since = (iso) => {
        const d = new Date(iso);
        return `seit ${fmtUntil(iso).replace(/^morgen /, "")}${d.toDateString() === new Date().toDateString() ? " Uhr" : ""}`;
      };
      const body = list.length
        ? list.map((p) => h("div", { class: "pb-item" }, h("b", { text: p.label }), h("p", { text: p.text }), /\bseit\b/.test(p.text) ? null : h("p", { class: "since", text: since(p.since) })))
        : [h("p", { class: "pb-none", text: "Gerade ist alles in Ordnung." })];
      const service = this._data.settings.notify_service;
      body.push(h("p", { class: "hint", text: service
        ? "Diese Liste steht auch in der Glocke von Home Assistant. Ist ein Problem behoben, verschwindet es von selbst."
        : "Diese Liste steht auch in der Glocke von Home Assistant. Aufs Handy kommt noch nichts: unter Einrichten → Warnungen ein Handy wählen." }));
      this._openSheet({
        title: list.length === 1 ? "Ein Problem" : list.length ? `${list.length} Probleme` : "Keine Probleme",
        body,
        foot: [h("button", { class: "btn", onclick: () => { this._closeSheet(); this._show("setup"); this._openAlerts(); } }, svgIcon(ICON.bell), "Warnungen einstellen"),
          h("button", { class: "btn primary", onclick: () => this._closeSheet() }, "Schließen")],
      });
      this._sheetKind = "problems";
    }

    async _openAlerts() {
      if (!this._data) return;
      const s = clone(this._data.settings);
      s.alerts_off = s.alerts_off || [];
      const initial = JSON.stringify(s);
      let services = [];
      try { services = await this._hass.callWS({ type: "heizplan/alerts/services" }); } catch (e) { services = []; }
      const sel = h("select", { "aria-label": "Handy für Warnungen" },
        h("option", { value: "", selected: !s.notify_service }, "Kein Handy, nur Glocke in Home Assistant"),
        services.map((x) => h("option", { value: x.service, selected: x.service === s.notify_service }, x.label)),
        s.notify_service && !services.some((x) => x.service === s.notify_service)
          ? h("option", { value: s.notify_service, selected: true }, `${s.notify_service} (nicht gefunden)`) : null);
      const testBtn = h("button", { class: "btn", disabled: !s.notify_service, onclick: async (e) => {
        await this._call({ type: "heizplan/alerts/test", service: s.notify_service }, e.currentTarget);
        this._toast("Testnachricht gesendet", true);
      } }, "Test senden");
      sel.addEventListener("change", () => { s.notify_service = sel.value; testBtn.disabled = !sel.value; hintNote(); });
      const kinds = [
        ["target", "Thermostat übernimmt nicht", "Das Thermostat steht nach dem Senden weiter auf einer anderen Temperatur.", ["alert_target_min", "Melden nach", 5, 5, 120, (x) => fmtMinutes(x)]],
        ["cold", "Raum wird nicht warm", "Der Raum bleibt deutlich unter dem Ziel, obwohl geheizt werden soll.", ["alert_cold_min", "Melden nach", 30, 30, 480, (x) => fmtMinutes(x)], ["alert_cold_delta", "Ab so viel unter dem Ziel", 0.5, 0.5, 6, (x) => `${fmtTemp(x)} °C`]],
        ["window", "Fenster lange offen", "Ein Fenster bleibt offen, während der Raum heizen sollte.", ["alert_window_min", "Melden nach", 5, 5, 240, (x) => fmtMinutes(x)]],
        ["offline", "Gerät nicht erreichbar", "Thermostat oder Fenstersensor meldet sich nicht mehr.", ["alert_offline_min", "Melden nach", 10, 10, 480, (x) => fmtMinutes(x)]],
        ["battery", "Akku schwach", "Gilt für die Thermostate und Fenstersensoren der Räume.", ["alert_battery", "Melden ab", 5, 5, 50, (x) => `${x} %`]],
        ["error", "Heizplan hat ein Problem", "Ein Thermostat fehlt in Home Assistant oder die Steuerung hat einen Fehler.", null],
      ];
      const rows = kinds.map(([kind, title, desc, ...steps]) => {
        const box = schalter(!s.alerts_off.includes(kind));
        const wrap = h("div", { class: `al-kind ${s.alerts_off.includes(kind) ? "off" : ""}` },
          h("label", { class: "check" }, box, h("span", {}, h("b", { text: title }), h("small", { text: desc }))),
          steps.filter(Boolean).map(([key, label, step, min, max, format]) => this._stepper(label, s[key], { step, min, max, format }, (v) => { s[key] = v; })));
        box.addEventListener("change", () => {
          s.alerts_off = box.checked ? s.alerts_off.filter((k) => k !== kind) : [...s.alerts_off, kind];
          wrap.classList.toggle("off", !box.checked);
        });
        return wrap;
      });
      // Länger weg: Frage aufs Handy, ob Abwesend starten soll
      const hintBox = schalter(s.away_hint);
      const hintWarn = h("p", { class: "warn-note" });
      const located = Object.values(this._hass.states).some((x) => x.entity_id.startsWith("person.") && (x.attributes.device_trackers || []).length);
      const hintNote = () => {
        hintWarn.textContent = !s.notify_service ? "Dafür oben ein Handy auswählen."
          : !located ? "In Home Assistant ist noch keiner Person ein Handy zugeordnet (Einstellungen, Personen)." : "";
        hintWarn.hidden = !s.away_hint || !hintWarn.textContent;
      };
      const hintRow = h("div", { class: `al-kind ${s.away_hint ? "" : "off"}` },
        h("label", { class: "check" }, hintBox, h("span", {}, h("b", { text: "Fragen, ob Abwesend starten soll" }),
          h("small", { text: "Kommt einmal aufs Handy, wenn so lange niemand zu Hause ist. Du startest Abwesend direkt aus der Nachricht." }))),
        this._stepper("Fragen nach", s.away_hint_hours, { step: 1, min: 2, max: 72, format: (x) => `${x} Std.` }, (v) => { s.away_hint_hours = v; }),
        hintWarn);
      hintBox.addEventListener("change", () => { s.away_hint = hintBox.checked; hintRow.classList.toggle("off", !s.away_hint); hintNote(); });
      hintNote();
      const qStart = h("input", { type: "time", value: s.quiet_start, "aria-label": "Nachtruhe ab", autocomplete: "off", "data-lpignore": "true" });
      const qEnd = h("input", { type: "time", value: s.quiet_end, "aria-label": "Nachtruhe bis", autocomplete: "off", "data-lpignore": "true" });
      qStart.addEventListener("input", () => { s.quiet_start = qStart.value; });
      qEnd.addEventListener("input", () => { s.quiet_end = qEnd.value; });
      const save = h("button", { class: "btn primary", onclick: async (e) => {
        if (!/^\d\d:\d\d$/.test(s.quiet_start) || !/^\d\d:\d\d$/.test(s.quiet_end)) { this._toast("Bitte beide Uhrzeiten der Nachtruhe angeben."); return; }
        const keys = ["notify_service", "alerts_off", "alert_battery", "alert_offline_min", "alert_window_min", "alert_cold_delta", "alert_cold_min", "alert_target_min", "quiet_start", "quiet_end", "away_hint", "away_hint_hours"];
        await this._call({ type: "heizplan/settings", settings: Object.fromEntries(keys.map((k) => [k, s[k]])) }, e.currentTarget);
        this._closeSheet();
        this._toast("Warnungen gespeichert", true);
      } }, "Speichern");
      const err = this._data.notify_error;
      this._openSheet({
        title: "Warnungen",
        guard: () => JSON.stringify(s) !== initial,
        body: [
          h("div", { class: "field" }, h("span", { class: "lbl", text: "Aufs Handy über die Companion App" }),
            h("div", { class: "notify-row" }, sel, testBtn),
            err ? h("p", { class: "warn-note", text: `Letzte Nachricht kam nicht an: ${err}` }) : null,
            h("p", { class: "hint", text: "Probleme stehen immer auch in der Glocke von Home Assistant und oben auf der Seite Heizung." })),
          h("div", { class: "field" }, h("span", { class: "lbl", text: "Was gemeldet wird" }), rows),
          h("div", { class: "field" }, h("span", { class: "lbl", text: "Wenn du länger weg bist" }), hintRow),
          h("div", { class: "field" }, h("span", { class: "lbl", text: "Nachtruhe" }),
            h("div", { class: "row2" },
              h("label", { class: "q-lbl" }, h("span", { text: "von" }), qStart),
              h("label", { class: "q-lbl" }, h("span", { text: "bis" }), qEnd)),
            h("p", { class: "hint", text: "In dieser Zeit kommt nichts aufs Handy. Was dann noch offen ist, kommt am Ende der Nachtruhe gesammelt, und offene Probleme erinnern dort einmal am Tag. Gleiche Uhrzeiten schalten die Nachtruhe ab." })),
        ],
        foot: [h("button", { class: "btn", onclick: () => this._sheetClose() }, "Abbrechen"), save],
      });
      this._sheetKind = "alerts";
    }

    _openSettings() {
      if (!this._data) return;
      const s = clone(this._data.settings);
      const initial = JSON.stringify(s);
      const shortBox = schalter(s.overview_shortcut);
      shortBox.addEventListener("change", () => { s.overview_shortcut = shortBox.checked; });
      const save = h("button", { class: "btn primary", onclick: async (e) => {
        await this._call({ type: "heizplan/settings", settings: { overview_shortcut: s.overview_shortcut, manual_hours: s.manual_hours, window_delay: s.window_delay, window_after_min: s.window_after_min ?? 5 } }, e.currentTarget);
        this._closeSheet();
        this._toast("Einstellungen gespeichert", true);
      } }, "Speichern");
      this._openSheet({
        title: "Einstellungen",
        guard: () => JSON.stringify(s) !== initial,
        body: [
          h("div", { class: "field" },
            this._stepper("Hand-Änderung gilt", s.manual_hours, { step: 0.5, min: 0.5, max: 12, format: (x) => `${x.toLocaleString("de-DE")} Std.` }, (v) => { s.manual_hours = v; }),
            h("p", { class: "hint", text: "Stellst du die Temperatur von Hand ein (auf der Startseite oder am Thermostat), gilt sie so lange. Danach wieder der Wochenplan." })),
          h("div", { class: "field" },
            this._stepper("Fenster-Wartezeit", s.window_delay, { step: 15, min: 0, max: 600, format: (x) => `${x} s` }, (v) => { s.window_delay = v; }),
            h("p", { class: "hint", text: "So lange muss ein Fenster offen sein, bis die Heizung im Raum ausgeht. Kurzes Lüften bleibt so ohne Wirkung." })),
          h("div", { class: "field" },
            this._stepper("Nachlauf nach dem Schließen", s.window_after_min ?? 5, { step: 1, min: 0, max: 30, format: (x) => (x ? fmtMinutes(x) : "aus") }, (v) => { s.window_after_min = v; }),
            h("p", { class: "hint", text: "So lange bleibt die Heizung noch aus, nachdem das Fenster wieder zu ist. Wände und Möbel wärmen die frische Luft in der Zeit schon etwas an." })),
          h("div", { class: "field al-kind" },
            h("label", { class: "check" }, shortBox, h("span", {}, h("b", { text: "Auf der Übersicht zeigen" }),
              h("small", { text: "Verknüpfung zur Heizung auf der Startseite von Home Assistant. Wird geheizt, zeigt sie eine Flamme in Orange." })))),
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
        id: null, name: "", climate: climates[0].entity_id, windows: [], levels: null, week: null,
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
        delete payload.week;
        if (!payload.levels) delete payload.levels;
        if (!payload.id) delete payload.id;
        await this._call({ type: "heizplan/room/save", room: payload }, e.currentTarget);
        this._closeSheet();
        this._toast(isNew ? `${payload.name} angelegt` : "Gespeichert", true);
      } }, isNew ? "Raum anlegen" : "Speichern");

      const remove = !isNew ? h("button", { class: "btn danger", style: "margin-top:24px", onclick: async () => {
        const ok = await this._confirm(`${room.name} entfernen?`, "Der Wochenplan dieses Raums wird gelöscht. Das Thermostat bleibt auf der zuletzt gesetzten Temperatur.", "Zum Entfernen halten", true);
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
          (() => {
            const cb = schalter(!!r.own_week);
            cb.addEventListener("change", () => { r.own_week = cb.checked; });
            return h("div", { class: "field" }, h("span", { class: "lbl", text: "Zeiten" }),
              h("label", { class: "check" }, cb, "Eigene Zeiten für diesen Raum"),
              h("p", { class: "hint", text: "Sonst gilt die gemeinsame Woche des Plans. Eigene Zeiten starten als Kopie davon, z. B. damit das Bad nur morgens warm wird." }));
          })(),
          remove,
        ],
        foot: [h("button", { class: "btn", onclick: () => this._sheetClose() }, "Abbrechen"), save],
      });
    }

    // ---- Tag bearbeiten
    _openDay(roomId, day) {
      const rooms = this._data.rooms;
      const room = roomId ? rooms.find((r) => r.id === roomId) : null;
      const tempOf = (lid) => {
        if (room) return `${fmtTemp(room.levels[lid])}°`;
        const t = rooms.map((r) => r.levels[lid]); const lo = Math.min(...t), hi = Math.max(...t);
        return lo === hi ? `${fmtTemp(lo)}°` : `${fmtTemp(lo)}–${fmtTemp(hi)}°`;
      };
      if (roomId && !room) return;
      const plan = this._viewed();
      const ids = this._data.levels.map((l) => l.id);
      const blocks = clone(this._week(roomId)[day]);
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
            class: `blk ${i === blocks.length - 1 ? "last" : ""}`,
            style: `left:${from / 14.4}%;width:${(to - from) / 14.4}%;${this._lvStyle(b.level)}`,
            "aria-pressed": String(i === selected),
            "aria-label": `${b.start} bis ${fromMin(to)}, ${this._lvName(b.level)}`,
            onclick: () => { selected = i; render(); },
          }, wide ? h("b", { text: this._lvName(b.level) }) : null, wide ? tempOf(b.level) : null);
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
          const tilt = neigen(tip);
          const onMove = (ev) => { move(((ev.clientX - rect.left) / rect.width) * 1440); tilt(ev.clientX); };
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
          h("div", { class: "levels" }, ids.map((l) => h("button", {
            style: this._lvStyle(l), "aria-pressed": String(b.level === l),
            onclick: () => { b.level = l; render(); },
          }, this._lvName(l), h("span", { text: tempOf(l) })))),
          h("div", { class: "detail-actions" },
            h("button", { class: "btn", disabled: to - from < 30, onclick: () => {
              const mid = Math.round((from + (to - from) / 2) / 15) * 15;
              const other = ids.find((l) => l !== b.level && (i + 1 >= blocks.length || blocks[i + 1].level !== l)) || ids.find((l) => l !== b.level) || b.level;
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
        const week = clone(this._week(roomId));
        const merged = [];
        for (const b of blocks) if (!merged.length || merged[merged.length - 1].level !== b.level) merged.push({ ...b });
        week[day] = merged;
        for (const dd of copyTo) week[dd] = clone(merged);
        await this._call({ type: "heizplan/week/save", plan_id: plan.id, room_id: room ? room.id : null, week }, e.currentTarget);
        this._closeSheet();
        this._toast(copyTo.size ? `Gespeichert, auch für ${[...copyTo].map((x) => DAY_SHORT[x]).join(", ")}` : "Gespeichert", true);
      } }, "Speichern");

      render();
      this._openSheet({
        title: `${DAY_LONG[day]}: ${room ? room.name : "alle Räume"}${this._data.plans.length > 1 ? ` (${plan.name})` : ""}`,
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
