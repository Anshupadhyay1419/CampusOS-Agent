# CampusOS implementation status

## Working checkpoint

CampusOS is the primary surface in the existing Next.js/FastAPI application. The old experience appeared because the root page and sign-in redirect still selected civic pages, while the campus page was wrapped in the civic shell. The root, auth pages, metadata, favicon and workspace shell now use CampusOS. Existing civic records are preserved. Legacy frontend entry points redirect to the campus workspace unless `CIVIC_LEGACY_UI=1` is explicitly enabled.

A student can describe an issue, attach photos, request an optional category suggestion, confirm the campus location, preview the routing result and submit. A unique match creates a work order. An administrator can assign an unmatched or tied incident through manual triage. Assigned staff can acknowledge, start work, upload completion photos and request verification. The reporter can verify or dispute completion. Updates appear in the incident timeline. No model, university email, or external service is required for this workflow.

| Area | Status |
|---|---|
| Campus domain | Reuses Phase 1 contracts and policies. Publication checks department scope, coverage and policy references. Decisions retain the policy version and exact winning rule IDs, including ties. |
| Data | Additive migrations through `campus_agent_runs_v1`. Campus, department, membership, policy snapshot, incident, work-order, timeline, private evidence, notification receipts and agent runs are persisted. Composite foreign keys protect campus boundaries. |
| Reporting and operations | Existing sessions and CSRF, membership-derived student/staff/admin views, idempotent submissions, expected-version commands and attributed timeline events. Campus APIs are under `/api/v1/campus`. |
| Frontend | `/` is the public landing page. `/login` and `/register` use CampusOS branding. `/campus` resolves the authenticated role and redirects to `/student`, `/admin` or `/department/workspace`. Each workspace uses scoped counts and queues, dark and light surfaces, and responsive navigation. |
| AI | Optional Perception run uses authorized local Ollama, structured output, report text and the first validated photo when provided. Confirmed facts and deterministic policy control routing. `/studio/agents` shows real execution metadata to campus administrators. |
| Notifications | The campus updates panel uses authorized timeline events with per-user read receipts, incident links and the existing status-change preference. |
| Synthetic setup | Two campuses, proposed department policies and five named demo accounts. No real institution data or credentials. |

## Design decisions and limitations

- Campus and department identities, memberships, incidents and orders are relational. Hierarchy and rules are persisted as validated JSONB inside versioned configuration snapshots. Normalize independently managed locations and policy rows before a production configuration editor. Currently policies are published by trusted deployment code. UI membership and policy editing, multi-department membership, SSO, and staff invitation flows are pending.
- An incident currently has one reporter and at most one work order. The submission hash protects retrying the same report. An incident transition uses the current version under a row lock and records the event atomically. Separate report aggregation, multiple assignments, cancellation, clarification, SLA policies and an approval center are pending.
- A report is submitted before its optional photos are uploaded. Failed photos can be retried from the incident. Evidence is scoped through the incident and uses validated metadata-stripped photos, private downloads and a per-incident limit. Audio and video remain disabled.
- Confidential grievances are directed away from ordinary reporting. There is no persistent restricted-case workflow or emergency dispatch. Demo departments and categories are proposals.
- Campus updates use the committed event history and current incident scope. They poll for changes. Outbound channels, SLA notices, global search, real-time streaming and job supervision are pending.
- The optional CampusOS Perception request currently runs synchronously with persisted success or failure, without durable retries or orchestration. Studio reveals no submitted content from unsent drafts. The other seven agents, tool broker, approval center, knowledge/RAG, clustering, predictions, and Campus Intelligence Explorer remain incomplete. The UI uses neutral architectural graphics and contains no campus photography or estimated building geometry.
- University deployment requires approved identity, data retention, storage, policy publishing, provider authorization and operational monitoring. CampusOS currently assumes local storage and the same ingress controls as CivicPulse.

## Local demo

With local PostgreSQL, the existing backend virtual environment and frontend dependencies, run the following from `backend/`:

```powershell
.venv/Scripts/python.exe -m alembic upgrade head
.venv/Scripts/python.exe -m scripts.seed_campus
```

The seed command requires simulation-enabled local development and prompts for a password for newly created synthetic users. It preserves existing passwords. From the repository root run `powershell -ExecutionPolicy Bypass -File scripts/dev.ps1` (or `bash scripts/dev.sh`), then open `http://localhost:3000/`. Use a free backend port such as `-BackendPort 8018` if 8000 is occupied.

There are distinct sign-in pages at `/login/student`, `/login/department`, and `/login/admin`. Department and administrator sign-in require existing active memberships and issue no session on a role mismatch. In simulation, authenticated accounts with no campus membership can enroll only as students of a provisioned demo campus. Existing or revoked memberships are never overwritten by self-enrollment. Production self-enrollment requires a separate institution-approved provisioning flow.

| Role | Synthetic account |
|---|---|
| North student | `student@campusos.example` |
| North facilities staff | `facilities@campusos.example` |
| North IT staff | `network@campusos.example` |
| North administrator | `admin@campusos.example` |
| South student | `south-student@campusos.example` |

Submit a broken furniture report at a North hostel room. Switch accounts to acknowledge the work, start it and request verification. Sign back in as the reporter to verify or reopen. A text-only Wi-Fi report routes to IT. An unclassified report enters administrator triage.

## Verification

Portal access update (28 November 2026): 26 targeted campus/authentication tests and four isolated desktop/mobile Playwright tests passed. Browser coverage includes self-enrollment with an ordinary account, restricted sign-in denial, role-specific sign-in, and the student-to-department resolution flow. No database migration was required for the update.

- Backend pytest: 518 passed in 57.49 s against isolated `civicpulse_test`. One Windows cache-write warning. Ruff lint and formatting checks passed.
- The disposable browser-test database upgraded to `campus_agent_runs_v1` and passed the Alembic drift check. The existing local development database received the additive migration.
- A live local analysis request returned the manual fallback because the Ollama server had no installed models. Tests exercised successful structured text/photo analysis and a provider failure using a controlled adapter.
- Frontend Vitest: 119 passed. ESLint, TypeScript and production build passed.
- Campus Playwright: 2 passed in 52.3 s, desktop and Pixel 7 emulation using installed Edge. Coverage includes landing and role sign-in, provider fallback, department preview, report submission, staff acknowledgement and completion, notifications, reporter confirmation, administrator counts, Studio access, and cross-campus denial. Legacy browser journeys were not run after changing the entry points.
- Inspected desktop and mobile captures in ignored `.civicpulse-local/campus-redesign/`. These include landing, login, student, reporting, department, incident, admin, and Studio. Also captured the genuine recorded local provider failure separately in `*-studio-local-run.png`. Screenshots use synthetic accounts and stay local.
