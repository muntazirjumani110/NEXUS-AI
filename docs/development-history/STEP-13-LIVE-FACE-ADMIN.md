# NEXUS AI Step 13 - Separate QR/Face, Live Scan, Admin Student & Teacher Pages

## Features in this update
- Admin/Teacher: **QR Attendance** and **Live Face Attendance** are separate sidebar pages. Student/Parent attendance dashboards remain read-only.
- Face preview is larger. **Start Live Attendance Scan** periodically sends a camera frame (~6.5 seconds) to the local Python FaceNet512 API ONLY while a single face is detected, permission checkbox is ticked, and camera is active. It proposes a candidate for **human review**; it does NOT automatically record attendance.
- Enroll photos are added **one by one** through the picker. Choose a photo, reopen the picker for the next photo, and repeat until the list has 2–5 distinct images. Then click Enroll Demo Face once. The batch replaces enrollment only if all images pass server checks.
- Staff can reject a candidate; duplicates are flagged. **No guaranteed face-recognition accuracy or photo/video spoof protection**.
- Admin **Students** form lets Admin select username, password, gender, DOB, class, parent details and photo. It creates an **active** local student login with an auto-generated roll number immediately; no approval step. Student self-signup stays pending until Admin approves.
- Admin has a separate **Teachers Management** sidebar page. The former Admin Accounts & Approvals page now focuses on students/parents and recovery.
- Existing ML Prediction, exams, student/parent reports, WhatsApp drafts and ID cards retained.

## Windows VS Code setup
1. **Backup your existing `nexus-ai` folder and browser records first.** Do not delete browser site data, Python `.venv`, or existing face SQLite enrollment database.
2. Extract the FULL Step 13 ZIP into a new folder and open its `nexus-ai` folder in VS Code. OR use the PATCH ZIP to copy the listed files into your existing `nexus-ai` folder (back up files first). Patch needs Step 12 as its base.
3. Frontend: New PowerShell terminal in the `nexus-ai` root: `npm.cmd install` (only if needed) and `npm.cmd run dev`.
4. Backend: second terminal `cd ai-backend`. If the new extracted project lacks `.venv`, create and install requirements using Python 3.11, or continue using your working Step 12 backend **while preserving its local SQLite face DB**. Start backend using `.\\.venv\\Scripts\\python.exe -m uvicorn api:app --host 127.0.0.1 --port 8000` (the double backslashes shown are for Markdown rendering: type ` .\\.venv ` paths with ordinary Windows backslashes).
5. Open `http://localhost:5173`. Admin/Teacher -> QR Attendance OR Live Face Attendance. Keep both frontend and backend terminals running.
6. Verify Admin-created student login from Logout -> Student Login. The Admin-added student should enter the username/password chosen in the Students form with no approval page. Student self-signups still need Admin approval.

## Security and prototype limitations
- Student account and attendance records are browser-only localStorage, not secure server authentication or cross-device sync.
- Live detection uses lightweight bounding boxes; face matching uses the optional local DeepFace API. This is not validated as accurate biometric identification. Similarity percentage is **not** identity probability or calibrated confidence. Printed and displayed images can sometimes fool models; anti-spoofing may also reject real people.
- Real school/minor biometric data requires legal/privacy assessment, explicit consent, role-based server checks, encryption, restricted retention, and test data validation. Only test with consenting adult volunteers and fictional student records.
- Human confirmation is REQUIRED before recording attendance. One camera at a time; phone over Wi-Fi / CCTV gateway remains future work.
- Automated Node structural tests and TypeScript JSX parsing were checked. A full `npm install`/Vite build did NOT complete in the authoring environment. Real webcam and DeepFace inference were NOT tested here. Test locally before relying on the system.
