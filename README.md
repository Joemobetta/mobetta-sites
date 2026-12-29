# Mobetta Sites

Standalone website for **Mobetta Sites**, Joseph Goree's $500 flat website service from **Joegetta Mobetta LLC** (Gladstone, MO and the Northland, Greater Kansas City).

- Phone: (816) 955-1803 · Email: joseph@joemobetta.com
- Offer: $500 one time, flat. No monthly fees. Up to 5 pages, live in 3 days or less once the customer sends their info. Pay only if you like the preview. Full refund if not live in 7 days of approval. Optional $50/month care plan later.
- Own repo, separate from `Joemobetta/joemobetta-site`. Static HTML/CSS/JS, no build step, no external fonts or libraries. Dark Mobetta palette (`#06100b`/`#c7f85a`).

## Files

```
public/
  index.html            One-page sales site (hero, promise, what $500 covers, 4 steps,
                        examples, price, FAQ, application form)
  admin.html            Private request list (/admin, noindex)
  404.html
  robots.txt, sitemap.xml, _headers, _redirects
  assets/css/site.css   Main styles
  assets/css/admin.css  Admin styles
  assets/js/site.js     Code-drawn art + effects + pixel creature
  assets/js/apply.js    Application form: POST /api/lead, then mailto to Joseph
  assets/js/admin.js    Admin passcode form + request list
  assets/favicon.svg
  samples/pressure-washing.html   Sample site 1 (made-up business, clearly labelled)
  samples/tree-service.html       Sample site 2 (made-up business, clearly labelled)
  samples/sample.css
functions/api/
  lead.js               Cloudflare Pages Function: POST /api/lead (Mobetta Sites only).
                        Saves to Supabase public.mobetta_site_leads, emails Joseph via Resend.
  admin.js              Cloudflare Pages Function: POST /api/admin (list, mark done, delete)
supabase/migrations/
  20261229_mobetta_site_leads.sql   Creates public.mobetta_site_leads with RLS on
server.mjs              Local preview server (plain Node); saves local leads to .data/leads.json
```

## Local preview

```bash
node server.mjs
# http://localhost:3003  ·  /admin  ·  local passcode: mobetta-preview
```

Set `ADMIN_PASSCODE` to change the local passcode. Local leads are saved to `.data/leads.json` (gitignored). The local preview server does not use Supabase or Resend; production does.

## Lead delivery

1. The form on the home page validates in the browser and sends JSON to **`POST /api/lead`** on this site (not joemobetta.com's `/api/lead`, which only takes lawn-care estimate leads).
2. `functions/api/lead.js` validates the request, rejects bots with a hidden field + speed trap, saves the lead in Supabase table **`public.mobetta_site_leads`** (project `iiefwegbnvqcerkzciin`, the Kindred project) with the service role key, and emails Joseph through Resend when `RESEND_API_KEY` is set.
3. After the save succeeds, the page opens a **pre-filled email to joseph@joemobetta.com** with the business name, what they do, city, phone, email, services, and current website. If `mailto:` does not open, the success panel keeps a button to open it again and the call/text link.
4. If the save fails, the form stays filled in and shows a ready-to-send email link plus the phone number, so no lead is lost.

The visitor never has to upload a logo or photos. The form tells them those come later, after they approve the preview.

## Admin

`/admin` asks for `ADMIN_PASSCODE` and then lists requests from `public.mobetta_site_leads` newest first, with Call / Email buttons, Mark done, and Delete. It talks to `POST /api/admin` with `{ passcode, action }`. Mark done sets `status = 'done'`; Reopen sets `status = 'new'`. The page is `noindex, nofollow` (meta tag + `_headers`) and blocked in `robots.txt`.

## Live deployment (Cloudflare Pages, production only)

- Live URL: **https://mobetta-sites.pages.dev/**
- GitHub repo: `Joemobetta/mobetta-sites` (branch `main`), connected to the Cloudflare Pages project `mobetta-sites`. Framework preset: **None**. Build command: empty. Build output directory: `public`. Preview deployments are off; only production builds run.
- Leads are stored in Supabase project `iiefwegbnvqcerkzciin` (the Kindred project), table **`public.mobetta_site_leads`**. The table SQL is in `supabase/migrations/20261229_mobetta_site_leads.sql`. RLS is on and there are no public policies; only the Pages Function writes with the service role key.
- Alert emails go through Resend (`https://api.resend.com/emails`) from the verified `joemobetta.com` domain.
- `ADMIN_PASSCODE` is already set as a Secret in Production.

Required in Cloudflare → Workers & Pages → `mobetta-sites` → Settings → Variables and Secrets → Production:

- `SUPABASE_SERVICE_ROLE_KEY` (Secret): service role key from Supabase project `iiefwegbnvqcerkzciin`.
- `RESEND_API_KEY` (Secret): Resend API key for the verified `joemobetta.com` domain (the same key Kindred uses).
- `SUPABASE_URL` (optional): defaults to `https://iiefwegbnvqcerkzciin.supabase.co`.
- `LEAD_FROM_EMAIL` (optional): defaults to `Mobetta Sites <leads@joemobetta.com>`.
- `LEAD_TO_EMAIL` (optional): defaults to `joseph@joemobetta.com`.

Then redeploy (Deployments → retry the latest production deployment). To test, submit the form on the home page; the lead should show in `/admin` and the alert email should arrive at `joseph@joemobetta.com`. The reply from `POST /api/lead` should show `"saved":true,"email":"sent"`.

How the setup was done, and how to change it:

1. The GitHub repo `Joemobetta/mobetta-sites` holds this site's `main` branch.
2. Cloudflare dashboard → **Workers & Pages** → **Create** → **Pages** → **Connect to Git** → pick the repo. Framework preset: **None**. Build command: empty. Build output directory: `public`.
3. Supabase project `iiefwegbnvqcerkzciin` → SQL Editor → paste and run `supabase/migrations/20261229_mobetta_site_leads.sql`.
4. Add `SUPABASE_SERVICE_ROLE_KEY` and `RESEND_API_KEY` as Secrets under Variables and Secrets → Production (see above).
5. Redeploy after adding the secrets.
6. When Joseph picks the live domain, update the canonical / Open Graph / sitemap URLs (currently `https://mobetta-sites.pages.dev/`) in `public/index.html` and `public/sitemap.xml`, then add the custom domain in Pages.

No custom domain is attached. Add one only when Joseph picks the domain, and update the canonical / Open Graph / sitemap URLs first.

## Art, effects, and what was reused

The first chat for Mobetta Apps (`a9fd01a3-7edf-463c-a7ff-091d8fc783e3`) was not in this sandbox, so its files could not be opened. The dark Mobetta look and effects come from Joseph's public repos `Joemobetta/mobetta-effects` (MoBetta Effects) and `Joemobetta/joemobetta-site`:

- Palette, type treatment, and panel style from the MoBetta Effects gallery (`#06100b`, lime `#c7f85a`, peach `#ffb578`, sky `#9bd8ff`).
- **Block text art hero:** `$500` drawn from a 5x7 pixel grid in `site.js` (no images).
- **Pixel creature companion:** 10x10 pixel helper in the corner, tap for tips, close button, stops for `prefers-reduced-motion`.
- **MoBetta Effects reused (light, reduced-motion safe):**
  1. **Text Scramble** — hero headline.
  2. **Rolling Odometer** — the `$500 / $0 / 3 / 5` stats strip.
  3. **Orbit Badges** — chips orbiting the `$500` price core.
  4. **Spotlight Cards** — hover light on the example site cards.
  5. Section reveal fade-up.

## Sample sites

`/samples/pressure-washing.html` and `/samples/tree-service.html` are made-up businesses, labelled "Sample · made-up business" on the home page and on the pages themselves. Sample phone numbers use the reserved 555-01xx range.

## Checks

```bash
node --check server.mjs
node --check functions/api/lead.js
node --check functions/api/admin.js
node --check public/assets/js/site.js
node --check public/assets/js/apply.js
node --check public/assets/js/admin.js
```
