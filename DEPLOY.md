# Deploying 432 Studio

432 Studio is a static Vite build. All audio processing runs in the browser; Supabase provides
sign-in, Postgres and Storage.

## 1. Supabase (already applied to project `hwuyjmecdybejsvvjekd`)

The schema, row-level security, storage bucket/policies, `save_project` function and the
`pg_cron` purge job are in `supabase/migrations/`. For a new Supabase project:

```bash
supabase link --project-ref <ref>
supabase db push
```

Auth URL configuration (**applied** to `hwuyjmecdybejsvvjekd` through the Management API; visible in the dashboard
under **Authentication → URL Configuration**):

* **Site URL**: `https://432.oshioma.com`
* **Redirect URLs**: `https://432.oshioma.com`, `https://432.oshioma.com/**`, `https://432-studio.vercel.app`,
  `https://432-studio.vercel.app/**`, `http://localhost:5173/**`, `http://localhost:4173/**`
* Preview deployments are deliberately **not** listed: previews run with the cloud client off, so they never sign in
  or touch production data.

To re-apply it with a personal access token:

```bash
curl -X PATCH https://api.supabase.com/v1/projects/hwuyjmecdybejsvvjekd/config/auth \
  -H "Authorization: Bearer $SUPABASE_ACCESS_TOKEN" -H "Content-Type: application/json" \
  -d '{"site_url":"https://432.oshioma.com","uri_allow_list":"https://432.oshioma.com,https://432.oshioma.com/**,https://432-studio.vercel.app,https://432-studio.vercel.app/**,http://localhost:5173/**,http://localhost:4173/**"}'
```

Magic-link emails redirect only to these URLs.

Sign-in email is sent through **ImprovMX SMTP** (configured; a real magic-link sign-in on the live site was verified):
`smtp.improvmx.com:587`, sender `noreply@oshioma.com` (“432 Studio”). The SMTP password lives only in Supabase
(Authentication → Emails → SMTP Settings) and ImprovMX. oshioma.com DNS on Vercel carries the ImprovMX MX, SPF
(`include:spf.improvmx.com`), DKIM (`dkimprovmx1/2._domainkey`) and DMARC records. Supabase's email rate limit is 30/hour.
If sign-in fails with “Error sending confirmation email”, check Supabase auth logs; ImprovMX
`535 Authentication credentials invalid` means the SMTP password must be re-entered and saved. If sign-ups grow, raise it under Authentication → Rate Limits, but keep it within your ImprovMX plan's daily sending cap.

## 2. Environment variables

Public browser config (safe to expose; access is enforced by RLS):

| Name | Value | Vercel scope |
| --- | --- | --- |
| `VITE_SUPABASE_URL` | `https://hwuyjmecdybejsvvjekd.supabase.co` | **Production only** |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | `sb_publishable_…` (Supabase → Settings → API keys) | **Production only** |

* Preview deployments get **no** Supabase variables, and the build also switches the cloud client off when
  `VERCEL_ENV=preview` (the app shows “Preview · cloud off”), so previews can never read or write production data.
* Local builds read `.env.local` (gitignored; copy `.env.example`). `.env.development` holds the dev defaults.
* Never put a `service_role`/secret key in a `VITE_` variable — everything `VITE_` ships to the browser.

## 3. Vercel

The Vercel project `432-studio` (team “Oshi's projects”) is linked to GitHub `Oshioma/432`. Every
push to `main` deploys production; other branches get preview URLs. Settings come from `vercel.json`
(Vite framework, `npm run build`, `dist/`, SPA rewrite, `Permissions-Policy: microphone=(self), midi=(self)`).

Manual alternative:

```bash
npm i -g vercel
vercel link            # choose the 432-studio project
vercel --prod
```

## 4. Custom domain `432.oshioma.com`

1. Vercel → Project `432-studio` → **Settings → Domains** → add `432.oshioma.com`.
2. At the DNS host for `oshioma.com`, add the record Vercel shows, normally:
   `CNAME  432  cname.vercel-dns.com.`
3. Wait for Vercel to show the domain as valid; HTTPS is issued automatically.

Microphone recording and Web MIDI need HTTPS (or localhost), which Vercel provides.

## 5. Supabase migrations and scheduled jobs

`supabase/migrations/` (all applied to `hwuyjmecdybejsvvjekd`): schema + RLS + private `audio` bucket, the
`save_project` RPC (atomic revision check, refuses saves whose audio is not yet uploaded), revision manifests.
Scheduled jobs run **in Supabase** with `pg_cron`:

| Job | Schedule (UTC) | Purpose |
| --- | --- | --- |
| `432studio-purge-deleted-projects` | `17 3 * * *` | removes projects soft-deleted > 30 days ago |
| `432studio-prune-revision-manifests` | `41 3 * * *` | keeps the newest 50 manifests per project and the last 30 days |

## 6. Run, build and deploy commands

```bash
npm ci
npm run dev                 # http://localhost:5173
npm test                    # unit tests (vitest)
npm run build && npx vite preview --port 4173
node scripts/stages.cjs all http://localhost:4173 test-results   # browser checks for stages 1–3, 5–23 (stage 21 also covers Stage 22; stage 22 covers Stage 23; stage 23 covers Stage 24)
node scripts/e2e.cjs http://localhost:4173                         # original end-to-end checkpoint
git push origin main        # production deploy (Vercel builds main automatically)
```

Cloud checks need a temporary account: `A_EMAIL=… A_PASS=… node scripts/cloud-stage4.cjs` and the full final session
`A_EMAIL=… A_PASS=… node scripts/acceptance.cjs http://localhost:4173 test-results/acceptance` (delete the account,
its rows and storage objects afterwards).

## 7. After deploying, check on a real device

* Open the site, allow the microphone, arm an audio track and record a take.
* Plug in a MIDI controller (Chrome/Edge) and play the selected instrument.
* Sign in with the email link, back up, then open the project on a second device.

Custom sounds sync check (two throwaway accounts): `A_EMAIL=… A_PASS=… B_EMAIL=… B_PASS=… node scripts/cloud-custom-sounds.cjs`
