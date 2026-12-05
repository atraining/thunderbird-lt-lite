# LT Lite – lightweight LanguageTool checker for Thunderbird

**Unofficial.** This is not the official LanguageTool add-on and is not affiliated with or endorsed by LanguageTooler GmbH. "LanguageTool" is their trademark; this add-on only talks to their public API.

🇩🇪 [Deutsche Kurzfassung unten](#deutsch)

![Inline underlines in the Thunderbird compose window: red = spelling, blue = grammar, yellow = style](docs/inline-underlines.png)

## Why this exists

The official add-on ["Grammar and Spell Checker – LanguageTool"](https://addons.thunderbird.net/thunderbird/addon/grammar-and-spell-checker/) has not been updated since July 2024 (version 8.11.2). With recent Thunderbird releases (seen on Thunderbird 161) it leaks memory massively: after a few hours in the background Thunderbird used **over 40 GB of RAM**, kept one CPU core at 100 % and the UI froze. Removing the add-on fixes it immediately.

The official add-on runs a large minified bundle (several MB) in every compose window and injects its own overlay elements into the editor, and it ships a Thunderbird "experiment" that relies on internals (`.jsm` modules) that no longer exist in current Thunderbird. LT Lite takes a different approach:

- **Nothing is inserted into your mail.** Underlines are drawn with the browser's [CSS Custom Highlight API](https://developer.mozilla.org/docs/Web/API/CSS_Custom_Highlight_API), which only paints, it never touches the message DOM.
- **No background activity.** No observers, no polling. A check runs once you pause typing for about a second, and only if the text changed.
- **Small.** About 30 KB of readable code instead of several MB of minified bundles.

## Features

- Errors are underlined while you type: **red** = spelling, **blue** = grammar and punctuation, **yellow** = style.
- **Click** an underlined word to get a card with corrections; one click applies one (undo with Ctrl+Z).
- "Ignore" and "Add to dictionary" (your LanguageTool account dictionary).
- Toolbar button / **Ctrl+Shift+L** in the compose window shows all issues as a list.
- Quoted text (replies, forwards) and your signature are skipped by default.

## Requirements: LanguageTool Premium/Pro

LT Lite is meant to be used with a **LanguageTool Premium/Pro** account. Most grammar and style rules are only available with Premium.

1. Log in at [languagetool.org](https://languagetool.org), open your account and go to **Access Tokens**.
2. Create a token for **Supported Apps**.
3. In the add-on settings, enter your LanguageTool user name (e-mail) and that token as API key, then click "Test connection".

⚠️ **Do not use the "Developer API"** – that is a separate product that costs extra. The access token for Supported Apps is included in Premium/Pro.

![Add-on settings with user name and access token](docs/settings.png)

Without a key the add-on falls back to the free public API, which is heavily limited (fewer rules, request limits).

## Install

1. Download the latest `lt-lite-x.y.z.xpi` from [Releases](../../releases).
2. Thunderbird → Add-ons and Themes → gear icon → **Install Add-on From File…** → pick the `.xpi`.
3. Open the add-on settings and enter your credentials (see above).

Tips:
- Thunderbird's own spell checker also underlines typos in red. To avoid double underlines, turn off *Settings → Composition → Spelling → "Enable spell check as you type"*.
- Underlines appear in compose windows opened after installing. For an already open window, click the toolbar button once.
- Updates are not automatic: install the new `.xpi` the same way; settings are kept.

## Privacy

The text of the message you are writing (without quotes and signature, unless you change that) is sent to LanguageTool's servers (`api.languagetoolplus.com`, or `api.languagetool.org` without a key) for checking. Nothing is sent anywhere else. Credentials are stored locally in Thunderbird's extension storage.

## Build

No dependencies, just Python 3:

```sh
python build.py      # -> dist/lt-lite-<version>.xpi
```

For development you can also load `src/manifest.json` via *Add-ons Manager → gear → Debug Add-ons → Load Temporary Add-on*.

## License

[GPL-3.0](LICENSE). You may use, study, modify and share this code, but any distributed modified version must also be released under the GPL-3.0 with its source code.

---

## Deutsch

**Inoffiziell** – nicht das offizielle LanguageTool-Add-on und nicht mit der LanguageTooler GmbH verbunden.

**Warum?** Das offizielle Add-on wird seit Juli 2024 nicht mehr aktualisiert und hat mit aktuellen Thunderbird-Versionen (z. B. 161) ein massives Speicherleck: über 40 GB RAM nach ein paar Stunden, ein CPU-Kern dauerhaft ausgelastet, Thunderbird reagiert nicht mehr. LT Lite fügt nichts in die Mail ein (Unterstreichungen über die CSS-Highlight-API), läuft nicht im Hintergrund und prüft erst, wenn du kurz mit dem Tippen pausierst.

**Benutzung:** Fehler werden beim Schreiben unterstrichen (rot = Rechtschreibung, blau = Grammatik/Kommas, gelb = Stil). Klick auf das Wort zeigt die Korrekturen, ein Klick übernimmt sie.

**Voraussetzung: LanguageTool Premium/Pro.** Auf languagetool.org im Konto unter **Access Tokens** einen Token für **„Supported Apps“** erzeugen und zusammen mit dem Benutzernamen (E-Mail) in den Add-on-Einstellungen eintragen. **Nicht die Developer-API** verwenden, die kostet extra.

**Installation:** `.xpi` aus den [Releases](../../releases) laden → Thunderbird → Add-ons und Themes → Zahnrad → „Add-on aus Datei installieren…“. Updates kommen nicht automatisch, einfach die neue `.xpi` genauso installieren.

**Lizenz:** GPL-3.0 (Copyleft): Veränderte Versionen dürfen nur mit Quellcode unter derselben Lizenz weitergegeben werden.
