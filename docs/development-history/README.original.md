# NEXUS AI · Walk-through + AI Studio
Start with [WALKTHROUGH.md](WALKTHROUGH.md). See [TESTS.txt](TESTS.txt) for the tested scope. Earlier release notes follow.

> **Step 17** — See START-HERE.txt for upgrade and testing. Fast frame checks run during the two-scan interval. Optional movement can take longer. Earlier step notes are historical.

> **Step 16 update (16 Dec 2026):** Mobile QR pairing, experimental Android/iPhone WebRTC video for adult demo, unified Face/QR duplicate rule and Undo/Reset. Read [STEP-16-MOBILE-QR-UNDO.md](STEP-16-MOBILE-QR-UNDO.md). Device testing and a trusted HTTPS mobile URL are still required.

> **Step 15 update (16 Dec 2026):** Fast Face Preview, explicit adult-only Full Auto Attendance Demo, QR/Face/Success sounds, same-day dedupe, and staff correction. Read [STEP-15-AUTO-SOUNDS-FAST.md](STEP-15-AUTO-SOUNDS-FAST.md) before running. This remains a non-production local demo; liveness and real-school biometric security are NOT validated.

# NEXUS AI — Smart Classroom Management System

**Presenters:** Muntazir Jumani and Mehdi Channa  
**Theme:** Orange / dark navy / white  
**Budget:** 0 PKR target using free tools; free-service limits apply.

## Comments included

Important code sections ke upar **simple Roman Urdu comments** likhe gaye hain. Start with `CODE_COMMENTS_GUIDE.md`. `package.json` ke comments guide mein hain, kyunki JSON mein inline comments valid nahi hote.

## Run in VS Code

1. Install Node.js LTS from https://nodejs.org/ and VS Code.
2. Open this extracted folder in VS Code.
3. Open Terminal > New Terminal.
4. Run `npm install` once.
5. Run `npm run dev`.
6. Open the `http://localhost:5173/` address displayed in Terminal.

## Step 3 Upgrade

Live camera QR scanner, QR file upload, manual attendance Present/Late/Absent, duplicate checks and date-wise CSV reporting have been added. See `STEP-3-QR-ATTENDANCE.md`.

## What's included

- Responsive dashboard with **four separate local demo logins** (Admin / Teacher / Student / Parent)
- Student list, add student and class assignments (demo data)
- QR card creation and attendance marking using code entry
- A camera permission preview (camera capability demonstration, not identity recognition)
- Teacher-created MCQ exam, student exam with countdown and automatic marking
- Results, grades, percentage, pass/fail and print-friendly report
- Attendance/academic analytics, notifications and fraud-rule duplicate checks
- Rule-based assistant for demonstrations and notes-to-MCQ draft helper
- Modern orange/navy design, responsive mobile screens

## Important security and honesty notes

**This is a working LOCAL DEMO, not a production multi-user system.** Its data is in browser `localStorage`; local password checking and role permissions are NOT secure server authentication. Do not use real student names, face images or records. Separate browsers/devices do not sync. QR card uses a student identifier and is not a secure proof of identity. Camera preview does not identify a person. The assistant and MCQ draft helper use local rules, not generative AI. Cloudflare static hosting can host this demo but does **not** automatically provide a secure, synced backend. Claims of real face recognition, CCTV, secure login, parent delivery, email/WhatsApp or live AI require further implementation, consent and testing.

## Production roadmap

- Cloudflare Workers API + Cloudflare D1 database and migrations
- Real password authentication, role-based authorization on the server and audit trail
- Server-validated exam deadlines, one-attempt rules and scoring
- Signed rotating QR tokens to reduce proxy attendance risk
- Opt-in face recognition with liveness checks, privacy review and explicit student consent
- HTTPS camera permissions; compatible IP/CCTV camera gateway (browser cannot natively access arbitrary CCTV)
- Real notification integrations with service terms / any applicable costs

## Build and free deployment

`npm run build` creates `dist/`.

For Cloudflare Pages, connect the GitHub repository, set **Build command** to `npm run build` and **Build output directory** to `dist`. Free-tier resource limits and terms can change; verify them on the provider site. No payment required for development locally.

## Presentation demo flow

1. Login with sample **Admin** account; show registrations/approvals, students and analytics.
2. Logout and login as **Teacher**, mark QR attendance and create a test exam.
3. Logout and login as **Student**, attempt an exam and show instant result.
4. Logout and login as **Parent**, show linked children's records.
5. Demonstrate the local adult-only Step 15 Face Attendance mode with consent; explain clearly that real-school biometrics, liveness, and server security are unfinished.

Demo data can be reset in Settings. Changes remain in this browser only.


## STEP 2: Student Management Upgrade
- Admin demo account: Register, edit and delete students (roll no, class, email, parent details, optional photo).
- Search students by name/roll/class/email.
- Generate and download static demo QR PNG; Attendance & QR screen recognizes the same NEXUS-DEMO code.
- Photos are resized and saved as small JPEG data URLs in browser localStorage. Do not use real student biometrics or contact information in this demo.
- Refresh retains local demo data. Importing the new ZIP does not itself erase your old browser data, provided you keep the same origin (e.g. http://localhost:5173) and browser profile.
- Real cloud database, secure login, WhatsApp sending and anti-spoofing are **not** implemented.
- After extracting: run `npm.cmd install` then `npm.cmd run dev` in VS Code PowerShell.


## Step 5 MCQ Update
See `STEP-5-MCQ-EXAMS.md` for exam creation, student demo testing, timer/answer resume, and limitations.

## STEP 6 — Topic-based AI Quiz Maker (NEW)
Teacher MCQ Exams page par topic, student level, difficulty aur count enter karke **real Workers AI** se question suggestions generate kar sakta hai. Setup guide `STEP-6-REAL-AI-QUIZ-MAKER.md` mein hai. Cloudflare AI Worker deploy aur demo key set kiye baghair AI generation nahi chalegi. Teacher answers verify karke publish karega.

## Step 7 Quiz management update

AI Quiz Maker mein Student Class dropdown, existing quizzes par Edit/Draft/Publish/Delete, aur editor mein Save as Draft add hua hai. Full instructions `STEP-7-CLASS-AND-QUIZ-MANAGEMENT.md` mein hain.

## STEP 8 — Four-role logins, self-registration and printable ID (NEW)

Step 8 demo mein login form ab username + password leta hai. Student khud signup karta hai aur Pending Approval screen dekhta hai; Admin approval ke baad student exams, results aur printable ID dekh sakta hai. Teacher ki temporary credentials Admin generate karta hai. Parent Admin-verified invitation code **manually WhatsApp** se leta hai, apna naya password banata hai, phir mobile + password se login karta hai. Front/back printable ID card par profile photo, class, roll, QR, parent name (optional) aur student ID show hota hai, **parent phone number print nahi hota**.

Start-to-finish demo walkthrough aur exact login details: **`STEP-8-FOUR-ROLE-LOGIN.md`**. Built-in checks: **`node tests/check-project.mjs`**.

Important: This version keeps all data in the current browser localStorage. It is for a **single-browser classroom presentation**, not a hosted, secure multi-device school system. Even though passwords are salted and hashed for the demo, a person with browser developer tools can change local records. Real student data and parent numbers MUST NOT be stored in this demo. Real online use needs Supabase/Cloudflare server authentication, permission checks, protected storage, auditing and HTTPS.


## Latest Step 8 account management update

See `STEP-8-ADMIN-TEACHER-RECOVERY-PARENT-FIX.md` for Admin Teacher access, Student/Parent password reset requests, flexible demo passwords, and Parent records edit/delete/merge. These remain browser-only demo features and **not** production-safe authentication.

## Free one-click WhatsApp draft (manual send)

In **Admin -> Accounts & Approvals**, Admin can generate either a **Parent Activation** code or a verified **Student/Parent Forgot Password** reset code. The **Open WhatsApp with message (FREE)** button opens WhatsApp Web/app with a prefilled message for the recorded Pakistan phone number. Verify the recipient and **press Send yourself**. If WhatsApp is unavailable, use **Copy message** as a fallback and share only to a verified recipient. Invalid phone numbers disable the WhatsApp draft link until corrected. No paid API is used, and **opening WhatsApp does not confirm delivery**. This works for a same-browser demonstration; do not use real children, parents or secrets in this local demo. Test with mock data.

## STEP 10 - Real ML demo + optional Deep Learning (new)

See **`STEP-10-ML-DL.md`**. Admin/Teacher get a new **ML Prediction** page backed by a real Python scikit-learn RandomForest model trained on SYNTHETIC data. Its displayed number is only illustrative, not a verified prediction of real students. A FaceNet512 prototype workflow with camera, consent, face-template enrollment and staff review also appears under Staff Attendance & QR, but DeepFace and pretrained weights must be installed separately and tested locally. Face matching does not auto-mark attendance; Student/Parent QR remains disabled. Python API runs on `127.0.0.1:8000` with Vite proxy. These are local demonstration modules, NOT a secure production biometric attendance service. Never enroll real children.

## Step 11 — Signup Gender/DOB and face diagnostics
Student Sign Up now asks Gender and Date of Birth; the local demo saves them for Admin review and profile display (but never prints DOB on the ID card). Face module accepts a camera frame or JPEG/PNG and reports explicit API failures. See `STEP-11-SIGNUP-FACE-FIX.md`. All these remain local/demo functionality, not production services.

## Step 13 - Staff QR / Live Face and Admin Registration
See `STEP-13-LIVE-FACE-ADMIN.md` for the separate QR/Face pages, one-photo-at-a-time queue (2-5), large webcam, periodic candidate review, immediate Admin-created student logins and separate Teachers Management page. Read limitations before testing.

## Step 14 — Fast face & background-focusing patch

See [`STEP-14-FAST-FACE-FIX.md`](STEP-14-FAST-FACE-FIX.md) for installation and tests. Main face is cropped before FaceNet512; optional OpenCV YuNet acceleration (one-time model download) and safe Haar fallback. Existing face SQLite saved records are preserved when applying the patch to the existing folder. Step 14 used mandatory staff verification. Step 15 adds a separate adult-only auto demonstration, but this is not safe or validated for official attendance; no real-world accuracy or liveness guarantees.
