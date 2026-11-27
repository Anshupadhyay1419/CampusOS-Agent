import { api, uploadFile } from "@/lib/api-client";

export type Role = "student" | "staff" | "admin";
export type Action = "assign" | "acknowledge" | "start" | "propose_completion" | "verify" | "dispute";

export interface CampusAccess {
  campus_id: string;
  campus_name: string;
  role: Role;
  is_demo: boolean;
}

export interface CampusCatalog {
  locations: { path: string[]; label: string }[];
  categories: Record<string, string>;
  departments: { id: string; name: string }[];
}

export interface Incident {
  id: string;
  category: string;
  description: string;
  location_label: string;
  status: string;
  version: number;
  department_name: string | null;
  work_status: string | null;
  policy_version: string;
  routing_outcome: string;
  winning_policy_ids: string[];
}

export interface CampusEvent {
  version: number;
  action: string;
  status: string;
  note: string | null;
  created_at: string;
}

export interface CampusEvidence {
  id: string;
  kind: "report" | "completion";
}

export interface CampusNotice extends Omit<CampusEvent, "version" | "note"> {
  id: string;
  incident_id: string;
  is_read: boolean;
}

export const campusPath = (campusId: string) => `/campus/${campusId}`;

export const campusApi = {
  workspaces: () => api.get<CampusAccess[]>("/campus"),
  catalog: (path: string) => api.get<CampusCatalog>(`${path}/catalog`),
  incidents: (path: string, offset: number) => api.get<Incident[]>(`${path}/incidents?offset=${offset}`),
  incident: (path: string, id: string) => api.get<Incident>(`${path}/incidents/${id}`),
  notices: (path: string) => api.get<CampusNotice[]>(`${path}/notifications`),
  markRead: (path: string, id?: string) => api.post<void>(
    `${path}/notifications/mark-read${id ? `?event_id=${encodeURIComponent(id)}` : ""}`,
  ),
  submit: (path: string, body: object) => api.post<Incident>(`${path}/incidents`, body),
  events: (path: string) => api.get<CampusEvent[]>(`${path}/events`),
  evidence: (path: string) => api.get<CampusEvidence[]>(`${path}/evidence`),
  addPhoto: (path: string, photo: File) => uploadFile<CampusEvidence>(`${path}/evidence`, photo),
  transition: (path: string, body: object) => api.post<Incident>(`${path}/transitions`, body),
};
