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

Then in the Supabase dashboard → **Authentication → URL Configuration**:

* **Site URL**: `https://432.oshioma.com`
* **Redirect URLs**: `https://432.oshioma.com/**`, `https://*-oshis-projects-85269492.vercel.app/**`,
  `http://localhost:5173/**`, `http://localhost:4173/**`

Magic-link emails redirect only to these URLs. The built-in email sender is rate-limited (a few
emails per hour); configure custom SMTP under **Authentication → Emails** before real use.

## 2. Environment variables

Public browser config (safe to expose; access is enforced by RLS):

| Name | Value |
| --- | --- |
| `VITE_SUPABASE_URL` | `https://hwuyjmecdybejsvvjekd.supabase.co` |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | `sb_publishable_…` (Supabase → Settings → API keys) |

They're committed in `.env.production` and also set on the Vercel project. Never put a
`service_role`/secret key in a `VITE_` variable.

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

## 5. After deploying, check on a real device

* Open the site, allow the microphone, arm an audio track and record a take.
* Plug in a MIDI controller (Chrome/Edge) and play the selected instrument.
* Sign in with the email link, back up, then open the project on a second device.
