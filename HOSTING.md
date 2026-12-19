# Hosting Cofger

Cofger (coffee logger) is designed to run on Cloudflare Pages with Pages Functions and D1. Resend sends passwordless sign-in emails.

## Before you start

You will need:

- A Cloudflare account with Workers and Pages enabled.
- A Resend account and a verified sending domain.
- The project available in a GitHub repository if you want Cloudflare to build and deploy automatically from Git.
- Node.js and npm if you plan to run the setup commands locally.

## 1. Create the D1 database

From the project directory, authenticate Wrangler and create the database:

```sh
npx wrangler login
npm run db:create
```

Wrangler prints a `database_id`. Replace the all-zero placeholder for `database_id` in `wrangler.jsonc` with that value. Keep the database name (`cofger-db`) and binding (`DB`).

Apply the initial schema to the remote database:

```sh
npm run db:migrate:remote
```

Commit the updated `wrangler.jsonc` to the repository before the first Pages deployment. The database ID is an identifier, not a credential; never put API keys or other secrets in this file.

## 2. Connect the repository to Cloudflare Pages

In the Cloudflare dashboard:

1. Open **Workers & Pages** and create a Pages application from your Git repository.
2. Select the repository and production branch.
3. Use the repository root as the root directory.
4. Set the build command to `npm run build` and the build output directory to `dist`.
5. Deploy the project.

This project uses `wrangler.jsonc` to configure the Pages build output and the `DB` D1 binding. Use Cloudflare Pages' **V2 build system**, which is required for Pages to apply configuration from a Wrangler file. Keep the Wrangler file as the source of truth for the D1 binding; avoid configuring a conflicting `DB` binding in the dashboard.

The production environment overrides `vars`, so its `d1_databases` binding is repeated under `env.production`. If you change the database ID or binding name, update both entries.

The current configuration points production and preview deployments at the same D1 database. If you plan to test writes in preview deployments, create a separate preview database and configure a preview binding before deploying them. Otherwise, preview activity can change production journal data.

Before deploying, run the checks locally:

```sh
npm test
npm run lint
npm run build
```

The Pages build command above runs the build, but does not run the test suite or linter.

Alternatively, after creating the Pages project named `cofger`, you can deploy from the project directory with:

```sh
npm run deploy
```

## 3. Configure sign-in email

In the Resend dashboard, add `aiken.ong` (a domain you own) and complete its DNS verification. Add the DNS records Resend provides at the DNS provider for the domain. The sender address does not need to be an existing mailbox; this project uses `Cofger <no-reply@aiken.ong>`. Replies will not be received unless you set up a mailbox or receiving service.

This project uses `wrangler.jsonc` to manage non-secret environment variables. The production `APP_ORIGIN` and `EMAIL_FROM` are set under `env.production.vars`. If either value changes, commit and deploy the change.

Add the Resend API key as an encrypted Secret in the Cloudflare Pages project under **Settings → Variables and Secrets** for the **Production** environment:

| Name | Type | Value |
| --- | --- | --- |
| `RESEND_API_KEY` | Secret | The API key created in Resend |

If you add a custom site domain later, update `APP_ORIGIN` in `wrangler.jsonc` and redeploy. Configure preview variables and a preview secret separately only if you intend to test sign-in in Preview deployments.

Do not commit `RESEND_API_KEY`, `.dev.vars`, or other secrets. `.dev.vars` is gitignored; `.dev.vars.example` contains placeholders only. Production sign-in requires `aiken.ong` to be verified in Resend, the Resend API key Secret, and the `EMAIL_FROM` variable. The local development command enables a local-only sign-in bypass and does not send email.

## 4. Verify the deployment

After deployment:

1. Open the production URL and request a sign-in link using an email address you can access.
2. Follow the link and confirm the journal loads.
3. Add a test water entry and coffee bag, log a brew, refresh, and confirm the data persists.
4. Sign out and confirm a new sign-in is required to access the journal.
5. Check the Cloudflare Pages deployment logs and Resend email logs if sign-in or API requests fail.

The journal is stored in D1. Keep the database ID and migration files available for future deployments. When a later change adds a migration, apply it to the remote database before deploying code that depends on the new schema:

```sh
npm run db:migrate:remote
```

Cloudflare and Resend quotas and pricing can change. Check their current limits before relying on free-tier capacity for production use.
