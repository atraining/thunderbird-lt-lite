const LT_DEFAULTS = {
  username: "",
  apiKey: "",
  language: "auto",
  variants: "de-DE,en-US",
  motherTongue: "de-DE",
  picky: false,
  skipQuotes: true,
  skipSignature: true,
  inline: true,
};

async function ltLoadSettings() {
  const stored = await browser.storage.local.get(Object.keys(LT_DEFAULTS));
  return { ...LT_DEFAULTS, ...stored };
}

// Colour class for a LanguageTool match: red = spelling, blue = grammar/punctuation, yellow = style.
// Uses rule id and category as well, since issueType alone is unreliable: commas come as
// "typographical", and Premium's AI rules for orthography often come as "grammar".
const LT_STYLE_CATEGORIES = new Set([
  "STYLE", "REDUNDANCY", "COLLOQUIALISMS", "TYPOGRAPHY", "GENDER_NEUTRALITY", "REGIONALISMS",
  "WIKIPEDIA", "PLAIN_ENGLISH", "EMPFOHLENE_RECHTSCHREIBUNG", "FALSE_FRIENDS",
]);
function ltKind(m) {
  const rule = m.rule || {};
  const t = rule.issueType || "";
  const cat = (rule.category && rule.category.id) || "";
  if (t === "misspelling" || ["TYPOS", "CASING", "COMPOUNDING"].includes(cat)) return "spelling";
  if (/SPELL|ORTHOGRAPH|TYPO|MORFOLOGIK|HUNSPELL/i.test(rule.id || "")) return "spelling";
  if (t === "duplication") return "grammar";
  if (["style", "register", "locale-violation"].includes(t) || LT_STYLE_CATEGORIES.has(cat)) return "style";
  return "grammar";
}

// Premium's AI rules sometimes let a match run past the sentence into the following line breaks
// ("beispiel.\n\n"). Line breaks have no text node in the mail, so such a match could not be
// located and was dropped. Trim leading/trailing whitespace off the match (and the same
// whitespace off its replacements) unless the match is whitespace only.
function ltTrimMatch(text, m) {
  const s = text.substr(m.offset, m.length);
  const core = s.trim();
  if (!core || core === s) return m;
  const lead = s.slice(0, s.indexOf(core));
  const tail = s.slice(lead.length + core.length);
  const strip = (v) => {
    if (lead && v.startsWith(lead)) v = v.slice(lead.length);
    if (tail && v.endsWith(tail)) v = v.slice(0, v.length - tail.length);
    return v;
  };
  return {
    ...m,
    offset: m.offset + lead.length,
    length: core.length,
    replacements: (m.replacements || []).map((r) => ({ ...r, value: strip(r.value) })),
  };
}

function ltHasPremium(s) {
  return Boolean(s.username && s.apiKey);
}

async function ltCheck(text, s) {
  const premium = ltHasPremium(s);
  const url = premium
    ? "https://api.languagetoolplus.com/v2/check"
    : "https://api.languagetool.org/v2/check";
  const p = new URLSearchParams();
  p.set("text", text);
  p.set("language", s.language || "auto");
  if ((s.language || "auto") === "auto" && s.variants) p.set("preferredVariants", s.variants);
  if (s.motherTongue) p.set("motherTongue", s.motherTongue);
  if (s.picky) p.set("level", "picky");
  if (premium) {
    p.set("username", s.username);
    p.set("apiKey", s.apiKey);
  }
  const res = await fetch(url, { method: "POST", body: p });
  if (!res.ok) {
    const msg = (await res.text()).slice(0, 300);
    throw new Error(`LanguageTool-API ${res.status}: ${msg}`);
  }
  return res.json();
}

async function ltAddWord(word, s) {
  const p = new URLSearchParams({ word, username: s.username, apiKey: s.apiKey });
  const res = await fetch("https://api.languagetoolplus.com/v2/words/add", { method: "POST", body: p });
  if (!res.ok) throw new Error(`Wörterbuch ${res.status}: ${(await res.text()).slice(0, 200)}`);
}
