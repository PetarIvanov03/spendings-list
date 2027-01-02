# Разходи (spendings-list)

A tiny, phone-first web app for a family of 4 to log daily expenses. Replaces a hand-kept Google Sheet.
Priorities: **dead simple daily use** (add an expense in ~3 taps), low maintenance, free hosting.

Planning documents are kept outside this repo. If they are available in the session, follow them; never copy personal data here.

## Architecture

- **Frontend**: static site on **GitHub Pages**. Vite + React + TypeScript, plain CSS (no UI kit). No router library: `nav.ts` gives each screen an address (`#list`). The address is `spendings.ivanovp.site` (Settings > Pages); the old `petarivanov03.github.io/spendings-list` leads there. Vite `base` and the manifests are relative, so the build works at any address.
- **Backend**: **Supabase** (Postgres + Auth + Row Level Security). The browser talks to it directly with `@supabase/supabase-js` and the **publishable** key. There is no server code of our own: security is RLS.
- **Legacy**: the old Google Apps Script backend was removed from the tree. It is available at the git tag `pre-supabase`.
- The repo is **public**. Never commit a secret / `service_role` key, PINs or data exports. `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY` live in `frontend/src/config.ts` (both safe to publish).

## Database (Supabase; schema already exists, do not change it without asking)

- `profiles(id = auth.uid(), name, is_admin, is_parent)` (never both true; migration `supabase/migration-parent-role.sql`)
- `categories(id bigint, name, active, sort_order)` (no color column: the frontend picks a color per category id)
- `expenses(id bigint, user_id default auth.uid(), category_id, amount numeric, spent_on date, description, deleted_at, created_at, client_id uuid not null default gen_random_uuid() unique, is_family boolean not null default false)`
- `templates(id bigint, user_id default auth.uid(), title, category_id, amount numeric null, is_family, sort_order, created_at)`: personal; RLS gives each user (admin too) only their own
- view `monthly_totals(user_id, category_id, is_family, month date, total, n)`: only non-deleted rows, RLS applies
- `is_family` (migration `supabase/migration-family-flag.sql`) is only a label "for the family, not for me" (UI: "Мой | Семеен", default "Мой"). It does NOT change who can see or edit a row.
- function `delete_expense(p_id bigint)`: soft delete (sets `deleted_at`)

RLS: members see and change only their own expenses; a **parent** reads all non-deleted expenses (and the family `monthly_totals`) but inserts, edits and soft-deletes only their own, with no trash and no categories; the admin reads all and manages categories and the trash. Only an admin can update `profiles`, so nobody can change a role from the app. Anything else is refused by the database, so hiding admin UI from members is only cosmetic.

## Auth

- Login = typed name + **6-digit PIN** (same length for everyone). The name is normalized (trim, collapse spaces, NFC, lower case) and turned into the email `<name>@spendings.app`; then `supabase.auth.signInWithPassword({ email, password: pin })`. supabase-js stores and refreshes the session.
- Wrong name and wrong PIN give the same error ("Грешно име или ПИН").
- `changePin`: first `signInWithPassword` with the old PIN (wrong → `FORBIDDEN`), then `auth.updateUser({ password })`, then the app returns to login.
- Creating users, setting someone else's PIN and activating/deactivating users need the secret key, so they are NOT possible from the browser. Do those in the Supabase dashboard. The "people" screen (`AdminUsers.tsx`) exists but is not shown.
- `localStorage` `session` only mirrors `{user: {name, role}}` for the UI; the real session is supabase-js's (an expired one shows as `UNAUTHORIZED` on the next request).

## Idle logout (`idle.ts`)

After `IDLE_TIMEOUT_MS` (config.ts, 10 min) without pointerdown/keydown/touchstart/scroll the app logs out. `lastActivityAt` is a localStorage timestamp (throttled to 5 s), so it works across reloads and tabs. The elapsed time is checked, not timed: at start, on `visibilitychange`, on `focus` and every 30 s. Logout = `signOut({ scope: 'local' })` (this device only), clears cached server data, waits up to 10 s for a request in flight, and the login screen shows a one-time notice. Unsent expenses stay in their per-user queue and are sent only from that user's Add screen (`addExpense` also refuses a queued item when a different user is logged in).

## Data access (`frontend/src/supabase.ts`)

`call(action, payload)` in `api.ts` is the only function screens use. It dispatches to `backendSend` in `supabase.ts`, which maps the old action names to Supabase queries and returns names (not ids) and string expense ids, so screens did not change. Errors become `ApiError` with codes `UNAUTHORIZED`, `FORBIDDEN`, `NOT_FOUND`, `CONFLICT`, `BAD_REQUEST`, `SERVER_ERROR`, `NETWORK`, `TIMEOUT`.

- **Every list query filters `deleted_at is null`** (the admin's RLS would otherwise show the trash). Month filters use `spent_on >= first-of-month and < first-of-next-month`; order `spent_on desc, created_at desc`.
- **Summaries** read `monthly_totals` for `month = YYYY-MM-01` and sum in JS (total, by category, by user, by user x category).
- **Delete** = `rpc('delete_expense')` (soft). **Trash** (admin): `deleted_at is not null`, newest deleted first; restore sets `deleted_at = null`; permanent delete is a real `delete`, only on rows already in the trash.
- **Categories** (admin): list all, add (`sort_order = max + 1`, name 1-50 chars, unique, conflict shows "Вече съществува"), rename (expenses follow through `category_id`), activate/deactivate, reorder (renumber 1..n). No delete. Inactive categories disappear from the Add menu; old expenses keep them.
- **No retries without safety**: `login` and `changePin` are never retried; other writes are idempotent and retry after network errors or a 30 s timeout (2 s, 4 s, 8 s); reads retry twice.

### Scanning a receipt (`Scanner.tsx`, `receipt.ts`)

"Сканирай" in the amount field (touch screens only, gone while there is an amount) opens the back camera and reads the QR code of a Bulgarian fiscal receipt: `fiscal memory*receipt number*YYYY-MM-DD*HH:MM:SS*total`. It fills **only the amount and the date**; saving stays a normal "Запази".

- Everything happens on the phone, no picture is kept or sent. The reader is `qr` (exact version), loaded with a dynamic import at the first scan. `sw.js` precaches only what `index.html` names, so the first scan after a release needs the internet; without it the camera says so.
- The camera stops when a code is found, on close and when the app goes to the background.
- A receipt before 2026-01-01 is in leva: only its date is filled and a message asks for the amount in euro. There is no conversion.
- `receipts:<user>` in localStorage holds the last 200 receipts **saved** from this phone (written on "Запази", not on a scan). A repeated one asks first. After saving a scanned expense the date goes back to today; after a typed one it stays.
- A template picked after a scan keeps the amount of the receipt.
- `receipt.ts` and `amount.ts` import nothing, so `npm test` (`scripts/receipt.test.mjs`) runs them with Node alone. Only made-up receipts in the repo, never a real one.

### A month as a PDF (`ExportMonth.tsx`, `report/`)

Admin only, at the end of the summary, always the whole family. `report/month.ts` reads the month's list and six monthly summaries and writes every split and then every expense; it stops if the list and the total differ. `report/pdf.ts` is our own small PDF writer (no dependency), with two cut-down fonts beside it. It loads on the first tap. Two steps on purpose: a phone allows sharing or saving a file only right after a tap. A new field of an expense goes into the last table too.

### Typing an amount (`AmountInput.tsx`, `amount.ts`)

Digits only, the last two are the cents: `1` is 0,01, `110` is 1,10. A comma changes nothing, a pasted amount is whole (`12` is 12,00). Every amount field uses it, in both looks.

### Personal templates (`Templates.tsx`)

Chips above the Add form fill description, category and amount (empty amount = empty, focused field); saving is a normal `addExpense` and never changes the template. A template whose category is inactive is dimmed and warns "Категорията е изключена" without filling the category. The "Шаблони" button opens the manager (add, edit, delete with confirm, reorder with arrows). The expense edit sheet has "Запази като шаблон".

### Duplicate protection (`client_id`)

When a new expense is first saved on the Add screen, `crypto.randomUUID()` is generated ONCE and stored in the pending item (`pending.ts`, field `rid`, persisted in localStorage per user, so it survives a reload). Every send of that item (automatic retry, "Опитай пак", resend when the network returns, resend after reload) uses the SAME `client_id`. `addExpense` inserts it; a `23505` on `expenses_client_id_key` means "already saved": the existing row is fetched by `client_id` and returned as success. `client_id` is internal to adding and never appears in lists or summaries. It does not expire.

## Frontend

- **Target viewport: 360 CSS px wide**, mobile-first, tap targets >= 44px, bottom tab bar. Check UI changes at 360, 375 (short, 375x667), 390 and 393 px; do not add rows to the Add screen.
- **Wide screens** (the last blocks of `styles.css` and `look-new.css`). From 768px (`useWide()` in `useMediaQuery.ts` uses the same number): Add as form card + side column (pending strip, this month's own expenses), List as table-like rows (same markup, `display: contents`), sheets as a right drawer, Summary and Admin in two columns. 768 to 1023: the tab bar is laid over the top bar. From 1024: a sidebar instead of both bars, and page headings. In the new look the list is one panel with a thin row per day, rows of 36px (44px where a finger is possible: `any-pointer: coarse`). `useDesktop()` is wide **and** a mouse: only then a field takes the focus by itself. Phones are untouched by all this.
- **Addresses and Back** (`nav.ts`): "Добави" has no hash, so `start_url` stays; the others are `#list`, `#summary`, `#admin`. Whatever opens over the screen calls `useBack` (inside `useExit`, and in `Dropdown.tsx`) and is one step in the history: Back closes the top one, then goes one screen back. Never call `history` directly: going back is asynchronous and `sync()` waits for it. The login screen clears the address, also after Back, and so does an address the role does not have.
- **Pulled by a finger** (`swipe.ts`, touch only): a sheet goes down by its grip, its title or its body when scrolled to the top; the screens go left and right under 1024px. The neighbour is drawn only while it is pulled (`.screen.near`, `inert`). Silent places: 22px at both edges, fields, the save bar, what scrolls sideways. A quick second pull can start on the screen that is leaving: its events go only to what was touched, so `follow()` listens there.
- UI language **Bulgarian**; code, comments and identifiers in English. Currency EUR via `Intl.NumberFormat('bg-BG', ...)`.
- Roles in the UI (`auth.ts`): `admin`, `parent` (badge "родител"), `member`; `seesFamily(role)` = admin or parent. Parents see everyone's expenses, others' rows are read-only, no Admin tab. Filters for admin/parent in List: member, month, category (multi) as compact dropdowns (`Dropdown.tsx`, panel portaled and kept on screen); Summary uses the same dropdowns for month and scope.
- Screens: Login, Add (price, item, date, "Мой | Семеен", category chips; instant save that sends in the background; in the new look its progress shows in the place of the templates, and only failed ones get the "pending" strip), List (month, type filter, "семеен" badge, edit, delete), Summary (month, total with personal/family split, per-category bars; admin: family or one person), Admin tab (admin only): **Категории** and **Кошче**. Own-PIN change in the menu.
- **Design system** (visual only): tokens at the top of `styles.css` (light/dark via `<html data-theme>`), system fonts, inline SVG icons, no icon library, no CSS framework. `npm run contrast` checks WCAG AA for every token pair and category chip color; run it after changing a color. Skeleton loading states, `prefers-reduced-motion` respected.
- **Two looks** (`look.ts`, `Settings.tsx`): `<html data-look data-theme data-color data-tone data-bg data-field data-cats data-shape>` decide everything (the last six only in the new look). `data-color` (`--hue`) is the main colour: buttons, amount field, what is on. `data-tone` (`--tone`) is the colour of the page, panels, their titles and bars, in different strengths. Both take the hues in `HUES` of `look.ts`, repeated in `look-new.css`. `styles.css` alone is the look until `2026.12.3` ("Досегашен"); `look-new.css` changes it under `data-look="new"`, the default. A new feature must work in both, in light and dark. The choice is per person on the device (`look:<user>`, and `look` for what is shown now), never in the database; the inline script in `index.html` reads it before the first paint and repeats the rules of `look.ts`, so change both together. In the new look category colors come from `hueClass()` and `.hue-0` to `.hue-9`, matched by the palette color, so that colors in old caches still work.
- **Motion in the new look:** everything opens and closes in about 0.4 s (`--soft`, `--dur-exit`, read by `exitMs()`); messages use `Fold` or take the place of the templates row, so nothing jumps. The colour tokens are registered with `@property` and flow at a change of theme or colour. No view transitions: they swallow taps. On the Add screen the parts slide in, not the page: a page with a transform takes the fixed save button with it. Titles stand inside their `.panel`. The shape "Твърда" (`firm`) runs from edge to edge on phones, without side borders.
- **Stale-while-revalidate** (`cache.ts`, `useFetch.ts`): categories, the current month's list and last viewed list/summary are cached in memory and localStorage, scoped by user name, cleared on logout and `UNAUTHORIZED`. After a write the caches are marked stale, not dropped. PINs are never cached.
- **PWA**: `manifest.webmanifest`, minimal `sw.js` that caches only the static app shell, never cross-origin or non-GET requests (so never Supabase calls); registered only in production as `sw.js?v=<build id>`.
- Layout (`frontend/src`): `api.ts`, `supabase.ts`, `config.ts`, `auth.ts`, `look.ts`, `nav.ts`, `swipe.ts`, `storage.ts`, `messages.ts`, `write.ts`, `bootstrap.ts`, `App.tsx`, `Shell.tsx`, screens (`Login`, `AddScreen`, `Scanner` + `receipt.ts`, `ListScreen` + `ExpenseSheet`, `SummaryScreen`, `AdminScreen` -> `AdminCategories`, `AdminTrash`, `Settings`), shared (`components.tsx`, `icons.tsx`, `PinPad.tsx`, `useFetch.ts`, `useMediaQuery.ts`, `categories.ts`, `fresh.ts`, `online.tsx`, `toast.tsx`, `format.ts`, `types.ts`), demo (`demo/backend.ts`, `demo/users.ts`).
- Dependencies stay minimal: React, Vite, TypeScript, `@supabase/supabase-js` and `qr` (exact versions). Ask before adding more.

## Demo build (`/demo/`)

Same code, made-up data, no database. `vite --mode demo` (`npm run build:demo` -> `dist/demo`, `npm run dev:demo`) aliases `./supabase` to `src/demo/backend.ts`; `IS_DEMO` (config.ts) switches the few demo-only bits.

- `demo/backend.ts` mirrors `supabase.ts`: same actions, payloads, results and error codes, and the same role rules as RLS (member own rows, parent reads all but edits own, admin all + trash + categories). **Any new action or field in `supabase.ts` goes into `demo/backend.ts` too**, or the demo breaks.
- Data: seeded generator, about 3 months back from today and at least 5 expenses per person this month, kept in memory (a reload starts over, so `demo/backend.ts` also drops the cached lists). Demo people are in `demo/users.ts` (`maria` admin, `georgi`/`elena` parents, `niki` member); any 6-digit PIN. Only made-up names and amounts: the repo is public.
- Isolation from the real app (same origin): storage prefix `spend-demo:` instead of `spend:`. The demo bundle must not contain the Supabase client: after a build, `dist/demo/assets/*.js` must not mention `supabase.co`.
- The demo is its own PWA: `publicDir` in demo mode is `src/demo/public` (manifest with relative `scope` and `start_url` and no `id`, so that it is not taken for the app, orange "DEMO" icons; no `sw.js` there). `main.tsx` registers the app's `sw.js`, one level up, with the scope `/demo/`; `sw.js` picks its cache prefix from the scope (`demo-` vs `spend-`) and deletes only its own old caches. Never give both the same prefix: each would wipe the other's cache on update. The root `sw.js` also skips `/demo/` requests.
- Demo-only UI: `DemoBanner` (Login and Shell) and the one-tap role buttons on Login.
- The demo is never offline: ask `isOnline()` / `useOnline()` (online.tsx), not `navigator.onLine`.
- `RELEASE_NOTES.md` is only about the real app; the demo is never mentioned there.

## Deployment

GitHub Actions builds `frontend` (the app, then the demo into `dist/demo/`) and deploys to GitHub Pages on push to `main`. Supabase URL and publishable key are in `config.ts` (no secrets, no repository variables needed).

- The number of a version (`2026.12.1`) is given by `.github/version.mjs` after a merge into `main` that changes `frontend/`, with a tag and a release.
  Nobody types it, and that file is a copy, the same in all the apps: it is not changed here. `__VERSION__` goes into the report link and the last line of "Настройки"; the service worker keeps `__BUILD_ID__`.

## Branches

| Branch | From | Merges into | Purpose |
| :-- | :-- | :-- | :-- |
| `main` | — | — | Production: deployed to GitHub Pages and the family's phones. Only release and hotfix merges. |
| `develop` | `main` | — | Integration; the base for PRs. |
| `feature/<name>` | `develop` | `develop` | One feature, fix or docs change per branch. |
| `hotfix/<name>` | `main` | `main` and `develop` | Urgent fix to production. |
| `experiment/<name>` | `develop` | never | Trying uncertain ideas; no PR. |

- Never commit directly to `main` or `develop`.
- `main` is the user's only: never push to it, open a PR into it or merge into it.
- Open PRs only into `develop`, and only after the user has said yes. The user reviews and merges.
- Never force-push and never use `--no-verify` (deny rules in `.claude/settings.json`).
- `.claude/hooks/guard.mjs` asks or refuses before a risky git command; it is a shared copy, not changed here.

## Ask first (always)

Three things are the user's call, never yours. Ask, wait for the answer, then act.

1. **What goes into `develop`.** On your own `feature/*` branch commit and push without asking, once the checks pass. Before opening the PR into `develop`: show what changed, what was and was not checked, and ask. On any other branch ask before each commit and push. A merge into `main` that touches `frontend/` deploys to the family's phones. If a migration must run in Supabase first, say so and wait until the user confirms it ran.
2. **When unsure.** Unclear request, two reasonable ways to do it, a product or wording decision, or something in the existing code that looks wrong → ask one short question with your recommendation first. Don't guess and don't build both. Implementation details you can decide from the code: decide, and mention them in the report.
3. **Breaking changes.** Anything that changes what the family (or their devices) already have:
   - the database: schema, RLS policies, functions, the `monthly_totals` view (migration file + the user runs it before deploy);
   - what browsers have stored: localStorage keys and prefixes (`spend:`, `spend-demo:`), the `session` mirror, `pending:<user>` items (an old queued item must still send), `look` and `look:<user>`, cache entry shapes;
   - the PWA: `base`, URLs, `manifest.webmanifest` (`start_url`, `scope`, `id`, icons), service worker cache prefixes (`spend-` / `demo-`) and scopes — installed apps keep the old ones;
   - roles and who can see or change what; removing or renaming a feature; defaults (e.g. "Мой").
   Say what breaks for whom and how you'd migrate, then wait.

Before editing, check `git status`: leave the user's own uncommitted work alone and never revert it.

## Checks

`npm run typecheck && npm run build && npm run build:demo && npm run contrast && npm test` from `frontend/`. GitHub runs them on every pull request (`.github/workflows/check.yml`). Manual checks need real accounts: log in as a member and as the admin, add/edit/delete, trash restore and purge, offline add then reconnect (exactly one row), and try `supabase.from('categories').update(...)` as a member (RLS must change nothing).

## Documentation

| File | For | Keep in sync when |
| :-- | :-- | :-- |
| `README.md` | everyone, English | features, roles, setup or structure change |
| `DEMO.md` | demo visitors, English | demo people, behaviour or build change |
| `RELEASE_NOTES.md` | the family, Bulgarian | every change they will notice |
| `CLAUDE.md` | Claude Code, English | architecture or rules change |

- `RELEASE_NOTES.md`: for every change the family will notice, add an entry right under the header (newest first, `## 📅 <date>`): Bulgarian, dated, a few plain sentences per feature, written for the family (no technical words); it is sent to them as a message with the app link. Each entry ends with a "За Viber" code block ready to paste: Viber formatting only (`*bold*`, `_italic_`), emoji for structure, the app link as the last line (it makes the link preview from the `og:` tags in `index.html`).
- The README has the same look in all the user's apps: centred header (icon, name, one bold line, badges), a note with the link to try it, pictures, then ✨ 🧱 🚀 🔁 📚 📁 🗺️ ⚠️ in this order; long text goes into `<details>`. `DEMO.md` and `RELEASE_NOTES.md` have the same header, with the title `Разходи · <page>` and one main link.
- Pictures in `docs/screenshots/` come ONLY from the demo build (made-up data), in light and dark (`<picture>` with `prefers-color-scheme`), up to 200 KB each. Make them again after visible UI changes: `npm run build && npm run build:demo`, `npx vite preview --port 8791`, then `npm run screenshots` (headless Edge/Chrome, `scripts/screenshots.mjs`).

## Working with the user

- Reply in the user's language (Bulgarian), short; code, comments, commits and docs in English (except `RELEASE_NOTES.md`).
- Plan as a task list, then do it. Report honestly: what changed, what was verified and how, what was NOT verified (e.g. no real account, not tested on a real phone).
- No real data anywhere in the repo or in screenshots: data exports stay git-ignored and are deleted when done.
- Keep the code small and readable, no speculative features, no extra dependencies without asking, ask before changing the database schema, and never put a secret key in the repo.
