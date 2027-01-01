# NEXUS AI — STEP 8 | Four Roles, Sign Up, Parent Activation, Digital ID

## Is version mein kya working hai?

- **One login page, four separate demo accounts**: Admin, Teacher, Student, Parent.
- **Student Self-Registration**: name, class & section, automatically assigned roll number AFTER Admin approval, profile photo, guardian name, guardian WhatsApp number, unique username and password. Status Pending Approval.
- **Admin Approvals**: school record verify karne ki reminder, approve/reject new students, create linked guardian account. Parent ko school ke real records se **independently verify** karna zaroori hai.
- **Teacher Accounts**: Admin new teacher account assigned class ke saath banata hai. Temporary password teacher ko privately provide karein; first login par password change hota hai.
- **Parent Activation**: Admin verified parent account ke liye random 12-character setup code generate karta hai, NO expiry time, maximum 5 wrong attempts; setup one-time only. Click **Open WhatsApp**, phir WhatsApp mein **Send manually**. Parent website par mobile + code daal kar naya password banata hai; future login mobile+password.
- **Role dashboards**: student only own records; parent only linked children; teacher only assigned class; admin all demo school data.
- **Digital Student ID**: student photo, name, class, roll number, ID, scannable static demo QR; reverse has parent name (not contact). Print / Save as PDF at **85.6 × 54 mm**, two sides.
- Earlier Step 7 exams, results history, QR scanner, attendance and Workers AI Quiz Maker source retained.

## IMPORTANT — Demo vs real service

**LOCAL BROWSER DEMO ONLY.** All files and data stay in this single browser profile using `localStorage`. Different phones/computers WILL NOT sync. Do not use actual school/child/parent data. Demo browser role permissions are not real access security. Student photo can identify a person; seek guardian consent before collecting real photos. WhatsApp messages are opened but **not sent automatically**. QR has a static, copyable ID and can be shared; staff must compare face/photo or refer suspicious scans for manual review. No real face recognition, CCTV recognition, liveness, live multi-device auth or production fraud detection is provided.

Zero-cost objective: This demo has no paid WhatsApp API. Manual WhatsApp still requires connection. Cloud hosting/database plans and free quotas vary. **Real multi-device deployment needs proper backend/server auth and RLS first.**

## Run with VS Code (Windows PowerShell)

1. Extract ZIP to your own **NEW** folder. Keep Step 7 as backup.
2. Open extracted `nexus-ai` directory in VS Code.
3. Run `npm.cmd install` (first time requires internet).
4. Run `npm.cmd run dev` and open localhost shown in terminal (usually port 5173 or 5174).
5. Chrome/Edge browser mein anonymous demo credentials se test karein.

## Built-in fictional demo logins

All *fictional sample* passwords: `DemoOnly@2026` (not for real accounts).

| Role | Username | Opening screen |
|---|---|---|
| Admin | `admin@nexus.demo` | School dashboard / Accounts & Approvals |
| Teacher | `teacher@nexus.demo` | Assigned class 10-A |
| Student | `student@nexus.demo` | Student exams, results, ID |
| Parent | `parent@nexus.demo` | Linked student overview and results |

Login page par sample account buttons bhi hain.

## Complete Step 8 test flow

1. Open **Student Sign Up**. Enter **FICTIONAL** details, class `10-A`, portrait placeholder, parent name and fictional-format Pakistani phone, new username and password of 8+ characters.
2. Submit; success text shows. Go to Login and enter created username/password; only **Pending Approval** appears.
3. Logout. Login as Admin (`admin@nexus.demo`, demo password) and open **Accounts & Approvals**. Check student registration then press **Approve**. Account status active and parent link created.
4. Logout. Login as newly registered Student. Open **Digital Student ID**; verify photo, class and QR. Click **Print / Save as PDF** and enable background graphics in browser print options. Approved student can attempt assigned exams.
5. Logout; Admin login -> Accounts & Approvals -> **Generate setup code** next to parent. In real use verify recipient before clicking WhatsApp link and click Send yourself. For demo, copy the code into the activation form in this same browser.
6. Logout -> **Parent Activation** -> phone, code, new password. Then login with normalized number (e.g., `923001234567`) and new password. Parent sees only linked child/children.
7. Admin login -> **Create Teacher Login** with fictional email; take one-time temporary password. Logout; login as new Teacher; mandatory password change; only assigned class accessible.
8. In Attendance & QR, teacher can scan student card QR; duplicate attendance is flagged. Student and Parent cannot mark attendance.
9. In MCQ Exams, Teacher can draft/publish a quiz; Student submits; Results page preserves previous results even after exam archive.

## Troubleshooting

- If `npm` not recognized, install Node.js LTS. On Windows PowerShell use `npm.cmd` commands.
- If local browser data gets inconsistent, login Admin > Settings > Reset demo data. This **clears demo changes**, so backup sample info first.
- If new student pending despite signup, only Admin can approve.
- If Parent link not found, Admin must approve a student and generate the parent activation code.
- New setup code has no time expiry, but locks after 5 wrong attempts. Admin may revoke/replace it. Old 15-minute codes still expire; issue a new code once after upgrading.
- If WhatsApp opens on a different device, **the account and activation code are only saved in the original demo browser**; for real cross-device activation connect backend and server.
- If print looks pale, check "Print backgrounds" / "Background graphics" setting; print at actual size / 100%.
- `npm install` and complete Vite build were not verified in the build environment due to unavailable npm registry. JSX syntax and utility tests were verified locally.

## Production checklist (not part of this demo)

Use Supabase Auth or an audited server auth mechanism, proper guardian verification and invitation issuance, RLS by user and class, secure encrypted photo storage, server-side quiz submission/scoring, signed short-lived QR attendance with optional staff/face verification, audit trail, safe reset and account recovery, lawful student/guardian consent, HTTPS and backup/retention policy. Production phone login/OTP requires a verified delivery mechanism; do not trust phone numbers typed by students without verification.


## 13 Dec 2026 — Parent activation fixes (including no-expiry setup)

- Fixed: new parents were mistakenly assigned built-in demo account passwords on logout, changing their status to active and hiding them from Admin invitations.
- Old affected parents are restored to **needs activation** on app load. Their linked students and existing records are preserved. Admin should generate a **new** code for that parent. Do not re-register the student.
- New 12-character setup codes have **no time expiry** (single use, at most five incorrect attempts). Admin can revoke or replace a code. The countdown is removed. Old previously-issued 15-minute OTPs keep their original expiry and should be replaced with a new code.
- Separate tabs in the SAME browser origin now refresh data via the browser storage event. Different phones/computers still cannot activate in this local demo. Use one browser profile and original localhost port for the demonstration.
- Do not delete local site data, use Reset demo data, or move to port 5174 if existing sample registrations are important. Data is attached to the browser origin (host + port).
- Admin: Accounts & Approvals > Parent activation invitations > Generate setup code > Open WhatsApp > manually Send. Parent: Parent Activation > phone + NEW setup code + password > Login.
