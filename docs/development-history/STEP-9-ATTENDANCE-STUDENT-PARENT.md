# NEXUS AI - Step 9: Student/Parent read-only attendance report

## Changes
- Admin and Teacher: existing QR scanner and manual attendance marking remain unchanged.
- Student: 'My Attendance' with own recorded attendance dates, present, late, absent, attendance percentage.
- Parent: 'Children Attendance' with a linked-child selector and separate records for each child.
- Student/Parent: NO live QR scanner or buttons to mark attendance. Digital Student ID remains unchanged.
- Month filter + date-wise history. Present and Late both count as attending; Late is separately visible.
- Attendance percentage = (Present + Late) / (Present + Late + Absent) * 100, rounded. Unmarked days are NOT automatically absent.
- Shows '—' for percentage when no days have been recorded, never 100%/0% without evidence.
- Uses existing filtered student/attendance data. Browser localStorage demo only; NOT server-side permissions.
- Existing Forgot Password, Admin alerts, teacher controls, WhatsApp one-click draft, student ID, AI quiz, and exam/results files kept.

## Use on Windows / VS Code
1. Back up your existing `nexus-ai` project folder. Keep browser data intact; do not clear website data.
2. Extract this ZIP to a NEW location.
3. Open extracted `nexus-ai` folder in VS Code.
4. Run `npm.cmd install` then `npm.cmd run dev` in the VS Code terminal. If packages are already installed, they will be reused.
5. Open the localhost URL shown in the terminal (commonly http://localhost:5173/).
6. Login as Teacher or Admin, use Attendance & QR to mark fictional test data.
7. Login as Student -> My Attendance. No scanner; counts and date-wise records shown.
8. Login as linked Parent -> Children Attendance. Choose child, see counts/month/history.

## Privacy & limitations
This is a local-browser demonstration, not a secure real student system. A parent/student using another browser/device will NOT automatically see this browser's attendance because localStorage does not sync. Do not use real children, phone numbers, photos, or real passwords until a secure backend is implemented. Static QR is easy to copy; it is not reliable biometric proof.

## Tests
`node tests/check-personal-attendance.mjs`
Other previous tests also pass. Full browser/Vite build was NOT run in this environment because package dependencies were not installed and npm cache lacks them.
