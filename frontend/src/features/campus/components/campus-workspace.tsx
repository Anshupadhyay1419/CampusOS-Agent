"use client";

import { useQuery } from "@tanstack/react-query";
import { Building2, ClipboardList, Moon, Sun } from "lucide-react";
import { useState } from "react";

import { campusApi, campusPath, type CampusAccess } from "@/features/campus/api";
import { CampusIncidentDetail } from "@/features/campus/components/campus-incident-detail";
import { CampusReport } from "@/features/campus/components/campus-report";
import { useHydrationSafeQuery } from "@/lib/hydration";

const labels = { student: "Student workspace", staff: "Department workspace", admin: "Command center" };

function CampusQueue({ workspace }: { workspace: CampusAccess }) {
  const [selected, setSelected] = useState("");
  const [offset, setOffset] = useState(0);
  const path = campusPath(workspace.campus_id);
  const catalog = useHydrationSafeQuery(useQuery({
    queryKey: ["campus", path, "catalog"], queryFn: () => campusApi.catalog(path),
  }));
  const queue = useHydrationSafeQuery(useQuery({
    queryKey: ["campus", path, "incidents", offset], queryFn: () => campusApi.incidents(path, offset),
    refetchInterval: 12_000,
  }));
  const active = queue.data?.find((incident) => incident.id === selected) ?? queue.data?.[0];
  return (
    <div className="grid min-w-0 gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <div className="space-y-5 min-w-0">
        {catalog.isPending && <p role="status">Loading campus catalog…</p>}
        {catalog.error && <div role="alert">{catalog.error.message} <button type="button" className="underline" onClick={() => void catalog.refetch()}>Retry</button></div>}
        {workspace.role === "student" && catalog.data && (
          <CampusReport path={path} catalog={catalog.data} onSubmitted={(incident) => {
            setSelected(incident.id);
            setOffset(0);
            void queue.refetch();
          }} />
        )}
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
                <button type="button" className="campus-queue-item" aria-pressed={active?.id === incident.id} onClick={() => setSelected(incident.id)}>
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
      {active && catalog.data && (
        <CampusIncidentDetail key={active.id} path={path} incident={active} role={workspace.role}
          catalog={catalog.data} onChanged={() => { void queue.refetch(); }} />
      )}
    </div>
  );
}

export function CampusWorkspace() {
  const [campus, setCampus] = useState("");
  const [dark, setDark] = useState(true);
  const access = useHydrationSafeQuery(useQuery({
    queryKey: ["campus", "workspaces"], queryFn: campusApi.workspaces,
  }));
  const workspace = access.data?.find((entry) => entry.campus_id === campus) ?? access.data?.[0];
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
          <select value={workspace?.campus_id} onChange={(event) => setCampus(event.target.value)}>
            {access.data.map((entry) => <option key={entry.campus_id} value={entry.campus_id}>{entry.campus_name}</option>)}
          </select>
        </label>
      )}
      {workspace && <CampusQueue key={workspace.campus_id} workspace={workspace} />}
    </div>
  );
}
