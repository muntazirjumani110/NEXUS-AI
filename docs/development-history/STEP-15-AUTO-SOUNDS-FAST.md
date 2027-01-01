# NEXUS AI — Step 15: Fast Face + Automatic Attendance Demo + Smart Sounds

**Important:** This is a **LOCAL, adult-volunteer demonstration**, not production-ready student biometric attendance. The browser stores attendance in localStorage and the Python backend stores consented face embeddings in a local SQLite file. Identity thresholds have not been calibrated; liveness / photo / video spoof protection is not verified. Do not use it as the official school attendance register. Keep teacher review/correction available. For a school deployment, obtain approval and informed consent, protect data with real authentication/encryption and test bias, errors and anti-spoofing.

## What changed in Step 15

1. **Face detection responds more often.** The foreground YuNet/OpenCV detection preview is scheduled at 480 ms rather than Step 14's 920 ms. It continues to use a resized ~480 px frame and one in-flight request maximum; recognition is a separate heavier operation. This is a *request interval*, not a guaranteed 480 ms result.
2. **Automatic attendance demo.** In **Live Face Attendance**, consented adult volunteer can enable **Full Auto Attendance (adult demo only)**, open the camera, then click **Start Full Auto Attendance**. When the same enrolled person has **two separate strict FaceNet512 matches**, at least 2 saved enrollment samples, and a single stable primary face, attendance is saved as `DL Face (auto demo)`. No **Teacher Confirm & Mark** click is needed in that demo happy path. Face similarity alone is not actual proof of identity and the same person can spoof via photo/video; never treat this as secure biometric attendance.
3. **Safe review path.** Weak, unknown, ambiguous, out-of-class or multi-person detections are not auto-marked. Where a person is a weak candidate, the scanning pauses for staff review. Unknowns and suspicious cases are logged to the existing local demo review alert list, rate limited to avoid every-frame alert spam. A pending scan is ignored after stopping the camera or changing modes.
4. **No duplicate day mark.** The existing per-day browser attendance check prevents same-day duplicate marks, including QR/manual records. Step 15 also suppresses repeated auto attempts in the same browser session. A staff member can choose **Undo / Correct** under today's face attendance; the action is logged to local demo Security alerts.
5. **Three distinct sounds.** Genuine short WAVs bundled under `public/sounds/` (with built-in synth fallback): `qr-scan.wav` plays on successful QR attendance, `face-detected.wav` on a newly stable foreground face, and `attendance-success.wav` after attendance has actually been stored. `scan-rejected.wav` is included as an optional sound. Volume is subtle, sound can be disabled, and repeats are throttled. Browsers require a click/tap to unlock audio.
6. **Photo upload never enables auto-marking.** Photo enrollment and single-photo **Identify & Review** still work; they remain review only. Existing 2–5 face sample flow is unchanged.

## Recommended upgrade: small patch ZIP

1. **Make a backup** of the whole existing `nexus-ai` folder, especially `ai-backend/private_demo/face_templates.sqlite3` if present. Never replace/delete this database or your `.venv` unnecessarily.
2. Keep your current Step 14 project and extract the **Step 15 Small Patch ZIP directly into the existing `nexus-ai` project root** (its ZIP paths start at `src/`, `public/`, `tests/`). Overwrite the changed source files when Windows asks; no student records are included in the patch.
3. Backend stays Step 14. Open VS Code Terminal 1:

```powershell
cd "%USERPROFILE%\Desktop\nexus-ai\ai-backend"
.\.venv\Scripts\python.exe -m uvicorn api:app --host 127.0.0.1 --port 8000
```

4. Open a **second** VS Code terminal:

```powershell
cd "%USERPROFILE%\Desktop\nexus-ai"
npm.cmd install
npm.cmd run dev
```

`npm.cmd install` is only needed for fresh installs or when node modules are missing. Frontend opens at `http://localhost:5173`. The sound preview can be heard at `http://localhost:5173/sound-preview.html`.

## Live face test

1. Log in as the admin/teacher demo account, open **Live Face Attendance**, then **Check AI Server**.
2. Confirm that the consenting **adult volunteer's** record has at least two face samples. Keep lighting in front, only one large foreground face.
3. Tick the consent checkbox, leave **Full Auto Attendance** and **Professional scan sounds** checked, select **Start Face Camera** then **Start Full Auto Attendance**.
4. When the green box is stable, a gentle **digital tick** sounds. After two separate strong matching scans, the local browser saves **PRESENT** and plays a two-note chime. If the match is too weak, only staff manual review is available; false matches are possible.
5. Verify **Today’s Face Attendance** and QR/attendance history. Try the same face again: there must not be a second attendance for the date. Try **Undo / Correct** on a test record if needed.
6. For QR beep: open **QR Attendance**, enable sounds, start its scanner, and scan an unused valid demo QR; the crisp QR beep plays only if attendance is saved. Repeated or invalid scans do not play success audio.
7. For sound-only demo, open `/sound-preview.html`; it plays the bundled WAVs on user click.

## What is not included yet

- **True liveness / anti-spoof authentication**, official school use, calibrated false-positive rates or independent camera accuracy testing.
- Server-authoritative attendance database, cross-device sync, production teacher access control, audited biometric security.
- Android/iPhone camera as remote Wi-Fi feed and CCTV/RTSP ingestion (planned Step 16 and later).
- A guaranteed response time on every Windows laptop; performance varies with detector model availability, CPU, camera and lighting.

## Validation completed in the supplied build environment

- Python FastAPI/face pipeline automated tests pass without modifying Step 14 embedding logic.
- Step 15 auto evidence tests cover duplicate callbacks, weak matches, sample count, stale matches, unknowns and source wiring.
- JSX/JS parsing via TypeScript parser passes for modified files.
- All 13 included JavaScript/Node smoke tests pass after updating expected Step 15 source markers. These are not browser end-to-end tests.
- **Vite `npm run build` was not executable in this environment** because npm dependencies were not installed and the registry network could not be resolved. Run `npm.cmd install` and `npm.cmd run build` on your Windows machine. The webcam/DeepFace end-to-end flow also needs your local tests.
