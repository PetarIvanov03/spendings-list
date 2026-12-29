<div align="center">

<img src="docs/logo.png" width="88" alt="" />

# Разходи · spendings-list

**A phone-first expense tracker for a family of four.**<br />
Add an expense in three taps, see where the month went at a glance.

[![Try the demo](https://img.shields.io/badge/▶_try_the_demo-2456d6?style=for-the-badge)](https://petarivanov03.github.io/spendings-list/demo/)
&nbsp;
[![Deploy](https://github.com/PetarIvanov03/spendings-list/actions/workflows/deploy.yml/badge.svg)](https://github.com/PetarIvanov03/spendings-list/actions/workflows/deploy.yml)

React &nbsp;·&nbsp; TypeScript &nbsp;·&nbsp; Vite &nbsp;·&nbsp; Supabase &nbsp;·&nbsp; GitHub Pages

</div>

<br />

> [!NOTE]
> **Try the demo** (made-up data, one tap to log in): **https://petarivanov03.github.io/spendings-list/demo/**. The real app is for one family and its accounts are made by the admin.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/add-dark.png" />
    <img src="docs/screenshots/add-light.png" width="250" alt="Adding an expense" />
  </picture>
  &nbsp;&nbsp;
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/list-dark.png" />
    <img src="docs/screenshots/list-light.png" width="250" alt="The family's expenses for the month" />
  </picture>
  &nbsp;&nbsp;
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/summary-dark.png" />
    <img src="docs/screenshots/summary-light.png" width="250" alt="Monthly summary by category" />
  </picture>
</p>

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/desktop-dark.png" />
    <img src="docs/screenshots/desktop-light.png" width="780" alt="The list on a wide screen: menu on the left, filters and a table of expenses" />
  </picture>
</p>

<p align="center"><sub>Pictures from the <a href="DEMO.md">demo</a>: made-up people and amounts.</sub></p>

## ✨ Highlights

**Everyday use**
- ⚡ **Fast entry:** amount, what, date and category, then save. It saves at once and sends in the background.
- 📷 **Scan a receipt:** the QR code on a Bulgarian fiscal receipt fills the amount and the date. It is read on the phone, no picture is sent.
- 📄 **A month as a PDF** (admin): every split and every expense, as text, ready to keep or to give to an AI.
- 🔁 **Templates:** repeating expenses (rent, subscriptions, the bus) become one-tap chips.
- 🏠 **Mine or family:** every expense is "mine" (the default) or "family". Lists filter by it and reports split the total.
- 📊 **Monthly reports:** totals by category, by person, and for the whole family.
- 💻 **Phone and desktop:** built for 360 px phones, where the screens and the sheets follow the finger. A tablet gets two columns with the tabs on top, a computer a sidebar and a dense table. Reload and Back keep the screen.
- 🎮 **Demo** at `/demo/`: the full app with made-up data and no database. Log in as the admin, a parent or a member; a reload starts over. More in [DEMO.md](DEMO.md).

**Family and roles**
- 👥 **Three roles:** members, parents and an admin. Each role sees exactly what it should ([roles](#-roles)).
- 🗂️ **Categories (admin):** add, rename, reorder and hide categories without losing history.
- 🗑️ **Trash:** deleting is undoable. The admin can restore an expense or delete it for good.

**Built to be trusted**
- 🔒 **Rules in the database:** Row Level Security decides who sees what, not the UI.
- 🧷 **No duplicates:** a lost response or a retry never saves an expense twice.
- 📶 **Offline-tolerant:** expenses added offline wait in a queue and go out when the connection returns.
- ⏱️ **Auto logout** after 10 minutes of inactivity, on this device only.
- 🎨 **Calm UI:** light and dark theme (as the phone, or chosen by hand), eight colours for the buttons and, apart from them, for the background, a choice of background style, amount field, categories and shape, and a switch back to the previous look, kept per person on the device, WCAG AA contrast, motion that respects `prefers-reduced-motion`.

## 👥 Roles

| | Member | Parent | Admin |
| :-- | :--: | :--: | :--: |
| Add, edit and delete **own** expenses | ✅ | ✅ | ✅ |
| See the **whole family's** expenses and report | | ✅ | ✅ |
| Edit **other people's** expenses | | | ✅ |
| Manage categories and the trash | | | ✅ |

Roles live in `profiles` and only the admin can change them, so nobody can promote themselves. Hiding a button in the UI is only cosmetic: the database refuses anything a role may not do.

## 🧱 How it is built

| Layer | Choice |
| :-- | :-- |
| Frontend | React, TypeScript, Vite, plain CSS (design tokens, no UI kit) |
| Backend | Supabase: Postgres, Auth, Row Level Security |
| Hosting | GitHub Pages, deployed by GitHub Actions |

```mermaid
flowchart LR
  B[Browser<br/>React + TypeScript] -->|publishable key + user session| A[Supabase Auth]
  B -->|REST / RPC| P[(Postgres<br/>Row Level Security)]
  G[GitHub Actions] -->|build app + demo| H[GitHub Pages]
  H --> B
```

There is no server code of our own. The browser talks to Supabase directly with the public (publishable) key, and every access rule lives in the database. Data model: `profiles`, `categories`, `expenses`, `templates` and a `monthly_totals` view for reports. See [`supabase/schema.sql`](supabase/schema.sql).

<details>
<summary><b>Design decisions</b></summary>
<br />

- **Security lives in the database.** The publishable key is safe in the browser only because Row Level Security is on for every table. Members read and change only their own rows; parents also read everyone's non-deleted rows. The admin and parent checks are `security definer` helpers. Anonymous access is revoked.
- **No secret keys in the client.** The `service_role` / secret key is never used or committed. Operations that would need it, such as creating users, are done in the Supabase dashboard.
- **Soft delete.** Expenses are marked with `deleted_at` through a `delete_expense()` function. RLS hides trashed rows from everyone but the admin and prevents un-deleting.
- **Idempotent writes.** Each new expense gets a client-generated UUID (`client_id`, unique). If a response is lost and the app retries, the database rejects the duplicate and the app treats it as success.
- **Reports in SQL.** `monthly_totals` aggregates by person, category, family flag and month with `security_invoker`, so the same view is filtered for members and complete for parents and the admin.
- **Per-device logout.** Auto logout uses `signOut({ scope: 'local' })`, so it does not end the user's sessions on other devices, and it clears locally cached data.
- **Login by name and PIN.** The typed name becomes an internal email (`<name>@spendings.app`) and the PIN is the password. This keeps Supabase Auth's session handling without asking anyone for an email address.

> [!NOTE]
> A 6-digit PIN is a convenience-level credential, suited to a small private app and not to sensitive data.

</details>

## 🚀 Getting started

<details>
<summary><b>1. Supabase project</b></summary>
<br />

1. Create a new Supabase project.
2. In **Authentication**, turn off *Allow new users to sign up* and *Confirm email*.
3. Open **SQL Editor** and run [`supabase/schema.sql`](supabase/schema.sql) on the empty project.
4. Create the users: **Authentication → Users → Add user**, with the email `<name>@spendings.app` (lowercase Latin letters), the 6-digit PIN as the password, and *Auto Confirm User* ticked.
5. Make one user the admin:
   ```sql
   update public.profiles set is_admin = true where name = '<name>';
   ```
6. Optionally make parents. They see the whole family and edit only their own; nobody can be both admin and parent.
   ```sql
   update public.profiles set is_parent = true where name in ('<name1>', '<name2>');
   ```

A database created before a feature existed needs its migration first: [`migration-parent-role.sql`](supabase/migration-parent-role.sql), then [`migration-family-flag.sql`](supabase/migration-family-flag.sql).

</details>

<details>
<summary><b>2. Run it locally</b></summary>
<br />

```bash
cd frontend
npm ci
npm run dev        # the app, against your Supabase project
npm run dev:demo   # the demo, with made-up data and no database
```

Set `SUPABASE_URL` (without `/rest/v1/`) and `SUPABASE_PUBLISHABLE_KEY` in [`frontend/src/config.ts`](frontend/src/config.ts). The publishable key is safe to commit. Never put a secret or `service_role` key there.

</details>

<details>
<summary><b>3. Checks</b></summary>
<br />

```bash
cd frontend
npm run typecheck
npm run build        # the app
npm run build:demo   # the demo, into dist/demo
npm run contrast     # WCAG AA check of every color pair
npm test             # reading receipts
npm run screenshots  # the pictures above, from the demo
```

</details>

<details>
<summary><b>4. Production</b></summary>
<br />

Every push to `main` builds the app and the demo and publishes both to GitHub Pages ([`deploy.yml`](.github/workflows/deploy.yml)). If the release has a migration, run it in the SQL Editor first.

Each release gets a number by itself, `2026.12.1`, with a page under [Releases](https://github.com/PetarIvanov03/spendings-list/releases).

</details>

## 🔁 Workflow

- **Git flow:** `feature/*` → `develop` → `main`, plus `hotfix/*` from `main` into both. `main` is what the family uses.
- **Checks:** every pull request builds the app and the demo and checks the types and the color contrast ([`check.yml`](.github/workflows/check.yml)).

## 📚 Documentation

| File | For | What is in it |
| :-- | :-- | :-- |
| [README.md](README.md) | everyone | This page |
| [DEMO.md](DEMO.md) | visitors | The demo: who to log in as, what to try, how it is built |
| [RELEASE_NOTES.md](RELEASE_NOTES.md) | the family | What's new, in Bulgarian, with a ready-to-paste Viber message |
| [CLAUDE.md](CLAUDE.md) | AI-assisted development | Architecture, rules and conventions in detail |
| [SECURITY.md](SECURITY.md) | everyone | How to report a weakness |
| [supabase/](supabase/) | setup | The schema and the migrations |

## 📁 Project structure

```
frontend/
  src/               app (screens, data layer, styles)
  src/demo/          demo backend, made-up people, demo manifest and icons
  public/            icons, manifest, service worker
supabase/            schema.sql and migrations
docs/                logo and screenshots for the docs
.github/             checks and template for pull requests, deploy to GitHub Pages
```

## 🗺️ Roadmap

1. Member management inside the app (needs a privileged server-side function).
2. A smooth animation for reordering rows.

## ⚠️ Known limits

1. New people and forgotten PINs are handled in the Supabase dashboard, not in the app.
2. One currency (EUR) and one language (Bulgarian).
3. A receipt gives only its amount and date. One from before 2026 is in leva, so its amount is typed by hand. The first scan after an update needs the internet.

<br />

<p align="center"><sub>Built with AI assistance (Claude Code). <a href="CLAUDE.md">CLAUDE.md</a> documents the conventions it follows.</sub></p>
