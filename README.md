# Golf Beer League Tracker

A mobile-first app for a golf beer league: 2-person teams share a 30-beer
pool per round, each beer logged deducts one point from the team's stroke
score. Lowest adjusted score wins.

- **Adjusted score** = total strokes across 18 holes − total beers logged (max 30).
- Only one team rep per team uses the app on behalf of their team.
- Once a hole score is submitted, it's permanently locked — no edit/delete.

## Stack

- Next.js (App Router) + TypeScript + Tailwind CSS
- Supabase (Postgres, Auth, Realtime)
- Supabase Auth with Google OAuth (no passwords/PINs)
- Row Level Security enforces all writes; two Postgres RPCs (`join_team`,
  `log_beer`) atomically enforce the 8-team and 30-beer caps.
- Deploys to Vercel

## 1. Set up Supabase

1. Create a new project at [supabase.com](https://supabase.com).
2. In the Supabase dashboard, go to **SQL Editor** and run the contents of
   [`supabase/migrations/0001_init.sql`](./supabase/migrations/0001_init.sql).
   This creates the `matches`, `teams`, `hole_scores`, and `beer_logs`
   tables, their Row Level Security policies, and the `join_team` /
   `log_beer` RPC functions.
   - Alternatively, if you use the [Supabase CLI](https://supabase.com/docs/guides/cli):
     ```bash
     supabase link --project-ref <your-project-ref>
     supabase db push
     ```
3. Go to **Project Settings → API** and copy the **Project URL** and
   **anon public key** — you'll need these for your `.env.local`.

## 2. Set up Google OAuth (manual, required)

Supabase Auth needs a Google OAuth client to sign users in. This is not
automatic — you must create it yourself:

1. In the [Google Cloud Console](https://console.cloud.google.com/), create
   (or select) a project, then go to **APIs & Services → Credentials**.
2. Click **Create Credentials → OAuth client ID**. If prompted, configure the
   OAuth consent screen first (External is fine for testing).
3. Choose **Web application** as the application type.
4. Under **Authorized redirect URIs**, add your Supabase callback URL. You
   can find the exact value in Supabase under **Authentication → Providers →
   Google**, but it's typically:
   ```
   https://<your-project-ref>.supabase.co/auth/v1/callback
   ```
5. Save, then copy the generated **Client ID** and **Client Secret**.
6. In the Supabase dashboard, go to **Authentication → Providers → Google**,
   enable it, and paste in the Client ID and Client Secret. Save.
7. Under **Authentication → URL Configuration**, add your app's URLs (e.g.
   `http://localhost:3000` for local dev, and your Vercel domain once
   deployed) to **Site URL** / **Redirect URLs** so the OAuth callback is
   allowed to redirect back to the app.

## 3. Configure environment variables

```bash
cp .env.example .env.local
```

Fill in `.env.local` with the values from step 1:

```
NEXT_PUBLIC_SUPABASE_URL=https://your-project-ref.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=your-anon-key
```

## 4. Run locally

```bash
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

## 5. Deploy to Vercel

1. Push this repo to GitHub (or your git provider of choice).
2. In [Vercel](https://vercel.com/new), import the repo.
3. Add the same two environment variables from `.env.example` in the
   Vercel project's **Settings → Environment Variables**.
4. Deploy. Once deployed, add the Vercel domain to Supabase's
   **Authentication → URL Configuration → Redirect URLs** (see step 2.7)
   so Google sign-in works in production.

## How it works

- **`/create`** — signed-in users create a match and get a shareable join
  link (`/join/[code]`) and leaderboard link (`/match/[code]`).
- **`/join/[code]`** — signed-in users join as a team (max 8 per match, via
  the `join_team` RPC) and are redirected to their team dashboard.
- **`/team/[code]`** — the team rep's private dashboard: an 18-hole grid for
  entering scores (number pad → confirmation modal → permanently locked) and
  a one-tap "Log a Beer" button (capped at 30, via the `log_beer` RPC) with
  a brief undo window before the beer is actually recorded.
- **`/match/[code]`** — a public, login-free leaderboard sorted by adjusted
  score, updating live via Supabase Realtime.

## Notes

- There is no edit or delete path for hole scores anywhere in the app, for
  anyone — this is enforced both in the UI and by the database (no
  `update`/`delete` RLS policy exists on `hole_scores`, and a unique
  constraint on `(team_id, hole_number)` rejects resubmission).
- The 8-team and 30-beer caps are enforced atomically in Postgres via the
  `join_team` and `log_beer` RPC functions, not just in the client.
