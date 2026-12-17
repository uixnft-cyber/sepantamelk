# SEPANTA REAL ESTATE

Sepanta Real Estate is a React/Vite application served by a Cloudflare Worker, with Cloudflare D1 for application data and R2 for media storage.

## Production portals

| Hostname | Portal |
| --- | --- |
| `sepantamelk.com` | Public property listings, homepage, contact, and news |
| `ad.sepantamelk.com` | Administrator sign-in and management |
| `agent.sepantamelk.com` | Agent sign-in, registration, and property workspace |

The Worker selects the portal from the request hostname. It uses the existing `DB` and `MEDIA_BUCKET` bindings in `wrangler.toml`; do not replace their identifiers or change DNS as part of local setup.

## Local development

Requirements: Node.js 20.19+ or 22.12+.

```sh
npm install
npm run dev
```

The Express adapter is for local development and does not provide production Worker authentication features such as mandatory administrator TOTP and Turnstile verification. Production portal security is implemented in `worker/index.ts`. Do not expose the Express development server publicly.

## Worker entry and static assets

`npm run build` writes the Vite application to `dist/`. Wrangler deploys `worker/index.ts` and binds that directory as `ASSETS`; the Worker serves API requests and falls back to the built `index.html` for client-side routes such as `/about`, `/admin`, and `/consultant`. The Worker selects the public, administrator, or agent portal using the request hostname.

The GitHub default branch is `main`. This repository currently has no GitHub Actions deployment workflow; publishing must remain an explicit, manual Cloudflare operation. Confirm the Cloudflare Worker is built from this entry point and the three custom hostnames are associated with it before release.

## Worker secrets and public configuration

Set Worker secrets through Cloudflare Workers Secrets (or `wrangler secret put` after confirming the target environment). Secret values are never needed in frontend code or committed files.

| Name | Type | Purpose |
| --- | --- | --- |
| `SESSION_SECRET` | Required secret | Signs host-bound sessions and derives the encryption key for stored administrator TOTP secrets. Use a cryptographically random value of at least 32 characters. |
| `TURNSTILE_SECRET_KEY` | Required secret | Verifies Cloudflare Turnstile challenges for authentication and registration flows. |
| `EMAIL_API_KEY` | Required secret | Authorizes the email provider for agent verification and password-reset messages. |
| `ADMIN_BOOTSTRAP_KEY` | One-time secret | Authorizes creation of the first administrator. Remove it from Worker Secrets after bootstrap. |
| `EMAIL_FROM` | Non-secret Worker variable | Sender address configured with the email provider. |
| `VITE_TURNSTILE_SITE_KEY` | Public build variable | Browser widget key. Allowlist all three production hostnames in Turnstile. |
| `VITE_GOOGLE_MAPS_API_KEY` | Public build variable | Browser Maps key. Restrict its HTTP referrers to the required production hosts. |

`CF_API_TOKEN` and the `R2_*` credentials in `.env.example` belong only to the legacy local Express adapter. The Worker uses the existing D1 and R2 bindings and does not need those API credentials.

## Database migrations

Review the Cloudflare D1 migration history and take a backup before applying migrations. Apply the existing migration first, then the additive migrations in order:

1. `migrations/0001_sepanta_d1_init.sql`
2. `migrations/0002_portal_security.sql`
3. `migrations/0003_management_cms_crm.sql`
4. `migrations/0004_about_us_content.sql`

The new migrations add tables, columns, and initial CMS rows; they do not delete existing records. Do not apply them automatically from application startup. Verify the live schema before applying them to a production database.

## Build and tests

```sh
npm run lint
npm run build
npm run test:security
```

The security test command covers hostname selection, portal-bound session validation, Worker host isolation, public property data serialization, published CMS snapshots, and response headers. Production Worker integration, D1 migration state, email delivery, Turnstile configuration, R2 behavior, and custom-domain routing still require validation in a non-production Cloudflare environment.

## Cloudflare deployment checklist

Deployment is intentionally manual. Before publishing:

1. Confirm the existing Worker project, `DB` binding, `MEDIA_BUCKET` binding, and custom-domain associations in Cloudflare.
2. Review and apply the D1 migrations to the intended database after backup.
3. Set the required Worker secrets and non-secret variables described above; bootstrap the first administrator once, then remove `ADMIN_BOOTSTRAP_KEY`.
4. Configure Turnstile to accept the three production hostnames and configure email-provider sender/domain verification.
5. Test all three portals, property approval/revision flows, private media access, session revocation, and CMS publishing on staging.
6. Configure Cloudflare WAF protections in **Log** mode first. Review false positives before enabling blocking. Add rate-limit rules for authentication and upload endpoints only after observing legitimate traffic.
7. Verify HTTPS and response security headers on all three hostnames.
8. Deploy only after explicit approval. This repository does not change DNS or deploy automatically.

## Current implementation scope

The Worker includes hostname and role isolation, secure host-only sessions, CSRF checks, rate limits and login lockout, administrator TOTP, agent email verification/password reset, property approval/revision APIs, CRM and appointment APIs, CMS APIs, audit events, and R2-backed image upload with private object authorization. The administrator CMS manages homepage hero and About preview text/images, office telephone, About page sections, section visibility/order, and publication state. Public content uses published D1 snapshots; administrative writes require an administrator session. Broader management/reporting screens and end-to-end Cloudflare staging checks remain outside this CMS scope.
