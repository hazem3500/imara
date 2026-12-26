# العمارة (Imara)

The monthly building accounts as a small Arabic phone app: the bills, who pays what, the totals, and the rent receipts, the same as the paper the family fills in each month.

- **Static files only** in `site/`. No build step, no dependencies, no server, no analytics, no outside requests.
- **Data stays on the phone** (localStorage). The published app ships empty. Data arrives in a private link, in the part after `#` (browsers never send that part to a server), and is saved at first opening.
- **Works offline** through `site/sw.js`. Saved months live in the page's storage, which a new version never touches; `migrate()` in `site/lib/model.js` brings older saved data forward.
- **Fonts**: Noto Kufi Arabic for the app, Aref Ruqaa for the handwritten parts of the receipt. Both are OFL, self-hosted in `site/fonts/`.

## Layout

| Path | What |
|---|---|
| `site/app.js` | the screens |
| `site/lib/arabic.js` | Arabic digits, typing in any digits, amounts in words |
| `site/lib/model.js` | sums, new month, versions |
| `site/lib/store.js` | saving, and what to do when a link with data is opened |
| `site/lib/link.js` | data in the `#` part of a link |
| `site/lib/receipt.js` | the وصل إيجار ملك drawn on a canvas (share as image, print) |

## Checks

```sh
node --test tests/*.test.js     # CI runs this on every PR
python3 -m http.server 8080 -d site
```

Tests use an invented building. Real names and amounts never go in this repo.

## Hosting

GitHub Pages at https://hazem3500.github.io/imara/, open to anyone. The Publish workflow runs the tests and copies `site/` to the `gh-pages` branch whenever `main` moves.
