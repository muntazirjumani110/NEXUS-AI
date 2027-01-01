# NEXUS AI | Step 10 - Machine Learning + Deep Learning

**Presenters:** Muntazir Jumani & Mehdi Channa

## What's new (not just a design poster)

- New **ML Prediction** page for Admin and Teacher.
- Trained **scikit-learn RandomForestClassifier** using 1,200 entirely SYNTHETIC students: study hours, attendance %, prior test marks %, assignment completion %.
- The displayed probability is a real output of the toy trained model, **NOT** a validated probability that any real child will pass/fail. Real historical outcomes are NOT supplied. Example test accuracy is only agreement with invented data labels. Never use this prototype for grading, admission, discipline, or educational decisions.
- ML form can prefill recorded attendance and past exam marks for demo accounts, without inventing missing data.
- New **Deep Learning Face Recognition Prototype** in Staff **Attendance & QR** page: one camera, optional pretrained **DeepFace Facenet512** embeddings, adult-volunteer consent, enrollment with local biometric template storage, candidate identification, explicit human staff confirmation before using existing duplicate-checked attendance marking.
- Student and Parent retain **read-only** attendance report; they cannot scan or mark.
- Existing accounts, WhatsApp manual draft, parent activation/recovery, class, exams, quiz, and Admin controls kept.

## IMPORTANT LIMITS

- DeepFace isn't bundled, because pretrained weights/dependencies are large and have platform requirements. The Python API and UI are implemented, **but actual DL inference needs compatible install + weights download + camera tests**.
- No real photo/video anti-spoof reliability is demonstrated. DeepFace's optional check can reject suspicious frames, but this is **NOT** production-grade liveness/fraud proof. Ambiguous matches go to staff review.
- Browser student records still use localStorage. Face templates are stored in an SQLite file on the Python machine only. Different browsers/devices do not sync.
- The Python API has no server authentication and MUST ONLY run on `127.0.0.1` for the competition demo. Never expose it on the internet or to a school network.
- Do not upload or process real children's faces, identifiers, marks, or contact details. For demo, create fictional student accounts and only enroll informed, consenting adult volunteers. Delete `ai-backend/private_demo/` afterward to erase local face templates.
- Real iPhone/Android Wi-Fi camera, CCTV/RTSP ingestion, multi-camera switching, digital-twin and secure automatic attendance remain **planned**. Browsers don't natively play arbitrary RTSP CCTV streams.

## STEP A - Start website (Windows, PowerShell)

Open the extracted `nexus-ai` directory in VS Code. In Terminal 1:

```powershell
npm.cmd install
npm.cmd run dev
```

Open `http://localhost:5173/` in Chrome. Keep Terminal 1 running.

## STEP B - Start ML Python backend (Windows, PowerShell)

In Terminal 2:

```powershell
cd ai-backend
py -3.11 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements-ml.txt
.\.venv\Scripts\python.exe train_ml.py
.\.venv\Scripts\python.exe -m uvicorn api:app --host 127.0.0.1 --port 8000
```

If `py -3.11` is not installed, install Python 3.11 from https://www.python.org/downloads/ or use a compatible Python 3.11 virtual environment. Python 3.11 is recommended for DeepFace compatibility. Allow the package install to finish before starting uvicorn.

Visit `http://127.0.0.1:8000/api/health` and verify `ml_model_loaded: true`.

In the website, login as **Admin or Teacher**, click **ML Prediction**, choose a fictional student, fill study hours, marks and assignments, then press **Run ML Demo Prediction**. Attendace auto-fills only if recorded; never assume unrecorded days were absent.

The project already contains a pre-generated synthetic model in `ai-backend/models/`. Running `train_ml.py` reproduces the demo model and metrics. This is an invented dataset and results are not reliable for actual students.

## STEP C - Optional Deep Learning face prototype

While Terminal 2 is stopped, install:

```powershell
.\.venv\Scripts\python.exe -m pip install -r requirements-dl-optional.txt
.\.venv\Scripts\python.exe -m uvicorn api:app --host 127.0.0.1 --port 8000
```

Pretrained DeepFace model files may be downloaded on first use and can consume substantial disk and internet. If the installation doesn't work on your machine, **ML prediction still works** and the face section shows a clear error instead of pretending to recognize people.

Use **consenting adults only**, with fictional NEXUS student accounts:

1. Login as Admin/Teacher -> **Attendance & QR** -> **Deep Learning Face Recognition Prototype**.
2. Stop the QR webcam if it's running. Start Face Camera, choose fictional student, tick consent, **Enroll Demo Face**.
3. Capture a new frame by clicking **Identify & Review**. The API sends at most a candidate to staff review.
4. Visually check the adult volunteer's identity, click **Teacher Confirm & Mark** to use the existing duplicate-check attendance system. Reject ambiguous/incorrect candidates.
5. Delete templates after testing by removing `ai-backend/private_demo/` with the backend stopped.

No photo frame is deliberately saved by the backend; a **biometric embedding** is saved locally for demo recognition. Embeddings remain sensitive personal data.

## Working flow

- Browser `/api/...` calls are forwarded by the Vite dev proxy to Python at `127.0.0.1:8000`.
- ML backend endpoint `POST /api/ml/predict` uses a real sklearn model with four numeric inputs.
- Face backend `POST /api/face/enroll` and `POST /api/face/identify` call pretrained Facenet512 **only if DeepFace is installed**.
- Face attendance never auto-approves. Only staff confirmation triggers existing demo attendance marking.

## Unit tests (inside `ai-backend/`)

```powershell
.\.venv\Scripts\python.exe -m pip install pytest httpx
.\.venv\Scripts\python.exe -m pytest -q tests
```

Previous JavaScript tests remain under `nexus-ai/tests`.

## Poster feature checklist

Both posters list: 1 Face Recognition & Attendance; 2 Student Engagement Detection; 3 Smart Timetable; 4 Attendance Fraud Detection; 5 Student Performance Analytics; 6 Assistant/Chatbot; 7 Offline Attendance; 8 QR + Face Verification; 9 Parent Portal; 10 Multi-Class/Multi-Campus; 11 AI Exam & Quiz Generator.

Poster 1's #12 is **Explainable AI & Audit Trail**; poster 2's #12 is **Multi-Camera Integration**. Both are in our roadmap (13 distinct items across the posters). The new ML Pass/Fail *risk* prototype is part of Student Performance Analytics. **Poster is a design goal, not proof all modules are finished.**
