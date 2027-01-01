# NEXUS AI | Intelligent Education & Smart Classroom Management System

**Final project by Muntazir Jumani and Mehdi Channa**

NEXUS AI combines school administration, secure role-based access, digital student identity, attendance, examinations, learning analytics and AI-assisted education in one web application.

**Online staging:** https://step253-registration-preview.nexus-ai-smart-classroom.pages.dev/?mode=cloud

## Project overview

The application has two runtime modes. The existing React frontend supports both the original local demonstration and the deployed cloud portal. The local Python inference pipeline and online browser inference are distinct implementations, not interchangeable model weights.

| Component | Local demonstration | Online staging |
| --- | --- | --- |
| Frontend | React, Vite, JavaScript, HTML, CSS | React, Vite, JavaScript, responsive UI |
| Backend | Python, FastAPI, Uvicorn; local browser data and SQLite where used | Supabase Auth, PostgreSQL, RPC, RLS; Cloudflare Workers |
| QR | jsQR, qrcode, camera / Canvas APIs | Browser-based QR and cloud-authorized attendance |
| Classic face | YuNet, FaceNet512, DeepFace/TensorFlow, OpenCV | Tiny Face Detector, 68-point landmarks, ResNet-128, Face-API.js, TensorFlow.js |
| Walk-through | SCRFD-10GF, ArcFace R100, ByteTrack, ONNX Runtime; experimental MiniFASNet | Shared browser face model, multi-face detection and staff review |
| AI assistant | Qwen3 4B via Ollama; TF-IDF retrieval / RAG | Cloudflare Workers AI, documented Llama 3.3 integration |
| Other AI | Random Forest what-if simulator | AI quiz, Studio, image-generation integration (FLUX.1 Schnell), Knowledge Assistant, unified AI Agent |
| Notifications | Local demo notification workflow | In-app alerts and Google Apps Script/Gmail parent email |
| Hosting | Laptop / loopback | Cloudflare Pages, Workers, Supabase Cloud |

## Functional modules

- Overview and role-based accounts (Admin, Teacher, Student and Parent)
- Student registration, approvals, directory, digital ID card and Student 360 profile
- QR attendance with duplicate prevention, feedback and Undo
- Classic and Walk-through Face Attendance
- Local Mobile Camera Connect
- AI Quiz Maker, timed MCQ exams and results
- Analytics and separate Random Forest prediction simulator
- AI Studio, Knowledge Assistant and unified Smart School/Data Scientist Agent
- Notifications, parent portal, security and audit review, settings

The Smart School Agent uses role-scoped, read-only school reporting. The Data Scientist Agent supports CSV exploration, cleaning, visualization, regression, classification and forecasting. The Random Forest simulator uses synthetic training data; individual demo predictions must not be described as measured model accuracy.

## Source layout

- `src/` — React components, local and cloud client code.
- `ai-backend/` — Python inference, model interfaces and local tests.
- `Step184/` — preserved local face attendance launcher and Classic/Walk-through code.
- `studio/` — local AI assistant and knowledge/RAG service.
- `nexus-quiz-staging-worker/`, `nexus-studio-staging-worker/` — cloud inference endpoints where present in the source snapshot.
- `ai-worker/` and `parent-email/` retain the earlier cloud AI Worker and Python email service source. `migration-review/` and `Step25_3_Package/` hold laptop-sourced SQL patches. `docs/staging-migration-references/` contains additional previous unconfigured reference patches. `docs/development-history/` contains the step-by-step historical documentation.

## Local setup (Windows)

Prerequisites: Node.js/npm, Python 3.11, and the model files/dependencies applicable to the selected runtime. Install dependencies from the project's package and requirements files; review the Python requirements before installing because the local face and Studio pipelines have different dependencies.

```powershell
npm.cmd ci
python -m venv ai-backend/.venv
& .\ai-backend\.venv\Scripts\Activate.ps1
```

Copy the included `.env.example` to `.env.local` only for an authorized online setup. The local demo does not require cloud credentials.

Install the requirements applicable to the local backend and obtain the compatible, properly licensed model weights listed in its source. Depending on the existing setup, additional packages may be needed for face inference and tracking.

For the tested Step 18.4 competition launcher, use the project's configured AI environment:

```powershell
$env:NEXUS_CLOUD_AUTO_DEMO='0'
& .\ai-backend\.venv\Scripts\python.exe .\Step184\start.py
```

Use the one-time private localhost login link printed by the launcher in the same trusted browser profile; do not share the link, vault passphrase or browser session. The local frontend is served on port 5173, Python API on port 8000. Stop with Ctrl+C when finished. Local Studio has separate prerequisites and launcher; use the Studio source and requirements.

## Online architecture / deployment

Browser (React/Vite) → Supabase Auth / PostgreSQL / role-scoped RPC; browser inference for face models. Cloudflare Workers provide authorized AI APIs via Workers AI. Cloudflare Pages serves the frontend; Apps Script processes parent-email alerts using scheduled triggers.

For an independently configured environment:

1. Set up a dedicated Supabase project and apply reviewed schema/migrations in order; configure RLS, roles and correct Auth redirect URLs.
2. Configure the frontend environment using your own permitted Supabase public configuration and deployed Worker URLs. Keep service-role credentials and all private keys solely in server-side secret storage.
3. Install dependencies and build with `npm.cmd run build`; deploy the resulting static build to your own Cloudflare Pages project.
4. Configure Worker bindings and secrets in your own Cloudflare account, then deploy Workers. Do not redeploy the existing staging or production environment from this source archive.
5. Test role permissions, registration, QR, exams, notifications and supported AI features in isolated staging.

The synthetic 120-tree Random Forest JSON asset is included. Face model and WASM binary weights and legacy ONNX/H5 weights are not included in this submission; obtain them lawfully and verify matching manifests and versions. The browser assets include the existing face-api.js runtime, manifests and license notices. Original audio WAVs are omitted; the existing Web Audio fallback remains available. Model weights and binary assets require separate license and compatibility checks. Obtain them through their authorized sources; this source handoff is not permission to redistribute third-party weights.

## Testing and limitations

- Local launcher start and online staging deployments were demonstrated during development.
- Some browser/role-specific and multi-face camera tests remain dependent on real device validation; no general recognition accuracy is claimed.
- The original local model stack is not represented as an already deployed Python inference server.
- Real student biometric attendance is subject to appropriate permission, privacy safeguards and authorized human review. Automatic recognition demonstrations are limited to isolated consenting-adult or fictional test records.
- Staging is an academic project preview, not a security-certified production school system.

## Privacy and source distribution

Only reviewed source, dependency declarations, configuration examples and appropriate schema are intended for this submission. Excluded: private environment credentials, database contents, student/parent records, face samples/embeddings, private model vaults, logs, dependency caches, private backup directories and model files without verified redistribution rights.

The source review and installation steps are required before reproducing the application in a new environment. Do not publish secrets or real school data.

## Submission snapshot and configuration notes

This is a source-review snapshot of the project received from the developers' laptop on 2 January 2027, with both local and cloud code. It is not a copy of the live database or the deployed minified build. Source configuration was sanitized: the default production Supabase connection, private local camera hostname, one-person demo sync mapping and personal Windows path were removed or replaced with environment-specific settings/examples. The published online preview itself was not modified. The legacy local seed accounts are fictional demo accounts only and are not cloud credentials.

For a private laptop camera setup, set `LOCAL_MOBILE_CAMERA_HOST` to your own authorized camera hostname if required. Optional cloud demo synchronization is disabled by default; avoid enabling it on real records. The online source contains staging-specific origins and guards that must be adapted deliberately for a new isolated deployment. This is not a turnkey release: model files, private settings, complete database schema and environment-specific setup require separate authorized provisioning.

Third-party source and model licensing follows each corresponding upstream license. No blanket open-source license is asserted for this team project.
