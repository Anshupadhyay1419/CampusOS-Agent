"use client";

import { useMutation, useQuery } from "@tanstack/react-query";
import { Bell, Building2, ClipboardList, House, LogOut, Moon, Plus, Sparkles, Sun } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";

import { useCurrentUser, useLogout } from "@/features/authentication/hooks";
import { campusApi, campusPath, rolePath, type CampusAccess, type Role } from "@/features/campus/api";
import { CampusIncidentDetail } from "@/features/campus/components/campus-incident-detail";
import { CampusReport } from "@/features/campus/components/campus-report";
import { useHydrationSafeQuery } from "@/lib/hydration";
import { isApiError } from "@/lib/api-client";

const labels = { student: "Student portal", staff: "Department operations", admin: "Command center" };

function CampusQueue({
  workspace, selected, onSelect,
}: { workspace: CampusAccess; selected: string | null; onSelect: (id: string) => void }) {
  const [offset, setOffset] = useState(0);
  const [filter, setFilter] = useState("");
  const path = campusPath(workspace.campus_id);
  const catalog = useHydrationSafeQuery(useQuery({
    queryKey: ["campus", path, "catalog"], queryFn: () => campusApi.catalog(path),
  }));
  const queue = useHydrationSafeQuery(useQuery({
    queryKey: ["campus", path, "incidents", offset], queryFn: () => campusApi.incidents(path, offset),
    refetchInterval: 12_000,
  }));
  const detail = useHydrationSafeQuery(useQuery({
    queryKey: ["campus", path, "incident", selected],
    queryFn: () => campusApi.incident(path, selected ?? ""),
    enabled: !!selected,
    refetchInterval: 12_000,
  }));
  const notices = useHydrationSafeQuery(useQuery({
    queryKey: ["campus", path, "notifications"],
    queryFn: () => campusApi.notices(path),
    refetchInterval: 12_000,
  }));
  const summary = useHydrationSafeQuery(useQuery({
    queryKey: ["campus", path, "summary"], queryFn: () => campusApi.summary(path),
    refetchInterval: 12_000,
  }));
  const read = useMutation({
    mutationFn: (id?: string) => campusApi.markRead(path, id),
    onSuccess: () => { void notices.refetch(); },
  });
  const active = selected ? detail.data : queue.data?.[0];
  const rows = queue.data?.filter((incident) =>
    `${incident.description} ${incident.location_label} ${incident.status}`.toLowerCase().includes(filter.toLowerCase())
  );
  const totals = summary.data;
  return (
    <div className="campus-workspace-content">
      {totals && <dl className="campus-status-strip" aria-label="Campus incident counts">
        <div><dt>Open</dt><dd>{Object.entries(totals).reduce((sum, [status, count]) => status === "resolved" ? sum : sum + count, 0)}</dd></div>
        <div><dt>{workspace.role === "admin" ? "Needs assignment" : "Awaiting verification"}</dt><dd>{totals[workspace.role === "admin" ? "triage" : "awaiting_verification"] ?? 0}</dd></div>
        <div><dt>Resolved</dt><dd>{totals.resolved ?? 0}</dd></div>
      </dl>}
      {summary.error && <p role="alert">{summary.error.message}</p>}
      {workspace.role === "student" && catalog.data && (
        <section id="report" aria-label="Report an issue">
          <CampusReport path={path} catalog={catalog.data} onSubmitted={(incident) => {
            onSelect(incident.id);
            setOffset(0);
            void queue.refetch();
            void notices.refetch();
            void summary.refetch();
          }} />
        </section>
      )}
      <div className="campus-queue-layout">
      <div className="space-y-5 min-w-0">
        {catalog.isPending && <p role="status">Loading campus catalog…</p>}
        {catalog.error && <div role="alert">{catalog.error.message} <button type="button" className="underline" onClick={() => void catalog.refetch()}>Retry</button></div>}
        <details id="updates" className="campus-panel space-y-3">
          <summary className="cursor-pointer font-semibold">
            Campus updates{notices.data ? ` (${notices.data.filter((item) => !item.is_read).length} unread shown)` : ""}
          </summary>
          {notices.isPending && <p role="status">Loading updates…</p>}
          {notices.error && <p role="alert">{notices.error.message}</p>}
          {read.error && <p role="alert">{read.error.message}</p>}
          {notices.data?.length === 0 && <p>No campus updates.</p>}
          {!!notices.data?.some((item) => !item.is_read) && (
            <button type="button" className="underline" disabled={read.isPending} onClick={() => read.mutate(undefined)}>Mark all read</button>
          )}
          <ul className="space-y-2">
            {notices.data?.map((item) => (
              <li key={item.id} className="flex flex-wrap justify-between gap-2 text-sm">
                <Link className="underline capitalize" href={`${rolePath[workspace.role]}?campus=${workspace.campus_id}&incident=${item.incident_id}#incident-detail`}>
                  {item.action.replaceAll("_", " ")} · {item.status.replaceAll("_", " ")}
                </Link>
                {item.is_read ? <span>Read</span> : (
                  <button type="button" className="underline" disabled={read.isPending} onClick={() => read.mutate(item.id)}>Mark read</button>
                )}
              </li>
            ))}
          </ul>
        </details>
        <section id="incidents" className="campus-panel space-y-3" aria-label="Campus incident queue">
          <div className="flex items-center gap-2">
            <ClipboardList className="size-5" aria-hidden />
            <h2 className="text-lg font-semibold">{workspace.role === "student" ? "My incidents" : workspace.role === "staff" ? "Assigned work" : "Campus incidents"}</h2>
          </div>
          <label className="campus-field">Filter this page
            <input value={filter} onChange={(event) => setFilter(event.target.value)} placeholder="Location, issue or status" />
          </label>
          {queue.isPending && <p role="status">Loading incidents…</p>}
          {queue.error && <div role="alert">{queue.error.message} <button type="button" className="underline" onClick={() => void queue.refetch()}>Retry</button></div>}
          {queue.data?.length === 0 && <p>No incidents on this page.</p>}
          {!!queue.data?.length && rows?.length === 0 && <p>No incidents match the filter.</p>}
          <ul className="space-y-2">
            {rows?.map((incident) => (
              <li key={incident.id}>
                <button type="button" className="campus-queue-item" aria-pressed={active?.id === incident.id} onClick={() => onSelect(incident.id)}>
                  <span className="min-w-0">
                    <span className="block truncate font-semibold">{catalog.data?.categories[incident.category] ?? incident.category}</span>
                    <span className="block truncate text-xs">{incident.location_label}</span>
                  </span>
                  <span className="campus-status">{incident.status.replaceAll("_", " ")}</span>
                </button>
              </li>
            ))}
          </ul>
          {(offset > 0 || queue.data?.length === 50) && (
            <div className="flex gap-4">
              <button type="button" disabled={offset === 0} className="underline disabled:opacity-40" onClick={() => setOffset(offset - 50)}>Previous</button>
              <button type="button" disabled={queue.data?.length !== 50} className="underline disabled:opacity-40" onClick={() => setOffset(offset + 50)}>Next</button>
            </div>
          )}
        </section>
      </div>
      {selected && detail.error && <p role="alert">{detail.error.message}</p>}
      {selected && detail.isPending && <p role="status">Loading incident…</p>}
      {active && catalog.data && (
        <div id="incident-detail" className="min-w-0">
        <CampusIncidentDetail key={active.id} path={path} incident={active} role={workspace.role}
          catalog={catalog.data} onChanged={() => {
            void queue.refetch();
            if (selected) void detail.refetch();
            void notices.refetch();
            void summary.refetch();
          }} />
        </div>
      )}
      </div>
    </div>
  );
}

function AgentStudio({ path }: { path: string }) {
  const runs = useHydrationSafeQuery(useQuery({
    queryKey: ["campus", path, "agent-runs"],
    queryFn: () => campusApi.agentRuns(path),
    refetchInterval: 12_000,
  }));
  return <section className="campus-panel space-y-4" aria-label="Recorded agent executions">
    <header><h2 className="text-xl font-semibold">Execution history</h2>
      <p className="text-sm">Perception runs inspect report text and, when attached, one photo.</p></header>
    {runs.isPending && <p role="status">Loading executions…</p>}
    {runs.error && <p role="alert">{runs.error.message}</p>}
    {runs.data?.length === 0 && <p>No runs recorded for this campus. Student analysis requests will appear here.</p>}
    {!!runs.data?.length && <ol className="space-y-2">
      {runs.data.map((run) => <li key={run.id}>
        <details className="campus-outline w-full !block">
          <summary className="cursor-pointer break-words">Perception · {run.status} · {run.used_image ? "Text and photo" : "Text"}</summary>
          <dl className="py-2 break-words">
            <dt>Run ID</dt><dd>{run.id}</dd>
            <dt>Model</dt><dd>{run.provider} · {run.model}</dd>
            <dt>Started</dt><dd><time dateTime={run.started_at}>{run.started_at}</time></dd>
            {run.error_code && <><dt>Error</dt><dd>{run.error_code}</dd></>}
          </dl>
        </details>
      </li>)}
    </ol>}
  </section>;
}

export function CampusWorkspace({ role, studio }: { role?: Role; studio?: boolean }) {
  const search = useSearchParams();
  const router = useRouter();
  const campus = search.get("campus");
  const [dark, setDark] = useState(true);
  const user = useCurrentUser();
  const logout = useLogout();
  const access = useHydrationSafeQuery(useQuery({
    queryKey: ["campus", "workspaces"], queryFn: campusApi.workspaces,
  }));
  const allowed = access.data?.filter((entry) => !role || entry.role === role);
  const workspace = allowed?.find((entry) => entry.campus_id === campus) ?? allowed?.[0];
  const alternate = access.data?.find((entry) => entry.campus_id === campus) ?? access.data?.[0];
  useEffect(() => {
    if (isApiError(access.error, 401)) {
      router.replace(`/login?next=${encodeURIComponent(window.location.pathname + window.location.search)}`);
    } else if ((!role || !workspace) && alternate) {
      const suffix = search.toString();
      router.replace(`${rolePath[alternate.role]}${suffix ? `?${suffix}` : ""}`);
    }
  }, [access.error, alternate, role, router, search, workspace]);
  const incident = search.get("incident");
  const selected = incident && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(incident)
    ? incident : null;
  return (
    <div className="campus-shell campus-surface" data-theme={dark ? "dark" : "light"}>
      <aside className="campus-rail">
        <Link className="campus-wordmark" href="/"><Building2 aria-hidden size={21} /> CampusOS AI</Link>
        <nav aria-label="Campus workspace">
          <Link href={studio ? "/admin" : "#overview"}><House aria-hidden size={17} /> Overview</Link>
          {workspace?.role === "student" && <a href="#report"><Plus aria-hidden size={17} /> Report</a>}
          {!studio && <><a href="#incidents"><ClipboardList aria-hidden size={17} /> Incidents</a>
          <a href="#updates"><Bell aria-hidden size={17} /> Updates</a></>}
          {workspace?.role === "admin" && <Link href={`/studio/agents?campus=${workspace.campus_id}`}><Sparkles aria-hidden size={17} /> Agent Studio</Link>}
        </nav>
        <button className="campus-outline campus-signout" type="button" disabled={logout.isPending}
          onClick={() => logout.mutate(undefined, { onSuccess: () => router.replace("/login") })}>
          <LogOut aria-hidden size={15} /> Sign out
        </button>
        {logout.error && <p role="alert">{logout.error.message}</p>}
      </aside>
      <main className="campus-main" id="overview">
      <header className="campus-header">
        <div className="min-w-0">
          {workspace && <p className="campus-eyebrow">{labels[workspace.role]}</p>}
          <h1 className="campus-work-title">{studio ? "Agent Studio" : workspace?.role === "student" && user.data ? `Welcome, ${user.data.name.split(" ")[0]}` : workspace ? labels[workspace.role] : "Campus operations"}</h1>
          {workspace && <p className="mt-1 text-sm">{workspace.campus_name}{workspace.is_demo && " · Synthetic demo"}</p>}
        </div>
        <button type="button" className="campus-button" onClick={() => setDark(!dark)} aria-label={dark ? "Use light theme" : "Use dark theme"}>
          {dark ? <Sun className="size-4" aria-hidden /> : <Moon className="size-4" aria-hidden />}
        </button>
      </header>
      {access.isPending && <p role="status">Loading campus access…</p>}
      {access.error && <div role="alert">{access.error.message} <button className="underline" type="button" onClick={() => void access.refetch()}>Retry</button></div>}
      {access.data?.length === 0 && <p className="campus-panel">This account has no campus membership. Contact your campus administrator.</p>}
      {!!allowed && allowed.length > 1 && (
        <label className="campus-field max-w-sm">Campus
          <select value={workspace?.campus_id} onChange={(event) => router.replace(`${workspace ? rolePath[workspace.role] : "/campus"}?campus=${encodeURIComponent(event.target.value)}`, { scroll: false })}>
            {allowed.map((entry) => <option key={entry.campus_id} value={entry.campus_id}>{entry.campus_name}</option>)}
          </select>
        </label>
      )}
      {studio && workspace && <AgentStudio path={campusPath(workspace.campus_id)} />}
      {!studio && role && workspace && <CampusQueue key={workspace.campus_id} workspace={workspace}
        selected={selected}
        onSelect={(id) => router.replace(`${rolePath[workspace.role]}?campus=${workspace.campus_id}&incident=${id}`, { scroll: false })} />}
      </main>
    </div>
  );
}
