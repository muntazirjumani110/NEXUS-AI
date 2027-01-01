# STEP 3 - QR Scanner and Attendance

Presenters: Muntazir Jumani and Mehdi Channa

## What's new

- Camera QR scanner (desktop webcam or Android/iPhone browser where permissions allow)
- Scan saved QR screenshots/PNG files
- Paste QR text as camera-free fallback
- Manual Present, Late and Absent marking
- One attendance record per student per day; duplicates are flagged under Security
- Date-wise class report and Excel-compatible CSV export
- Easy Roman Urdu comments above major functions and code sections

## Installation

1. Backup old `nexus-ai` folder before extracting this archive.
2. Replace/open the new folder in VS Code, retaining the same localhost address for prior localStorage demo data.
3. In VS Code PowerShell: `npm.cmd install` then `npm.cmd run dev`.
4. Open `http://localhost:5173/` and click `Attendance & QR`.
5. Select an admin or teacher demo account, then press **Start Camera Scanner**, allow permission and show the QR from Student Management on another device or printed paper.
6. Or download a student QR PNG and choose it in **scan a saved QR image**.
7. After attendance is marked, scan the same student QR again: a duplicate warning should appear in Security.
8. Choose today's date to see records and use **Export CSV**.

## Limitations

This is a local-only proof of concept. QR codes are static, can be photographed/copied and do not prove a student's identity. Role selector is not secure authentication. Data only persists in the current browser's localStorage; neither multiple devices nor parents synchronize, and no real WhatsApp/email is sent. No genuine anti-spoofing/fraud AI is implemented. Production needs server-issued, expiring QR challenges, server-side attendance checks, authentication and audit records. Scanner requires permission and HTTPS or localhost; some mobile embedded browsers have limited support. Use demo/fictional student records only.
