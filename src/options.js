const FIELDS = Object.keys(LT_DEFAULTS);

function read() {
  const out = {};
  for (const k of FIELDS) {
    const e = document.getElementById(k);
    out[k] = e.type === "checkbox" ? e.checked : e.value.trim();
  }
  return out;
}

async function load() {
  const s = await ltLoadSettings();
  for (const k of FIELDS) {
    const e = document.getElementById(k);
    if (e.type === "checkbox") e.checked = !!s[k]; else e.value = s[k];
  }
}

const msg = (t) => { document.getElementById("msg").textContent = t; };

document.getElementById("save").onclick = async () => {
  const s = read();
  await browser.storage.local.set(s);
  const tabs = await browser.tabs.query({ type: "messageCompose" });
  for (const t of tabs) browser.tabs.sendMessage(t.id, { cmd: "settingsChanged", opts: s }).catch(() => {});
  msg("Gespeichert.");
};

document.getElementById("test").onclick = async () => {
  msg("Teste …");
  try {
    const s = read();
    const r = await ltCheck("Das ist ein Tset.", s);
    msg(`OK – ${ltHasPremium(s) ? "Premium" : "kostenlose API"}, ${r.matches.length} Fehler im Testsatz gefunden.`);
  } catch (e) {
    msg(String(e.message || e));
  }
};

load();
