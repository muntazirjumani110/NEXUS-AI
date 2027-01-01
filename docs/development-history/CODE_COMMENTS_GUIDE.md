# NEXUS AI — Code Comments Guide (Roman Urdu)

Har important function aur screen se **pehle** `//` comment diya gaya hai. CSS mein `/* ... */` aur HTML mein `<!-- ... -->` comments hain. Is guide se aap VS Code mein har file samajh sakte hain.

| File | Kya karta hai |
|---|---|
| `index.html` | Page title aur React ko load karne wala HTML container. |
| `src/main.jsx` | React app start karta hai aur CSS import karta hai. |
| `src/App.jsx` | Puri website ke sections: dashboard, students, QR attendance, MCQ exam, results, analytics, assistant, camera preview. |
| `src/data.js` | Sample students, teachers, exams, attendance data aur localStorage helpers. |
| `src/styles.css` | Orange/navy visual theme aur mobile-friendly layouts. |
| `vite.config.js` | Development server aur React build configuration. |
| `package.json` | npm dependencies aur start/build commands. |
| `README.md` | Setup, features, limitations aur submission demo flow. |

## package.json mein comments kyun nahin hain?

`package.json` strict JSON hai aur JSON comments allow nahi karta. Is file ke andar `//` likhenge to `npm install` fail ho sakta hai. Isliye uski explanation **yahan** hai:

- `name`: npm project ka naam.
- `private`: package ko galti se npm registry par publish hone se rokta hai.
- `version`: starter code ka version.
- `type: module`: ES module JavaScript syntax enable karta hai.
- `scripts.dev`: Vite local development server chalata hai.
- `scripts.build`: website ka production-style static build banata hai.
- `scripts.preview`: build ko locally preview karta hai.
- `dependencies`: React, UI icons aur QR generation packages.
- `devDependencies`: React plugin aur Vite build tool.

## Code samajhne ka best order

1. `index.html` -> `src/main.jsx` -> `src/App.jsx`.
2. `src/data.js` mein sample records aur helper functions dekho.
3. `src/App.jsx` mein `Overview`, `Attendance`, `Exams`, `Results` aur `CameraPreview` sections ke comments padho.
4. `src/styles.css` ke section comments se design aur responsive layouts samjho.

**Important:** Ye browser-only demonstration hai. No real secure login, face identification, CCTV integration, live AI API, ya real notification delivery. Sample data hi use karo.


## Step 5 code comments
`src/App.jsx`: `Exams()` and `ATTEMPT_PREFIX` section contains Roman Urdu comments for timer, auto-save, marking, publishing, and navigation. `src/styles.css` has Step 5 UI comments.

## STEP 6: Real AI Quiz Maker
- `src/App.jsx` ke `generateAIQuiz()` mein teacher topic/level input ka API request banta hai aur AI questions existing editable exam draft mein load hote hain.
- `ai-worker/wrangler.jsonc` mein Workers AI binding `AI` configured hai.
- `ai-worker/src/index.js` mein real model ko prompt, output validation aur safe errors handle hote hain.
- `STEP-6-REAL-AI-QUIZ-MAKER.md` mein VS Code + Cloudflare free deploy instructions hain.
