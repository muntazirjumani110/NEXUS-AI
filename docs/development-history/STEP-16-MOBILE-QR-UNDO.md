# NEXUS AI — Step 16: Android/iPhone Camera + Face/QR Duplicate Fix + Demo Undo

**Status: CODE ADDED; LOCAL TESTS PASSED; REAL ANDROID/IPHONE WEBRTC TEST NOT YET PERFORMED.**

This is an **adult-volunteer, fictional-record demonstration only**. Existing Step 15 automatic face mode is not a secure biometric identity system. Real students, minors, or official school records must **not** be processed with these insecure endpoints, public dev tunnel, static QR IDs or unverified liveness model.

## Features added

1. Face attendance, QR attendance and phone QR all call `src/attendance-core.js`. If the first attendance for a student on a date is already present, the second method says `Already Present via <method>` and does not write a duplicate. The demo allows only one record per student per date, not separate class sessions.
2. QR Attendance shows **Undo** on each row; choose a date and **Reset selected date (demo)** to clear attendance for the visible class. Live Face Attendance shows Face **and** QR records with Undo. An alert under **Security** records undo/reset actions; these are not tamper-proof audit logs.
3. **Mobile Camera Connect** in Admin and Teacher sidebar: create a short-lived pairing QR (five-minute window). Android/iPhone opens a mobile browser camera screen. Front/back switching is supported. Phone QR mode scans the existing **NEXUS-DEMO** demo QR; QR text is sent to the laptop for validation/storage, and a success beep plays only after saving. On phone, no student database is stored.
4. In **Live Face Attendance**, choose Camera source: **Connected Android/iPhone** and Start Face Camera. The laptop receives the stream with experimental WebRTC and runs the existing primary-face detector + face matching + Step 15 auto-demo safeguards. Switch mobile cameras or modes may interrupt the WebRTC stream; restart Start Face Camera on laptop if that occurs.
5. **CCTV: Optional — Not Connected.** No real CCTV input is expected or required.

## Upgrade the already-working Step 15 folder (recommended)

1. Make a full backup of the existing `nexus-ai` folder. **Never delete** your local database `ai-backend/private_demo/face_templates.sqlite3`, `.venv`, `node_modules` or saved data. Do not replace the whole project with the Complete ZIP if you want to keep locally saved demo records.
2. Unzip **NEXUS_AI_STEP16_MOBILE_QR_UNDO_PATCH.zip** into the **existing `nexus-ai` root** and allow replacement of modified source files. The patch includes changed `src`, `ai-backend/api.py`, `ai-backend/mobile_relay.py`, `ai-backend/requirements-ml.txt`, `vite.config.js`, and tests/docs. ZIP paths start with `src/`, not a nested folder.
3. In VS Code PowerShell Terminal 1, backend (Python 3.11 existing `.venv` recommended):

```powershell
cd "%USERPROFILE%\Desktop\nexus-ai\ai-backend"
.\.venv\Scripts\python.exe -m pip install -r requirements-ml.txt
.\.venv\Scripts\python.exe -m uvicorn api:app --host 127.0.0.1 --port 8000
```

4. Terminal 2, frontend:

```powershell
cd "%USERPROFILE%\Desktop\nexus-ai"
npm.cmd install
npm.cmd run dev
```

5. Open `http://localhost:5173` on laptop; log in as demo Admin or Teacher; navigate **Mobile Camera Connect**. On the phone, ordinary `http://192.168.x.x:5173` will **not** allow camera permissions. The phone page must be served by a **trusted HTTPS** endpoint (or same-device localhost for a mock test). A signed/trusted local network TLS setup is preferable.

### Temporary HTTPS testing option (internet required; TEST DATA ONLY)

Cloudflare Quick Tunnel exposes your local Vite app **publicly to anyone who discovers its URL**. Its proxied `/api` endpoints have no real staff authentication. **Never run this quick tunnel while your project contains real student data or actual face templates**. This option is only for fictional demo records / consenting adult volunteers on an isolated development copy. The tunnel stops on Ctrl+C. For a private deployment, use a trusted local HTTPS setup with proper authentication instead.

Install Cloudflared if needed (once, Windows PowerShell):

```powershell
winget install -e --id Cloudflare.cloudflared
```

Open Terminal 3 and start a temporary tunnel:

```powershell
cloudflared tunnel --url http://localhost:5173
```

Copy the printed `https://<random>.trycloudflare.com` URL (changes on every start) into **Mobile Camera Connect → Trusted HTTPS address**, then tap **Generate Phone Pairing QR**. Scan this QR **with the Android/iPhone camera app**, open HTTPS in Chrome/Safari and allow camera. Keep laptop frontend, backend and the tunnel running.

Cloudflare's public Quick Tunnel URL is not a secure student-facing deployment, even if the URL is random. Use only a disconnected sample project with no real personal data.

### Check Face + QR on phone

- On phone press **Start QR Scanner**, point at your fictional `NEXUS-DEMO:student1` QR. Only the laptop writes attendance. A valid first scan shows `PRESENT`, repeats show `Already Present via QR Mobile` or other original method.
- Laptop → QR Attendance: click **Undo** on the test record. Re-scan same QR and confirm one new record is saved.
- Phone → **Start Face Camera**. Laptop → Live Face Attendance → choose **Connected Android/iPhone (ready)** → **Start Face Camera**, consent checkbox and **Start Full Auto Attendance**. Face registration/ML backend must already be set up; two strict matches and existing Step 15 protection apply. To retest after marking, use Undo in either attendance screen.
- Phone front/back switch can renegotiate video; if laptop reports disconnection, reselect/start Mobile Camera source.
- WebRTC without TURN servers may fail on isolated Wi-Fi/hotspot networks; use the same Wi-Fi that permits device-to-device communication. QR mode can work via the signaling connection even if the WebRTC video itself fails.
- The laptop remains ON and is the sole authority for this demonstration. **No automatic cross-device user/database sync** is provided by Step 16; Step 18 remains the offline/online sync project.

## What was verified

- Existing 13 JavaScript checks and new attendance tests: duplicate QR→Face and Face→QR, Undo, Reset, invalid student.
- Python in-memory WebSocket pairing relay tests: QR forwarding, response forwarding, SDP/ICE signaling, phone cannot send `qr-result`.
- JSX/JS syntax checked using TypeScript parser and Python modules parsed/compiled.

**Not yet verified:** `npm run build` in the build environment (dependency installation unavailable), actual Windows webcam, real Android/iPhone QR camera permissions, real device-to-device WebRTC connectivity, FaceNet accuracy, anti-spoofing and school approval. Do not describe these as completed until tested on the user's laptop/phones.
