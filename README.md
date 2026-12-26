# Coflog

Coflog is a minimal, mobile-first journal for recording coffee bags, water, recipes, gear setups, and home brews.

Production: [coflog.pages.dev](https://coflog.pages.dev)

## Local development

Requirements: Node.js and npm.

From the project directory, install dependencies, create the local D1 schema, and start the app:

```sh
npm install
npm run db:migrate:local
npm run dev
```

Open `http://127.0.0.1:5173` or `http://localhost:5173`. The Vite frontend proxies `/api` requests to the local Cloudflare Pages Functions runtime on port `8788`; both loopback hostnames are accepted for local sign-in.

Local development uses Wrangler's D1 emulator, backed by a local SQLite database. Its state is kept in the ignored `.wrangler/` directory, separate from any Cloudflare database, and persists across app restarts. Removing `.wrangler/` deletes the local database.

Sign-in is bypassed only in the local Wrangler command: enter any valid email address to create a local session. No email is sent, and no Resend credentials are needed. Production sign-in still requires `RESEND_API_KEY`, `EMAIL_FROM`, and a verified sender. Press `Ctrl+C` in the terminal to stop the development servers.

## Cloudflare deployment

For a step-by-step setup, including D1 creation, Git-based Pages deployment, Resend configuration, and production checks, see [HOSTING.md](./HOSTING.md).

For the technology stack, architecture diagrams, and user flow, see [docs/architecture.md](./docs/architecture.md).

1. Authenticate Wrangler with `npx wrangler login`.
2. Create a D1 database with `npm run db:create`.
3. Replace the placeholder `database_id` in `wrangler.jsonc` with the ID returned by Cloudflare.
4. Apply the schema with `npm run db:migrate:remote`.
5. Create a Pages project named `coflog`, or connect this repository to a Pages project with build command `npm run build` and output directory `dist`.
6. In the Pages project settings, add `APP_ORIGIN` as the exact HTTPS origin for your deployed site, add `EMAIL_FROM` as a sender address verified with Resend, and add `RESEND_API_KEY` as a secret.
7. Deploy with `npm run deploy` or use the connected Pages build.

The Wrangler configuration binds the Pages Functions to D1. The API stores each user's journal as one JSON document in D1; authentication tokens and session tokens are stored only as SHA-256 hashes. Magic links expire after 15 minutes, are single-use, and create an HttpOnly, SameSite=Lax session cookie that expires after 30 days. Sign-in link requests are limited to three per email address per 15 minutes.

On first sign-in, if this browser has a local journal and the cloud account does not yet have one, Coflog asks whether to import it or start fresh. The browser copy is cleared only after the selected data is successfully saved to the cloud. If a cloud journal already exists, any unowned local copy is associated with that account; a copy marked for another account is preserved but not offered for import.

If the local journal cannot be read, Coflog offers retry, sign-out, or continuing without importing it. The unreadable browser copy is preserved; back it up before clearing browser data.

Journal saves use version checks so an older browser cannot silently overwrite a newer cloud journal. If a conflict occurs, the unsaved copy remains in the browser; export it from settings before opening the cloud copy, then reconcile the changes manually. Local imports only create a journal if one does not already exist. After deploying this update, reload any older open Coflog tabs before saving.

While changes are pending, Coflog keeps an account-specific recovery copy in browser storage and shows a saving indicator. On reopening, choose a recovery copy or open the cloud journal; recovery copies can be deleted individually. Copies are removed after a confirmed save, but may remain after a conflict or interrupted response. They are accessible to anyone using that browser profile; avoid shared devices and clear unneeded copies. If browser storage is unavailable or full, Coflog warns that recovery is unavailable, so keep the page open until saving completes.

The current free tiers should cover a small personal journal: Cloudflare D1's Workers Free plan lists 5 million rows read per day, 100,000 rows written per day, and 5 GB of total storage; Resend Free lists 3,000 transactional emails per month with a 100-email daily limit. [Check current D1 limits](https://developers.cloudflare.com/d1/platform/pricing/) and [Resend pricing](https://resend.com/pricing), since quotas can change and requests stop working when free limits are reached.

## Journal features

- Track gear, profile, recipe, water, and coffee-bag setup progress before brewing.
- Show first-brew guidance after setup when there is one coffee bag and no brews.
- Manage water on its own tab, recorded by name or kind with an optional description.
- View the signed-in email and set temperature units and journal currency in settings. New journals default to Celsius and SGD.
- Permanently delete the account and all associated journal and sign-in data from settings.
- Add coffee bags with generated, editable names; suggested origin, processing, varietal, and tasting-note options that still allow custom text; and derived cost per gram.
- Price and bag weight are optional. Bags without a weight can still be brewed; adding a weight later accounts for their recorded brews and warns if it is less than the amount already brewed.
- Text fields trim leading and trailing whitespace when saved; individual varietals and tasting notes are trimmed as well and cannot be added twice.
- Mark coffee bags finished or active with a toggle; finished bags move below active bags, are dimmed, and cannot be used for new brews.
- Editing a bag's weight adjusts its remaining coffee by the same amount; it never falls below zero.
- See varietals on coffee bag cards, and open a bag for its origin, process, storage, purchase details, and connected brew history.
- Add gear with optional purchase prices and dates; gear profiles record the brewer, kettle, grinder, and scale used.
- Retire or reactivate gear; retired items remain in existing profiles and brew history but cannot be added to new profiles or used in new brews. Profiles containing retired gear are greyed out and labeled.
- Create profiles by selecting one brewer, kettle, grinder, and scale from saved gear.
- Keep recipes independent from gear profiles, with descriptions and free-form brew instructions.
- Log a brew from a coffee bag, defaulting to selections from the chronologically latest brew when available.
- Brew doses cannot exceed the bag's remaining coffee; editing a brew also makes its original dose available.
- Track dose, water, temperature, drawdown, grind setting, flavours, flavour notes, an overall score out of 10 (steps of 0.5), and next steps. An expandable full tasting adds intensity and quality (1–5) and a note for fragrance, aroma, acidity, sweetness, body, and finish. All tasting fields are optional and can be added later.
- Brews rated on the earlier five-star scale show that rating doubled. After deploying, reload open tabs so an older version does not drop tasting detail when editing a brew.
- A coffee bag's brew list shows each brew's notes and next step, and what changed in settings and score since the brew before it.
- Compare two cups side by side, either two coffees or one coffee with tweaked settings. A guided tasting goes attribute by attribute, saves each cup as a normal brew, and shows the differences. An unfinished comparison is kept in the browser.
- Export the journal as a ZIP containing related CSV files.
