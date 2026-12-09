// Google Health API sync (the successor of the Fitbit Web API, which Google turned off on 2026-11-02).
// Personal, one user (Regev). Pulls the last 14 days of sleep, workouts, resting heart rate, steps,
// calories and weight, and writes them where Yaniv (the coach) reads them:
//   agents-team/fitness/health-data.md   readable summary
//   agents-team/fitness/health-data.json raw (trimmed) API answers, in case a field isn't summarized
//
// One-time setup (see FITBIT-SETUP.md): Google Cloud project + "Google Health API" + OAuth client
// (Desktop app), downloaded JSON saved as whatsapp-agent/google-health.secret.json. Then:
//   node health-sync.js --auth     opens the browser, Regev approves, token saved
//   node health-sync.js            one sync now
//   node health-sync.js --raw      prints raw answers (for debugging field names)
// The bridge calls syncHealth() every 30 minutes.
//
// Secrets: google-health.secret.json + google-health-token.json are gitignored and match the agents'
// deny rules (*secret*, *token*), so no agent can read them.
import { createServer } from 'http'
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'fs'
import { exec } from 'child_process'
import path from 'path'
import { fileURLToPath } from 'url'

const here = path.dirname(fileURLToPath(import.meta.url))
const CRED_FILE = path.join(here, 'google-health.secret.json')
const TOKEN_FILE = path.join(here, 'google-health-token.json')
const OUT_DIR = path.resolve(here, '..', 'agents-team', 'fitness')
const API = 'https://health.googleapis.com/v4/users/me'
const PORT = 8765
const REDIRECT = `http://localhost:${PORT}`
const DAYS = 14
const SCOPES = [
  'https://www.googleapis.com/auth/googlehealth.activity_and_fitness.readonly',
  'https://www.googleapis.com/auth/googlehealth.health_metrics_and_measurements.readonly',
  'https://www.googleapis.com/auth/googlehealth.sleep.readonly',
]

export const healthConfigured = () => existsSync(CRED_FILE) && existsSync(TOKEN_FILE)

function client() {
  const j = JSON.parse(readFileSync(CRED_FILE, 'utf8'))
  const c = j.installed ?? j.web ?? j
  return { id: c.client_id, secret: c.client_secret }
}

async function tokenRequest(params) {
  const r = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(params),
  })
  const j = await r.json()
  if (!r.ok) { const e = new Error(`token ${r.status}: ${j.error} ${j.error_description ?? ''}`); e.code = j.error; throw e }
  return j
}

function saveToken(t, old = {}) {
  const tok = {
    ...old,
    access_token: t.access_token,
    expires_at: Date.now() + (t.expires_in - 60) * 1000,
    refresh_token: t.refresh_token ?? old.refresh_token,
    refresh_expires_at: t.refresh_token_expires_in ? Date.now() + t.refresh_token_expires_in * 1000 : old.refresh_expires_at ?? null,
  }
  writeFileSync(TOKEN_FILE, JSON.stringify(tok, null, 2))
  return tok
}

async function accessToken() {
  const tok = JSON.parse(readFileSync(TOKEN_FILE, 'utf8'))
  if (tok.access_token && tok.expires_at > Date.now()) return tok.access_token
  const c = client()
  const t = await tokenRequest({ client_id: c.id, client_secret: c.secret, refresh_token: tok.refresh_token, grant_type: 'refresh_token' })
  return saveToken(t, tok).access_token
}

async function auth() {
  const c = client()
  const url = 'https://accounts.google.com/o/oauth2/v2/auth?' + new URLSearchParams({
    client_id: c.id, redirect_uri: REDIRECT, response_type: 'code', access_type: 'offline',
    prompt: 'consent', scope: SCOPES.join(' '),
  })
  await new Promise((resolve, reject) => {
    const srv = createServer(async (req, res) => {
      const q = new URL(req.url, REDIRECT).searchParams
      if (!q.get('code') && !q.get('error')) { res.end(); return }
      try {
        if (q.get('error')) throw new Error(q.get('error'))
        const t = await tokenRequest({ client_id: c.id, client_secret: c.secret, code: q.get('code'), redirect_uri: REDIRECT, grant_type: 'authorization_code' })
        saveToken(t)
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' })
        res.end('<h2 dir="rtl" style="font-family:sans-serif">מחובר. אפשר לסגור את החלון.</h2>')
        srv.close(); resolve()
      } catch (e) { res.end('error: ' + e.message); srv.close(); reject(e) }
    }).listen(PORT, () => {
      console.log('opening browser for Google consent…')
      exec(`start "" "${url}"`)
    })
  })
  console.log('token saved')
}

async function get(p) {
  const r = await fetch(`${API}${p}`, { headers: { Authorization: `Bearer ${await accessToken()}`, Accept: 'application/json' } })
  const text = await r.text()
  if (!r.ok) throw new Error(`${r.status} ${text.slice(0, 300)}`)
  return JSON.parse(text)
}
async function post(p, body) {
  const r = await fetch(`${API}${p}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${await accessToken()}`, Accept: 'application/json', 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  const text = await r.text()
  if (!r.ok) throw new Error(`${r.status} ${text.slice(0, 300)}`)
  return JSON.parse(text)
}

// Paged list: follows nextPageToken, at most `max` pages.
async function list(p, max = 4) {
  const out = []
  let token = ''
  for (let i = 0; i < max; i++) {
    const j = await get(p + (token ? `&pageToken=${encodeURIComponent(token)}` : ''))
    out.push(...(j.dataPoints ?? []))
    token = j.nextPageToken
    if (!token) break
  }
  return out
}

const ymd = d => d.toISOString().slice(0, 10)
const dateObj = d => ({ year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, day: d.getUTCDate() })
const hm = min => (min == null ? '?' : `${Math.floor(min / 60)}:${String(Math.round(min % 60)).padStart(2, '0')}`)
const secs = s => (typeof s === 'string' ? parseFloat(s) : s)
const enc = f => encodeURIComponent(f)

export async function syncHealth({ raw = false } = {}) {
  const now = new Date()
  const from = new Date(now.getTime() - DAYS * 86400000)
  const fromDay = ymd(from)
  const results = {}
  const errors = {}
  const tryIt = async (name, fn) => { try { results[name] = await fn() } catch (e) { errors[name] = e.message } }

  await tryIt('sleep', () => list(`/dataTypes/sleep/dataPoints:reconcile?pageSize=25&filter=${enc(`sleep.interval.civil_end_time >= "${fromDay}"`)}`))
  await tryIt('exercise', () => list(`/dataTypes/exercise/dataPoints:reconcile?pageSize=25&filter=${enc(`exercise.interval.civil_start_time >= "${fromDay}T00:00:00"`)}`))
  await tryIt('restingHr', () => list(`/dataTypes/daily-resting-heart-rate/dataPoints?pageSize=${DAYS + 2}`, 1))
  await tryIt('weight', () => list(`/dataTypes/weight/dataPoints?pageSize=10`, 1))
  const range = { start: { date: dateObj(from) }, end: { date: dateObj(now) } }
  for (const t of ['steps', 'total-calories', 'active-zone-minutes']) {
    await tryIt(t, () => post(`/dataTypes/${t}/dataPoints:dailyRollUp`, { range, windowSizeDays: 1 }))
  }

  if (raw) { console.log(JSON.stringify({ results, errors }, null, 2)); return }

  mkdirSync(OUT_DIR, { recursive: true })
  writeFileSync(path.join(OUT_DIR, 'health-data.json'), JSON.stringify({ updated: now.toISOString(), results, errors }, null, 1))
  writeFileSync(path.join(OUT_DIR, 'health-data.md'), summarize(now, results, errors))
  return { ok: Object.keys(results), errors }
}

function summarize(now, R, errors) {
  const L = [`# נתוני הצמיד (Google Health) — עודכן ${now.toISOString().slice(0, 16).replace('T', ' ')} UTC`, '',
    `14 הימים האחרונים. נמשך אוטומטית כל 30 דקות. הנתונים הגולמיים המלאים ב-health-data.json.`,
    `אין ב-API ציון שינה (Sleep score) ואין Cardio load: אותם רק מצילום מסך של רגב.`, '']

  L.push('## שינה')
  for (const p of (R.sleep ?? []).map(x => x.sleep ?? x).sort((a, b) => (a.interval?.endTime ?? '').localeCompare(b.interval?.endTime ?? ''))) {
    const s = p.summary ?? {}
    const st = Object.fromEntries((s.stagesSummary ?? []).map(x => [x.type, x.minutes]))
    const eff = s.minutesAsleep && s.minutesInSleepPeriod ? Math.round(100 * s.minutesAsleep / s.minutesInSleepPeriod) : null
    const end = p.interval?.civilEndTime ?? p.interval?.endTime ?? ''
    const start = p.interval?.civilStartTime ?? p.interval?.startTime ?? ''
    L.push(`- ${String(end).slice(0, 10)} | ${String(start).slice(11, 16)}→${String(end).slice(11, 16)} | שינה ${hm(s.minutesAsleep)} | ער ${s.minutesAwake ?? '?'} דק' | עמוקה ${st.DEEP ?? '?'} REM ${st.REM ?? '?'} קלה ${st.LIGHT ?? '?'} | יעילות ${eff ?? '?'}%${p.metadata?.mainSleep === false ? ' | תנומה' : ''}`)
  }
  if (!R.sleep?.length) L.push('- אין נתונים')

  L.push('', '## אימונים')
  for (const p of (R.exercise ?? []).map(x => x.exercise ?? x)) {
    const m = p.metricsSummary ?? {}
    const start = p.interval?.civilStartTime ?? p.interval?.startTime ?? ''
    L.push(`- ${String(start).slice(0, 16).replace('T', ' ')} | ${p.displayName ?? p.exerciseType ?? '?'} | ${hm(secs(p.activeDuration) / 60)} | ${m.caloriesKcal != null ? Math.round(m.caloriesKcal) : '?'} קק"ל | דופק ממוצע ${m.averageHeartRateBeatsPerMinute ?? '?'} | דקות אזור פעיל ${m.activeZoneMinutes ?? '?'}`)
  }
  if (!R.exercise?.length) L.push('- אין אימונים מתועדים')

  L.push('', '## יומי (צעדים / קלוריות / דקות אזור פעיל / דופק מנוחה)')
  const daily = {}
  const put = (key, arr) => {
    for (const p of arr ?? []) {
      const d = p.civilStartTime ?? p.startTime ?? p.date ?? p.interval?.civilStartTime ?? p.dailyRollupDataPoint?.civilStartTime
      const day = typeof d === 'object' && d ? `${d.year}-${String(d.month).padStart(2, '0')}-${String(d.day).padStart(2, '0')}` : String(d ?? '').slice(0, 10)
      const val = JSON.stringify(p).match(/"(?:count|countSum|sum|kcal|kcalSum|value|minutes|minutesSum|beatsPerMinute|totalMinutes)"\s*:\s*"?([\d.]+)/)
      if (day && val) (daily[day] ??= {})[key] = Math.round(parseFloat(val[1]))
    }
  }
  const pts = r => r?.rollupDataPoints ?? r?.dataPoints ?? (Array.isArray(r) ? r : [])
  put('steps', pts(R.steps)); put('kcal', pts(R['total-calories'])); put('azm', pts(R['active-zone-minutes']))
  put('rhr', (R.restingHr ?? []).map(x => ({ ...(x.dailyRestingHeartRate ?? x), date: (x.dailyRestingHeartRate ?? x).date })))
  const days = Object.keys(daily).sort()
  for (const d of days) { const v = daily[d]; L.push(`- ${d} | ${v.steps ?? '?'} צעדים | ${v.kcal ?? '?'} קק"ל | ${v.azm ?? '?'} דק' | מנוחה ${v.rhr ?? '?'}`) }
  if (!days.length) L.push('- לא פוענח (ראה health-data.json)')

  L.push('', '## משקל')
  const w = (R.weight ?? []).map(x => x.weight ?? x)
  if (w.length) for (const p of w.slice(-5)) L.push(`- ${JSON.stringify(p).slice(0, 160)}`)
  else L.push('- אין שקילות בצמיד')

  if (Object.keys(errors).length) {
    L.push('', '## שגיאות במשיכה (לא להציג לרגב, רק לדעת שהנתון חסר)')
    for (const [k, v] of Object.entries(errors)) L.push(`- ${k}: ${v.slice(0, 160)}`)
  }
  return L.join('\n') + '\n'
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const arg = process.argv[2]
  const run = arg === '--auth' ? auth() : syncHealth({ raw: arg === '--raw' }).then(r => r && console.log(r))
  run.catch(e => { console.error(e.message); process.exit(1) })
}
