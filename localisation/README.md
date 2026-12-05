# Interface localisation

Language resources shared by every program, on the desktop and in the browser.

- `locale.js`, `locale.css`: the language selector and the in-page translator. It looks interface text up in the
  selected dictionary and leaves user content alone (see the exclusion list at the top of `locale.js`;
  add `translate="no"` to an element whose text must never be translated, such as program names).
- `strings-<language>.json`: the dictionaries (source text -> translation). `⟦v⟧` marks a value supplied at
  run time; keep the same number of markers when editing a message. These files are the editable resources.
- `engine.js` and `engine/<language>.json.gz`: LibreOffice 24.2.7 interface packs loaded into the Office engine
  before it starts (from the Ubuntu libreoffice-l10n packages; notices in `engine/COPYRIGHT`).
- `terminology.tsv`: the reviewed glossary used when the dictionaries were produced.

`scripts/build.py` copies these files to `/__studio/` in the web edition and to `host/bridge/` plus
`office/www/__studio/` in the desktop application. The pages already contain the include lines
(`<link href="/__studio/locale.css">`, `<script src="/__studio/locale.js">`), and the desktop menus and
dialogs are translated by `desktop/host/language.cjs`.

Supported languages: Korean, British English, German, French, Spanish, Japanese, Simplified Chinese.
