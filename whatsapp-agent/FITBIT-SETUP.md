# Fitbit / Google Health → Yaniv (coach)

The Fitbit Web API was turned off on 2026-11-02. Its successor is the **Google Health API**
(`https://health.googleapis.com/v4`, docs: https://developers.google.com/health/get-started).
`health-sync.js` pulls 14 days of sleep, workouts, resting HR, steps, calories, active zone minutes and weight
into `agents-team/fitness/health-data.md` (+ raw `.json`). The bridge runs it every 30 minutes (`healthLoop`).
Not in the API: Sleep score, Cardio load (still from Regev's screenshots).

## One-time setup (Regev, in the browser, signed in as his Google account)
0. The Google Health phone app must already be set up with his account (otherwise 400 ACCOUNT_NOT_LINKED).
1. https://console.cloud.google.com/projectcreate → name `regev-health` → Create.
2. https://console.developers.google.com/apis/library/health.googleapis.com → Enable.
3. https://console.developers.google.com/auth/branding → Get started: app name `Regev Health`, his email,
   Audience **External**, contact email, agree → Create.
4. https://console.developers.google.com/auth/audience → **Publish app** → In production
   (Testing mode = refresh token dies every 7 days). If Google refuses production for these scopes, stay in
   Testing, add his own email under Test users, and accept a weekly re-auth.
5. https://console.developers.google.com/auth/scopes → Add or remove scopes → search "Google Health API" →
   tick `googlehealth.activity_and_fitness.readonly`, `googlehealth.health_metrics_and_measurements.readonly`,
   `googlehealth.sleep.readonly` → Update → Save.
6. https://console.developers.google.com/auth/clients → Create client → Application type **Desktop app** →
   Create → **Download JSON** → save it as `whatsapp-agent/google-health.secret.json` (gitignored, agents can't read it).
7. Claude Code runs `node health-sync.js --auth` → browser opens → Regev picks his account → "Google hasn't
   verified this app" → Advanced → Go to Regev Health → allow all → "מחובר".
8. `node health-sync.js --raw` once, and fix field names in `summarize()` against the real answers
   (written before the first real response; rollup body/field names are best guesses from the docs).

## Re-auth
If `health-data.md` starts with "החיבור לצמיד פג" (invalid_grant): run step 7 again.

## Status 2026-12-10
Connected; field names verified against real responses. Regev is a test user (Testing mode): token expires 2026-12-17 13:37 UTC.
"Publish app" was greyed out until the Branding page is completed. Band: "Fitbit Air", worn continuously since 2026-12-07.

## Approving from the phone (one-time)
https://console.cloud.google.com/auth/clients/create?project=regev-health → Web application → Authorized redirect URI
`https://whatsapp-agent-production-83c7.up.railway.app/oauth/health` → Create → Download JSON → save as
`whatsapp-agent/google-health-web.secret.json`. Takes effect without a restart.
