# NEXUS AI STEP 12 - Better Face Photo Detection (local demo)

## Kya improve hua?
- Admin/Teacher **Attendance & QR > Deep Learning** mein 2-5 photos choose kar sakta hai, ONE consenting ADULT volunteer ki. Repeat photos mat use karo; choose angles/lighting variation. School student ki real biometric images use mat karo.
- New `POST /api/face/enroll-multi` 2-5 photos ki face validation karta hai; har photo pass hone par hi purana enrollment replace hota hai. Agar photo #2 fail ho, response mein `Photo 2: FACE_NOT_DETECTED...` jaisa reason aayega.
- Legacy 1-photo `/api/face/enroll` remains functional. Existing saved face templates automatic migration ke through preserve hote hain.
- Identify 2-5 enrolled embeddings mein se best sample compare karta hai, phir **candidate for manual staff review** deta hai; match ka matlab identity proof nahi.
- Extra quality checks: unreadable/oversized/very blurry images, face size/count, possible spoof checks; photo false rejection mumkin hai.
- Student dropdown abhi bhi portal roll number ko Python API student_id ke taur par bhejta hai.
- Security: attendance sirf `Teacher Confirm & Mark` par, duplicate blocker stays; photo-spoof resistance NOT validated.

## Setup in Windows VS Code

1. Purane `nexus-ai` project ka backup rakho. Current Chrome `localhost:5173` ki website data clear mat karo. Agar tum alag browser/port use karoge to localStorage records alag honge.
2. ZIP ko NEW folder mein extract karo, phir VS Code mein `nexus-ai` folder kholo.
3. Terminal 1 (root folder): `npm.cmd install` then `npm.cmd run dev`.
4. Terminal 2 (root folder): `cd ai-backend`, `py -3.11 -m venv .venv` (only once per extracted copy), `./.venv/Scripts/python.exe -m pip install -r requirements-ml.txt` and `./.venv/Scripts/python.exe -m pip install -r requirements-dl-optional.txt` (only if needed), then `./.venv/Scripts/python.exe -m uvicorn api:app --host 127.0.0.1 --port 8000`.
5. Chrome `http://localhost:5173` -> Admin/Teacher -> Attendance & QR -> DL Face -> Check AI Server. For 2-5 photos use MULTIPLE photo picker, consent check, student selection, Enroll Demo Face.
6. For identification use a DIFFERENT image from the same consented adult via normal single-photo picker (or live webcam), then `Identify & Review`, then teacher verifies candidate manually.

## Known limitations
- Anti-spoofing on still images may return 422, even for a genuine photo. More training and validation with consented real-world adults is needed; do not relax anti-spoof checks just to force successful enrollment.
- Live webcam uses lightweight OpenCV Haar-cascade detection every ~1.7 seconds and draws approximate green bounding box for one face, amber for multiple; this is NOT identity verification. FaceNet512 identity matching runs only on Identify click, not continuously. No true liveness guarantee, no CCTV/iPhone RTSP gateway, no secure cloud authentication.
- Facial embeddings saved locally in unencrypted SQLite (sensitive). For demonstration only. Raw photos are NOT persisted by Python API. Remove test records through the delete API when finished. Don't use actual students or minors.
- Website data remains in browser localStorage; the Python backend face templates are separate. New ZIP does NOT migrate students across different browser profiles or devices.
- Automated node checks and pure Python embedding-database tests passed in authoring environment. Real-camera/DeepFace inference and full npm build were NOT tested here. Test on your Windows machine.

## Enrolled Students list (NEW)
- Attendance & QR > DL Face mein **Enrolled Face Records** shows student name (when matched in this browser), roll number, count of saved samples, last enrollment date and Enrolled status.
- `GET /api/face/enrollments` returns only metadata (no embeddings/photos) from the local SQLite DB. Press Refresh to resync. Previous single-photo enrollments appear after migration.
- This LOCAL API has NO real authentication; do not deploy it publicly or expose enrolled-person records on a school network. Protect with staff login, audit logs and access controls before real use.

## Additional requested Step 12 features
- Faster preview: `POST /api/face/detect` runs lightweight OpenCV detection (no DeepFace inference), returning normalized boxes; bounding box is green for one detected face, amber for multiple. Browser uses 1.7-second interval. This may miss or falsely detect faces.
- Identify returns `similarity_score_percent` derived from cosine distance. This is a similarity metric, NEVER a calibrated probability or confidence of identity.
- `Unknown Student` and ambiguous match show review status; they do NOT auto-mark attendance. Existing suspicious attempts go to the staff review callback.
- Existing records list shows enrolled IDs and sample counts. **No production deployment** without encryption/authentication.
