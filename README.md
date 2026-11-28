# CampusOS AI

**From a campus issue photo to a verified repair, in one workspace.**

Students often have to find separate portals or email addresses for Wi-Fi outages, broken furniture and other campus issues. CampusOS gives students one place to report an issue, helps the responsible department act on it, and keeps the student informed until they confirm the repair.

![Student portal with photo-first reporting and synthetic campus activity](docs/campusos/screenshots/student-desktop.png)

[Mobile screenshot](docs/campusos/screenshots/student-mobile.png) | [Live Gemma analysis](docs/campusos/screenshots/gemma-analysis.png) | [Builderthon submission](SUBMISSION.md) | [Evidence matrix](RUBRIC_COVERAGE.md) | [Implementation status](docs/campusos/IMPLEMENTATION_STATUS.md)

[Hosted frontend preview](https://campusos-agent-frontend.vercel.app) ? [Narrated demo and submission status](SUBMISSION.md#demo-video-and-hosting)

## What works

1. Upload a photo or describe the issue. Local Gemma 3 4B suggests an issue category and describes visible evidence.
2. Confirm the category and location. Versioned campus policies select an eligible department or send uncertain matches to administrator triage.
3. Review a complaint informed by campus guidance. Edit the message and explicitly approve its exact contents before sending.
4. The department receives an internal work order. Staff acknowledge it, request clarification if needed, and attach completion evidence.
5. The student can compare repair photos with AI assistance, then confirm the repair or reopen the issue. Reports can be cancelled before work is accepted.

Each role has an independent browser session. Administrator tools include scoped search, campus guidance, versioned routing configuration and Agent Studio.

## Architecture

~~~mermaid
flowchart LR
    UI[Next.js student, staff and admin portals] --> API[FastAPI scoped endpoints]
    API --> DB[(PostgreSQL drafts, jobs, policies and work orders)]
    Worker[Background worker] --> DB
    Worker --> Ollama[Ollama Gemma 3 4B]
    API --> Photos[Private evidence storage]
    API --> Ollama
~~~

~~~mermaid
flowchart TD
    Photo[Photo or description] --> Perception[Queued Perception]
    Perception --> Confirm[Student confirms category and location]
    Confirm --> Route{Policy match}
    Route -->|Unique| Review[Review worker checks routing, related reports, priority and guidance]
    Route -->|Ambiguous or unmatched| Manual[Manual triage draft]
    Review --> Draft[Editable complaint]
    Manual --> Draft
    Draft --> Approve[Student approves exact content]
    Approve --> Deliver[Internal incident and work order or triage]
    Deliver --> Repair[Staff progress and completion evidence]
    Repair --> Verify[Optional photo comparison]
    Verify --> Human[Student confirms repair or reopens]
~~~

| Responsibility | Implementation |
|---|---|
| Perception | Queued structured image and text inference using Gemma 3 4B. |
| Investigation | Scoped building/category repeat-report counts. |
| Priority | Deterministic rules produce advisory review priority. |
| Knowledge | PostgreSQL lexical retrieval from active versioned campus guidance. Citations appear on the draft. |
| Resolution | Server-side policy routing and queued AI-assisted drafting. Student approval gates delivery. |
| Communication | Persisted incident events and scoped in-app notifications. |
| Verification | Advisory source/completion photo comparison. Low-confidence and uncertain comparisons abstain. |
| Prediction | Campus Explorer shows observed repeat-report counts. Predictive forecasting remains open. |

Agent Studio displays recorded review steps and timing. PostgreSQL owns the job lease and checkpoint. The worker revalidates routing and can reuse a completed draft after interruption. The reporting lifecycle spans separate execution paths for Perception, review, delivery and verification.

Next.js, React, TypeScript and Tailwind provide the UI. FastAPI, Pydantic and SQLAlchemy enforce API contracts and authorization. PostgreSQL persists scoped membership, policy versions, jobs and work orders. Alembic manages migrations. Ollama serves Gemma locally. See the [API routes](backend/app/modules/campus_operations/router.py), [workflow worker](backend/app/modules/campus_operations/workflow.py) and [database models](backend/app/modules/campus_operations/models.py).

## Repository guide

| Area | Entry points |
|---|---|
| Frontend | [Next.js routes](frontend/src/app), [CampusOS UI and API client](frontend/src/features/campus) |
| Backend | [FastAPI application](backend/app/main.py), [campus domain](backend/app/modules/campus_operations) |
| AI and background processing | [AI provider adapters](backend/app/integrations/ai_providers), [campus analysis worker](backend/app/workers/campus_analysis.py), [review workflow](backend/app/modules/campus_operations/workflow.py) |
| Data and deployment | [Alembic migrations](backend/alembic/versions), [deployment notes](docs/deployment.md), [environment template](.env.example) |
| Verification | [Backend tests](backend/tests), [browser tests](frontend/e2e), [evaluation evidence](RUBRIC_COVERAGE.md) |
| Design | [CampusOS documentation index](docs/campusos/README.md) |

## Run locally

Install Node.js 20.9+, Python 3.11+, PostgreSQL 16+ and [Ollama](https://ollama.com/). Create a PostgreSQL development database and a separate test database if running tests. Set database connection URLs and a local secret in the root .env. The setup script will create .env with a generated secret when it is absent. See [.env.example](.env.example) and [database setup](docs/development.md).

In PowerShell from the repository root:

~~~powershell
powershell -ExecutionPolicy Bypass -File scripts/setup.ps1
ollama pull gemma3:4b
$env:AI_PROVIDER = 'ollama'
$env:OLLAMA_MODEL = 'gemma3:4b'
$env:ENABLE_SIMULATION = 'true'
Push-Location backend
.\.venv\Scripts\python.exe -m alembic upgrade head
.\.venv\Scripts\python.exe -m scripts.seed_campus
Pop-Location
powershell -ExecutionPolicy Bypass -File scripts/dev.ps1
~~~

The launcher starts the frontend, API and analysis worker. Open [localhost:3000](http://localhost:3000/). On macOS/Linux use scripts/setup.sh and scripts/dev.sh, and invoke the backend commands with .venv/bin/python. Use AI_PROVIDER=mock to try the manual fallback. Enable simulation only for local synthetic demonstrations.

| Portal | Local synthetic account |
|---|---|
| Student | student@campusos.example |
| Facilities staff | facilities@campusos.example |
| Network staff | network@campusos.example |
| Administrator | admin@campusos.example |

The seed prompts for the demo password and preserves existing passwords. Open the portals in separate tabs, upload the [licensed damaged-chair photo](frontend/e2e/fixtures/damaged-chair.jpg), confirm the demo hostel room, and review the Facilities recommendation. Send the approved internal complaint, switch to Facilities, and acknowledge and start work. Add completion evidence and request verification. Return to the student tab to inspect updates and make the final decision. Open Agent Studio as admin to inspect the recorded review.

## Trust, evidence and limitations

- Campus membership, department scope, student ownership, CSRF and private evidence access are checked on the server.
- Fixed rules assign recipients. The submission binds the approved message, evidence hashes and routing policy version. Work-order creation is transactional and idempotent.
- Archived guidance is excluded from retrieval. The model receives source excerpts as untrusted data. Repair comparison remains advisory.
- The campus directory is synthetic. The Bennett University photo is credited in the [design notes](docs/campusos/OBSIDIAN_FRONTEND.md). The project has no official university deployment.
- The Builderthon baseline passed 533 backend tests, 119 frontend unit tests, Ruff, ESLint, TypeScript, the production build, and Alembic drift checks. An earlier run passed four desktop/mobile Playwright checks. Live Gemma verified chair analysis, scoped review, a guidance citation and recovery from a fresh DB session. Internal delivery and human repair confirmation were tested separately in the browser.
- Full eight-agent lifecycle orchestration, external email, SLA escalation, restricted grievances, semantic clustering and predictive accuracy evaluation remain open. CampusOS could reduce time spent finding the right queue and writing reports. Those outcomes have yet to be measured in a campus pilot.

Legacy CivicPulse routes remain available in the same application. See [developer setup](docs/development.md), [legacy architecture](docs/architecture.md) and [CampusOS low-level design](docs/campusos/04_TARGET_LLD.md).

## License and attribution

Copyright (c) 2026 Ansh Upadhyay for his original CampusOS AI contributions, licensed under the [MIT License](LICENSE). Keep applicable copyright, license, and attribution notices when copying, modifying, redistributing, or rebranding the project. See [NOTICE.md](NOTICE.md) for contributor and third-party credits.
