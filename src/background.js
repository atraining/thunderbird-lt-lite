// Registers the editor script for every new compose window and serves API calls and the context menu.
browser.composeScripts.register({
  js: [{ file: "/settings.js" }, { file: "/editor.js" }],
  css: [{ file: "/editor.css" }],
});

browser.runtime.onMessage.addListener(async (msg) => {
  if (msg.cmd === "settings") return ltLoadSettings();
  if (msg.cmd === "addWord") {
    try {
      await ltAddWord(msg.word, await ltLoadSettings());
      return { ok: true };
    } catch (e) {
      console.warn("LT Lite:", e);
      return { ok: false, error: String(e.message || e) };
    }
  }
  if (msg.cmd === "check") {
    try {
      return await ltCheck(msg.text, await ltLoadSettings());
    } catch (e) {
      return { error: String(e.message || e) };
    }
  }
  return undefined;
});

// Make sure the suggestion card can never end up in a sent message.
browser.compose.onBeforeSend.addListener(async (tab) => {
  try {
    await browser.tabs.sendMessage(tab.id, { cmd: "hideCard" });
  } catch {}
});

// ---- Context menu: suggestions on right-click over an underlined word ----
let menuState = null; // { tabId, id, word, replacements }
let shownSeq = 0;

browser.menus.onShown.addListener(async (info, tab) => {
  if (!info.contexts.includes("compose_body") || !tab) return;
  const my = ++shownSeq;
  await browser.menus.removeAll();
  let res;
  try {
    res = await browser.tabs.sendMessage(tab.id, { cmd: "contextMatch" });
  } catch {
    return;
  }
  if (my !== shownSeq || !res || !res.ok) return;
  const s = await ltLoadSettings();
  menuState = { tabId: tab.id, id: res.id, word: res.expected, replacements: res.replacements };
  const ctx = ["compose_body"];
  browser.menus.create({ id: "lt-msg", title: res.message, enabled: false, contexts: ctx });
  if (!res.replacements.length) {
    browser.menus.create({ id: "lt-none", title: "(kein Vorschlag)", enabled: false, contexts: ctx });
  }
  res.replacements.forEach((v, i) => {
    browser.menus.create({ id: `lt-r-${i}`, title: v === "" ? "(entfernen)" : `→ ${v}`, contexts: ctx });
  });
  browser.menus.create({ id: "lt-sep", type: "separator", contexts: ctx });
  browser.menus.create({ id: "lt-ignore", title: "Ignorieren", contexts: ctx });
  if (res.kind === "spelling" && ltHasPremium(s)) {
    browser.menus.create({ id: "lt-add", title: `„${res.expected}“ ins Wörterbuch`, contexts: ctx });
  }
  browser.menus.refresh();
});

browser.menus.onHidden.addListener(() => {
  shownSeq++;
  browser.menus.removeAll();
});

browser.menus.onClicked.addListener(async (info) => {
  const st = menuState;
  if (!st) return;
  const id = String(info.menuItemId);
  if (id.startsWith("lt-r-")) {
    const value = st.replacements[Number(id.slice(5))];
    await browser.tabs.sendMessage(st.tabId, { cmd: "applyMatch", id: st.id, value });
  } else if (id === "lt-ignore") {
    await browser.tabs.sendMessage(st.tabId, { cmd: "ignoreMatch", id: st.id });
  } else if (id === "lt-add") {
    try {
      await ltAddWord(st.word, await ltLoadSettings());
      await browser.tabs.sendMessage(st.tabId, { cmd: "dropWord", word: st.word });
    } catch (e) {
      console.warn("LT Lite:", e);
    }
  }
});
