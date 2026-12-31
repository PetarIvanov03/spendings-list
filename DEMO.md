<div align="center">

<img src="docs/logo.png" width="72" alt="" />

# Разходи · Demo

### [▶&nbsp; Open the demo](https://petarivanov03.github.io/spendings-list/demo/)

Made-up data &nbsp;·&nbsp; nothing is saved &nbsp;·&nbsp; no account needed

[Back to the README](README.md)

</div>

<br />

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/desktop-dark.png" />
    <img src="docs/screenshots/desktop-light.png" width="820" alt="The demo on a wide screen: sidebar, filters and a table of expenses" />
  </picture>
</p>

## 👋 Log in as anyone

On the login screen, tap one of the people. You can also type a name with **any 6-digit PIN**.

| Role | Name | What they can do |
| :-- | :-- | :-- |
| **Admin** | `maria` | Everything: every expense, the family report, categories and the trash |
| **Parent** | `georgi`, `elena` | Sees the whole family's expenses and reports, edits only their own |
| **Member** | `niki` | Sees and edits only their own expenses |

> [!NOTE]
> The app is in Bulgarian, like the real one. „Добави“ is *Add*, „Списък“ is *List*, „Справка“ is *Summary*.

## 🧭 Things to try

- **Add an expense** in a few taps. Mark it „Мой“ (*mine*) or „Семеен“ (*family*), or start from a template chip.
- **Scan a receipt** (on a phone): „Сканирай“ in the amount field reads the QR code of a Bulgarian fiscal receipt.
- **Settings**: in the menu, pick a colour for the buttons, another for the background, and a shape.
- **A month as a PDF**: in the summary, as `maria` (admin).
- **On a phone**: pull the screens left and right, and any sheet down to close it.
- **List**: filter by person, month, category or type. Tap a row to edit or delete it.
- **Summary**: the month's total, by category, by person, and personal vs. family.
- **Admin** (`maria`): rename, hide and reorder categories. Restore something you deleted from „Кошче“ (*trash*).
- **Resize the window**: below 768 px it is the phone app, up to 1023 px the tablet layout, above it the desktop one with a side menu.

## 🔍 Demo vs. the real app

| | Real app | Demo |
| :-- | :-- | :-- |
| Screens and features | ✅ | ✅ the same code |
| Data | Supabase (Postgres) | Made up, kept in the open page only |
| After a reload | Your data is there | Starts over |
| Login | Name + personal PIN | Any demo name + any PIN |
| Network requests | Supabase only | None |
| Installable (PWA) | ✅ blue icon | ✅ a separate app with an orange DEMO icon |
| Works offline | Saved expenses wait in a queue | ✅ fully, there is no server |

## 🛠️ How it works

The demo is a second build of the same source, published next to the app at `/spendings-list/demo/`.

```bash
cd frontend
npm run dev:demo      # local
npm run build:demo    # -> dist/demo (the deploy workflow runs it)
```

- **One swap.** `vite --mode demo` replaces `src/supabase.ts` with [`src/demo/backend.ts`](frontend/src/demo/backend.ts). It answers the same requests from memory, with the same role rules as the database. No screen knows the difference.
- **No database code.** The demo bundle does not include the Supabase client.
- **Kept apart from the real app.** Both are served from the same domain, so the demo stores its data under its own prefix (`spend-demo:`).
- **Its own installable app.** The demo has its own manifest and icons ([`src/demo/public/`](frontend/src/demo/public/)), scoped to `/spendings-list/demo/`. Phones and browsers treat it as a separate app, so both can be installed side by side. It registers the app's `sw.js` with that narrower scope, and the worker keeps a separate cache per scope (`demo-…` / `spend-…`), so neither ever deletes the other's.
- **Made-up data only.** The people and the data are generated in [`src/demo/`](frontend/src/demo/). Nothing real ever goes in there, because the repo is public.
