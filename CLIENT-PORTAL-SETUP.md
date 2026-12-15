# Royal Digital Client Portal — Feature branch

This work is staged on `feature/client-portal-foundation`. It is **not merged into `main` and is not live on Cloudflare Pages**.

## What is included

- Homepage: gold-highlighted **Client Login** link in the mobile/desktop navigation and footer; links to `/client-portal/`.
- `client-portal/`: Google SSO, email/password sign-in or registration, invitation claim, client dashboard, accepted agreement PDF downloads, monthly report downloads.
- Existing `admin.html`: retains its existing UI and loads `client-portal/admin-module.js` additively.
- Admin add-on: portal client list, new client/agreement invitation, master agreement templates, private report PDF upload, accepted PDF download.
- Three Supabase Edge Functions: `create-client-invite`, `complete-client-registration`, `accept-client-agreement`.
- SQL source record in `supabase/migrations/20261215_client_portal_foundation.sql`.

## Supabase state already applied

Project `kwczmrtgzuijunwkvkej` has seven new RLS-enabled tables:
`portal_clients`, `client_accounts`, `client_agreement_templates`, `client_agreements`, `client_agreement_events`, `client_reports`, `client_invites`.

A separate private PDF-only bucket `client-private-documents` was added (25 MB limit). Existing public tables, original Admin Panel functions and `royal-portfolio` bucket were not changed.

The migration SQL is a source record of the applied schema; it has not been added to the Supabase CLI migration tracking history. **Do not re-run this SQL against the current project**: several policies and objects already exist.

## Before testing / production

1. Supabase Authentication → Providers: enable Google and configure its OAuth client ID/secret. Check Email provider and email confirmation settings.
2. Add `https://www.royaldigitalindia.com/client-portal/` to Supabase Auth redirect allow-list; add Supabase's Google callback URL to Google Cloud OAuth client configuration.
3. Confirm Edge Function environment has `SUPABASE_URL`, a publishable/anon key, and `SUPABASE_SERVICE_ROLE_KEY` (JWT service-role key). The service-role key must remain server-side only. Optionally set `CLIENT_PORTAL_URL=https://www.royaldigitalindia.com/client-portal/`.
4. Deploy the three functions with JWT verification enabled. The client-visible code never contains the service-role key.
5. Test using a new test-client email: Google SSO, email/password signup + email verification, exact invite-email match, one-time invitation, acceptance/decline, client-to-client isolation, PDF download and Admin Panel report upload.
6. Supabase leaked-password protection is currently disabled; enable it before allowing email/password onboarding.
7. Review generated agreement wording with a legal professional before using it as a contract. This is web-based consent/acceptance, not Aadhaar eSign / CCA-backed eSign.

## Status

- Supabase schema/bucket: applied and checked.
- GitHub feature branch: changes committed.
- Public `main`: untouched.
- Cloudflare Pages deployment: not done.
- Edge Functions: source committed, not deployed.
- Google provider and redirect allow-list: not configured/verified.
- Full end-to-end runtime tests: pending provider and function setup.
