# STEP 6 — REAL AI Quiz Maker (Topic-based)

Ye **real Cloudflare Workers AI** model use karta hai; fixed/hardcoded MCQ list nahi. Teacher topic, student level, difficulty, language, number of questions aur optional syllabus context likhega. Model suggestions bhejega jo existing exam editor mein aayenge. Teacher answers **review/edit karke** publish karega.

## 0 PKR target: kya free hai?
- Cloudflare Workers AI Free: **10,000 Neurons daily** shared account allowance (as of Dec 2026). Limit cross hui to requests fail hongi, auto-billing nahi hoti on Free.
- Separate AI server ya Render nahi chahiye. Worker cloud par rahega; laptop band hone se hosted Worker nahi rukega.
- Cloudflare account/login + internet required. Worker AI output inaccurate ho sakta hai.
- Current React app ka exam/attendance data **localStorage demo** hai, cloud-shared student records nahi.

## Setup — VS Code PowerShell (run from `nexus-ai` folder)

1. Purana folder backup kar lo. Updated ZIP extract karke VS Code mein kholo.
2. Website ke liye terminal #1:

```powershell
npm.cmd install
npm.cmd run dev
```

3. Cloudflare AI backend deploy ke liye terminal #2 (same root `nexus-ai`):

```powershell
cd ai-worker
npx.cmd wrangler login
npx.cmd wrangler secret put QUIZ_DEMO_KEY
npx.cmd wrangler deploy
```

`secret put` jab prompt kare toh apni **khud ki long random secret key** type/paste karo; output mein usko share mat karo. Ye secret GitHub ya chat mein mat bhejo. `wrangler deploy` output mein `https://nexus-ai-quiz-maker.<your-subdomain>.workers.dev` jaisa URL aayega. Is URL ko copy karo.

4. React website mein **MCQ Exams → AI Quiz Maker** open karo; deployed Worker URL aur same secret key enter karo. Topic (`Python Loops`), level (`Intermediate`), difficulty (`Medium`), count (`5`) select karo. **Generate AI Questions** click karo.
5. Questions niche **Review & Publish MCQ Exam** editor mein milenge. Sahi answers double-check karo. Teacher publish kare, Student demo role se attempt kar sakta hai.

## Common problems
- `Wrong demo access key`: Wrangler secret aur form mein same value honi chahiye.
- `AI generation failed`: Cloudflare Workers AI model enabled ho; daily free quota check karo. Count 2–5 kar do.
- `Failed to fetch`: Worker URL exact paste karo, `https://` include ho; Cloudflare login/deploy complete ho.
- Model may return fewer than requested valid questions; display shows actual accepted count. Regenerate as needed.

## Security warning
Worker accepts a *demo shared secret*, not individual verified teacher login. UI role switch bhi demo only. Real school usage ke liye authentication, per-user access controls, stronger rate limiting, protected answer keys, server-side grading, secure student data aur consent chahiye. Secret publicly share mat karo.

## Technology
React + Vite (frontend), Cloudflare Worker (API), Workers AI Llama 3 8B instruct model (generation). The AI endpoint isn't a mock and won't generate anything until the Worker is deployed and real AI responds.

## Official documentation
- https://developers.cloudflare.com/workers-ai/get-started/workers-wrangler/
- https://developers.cloudflare.com/workers-ai/platform/pricing/
