# NEXUS AI — Step 14 Fast Primary-Face Attendance (Windows / VS Code)

**This improves the existing Step 13 face pipeline.** It does not change QR Attendance, Admin-created student logins or Teachers Management.

## What changed

- **Main face only**: faster OpenCV YuNet detector (optional downloaded MIT-licensed ONNX model); safe offline OpenCV fallback. Bounding box surrounds the dominant, centered face.
- **Background handling**: smaller background faces ignored for matching; two similarly prominent faces are **rejected for teacher review**, rather than guessing.
- **Recognition**: crop the main face first, then compute **FaceNet512** embedding with the *same* DeepFace model as Step 12/13. Compatibility fallback exists for older face vectors. The existing SQLite enrollment is NOT deliberately erased by this update.
- **One photo at a time**: Add Next Face Photo appends an individual sample without clearing previously enrolled ones, up to 5. Multi-photo queue supports JPG/PNG/WebP, selected singly or together. The separate **Replace with queued 2–5** action requires confirmation and passes validation before replacing records.
- **Live camera**: green rectangle after two stable primary-face preview detections; large camera preview; fast detection polling at approximately one second, optional continuous identification every ~3.8 seconds when ready. Real DeepFace processing speed depends on your Windows PC.
- **Liveness warning**: **NOT verified**. A printed photo, screen or video may fool the model. Identification remains only a suggestion for teacher verification. Never automatically approve attendance, register students from an unattended camera, or claim guaranteed accuracy.
- **Better error codes**: `FACE_NOT_DETECTED`, `FACE_OFF_CENTER`, `MULTIPLE_PROMINENT_FACES`, `FACE_TOO_SMALL`, `FACE_BLURRY`, `SAMPLE_MISMATCH`, `DUPLICATE_PHOTO`, etc.

## Step 1 — BACKUP BEFORE REPLACING FILES

Make a copy of your *existing* `nexus-ai` folder. Particularly preserve:

`nexus-ai/ai-backend/private_demo/face_templates.sqlite3`

That database contains sensitive demo face embeddings. **Don't share or upload it**. Frontend demo account data is stored in your browser's localStorage, separate from the Python database, so avoid clearing browser storage. The downloadable ZIP does **not** include your local biometric database.

If using the **small patch ZIP**, extract and replace matching files inside your current `nexus-ai` folder. Existing `.venv`, `models` and `private_demo` data stay where they are. If using the **full ZIP**, extract and open the nested `nexus-ai` directory; copy your existing face database into the same `ai-backend/private_demo/` path if you need previously enrolled demo records. Do NOT overwrite the old project without a backup.

## Step 2 — Frontend terminal

From `%USERPROFILE%\Desktop\nexus-ai` (or the new extracted `nexus-ai` folder):

```powershell
npm.cmd install
npm.cmd run dev
```

Open `http://localhost:5173` in Chrome. Keep this terminal open. You can skip `npm.cmd install` if you only applied the patch and dependencies are already installed.

## Step 3 — Backend terminal

Open a **second** terminal in the `nexus-ai\ai-backend` directory:

```powershell
cd "%USERPROFILE%\Desktop\nexus-ai\ai-backend"
py -3.11 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements-ml.txt
.\.venv\Scripts\python.exe -m pip install -r requirements-dl-optional.txt
```

If using a **patch** and `.venv` already has dependencies, skip the venv/install steps. One-time download of the official lightweight face detector (optional, recommended for speed):

```powershell
.\.venv\Scripts\python.exe download_fast_detector.py
```

The script checks your OpenCV version, downloads the compatible **YuNet** ONNX file to `ai-backend/models/` and validates it. It needs internet for one-time download. If it fails, the app keeps using the slower OpenCV Haar fallback.

Start the API:

```powershell
.\.venv\Scripts\python.exe -m uvicorn api:app --host 127.0.0.1 --port 8000
```

Visit `http://127.0.0.1:8000/api/health` and look for `face_detector` (`yunet_available` = fast model ready) and `face_recognition_installed` (`true` = package found). If package is found but import is broken, verify with:

```powershell
.\.venv\Scripts\python.exe -c "from deepface import DeepFace; print('DeepFace Ready')"
```

## Step 4 — Safe enrollment / identification demo

1. Log in as Admin or Teacher, open **Live Face Attendance**, click **Check AI Server**.
2. Choose a **fictional student record** for a consenting **adult** volunteer and check the consent box.
3. Queue one clear photo at a time or several. Click **Add Next Face Photo (keep old)** once per photo. Check the Samples count after each saved photo; do not keep uploading the same photo. 2–5 distinct images/angles recommended, not a guarantee of accuracy.
4. Start Camera, stand near the center, wait for a **green box** and `Face ready — centered`. Small background faces are ignored, but multiple prominent people require manual review. Click **Identify & Review** (or **Start Live Attendance Scan**). No live attendance will be marked automatically.
5. When a **candidate** appears, staff must personally check the person's identity, consent and physical presence before clicking **Teacher Confirm & Mark**. Unknown or ambiguous faces must not be marked.

### Notes

- **Fast detection is separate from recognition**. YuNet detects/locates face boxes; FaceNet512 extracts 512-dimensional descriptors. Neither guarantees identity or detects all spoofs. The score shown is cosine similarity, **not a calibrated probability**.
- This update **does not implement SCRFD+ArcFace**. Switching to those pretrained weights requires separate licensing review, testing, model download and template migration/re-enrollment. YuNet preserves the older FaceNet512 pipeline and is less demanding on a basic CPU.
- Tested here: Python compilation, HTTP endpoint contracts with mocks, detection/background-review logic and TypeScript JSX syntax checks. **Could not run full frontend build** because package dependencies are not cached in this environment. **Could not test live webcam / actual DeepFace inference** on your Windows laptop.
- This is **not a production system**: no secure real staff authentication on the Python API, no template encryption, no verified anti-spoofing, no HTTPS. Use **fictional school records and consenting adults only** until proper privacy/security review.

Official YuNet project and MIT model terms: https://github.com/opencv/opencv_zoo/tree/main/models/face_detection_yunet
InsightFace pretrained ArcFace/SCRFD research-model terms: https://github.com/deepinsight/insightface
