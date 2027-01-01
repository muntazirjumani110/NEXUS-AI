# NEXUS AI | Signup + Face workflow update

**Changes**
- Student Sign Up now requires Gender and Date of Birth. The gender field offers Male / Female / Other / Prefer not to say. Dates are checked for proper YYYY-MM-DD, not earlier than 1900, and not in the future.
- Values are saved with the local demo student object and visible in Admin registration review and the signed-in profile summary. Existing students are preserved, with blank values displayed as "Not provided". DOB is not printed on the public-facing digital ID card.
- Face Recognition Prototype now supports camera frames **or** a single uploaded JPEG/PNG at a time. It maps user-visible roll numbers to internal IDs, including candidates enrolled earlier by roll number.
- Added Check AI Server status button and actionable HTTP 422 feedback. Strict one-face and anti-spoof checks remain on; a still JPG may fail liveness and is not a substitute for a live consenting adult.

**Steps (Windows VS Code)**
1. Backup your existing project folder and your browser data. Extract the updated ZIP, then open its `nexus-ai` directory in VS Code.
2. Terminal 1 in `nexus-ai`: `npm.cmd install` (once) then `npm.cmd run dev`. Open `http://localhost:5173` in Chrome.
3. Terminal 2 in `nexus-ai/ai-backend`: activate your Python environment, install requirements if needed, then run `python -m uvicorn api:app --host 127.0.0.1 --port 8000`.
4. In Student Sign Up, pick Gender and enter DOB, save, then Admin approves. Do not enter real children's personal data in the browser-only demo.
5. In Admin/Teacher Attendance: start webcam (local or HTTPS), select consented demo student, consent checkbox, click Enroll. Then use a different frame to Identify; teacher confirms any candidate manually.
6. If HTTP 422 persists, use the exact error text: photo-spoof checks frequently reject an uploaded still photo, even if the face appears clear. Never turn off spoof checking as a workaround.

**Important**: This is still a local demo. Signup records persist in browser localStorage, not on the Python server. Face templates are stored separately in local SQLite, and existing portal data won't sync automatically between browsers/devices. Real students' DOB, contact information and biometrics require consent, access controls, HTTPS, secure storage, and a privacy review.
