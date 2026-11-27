# CampusOS implementation status

## Working checkpoint

CampusOS has a human-operated campus workflow in the existing Next.js/FastAPI application. A student can create a text report, confirm its location, and attach a validated image. The service applies the published routing policy and creates a work order for a unique match. An administrator can assign an unmatched or tied incident through manual triage. Assigned staff can acknowledge, start work, upload completion photos and request verification. The reporter can verify or dispute completion. Updates appear in the incident timeline. No model, university email, or external service is required for this workflow.

| Area | Status |
|---|---|
| Campus domain | Reuses Phase 1 contracts and policies. Publication checks department scope, coverage and policy references. Decisions retain the policy version and exact winning rule IDs, including ties. |
| Data | Additive migrations from `m7_notification_cursor` through `campus_operations_v1` and `campus_notice_receipts`. Adds campus, department, membership, policy snapshot, incident, work-order, timeline, private evidence and notification read-state tables. Composite foreign keys protect campus boundaries on work orders, actors, incidents and evidence. |
| Reporting and operations | Existing sessions and CSRF, membership-derived student/staff/admin views, idempotent submissions, expected-version commands and attributed timeline events. Campus APIs are under `/api/v1/campus`. |
| Frontend | `/campusos` is the public CampusOS entry. `/campus` shows the scoped operations workspace and supports dark/light surfaces. The legacy civic routes remain available. |
| Notifications | The campus updates panel uses authorized timeline events with per-user read receipts, incident links and the existing status-change preference. |
| Synthetic setup | Two campuses, proposed department policies and five named demo accounts. No real institution data or credentials. |

## Design decisions and limitations

- Campus and department identities, memberships, incidents and orders are relational. Hierarchy and rules are persisted as validated JSONB inside versioned configuration snapshots. Normalize independently managed locations and policy rows before a production configuration editor. Currently policies are published by trusted deployment code. UI membership and policy editing, multi-department membership, SSO, and staff invitation flows are pending.
- An incident currently has one reporter and at most one work order. The submission hash protects retrying the same report. An incident transition uses the current version under a row lock and records the event atomically. Separate report aggregation, multiple assignments, cancellation, clarification, SLA policies and an approval center are pending.
- A report is submitted before its optional photo is uploaded. If the upload fails, the report remains visible and the photo can be retried from its detail. Evidence is scoped through the incident, uses validated metadata-stripped photos and private downloads, and has a per-incident file limit. Audio and video remain disabled.
- Campus updates use the committed event history and current incident scope. They poll for changes. Outbound channels, SLA notices, global search, real-time streaming and job supervision are pending.
- The legacy civic AI adapters and workflows still run. CampusOS currently uses deterministic routing and human verification. The eight campus agents, durable executions, tool broker, knowledge/RAG, clustering, graph, predictions, simulation, 3D twin and agent studio are pending. There are no placeholder traces, generated analytics, or claims of verified Bennett integrations.
- University deployment requires approved identity, data retention, storage, policy publishing, provider authorization and operational monitoring. CampusOS currently assumes local storage and the same ingress controls as CivicPulse.

## Local demo

With local PostgreSQL, the existing backend virtual environment and frontend dependencies, run the following from `backend/`:

```powershell
.venv/Scripts/python.exe -m alembic upgrade head
.venv/Scripts/python.exe -m scripts.seed_campus
```

The seed command requires simulation-enabled local development and prompts for a password for newly created synthetic users. It preserves existing passwords. From the repository root run `powershell -ExecutionPolicy Bypass -File scripts/dev.ps1` (or `bash scripts/dev.sh`), then open `http://localhost:3000/campusos`.

| Role | Synthetic account |
|---|---|
| North student | `student@campusos.example` |
| North facilities staff | `facilities@campusos.example` |
| North IT staff | `network@campusos.example` |
| North administrator | `admin@campusos.example` |
| South student | `south-student@campusos.example` |

Submit a broken furniture report at a North hostel room. Switch accounts to acknowledge the work, start it and request verification. Sign back in as the reporter to verify or reopen. A text-only Wi-Fi report routes to IT. An unclassified report enters administrator triage.

## Verification

- Backend pytest: 517 passed in 49.80 s against isolated `civicpulse_test`. One existing Windows cache-write warning. Ruff lint and formatting checks passed.
- Fresh PostgreSQL bootstrap through `campus_operations_v1` passed in a disposable browser-test database. That database also upgraded to `campus_notice_receipts` and passed the Alembic drift check. Backend tests separately verified upgrades on isolated `civicpulse_test`.
- Frontend Vitest: 119 passed. ESLint, TypeScript and production build passed.
- Campus Playwright: 2 passed in 13.7 s, desktop and Pixel 7 emulation using installed Edge. Earlier attempts encountered a missing bundled browser and a transient frontend connection refusal. The final run covered report submission, staff acknowledgement, progress and completion, notification links and read state, student confirmation, and cross-campus denial. The dedicated config requires a loopback frontend, synthetic accounts, and separate disposable data. Legacy browser journeys were not run.
