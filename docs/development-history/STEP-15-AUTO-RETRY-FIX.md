# Step 15 - Full Auto Retry Fix (Local adult-volunteer demo only)

This is a focused fix on top of NEXUS AI Step 15. No face template database, photo embeddings, Python face detector, sound files, or other project modules have been changed.

## Root cause

The face matcher returns a staff-review candidate whenever similarity meets the backend's broader manual-review threshold. The auto-demo uses a stricter limit: cosine distance <=0.23, equivalent to 77% cosine similarity, and requires two independent qualifying camera scans. In the original Step 15 frontend, ANY candidate below the strict auto limit immediately stopped the live scan and exposed "Teacher Confirm & Mark", even if the camera remained on. More registered photos do not automatically guarantee a strong match.

## Fix

- A borderline candidate no longer automatically stops Full Auto. It remains unmarked and continuous live scans can collect fresh evidence.
- The staff can choose **Pause & Staff Review** for a borderline candidate. This intentionally stops auto scanning and reveals manual confirmation; manual verification remains mandatory for weak identities.
- The UI displays diagnostic similarity, cosine distance, strict auto threshold, and the reason that auto-marking did not occur. Similarity is NOT a probability or a verified identity.
- A lost face clears previous scan evidence and any stale review suggestion. Two separate strong scans (at least 900ms apart, no more than 12s total), two or more saved enrolled samples, one stable primary face, and duplicate-date checks are still required.
- The "Identify Once" button is now explicitly labeled **manual review**. To trigger the auto demo use the **Start Full Auto Attendance** button near the camera controls.
- No threshold was relaxed; this patch cannot resolve genuinely weak FaceNet512 matches and has no liveness/anti-spoofing guarantee.

## How to install

1. **Back up** your current `nexus-ai` folder and especially `ai-backend/private_demo/face_templates.sqlite3` if it exists.
2. With your current Step 15 project, unzip the small fix archive into the existing `nexus-ai` folder and overwrite the included `src/FaceAttendance.jsx` (plus the updated test/documentation if desired). Do **not** replace your entire `ai-backend` folder and do not delete `.venv` or face templates.
3. Restart the frontend in a new VS Code PowerShell terminal from the project root:

```powershell
npm.cmd run dev
```

4. Keep the Python backend running in another terminal; restart if needed (from `ai-backend`):

```powershell
.\.venv\Scripts\python.exe -m uvicorn api:app --host 127.0.0.1 --port 8000
```

5. Open `http://localhost:5173` in Chrome, choose Live Face Attendance, confirm adult volunteer consent and 5 enrollment samples, Start Face Camera, and Start Full Auto Attendance. A weak result should leave live scan ON and show the exact reason. If the same volunteer has TWO separate qualifying scores, it may mark once per date. If not, use staff review; never lower the threshold just to make demo attendance auto-mark.

## Limitations and testing

Automated backend tests (7), JavaScript smoke tests (13), and JSX syntax check passed in the build environment. Real Windows webcam, full Vite build and accuracy/liveness have **not** been independently verified. The local demo is not approved for an official school attendance register; biometric identities and attendance require consent, appropriate data security, bias/effectiveness testing, and anti-spoofing.
