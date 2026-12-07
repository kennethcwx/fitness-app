# Fitness

A personal fitness app: Garmin Fenix 8 and Xiaomi scale data in one place, photo-based food logging, and a daily readiness call. Built as a PWA for iPhone, running entirely on free tiers.

The full product plan is in the Claude project doc `fitness-app-plan.md`.

## Status

| Step | What | State |
|---|---|---|
| 1 | Next.js PWA, Mix 1 design tokens (dark/light), single-user sign-in (email + password), database schema | Done |
| 2 | Garmin sync: sleep, HRV, daily summary, VO2 max, activities, strength sets | Done |
| 3 | Weigh-in endpoint for the iOS Shortcut | Done |
| 4 | Meal logging: photo/text → AI estimate → edit → save; frequent meals; Diet day view; manual weight/waist | Done |
| 5 | Train screen: muscle freshness, suggested lift, recent lifts, 5K/10K estimates, weekly km, easy runs | Done (Trends next) |
| 6 | Suggested food targets by day type (recomp), editable; day-type override | Done (recomp check next) |

## Setup (one time)

### 1. Supabase

1. Create a project at supabase.com. Region: Southeast Asia (Singapore).
2. **SQL Editor** → run each file in `supabase/migrations/` in order (`0001`, `0002`, `0003`).
3. In the SQL Editor, add yourself as the owner:
   ```sql
   insert into app_owner (email) values ('you@example.com');
   ```
4. **Authentication → Users → Add user → Create new user** with the same email and a strong password from your password manager. Tick **Auto Confirm User**. This is the password you sign in to the app with.
5. **Authentication → Sign In / Providers → Email**: turn off **Allow new users to sign up**.
6. **Project Settings → API Keys**: copy the Project URL, publishable (or legacy `anon`) key and secret (or legacy `service_role`) key for step 2.

The app signs in with email and password, so no emails are sent and no SMTP setup is needed.

### 2. Vercel

1. vercel.com → **Add New → Project** → import `kennethcwx/fitness-app`.
2. Before deploying, add the environment variables from `.env.example`. Set `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` to type **Config**, not Secret: Vercel doesn't pass Secret values into the browser build, and the app fails with "Invalid supabaseUrl". Everything else stays **Secret**.
   - `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`
   - `ALLOWED_EMAIL`: your email
   - `CRON_SECRET`, `INGEST_SECRET`: two different long random strings. Any password generator works.
   - `GARMIN_API_KEY`: from Garmin Connect Web → Personal API Key page
   - `APP_TIMEZONE`: `Asia/Singapore`
   - `GEMINI_API_KEY`: from Google AI Studio (free tier), for meal estimates. Or `ANTHROPIC_API_KEY` for Claude.
3. Deploy. Note the URL, e.g. `https://fitness-app-xxxx.vercel.app`.
4. Back in Supabase → **Authentication → URL Configuration** → set **Site URL** to that URL.

The Garmin sync runs every day at 07:30 Singapore time (Vercel Hobby allows one cron a day; timing can drift within the hour). That daily write also keeps the free Supabase project from pausing.

### 3. iPhone

1. Open the Vercel URL in Safari → Share → **Add to Home Screen**.
2. Open it from the home screen and sign in with your email and password.

## Garmin: confirming the endpoints

Garmin's docs confirm the token exchange, but the data paths in `lib/garmin.ts` are a first guess based on Garmin's Health API. Every response is saved in the `garmin_raw` table, so nothing is lost while the paths are being fixed.

1. Signed in on the app, open `/api/garmin/sync?days=2`. The `summary` shows each endpoint's HTTP status.
2. If they return 404, open Garmin's **Personal API Swagger Docs** (developer.garmin.com → Garmin Connect Developer Program → Personal → Swagger Docs) and try the real paths with:
   ```
   /api/garmin/probe?path=/the/path/from/swagger&date=2026-11-27
   /api/garmin/probe?path=/the/path&raw=1&someParam=value
   ```
3. Send Claude: the list of paths from the Swagger docs, plus one response each for sleep, a run and a strength session (remove anything you don't want to share). The mappers in `lib/garmin.ts` get updated from those.

## Weigh-in Shortcut (Xiaomi scale → app)

First, in the Xiaomi app (Mi Fitness / Xiaomi Home / Zepp Life), turn on sync to Apple Health, and in **Settings → Health → Data Access & Devices** allow it to write Weight, Body Fat Percentage and BMI.

Then in the **Shortcuts** app, create a shortcut named **Send weigh-in**:

It sends every weight and body fat reading from the last 3 days, one request each. The app merges a weight and a body fat reading taken at the same time into one weigh-in, and ignores readings it already has, so missed days catch up and re-runs are harmless.

**Weight loop**
1. **Find Health Samples** → Type: **Weight** → add filter **Start Date is in the last 3 days** → add filter **Source is Mi Fitness** (or your scale app) → Sort: Start Date, Oldest First
2. **Repeat with Each** (item from step 1), inside:
   1. **Get Details of Health Sample** → **Start Date** → **Format Date** → **ISO 8601**, Include Time on (rename: `MeasuredAt`)
   2. **Get Details of Health Sample** (Repeat Item) → **Value** (rename: `Weight`)
   3. **Get Contents of URL** → `https://YOUR-APP.vercel.app/api/ingest/body`, **POST**, header `Authorization` = `Bearer YOUR_INGEST_SECRET`, JSON body: `weight_kg` (Text) = `Weight`, `measured_at` (Text) = `MeasuredAt`

**Body fat loop**: duplicate both actions above and change Type to **Body Fat Percentage**, the variable to `BodyFat`, and the JSON key to `body_fat_pct`.

Run it once by hand and check each request returns `"ok": true`.

**Automate it:** Shortcuts → **Automation → New → App** → choose the scale app → **Is Closed** (untick Is Opened) → **Run Immediately** → **Send weigh-in**. The scale app writes to Apple Health while it's open, and the phone is unlocked when you close it. That matters: Health data can't be read while the phone is locked, which is why a fixed-time automation can fail silently.

## Local development

```bash
npm install
cp .env.example .env.local   # fill in values
npm run dev
```

## Structure

```
app/
  page.tsx                 Today screen
  login/                   Email + password sign-in
  api/garmin/sync          Daily Garmin pull (cron or owner)
  api/garmin/probe         Try Garmin paths (owner only)
  api/ingest/body          Weigh-in endpoint for the Shortcut
lib/
  garmin.ts                Token exchange, fetch, mappers
  readiness.ts             Push / Maintain / Recover v0
  today.ts                 Data for the Today screen
supabase/migrations/       Database schema
proxy.ts                   Session refresh and sign-in redirect
```
