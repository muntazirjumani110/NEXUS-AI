# NEXUS AI – Step 7: Class Selection and Quiz Management

## Kya naya hai?

- AI Quiz Maker me **Student class / section** dropdown. Registered students/classes plus Class 1–12 and sections A/B. Teacher apni class mein locked hai.
- AI generated quiz usi class ko automatically assign hota hai.
- Worker request me `className` field hai, aur updated Worker prompt class ka naam AI ko deta hai.
- MCQ quiz cards: **Edit**, **Move to Draft/Publish**, **Delete**.
- Editor: **New Quiz**, **Save as Draft**, **Save & Publish Changes**.
- Existing exams with submitted results cannot be edited, taake results ke correct answers change na ho jayen.
- Exams with submitted results ko Delete karne par archive hota hai; reports safe rehte hain.
- Saara data abhi bhi browser localStorage mein hai; real database aur secure roles pending hain.

## Setup

1. Current project ka backup banao.
2. ZIP extract karke VS Code mein `nexus-ai` folder kholo.
3. Terminal: `npm.cmd install` then `npm.cmd run dev`.
4. Teacher/Admin account select karo, MCQ Exams page kholo.
5. AI Quiz Maker me Student class / section select karo.
6. AI generate karo; neeche Edit/Review form me class dekho.
7. Save as Draft. Exam card me Edit > modify > Publish.
8. Delete sirf test quiz par check karo.

## Cloudflare Worker update (class-informed AI)

Updated file: `ai-worker/src/index.js`. Is file me model name current supported option pe set hai aur `className` prompt me jata hai.
Existing Cloudflare Worker pe is file ka code paste/deploy karoge tab AI ko exact class ka context milega. Sirf frontend update se quiz class assignment ho jayega, lekin pehle deployed Worker AI prompt mein class use nahi karega.
`AI` binding aur existing `QUIZ_DEMO_KEY` secret unchanged rakho. Key share mat karo.

## Important

Ye local demo hai. Alag devices me student data sync nahi hota. Teacher role simulated hai; real authentication nahi. Exam results ko backend se protect karna production ke liye zaroori hai.
