# Step 5: MCQ Examination Upgrade (Local Demo)

## Kya naya hai?
- Admin / teacher naye MCQ paper publish/unpublish kar sakte hain.
- Question editor add/remove + correct answer select.
- Student sirf apni class ke published exams attempt kar sakta hai (demo role switch only).
- Ek question per page, Previous/Next buttons, progress and answered count.
- Answers browser ke localStorage mein auto-save hote hain.
- Timer end timestamp par based hai: refresh par reset nahi hota; same browser mein resume hota hai.
- Timer complete hone par automatic submission; instant marks, percentage, PASS/FAIL.
- Same student/exam ke liye repeat submissions browser demo mein blocked.
- Results tab se print / save as PDF.

## Kaise test karein?
1. VS Code: npm.cmd install, phir npm.cmd run dev.
2. Top-right se Teacher Mehdi Channa select karo. MCQ Exams tab mein naya exam publish karo (Class 10-A).
3. Top-right se Student Ayesha Khan select karo; MCQ Exams -> Start MCQ Exam.
4. MCQ answer select karo, Next/Previous karo, refresh karke verify karo ke remaining time aur answers preserved hain.
5. Submit; Results mein percentage aur PASS/FAIL dekho.
6. Same exam dobara attempt karke duplicate blocking test karo.

## Important limitations
- Ye local browser demo hai. Role switch actual secure login nahi.
- Marking aur answer key browser side par hain. Production online exams ke liye backend grading, server-based deadline, authentication aur Cloudflare D1 chahiye.
- Browser storage delete karne se demo records delete ho sakte hain.
- Existing QR Scanner aur Students pages preserved hain.
- Step 4 face recognition ka koi source is package mein nahi tha; ye upgrade Step 3 ki available files par based hai.
- Fictional students aur exam data use karo.
