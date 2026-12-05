// Runs inside the compose editor (registered compose script, or injected by the popup). Underlines are drawn with the CSS Custom Highlight API:
// nothing is inserted into the mail DOM. No observers, no intervals; one debounce timer.
(() => {
  if (window.__ltLiteLoaded) return;
  window.__ltLiteLoaded = true;

  const BLOCK = new Set([
    "p", "div", "li", "ul", "ol", "h1", "h2", "h3", "h4", "h5", "h6", "pre",
    "table", "tr", "td", "th", "blockquote", "section", "article", "header", "footer", "hr",
  ]);
  const IGNORE = new Set(["script", "style", "head", "title", "img", "svg", "object"]);
  const QUOTE_SEL = 'blockquote[type="cite"], .moz-cite-prefix, .moz-forward-container';
  const SIG_SEL = ".moz-signature";
  const MAX_CHARS = 100000;
  const norm = (s) => s.replace(/\u00a0/g, " ");

  let opts = { skipQuotes: true, skipSignature: true, inline: true };

  function extract() {
    let text = "";
    const segs = [];
    const nl = () => { if (text.length && !text.endsWith("\n")) text += "\n"; };
    const walk = (node) => {
      for (let c = node.firstChild; c; c = c.nextSibling) {
        if (c.nodeType === Node.TEXT_NODE) {
          if (!c.data.length) continue;
          segs.push({ start: text.length, len: c.data.length, node: c });
          text += norm(c.data);
        } else if (c.nodeType === Node.ELEMENT_NODE) {
          const tag = c.localName;
          if (tag === "br") { text += "\n"; continue; }
          if (IGNORE.has(tag)) continue;
          if ((opts.skipQuotes && c.matches(QUOTE_SEL)) || (opts.skipSignature && c.matches(SIG_SEL))) {
            nl();
            continue;
          }
          const block = BLOCK.has(tag);
          if (block) nl();
          walk(c);
          if (block) nl();
        }
      }
    };
    if (document.body) walk(document.body);
    return { text, segs };
  }

  function locate(segs, pos, isEnd) {
    for (const s of segs) {
      const lo = s.start, hi = s.start + s.len;
      if (isEnd ? (pos > lo && pos <= hi) : (pos >= lo && pos < hi)) return { node: s.node, offset: pos - lo };
    }
    return null;
  }

  function rangeFor(segs, off, len) {
    const a = locate(segs, off, false);
    const b = len ? locate(segs, off + len, true) : a;
    if (!a || !b) return null;
    const r = document.createRange();
    r.setStart(a.node, a.offset);
    r.setEnd(b.node, b.offset);
    return r;
  }

  function select(range) {
    const sel = window.getSelection();
    sel.removeAllRanges();
    sel.addRange(range);
    const el = range.startContainer.parentElement;
    if (el) el.scrollIntoView({ block: "nearest" });
  }

  function replaceRange(range, value) {
    select(range);
    const done = value
      ? document.execCommand("insertText", false, value)
      : document.execCommand("delete", false);
    if (!done) {
      range.deleteContents();
      if (value) range.insertNode(document.createTextNode(value));
    }
  }

  // ---- Popup support (offset based) ----
  function resolveRange(msg) {
    const { text, segs } = extract();
    let off = msg.offset;
    if (text.substr(off, msg.length) !== msg.expected) {
      let best = -1, i = text.indexOf(msg.expected);
      while (i !== -1) {
        if (best === -1 || Math.abs(i - msg.offset) < Math.abs(best - msg.offset)) best = i;
        i = text.indexOf(msg.expected, i + 1);
      }
      if (best === -1) return null;
      off = best;
    }
    const range = rangeFor(segs, off, msg.length);
    return range ? { range, off } : null;
  }

  // ---- Inline checking ----
  const KINDS = ["spelling", "grammar", "style"];
  const hlOk = typeof CSS !== "undefined" && CSS.highlights && typeof Highlight === "function";
  const hl = {};
  if (hlOk) {
    for (const k of KINDS) {
      hl[k] = new Highlight();
      CSS.highlights.set(`lt-${k}`, hl[k]);
    }
  } else {
    console.warn("LT Lite: CSS Highlight API nicht verfügbar – keine Unterstreichungen.");
  }

  let matches = [];      // { id, range, expected, kind, m }
  let nextId = 1;
  let ignored = new Set();
  let lastText = null;
  let timer = null;
  let seq = 0;
  let ctxPoint = null;

  const kindOf = ltKind; // from settings.js
  const ignoreKey = (rule, text) => `${rule}\u0000${text}`;

  function paint() {
    if (!hlOk) return;
    for (const k of KINDS) hl[k].clear();
    for (const x of matches) hl[x.kind].add(x.range);
  }

  function clearAll() {
    matches = [];
    paint();
  }

  function pruneStale() {
    const before = matches.length;
    matches = matches.filter((x) => norm(x.range.toString()) === x.expected);
    if (matches.length !== before) paint();
  }

  function schedule(delay = 1200) {
    clearTimeout(timer);
    if (!opts.inline) return;
    timer = setTimeout(runCheck, delay);
  }

  async function runCheck() {
    timer = null;
    if (!opts.inline || !hlOk) return;
    const { text } = extract();
    if (text === lastText) return;
    if (!text.trim() || text.length > MAX_CHARS) {
      lastText = text;
      clearAll();
      return;
    }
    const my = ++seq;
    let data;
    try {
      data = await browser.runtime.sendMessage({ cmd: "check", text });
    } catch (e) {
      console.warn("LT Lite:", e);
      return;
    }
    if (my !== seq || !data || data.error) {
      if (data && data.error) console.warn("LT Lite:", data.error);
      return;
    }
    const cur = extract();
    if (cur.text !== text) { schedule(600); return; } // user typed meanwhile
    lastText = text;
    const next = [];
    for (const raw of data.matches || []) {
      const m = ltTrimMatch(text, raw); // from settings.js
      const expected = text.substr(m.offset, m.length);
      if (ignored.has(ignoreKey(m.rule && m.rule.id, expected))) continue;
      const range = rangeFor(cur.segs, m.offset, m.length);
      if (!range) continue;
      next.push({ id: nextId++, range, expected, kind: kindOf(m), m });
    }
    matches = next;
    paint();
  }

  function matchAtPoint() {
    if (!ctxPoint) return null;
    const { node, offset } = ctxPoint;
    return matches.find((x) => {
      try { return x.range.isPointInRange(node, offset); } catch { return false; }
    }) || null;
  }

  function removeMatch(id) {
    matches = matches.filter((x) => x.id !== id);
    paint();
  }


  // ---- Suggestion card on click ----
  // The card lives in a closed shadow root on a host outside <body>; it exists only while
  // visible and is removed on any typing, scroll, outside click, blur or before sending.
  const CARD_CSS = `
    :host { all: initial; }
    .card { position: fixed; z-index: 2147483647; min-width: 200px; max-width: 360px;
      background: #fff; color: #222; border: 1px solid rgba(0,0,0,.15); border-radius: 8px;
      box-shadow: 0 6px 24px rgba(0,0,0,.18); padding: 10px 12px; font: 13px/1.4 system-ui, sans-serif; }
    .msg { font-weight: 600; margin-bottom: 8px; }
    .msg.spelling { border-left: 3px solid #e0362c; padding-left: 7px; }
    .msg.grammar { border-left: 3px solid #2a6fdb; padding-left: 7px; }
    .msg.style { border-left: 3px solid #d39a00; padding-left: 7px; }
    .sugg { display: flex; flex-wrap: wrap; gap: 6px; margin-bottom: 8px; }
    .sugg button { background: #2a6fdb; color: #fff; border: none; border-radius: 5px;
      padding: 4px 10px; font: inherit; font-weight: 600; cursor: pointer; }
    .sugg button:hover { background: #1f5bbd; }
    .none { color: #888; margin-bottom: 8px; }
    .act { display: flex; gap: 12px; border-top: 1px solid #eee; padding-top: 6px; }
    .act button { background: none; border: none; color: #666; font: inherit; cursor: pointer; padding: 0; }
    .act button:hover { color: #000; text-decoration: underline; }
    @media (prefers-color-scheme: dark) {
      .card { background: #2b2a33; color: #eee; border-color: rgba(255,255,255,.15); }
      .act { border-color: #444; } .act button { color: #aaa; } .act button:hover { color: #fff; }
    }`;
  let cardHost = null;

  function hideCard() {
    if (cardHost) { cardHost.remove(); cardHost = null; }
  }

  function btn(text, onClick) {
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = text;
    b.addEventListener("click", (e) => { e.preventDefault(); e.stopPropagation(); onClick(); });
    return b;
  }

  function showCard(x) {
    hideCard();
    const rect = x.range.getBoundingClientRect();
    cardHost = document.createElement("lt-lite-card");
    cardHost.setAttribute("contenteditable", "false");
    const root = cardHost.attachShadow({ mode: "closed" });
    const style = document.createElement("style");
    style.textContent = CARD_CSS;
    const card = document.createElement("div");
    card.className = "card";
    card.addEventListener("mousedown", (e) => { e.preventDefault(); e.stopPropagation(); });

    const msg = document.createElement("div");
    msg.className = `msg ${x.kind}`;
    msg.textContent = x.m.shortMessage || x.m.message;
    const rule = x.m.rule || {};
    msg.title = [x.m.message, `${rule.id || "?"} · ${(rule.category && rule.category.id) || "?"} · ${rule.issueType || "?"}`].join("\n");
    card.append(msg);

    const reps = (x.m.replacements || []).slice(0, 6).map((r) => r.value);
    if (reps.length) {
      const sugg = document.createElement("div");
      sugg.className = "sugg";
      for (const v of reps) {
        sugg.append(btn(v === "" ? "(entfernen)" : v, () => {
          hideCard();
          if (norm(x.range.toString()) !== x.expected) return;
          removeMatch(x.id);
          replaceRange(x.range, v);
        }));
      }
      card.append(sugg);
    } else {
      const none = document.createElement("div");
      none.className = "none";
      none.textContent = x.m.message;
      card.append(none);
    }

    const act = document.createElement("div");
    act.className = "act";
    act.append(btn("Ignorieren", () => {
      hideCard();
      ignored.add(ignoreKey(x.m.rule && x.m.rule.id, x.expected));
      removeMatch(x.id);
    }));
    if (x.kind === "spelling" && opts.username && opts.apiKey) {
      act.append(btn("Ins Wörterbuch", () => {
        hideCard();
        const word = x.expected;
        browser.runtime.sendMessage({ cmd: "addWord", word }).then((r) => {
          if (r && r.ok) {
            matches = matches.filter((y) => {
              if (y.kind === "spelling" && y.expected === word) {
                ignored.add(ignoreKey(y.m.rule && y.m.rule.id, y.expected));
                return false;
              }
              return true;
            });
            paint();
          }
        });
      }));
    }
    card.append(act);
    root.append(style, card);
    document.documentElement.append(cardHost);

    // Position below the word, flip above if there is no room.
    const vw = window.innerWidth, vh = window.innerHeight;
    const h = card.offsetHeight, w = card.offsetWidth;
    let top = rect.bottom + 6;
    if (top + h > vh - 4 && rect.top - h - 6 > 4) top = rect.top - h - 6;
    let left = Math.min(Math.max(4, rect.left), Math.max(4, vw - w - 4));
    card.style.top = `${top}px`;
    card.style.left = `${left}px`;
  }

  document.addEventListener("click", (e) => {
    if (e.button !== 0 || !opts.inline) return;
    const sel = window.getSelection();
    if (sel && !sel.isCollapsed) { hideCard(); return; }
    const p = document.caretPositionFromPoint(e.clientX, e.clientY);
    const x = p && matches.find((y) => {
      try { return y.range.isPointInRange(p.offsetNode, p.offset); } catch { return false; }
    });
    if (x) showCard(x); else hideCard();
  }, true);
  document.addEventListener("keydown", hideCard, true);
  document.addEventListener("scroll", hideCard, true);
  window.addEventListener("blur", hideCard);
  window.addEventListener("resize", hideCard);

  document.addEventListener("input", () => { hideCard(); pruneStale(); schedule(); }, true);
  document.addEventListener("contextmenu", (e) => {
    const p = document.caretPositionFromPoint(e.clientX, e.clientY);
    ctxPoint = p ? { node: p.offsetNode, offset: p.offset } : null;
  }, true);

  browser.runtime.onMessage.addListener((msg) => {
    try {
      switch (msg.cmd) {
        case "ping":
          return Promise.resolve({ ok: true });
        case "extract":
          if (msg.opts) opts = { ...opts, ...msg.opts };
          return Promise.resolve({ ok: true, text: extract().text });
        case "select":
        case "apply": {
          if (msg.opts) opts = { ...opts, ...msg.opts };
          const hit = resolveRange(msg);
          if (!hit) return Promise.resolve({ ok: false });
          if (msg.cmd === "apply") replaceRange(hit.range, msg.replacement);
          else select(hit.range);
          return Promise.resolve({ ok: true, at: hit.off });
        }
        case "contextMatch": {
          const x = matchAtPoint();
          if (!x) return Promise.resolve({ ok: false });
          return Promise.resolve({
            ok: true,
            id: x.id,
            kind: x.kind,
            expected: x.expected,
            message: x.m.shortMessage || x.m.message,
            replacements: (x.m.replacements || []).slice(0, 5).map((r) => r.value),
          });
        }
        case "applyMatch": {
          const x = matches.find((y) => y.id === msg.id);
          if (!x || norm(x.range.toString()) !== x.expected) return Promise.resolve({ ok: false });
          removeMatch(x.id);
          replaceRange(x.range, msg.value);
          return Promise.resolve({ ok: true });
        }
        case "ignoreMatch": {
          const x = matches.find((y) => y.id === msg.id);
          if (x) {
            ignored.add(ignoreKey(x.m.rule && x.m.rule.id, x.expected));
            removeMatch(x.id);
          }
          return Promise.resolve({ ok: true });
        }
        case "dropWord": {
          matches = matches.filter((x) => {
            if (x.kind === "spelling" && x.expected === msg.word) {
              ignored.add(ignoreKey(x.m.rule && x.m.rule.id, x.expected));
              return false;
            }
            return true;
          });
          paint();
          return Promise.resolve({ ok: true });
        }
        case "hideCard":
          hideCard();
          return Promise.resolve({ ok: true });
        case "settingsChanged":
          opts = { ...opts, ...msg.opts };
          lastText = null;
          if (opts.inline) schedule(50); else { clearTimeout(timer); hideCard(); clearAll(); }
          return Promise.resolve({ ok: true });
      }
    } catch (e) {
      return Promise.resolve({ ok: false, error: String(e) });
    }
    return undefined;
  });

  browser.runtime.sendMessage({ cmd: "settings" }).then((s) => {
    if (s) opts = { ...opts, ...s };
    schedule(1500); // initial check (e.g. replies, drafts)
  }).catch(() => {});
})();
