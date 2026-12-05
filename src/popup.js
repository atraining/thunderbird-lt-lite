const $ = (id) => document.getElementById(id);
let tabId = null;
let settings = null;
let matches = [];

function status(t) { $("status").textContent = t; }

async function composeTab() {
  let tabs = await browser.tabs.query({ active: true, currentWindow: true });
  let t = tabs.find((x) => x.type === "messageCompose");
  if (!t) {
    tabs = await browser.tabs.query({ type: "messageCompose", lastFocusedWindow: true });
    t = tabs[0];
  }
  if (!t) throw new Error("Kein Verfassen-Fenster gefunden.");
  return t.id;
}

async function send(msg) {
  return browser.tabs.sendMessage(tabId, { ...msg, opts: settings });
}

async function ensureScript() {
  try {
    await browser.tabs.sendMessage(tabId, { cmd: "ping" });
  } catch {
    await browser.tabs.insertCSS(tabId, { file: "/editor.css" });
    await browser.tabs.executeScript(tabId, { file: "/settings.js" });
    await browser.tabs.executeScript(tabId, { file: "/editor.js" });
  }
}

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
}

const kind = ltKind;

function flagged(m) {
  return m.context.text.substr(m.context.offset, m.context.length);
}

function render() {
  const list = $("list");
  list.textContent = "";
  if (!matches.length) {
    list.append(el("div", "empty", "Keine Fehler gefunden ✓"));
    status("Alles in Ordnung");
    return;
  }
  status(`${matches.length} Hinweis${matches.length === 1 ? "" : "e"}`);
  for (const m of matches) {
    const item = el("div", `item ${kind(m)}`);
    item.append(el("div", "msg", m.shortMessage || m.message));
    if (m.shortMessage && m.message && m.message !== m.shortMessage) item.title = m.message;

    const ctx = el("div", "ctx");
    const c = m.context;
    ctx.append(c.text.slice(0, c.offset), el("mark", null, flagged(m)), c.text.slice(c.offset + c.length));
    ctx.title = "Im Text anzeigen";
    ctx.onclick = () => send({ cmd: "select", offset: m.offset, length: m.length, expected: m._expected });
    item.append(ctx);

    const btns = el("div", "btns");
    for (const r of (m.replacements || []).slice(0, 5)) {
      const b = el("button", "fix", r.value === "" ? "(entfernen)" : r.value);
      b.onclick = () => apply(m, r.value);
      btns.append(b);
    }
    const ign = el("button", null, "Ignorieren");
    ign.onclick = () => { matches = matches.filter((x) => x !== m); render(); };
    btns.append(ign);
    if (kind(m) === "spelling" && ltHasPremium(settings)) {
      const add = el("button", null, "Ins Wörterbuch");
      add.onclick = async () => {
        const word = m._expected;
        try {
          await ltAddWord(word, settings);
          matches = matches.filter((x) => !(kind(x) === "spelling" && x._expected === word));
          render();
        } catch (e) { showError(e); }
      };
      btns.append(add);
    }
    item.append(btns);
    list.append(item);
  }
}

async function apply(m, value) {
  const res = await send({ cmd: "apply", offset: m.offset, length: m.length, expected: m._expected, replacement: value });
  if (!res || !res.ok) {
    status("Stelle nicht mehr gefunden – bitte neu prüfen");
    return;
  }
  const delta = value.length - m.length;
  matches = matches.filter((x) => x !== m);
  for (const x of matches) if (x.offset > res.at) x.offset += delta;
  render();
}

function showError(e) {
  const d = el("div", "error", String(e && e.message ? e.message : e));
  $("list").prepend(d);
  status("Fehler");
}

async function run() {
  $("list").textContent = "";
  status("Prüfe …");
  try {
    settings = await ltLoadSettings();
    tabId = await composeTab();
    await ensureScript();
    const { text } = await send({ cmd: "extract" });
    if (!text || !text.trim()) {
      $("list").append(el("div", "empty", "Kein Text zum Prüfen."));
      status("");
      return;
    }
    const data = await ltCheck(text, settings);
    matches = (data.matches || []).map((raw) => {
      const m = ltTrimMatch(text, raw);
      return { ...m, _expected: text.substr(m.offset, m.length) };
    });
    render();
    const lang = data.language && data.language.name;
    if (lang) $("status").textContent += ` · ${lang}${ltHasPremium(settings) ? " · Premium" : ""}`;
  } catch (e) {
    showError(e);
  }
}

$("recheck").onclick = run;
$("settings").onclick = () => browser.runtime.openOptionsPage();
run();
