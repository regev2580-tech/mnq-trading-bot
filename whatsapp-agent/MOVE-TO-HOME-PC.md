# Moving the WhatsApp bridge to the always-on home PC

Written 2026-11-29 on the work laptop, for Claude Code running on the HOME PC.
Regev is non-technical: explain in plain Hebrew, do the work yourself, ask only when needed.

## Where things stand
- The project folder arrives here via **Syncthing** (laptop device ID `H5OJE3S-YNKMJC7-RX3RMAG-7AEJWOF-U7B3ERW-HUOMY5A-MRJRHWM-3MHJNAR`).
  `.stignore` at the root excludes `.git`, `node_modules`, `bridge-state.json`, `bridge.log`, NT8 live data.
- Secrets arrive with the folder: `whatsapp-agent/config.local.js` (relay URL + secret), `whatsapp-agent/.env` (GROQ key). Never print them.
- The bridge is still RUNNING ON THE LAPTOP until step 6. Two bridges compete over the same inbox: never start one here before the laptop's is off.

## Steps (on the home PC)
1. **Prereqs** (winget, per-user where possible): `OpenJS.NodeJS.LTS`, `Git.Git`, `Python.Python.3.12`, `Gyan.FFmpeg`.
   Then `npm i -g @anthropic-ai/claude-code`. Regev logs in with his claude.ai subscription (`claude` → /login), NOT an API key.
   If a user-level `ANTHROPIC_API_KEY` env var exists, the bridge strips it anyway (`CLAUDE_ENV`), but don't add one.
2. **Dependencies:** `cd whatsapp-agent && npm install`. Python for video frames: `pip install av<14`.
   Transcription uses Groq (key in `.env`), so the heavy local whisper stack is optional. Skip it unless Groq fails.
3. **Claude Code memory for Roni:** `bridge.js` reads `CC_MEMORY_DIR` =
   `%USERPROFILE%\.claude\projects\c--Users-regev------------------\memory`. That slug comes from the laptop path
   `C:\Users\regev\רגב פרויקטים קלוד`. On this PC, check: if the project path/username differ, either put the project at
   the same path, or add a second Syncthing folder for the laptop's memory dir and point `CC_MEMORY_DIR` at it.
   Easiest: share the laptop's memory folder via Syncthing to the same path here.
4. **Connectors check:** `node bridge.js --test "תבדוק שיש לך גישה ליומן, למייל ולדרייב, ותגיד כן או לא לכל אחד"`.
   All three must say yes. If not: Regev's claude.ai login isn't the subscription one.
5. **Power:** never sleep on AC: `powercfg /change standby-timeout-ac 0`, `powercfg /change hibernate-timeout-ac 0`.
   Laptop: lid close on AC = do nothing (`powercfg /setacvalueindex SCHEME_CURRENT SUB_BUTTONS LIDACTION 0` + `powercfg /setactive SCHEME_CURRENT`).
   Windows Update restarts: the scheduled task runs at LOGON, so either set up auto-login (Regev decides, Sysinternals Autologon)
   or set active hours. Tell Regev the tradeoff (auto-login = anyone at the PC is logged in).
6. **Stop the laptop's bridge** (Regev, on the laptop, or Claude there):
   `Unregister-ScheduledTask -TaskName WhatsApp-Agents-Bridge -Confirm:$false` then kill the `node bridge.js` process.
   Verify: `GET <relay>/session/regev/status` shows `bridgeOnline:false` within ~1 min.
7. **Start here:** `powershell -ExecutionPolicy Bypass -File whatsapp-agent\install-bridge-autostart.ps1`, then
   `Start-ScheduledTask WhatsApp-Agents-Bridge`. Check `bridge.log` shows `bridge up` + `[regev] listening` + `[yaniv] listening`.
   Note: `bridge-state.json` is not synced, so conversations start fresh (fine) and the morning brief / market watch dedupe resets.
8. **Real test:** Regev sends Roni "בדיקה" in private, and Yaniv a message in the group. Also `node bridge.js --watch-once`.
9. **Update CLAUDE.md** (WhatsApp section): the bridge now runs on the home PC, with its name and details. Update the memory file
   `project_regev_whatsapp_agent.md`. Commit from the LAPTOP only (`.git` isn't synced).
