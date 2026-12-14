// Turns an email (JSON: subject, from, date, body) into a Hebrew RTL PDF with headless Chrome,
// so an agent can upload it to Drive (create_file with base64Content = the printed file reference).
// Usage: node email-to-pdf.js <email.json> <out.pdf>
// Prints: sha256:<hex>:<absolute out path with forward slashes>
import { readFileSync, writeFileSync, existsSync, mkdtempSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { spawnSync } from 'node:child_process'
import path from 'node:path'
import os from 'node:os'

const [inFile, outArg] = process.argv.slice(2)
if (!inFile || !outArg) { console.error('usage: node email-to-pdf.js <email.json> <out.pdf>'); process.exit(2) }

const CHROMES = [
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
]
const chrome = CHROMES.find(existsSync)
if (!chrome) { console.error('no Chrome/Edge found'); process.exit(1) }

const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))
const mail = JSON.parse(readFileSync(inFile, 'utf8'))
const html = `<!doctype html><html dir="rtl" lang="he"><head><meta charset="utf-8">
<style>body{font-family:Arial,sans-serif;margin:40px;color:#111}table{border-collapse:collapse;margin-bottom:24px}
td{padding:3px 10px;vertical-align:top}td:first-child{color:#666;white-space:nowrap}
pre{white-space:pre-wrap;font-family:inherit;font-size:15px;line-height:1.6}</style></head><body>
<table><tr><td>נושא:</td><td>${esc(mail.subject)}</td></tr><tr><td>מאת:</td><td>${esc(mail.from)}</td></tr>
<tr><td>תאריך:</td><td>${esc(mail.date)}</td></tr><tr><td>אל:</td><td>${esc(mail.to)}</td></tr></table>
<pre>${esc(mail.body)}</pre></body></html>`

const tmp = mkdtempSync(path.join(os.tmpdir(), 'mail2pdf-'))
const htmlFile = path.join(tmp, 'mail.html')
writeFileSync(htmlFile, html)
const out = path.resolve(outArg)
const r = spawnSync(chrome, ['--headless=new', '--disable-gpu', '--no-pdf-header-footer', `--print-to-pdf=${out}`, 'file:///' + htmlFile.replace(/\\/g, '/')], { encoding: 'utf8', timeout: 60_000 })
if (!existsSync(out)) { console.error('pdf not written', r.stderr?.slice(-300)); process.exit(1) }
const hash = createHash('sha256').update(readFileSync(out)).digest('hex')
console.log(`sha256:${hash}:${out.replace(/\\/g, '/')}`)
