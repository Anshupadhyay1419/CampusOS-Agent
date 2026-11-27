"use client";

import { useMutation, useQuery } from "@tanstack/react-query";
import { Building2, ClipboardList, Moon, Sun } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";

import { campusApi, campusPath, type CampusAccess } from "@/features/campus/api";
import { CampusIncidentDetail } from "@/features/campus/components/campus-incident-detail";
import { CampusReport } from "@/features/campus/components/campus-report";
import { useHydrationSafeQuery } from "@/lib/hydration";

const labels = { student: "Student workspace", staff: "Department workspace", admin: "Command center" };

function CampusQueue({
  workspace, selected, onSelect,
}: { workspace: CampusAccess; selected: string | null; onSelect: (id: string) => void }) {
  const [offset, setOffset] = useState(0);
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
  const read = useMutation({
    mutationFn: (id?: string) => campusApi.markRead(path, id),
    onSuccess: () => { void notices.refetch(); },
  });
  const active = selected ? detail.data : queue.data?.[0];
  return (
    <div className="grid min-w-0 gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <div className="space-y-5 min-w-0">
        {catalog.isPending && <p role="status">Loading campus catalog…</p>}
        {catalog.error && <div role="alert">{catalog.error.message} <button type="button" className="underline" onClick={() => void catalog.refetch()}>Retry</button></div>}
        {workspace.role === "student" && catalog.data && (
          <CampusReport path={path} catalog={catalog.data} onSubmitted={(incident) => {
            onSelect(incident.id);
            setOffset(0);
            void queue.refetch();
            void notices.refetch();
          }} />
        )}
        <details className="campus-panel space-y-3">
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
                <Link className="underline capitalize" href={`/campus?campus=${workspace.campus_id}&incident=${item.incident_id}`}>
                  {item.action.replaceAll("_", " ")} · {item.status.replaceAll("_", " ")}
                </Link>
                {item.is_read ? <span>Read</span> : (
                  <button type="button" className="underline" disabled={read.isPending} onClick={() => read.mutate(item.id)}>Mark read</button>
                )}
              </li>
            ))}
          </ul>
        </details>
        <section className="campus-panel space-y-3" aria-label="Campus incident queue">
          <div className="flex items-center gap-2">
            <ClipboardList className="size-5" aria-hidden />
            <h2 className="text-lg font-semibold">{workspace.role === "student" ? "My incidents" : "Incident queue"}</h2>
          </div>
          {queue.isPending && <p role="status">Loading incidents…</p>}
          {queue.error && <div role="alert">{queue.error.message} <button type="button" className="underline" onClick={() => void queue.refetch()}>Retry</button></div>}
          {queue.data?.length === 0 && <p>No incidents on this page.</p>}
          <ul className="space-y-2">
            {queue.data?.map((incident) => (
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
        <CampusIncidentDetail key={active.id} path={path} incident={active} role={workspace.role}
          catalog={catalog.data} onChanged={() => {
            void queue.refetch();
            if (selected) void detail.refetch();
            void notices.refetch();
          }} />
      )}
    </div>
  );
}

export function CampusWorkspace() {
  const search = useSearchParams();
  const router = useRouter();
  const campus = search.get("campus");
  const [dark, setDark] = useState(true);
  const access = useHydrationSafeQuery(useQuery({
    queryKey: ["campus", "workspaces"], queryFn: campusApi.workspaces,
  }));
  const workspace = access.data?.find((entry) => entry.campus_id === campus) ?? access.data?.[0];
  const incident = search.get("incident");
  const selected = incident && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(incident)
    ? incident : null;
  return (
    <div className="campus-surface space-y-6" data-theme={dark ? "dark" : "light"}>
      <header className="campus-header">
        <div className="min-w-0">
          <p className="flex items-center gap-2 text-sm font-semibold"><Building2 className="size-4" aria-hidden /> CampusOS AI</p>
          <h1 className="mt-2 text-2xl font-semibold sm:text-3xl">{workspace ? labels[workspace.role] : "Campus operations"}</h1>
          {workspace && <p className="mt-1 text-sm">{workspace.campus_name}{workspace.is_demo && " · Synthetic demo"}</p>}
        </div>
        <button type="button" className="campus-button" onClick={() => setDark(!dark)} aria-label={dark ? "Use light theme" : "Use dark theme"}>
          {dark ? <Sun className="size-4" aria-hidden /> : <Moon className="size-4" aria-hidden />}
        </button>
      </header>
      {access.isPending && <p role="status">Loading campus access…</p>}
      {access.error && <div role="alert">{access.error.message} <button className="underline" type="button" onClick={() => void access.refetch()}>Retry</button></div>}
      {access.data?.length === 0 && <p className="campus-panel">This account has no campus membership. Contact your campus administrator.</p>}
      {!!access.data && access.data.length > 1 && (
        <label className="campus-field max-w-sm">Campus
          <select value={workspace?.campus_id} onChange={(event) => router.replace(`/campus?campus=${encodeURIComponent(event.target.value)}`, { scroll: false })}>
            {access.data.map((entry) => <option key={entry.campus_id} value={entry.campus_id}>{entry.campus_name}</option>)}
          </select>
        </label>
      )}
      {workspace && <CampusQueue key={workspace.campus_id} workspace={workspace}
        selected={selected}
        onSelect={(id) => router.replace(`/campus?campus=${workspace.campus_id}&incident=${id}`, { scroll: false })} />}
    </div>
  );
}
