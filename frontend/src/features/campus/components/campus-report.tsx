"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";

import { campusApi, type CampusCatalog, type Incident } from "@/features/campus/api";
import { useHydrated } from "@/lib/hydration";

const reportSchema = z.object({
  category: z.string().min(1, "Choose an issue type."),
  location: z.string().min(1, "Choose a campus location."),
  description: z.string().trim().min(1, "Describe what happened.").max(5000),
});
type ReportForm = z.infer<typeof reportSchema>;

export function CampusReport({
  path, catalog, onSubmitted,
}: { path: string; catalog: CampusCatalog; onSubmitted: (incident: Incident) => void }) {
  const form = useForm<ReportForm>({ resolver: zodResolver(reportSchema) });
  const hydrated = useHydrated();
  const request = useRef<{ payload: string; id: string } | null>(null);
  const [photo, setPhoto] = useState<File>();
  const [notice, setNotice] = useState("");
  const submission = useMutation({
    mutationFn: async (values: ReportForm) => {
      const option = catalog.locations.find((item) => item.path.at(-1) === values.location);
      if (!option) throw new Error("Select a location from the campus catalog.");
      const [campus_id, building_id, floor_id, room_id] = option.path;
      const body = {
        category: values.category, description: values.description,
        location: { campus_id, building_id, floor_id, room_id },
      };
      const payload = JSON.stringify(body);
      if (request.current?.payload !== payload) {
        request.current = { payload, id: crypto.randomUUID() };
      }
      const incident = await campusApi.submit(path, { ...body, request_id: request.current.id });
      if (photo) {
        try {
          await campusApi.addPhoto(`${path}/incidents/${incident.id}`, photo);
        } catch {
          return { incident, photoFailed: true };
        }
      }
      return { incident, photoFailed: false };
    },
    onSuccess: ({ incident, photoFailed }) => {
      setNotice(photoFailed ? "Report submitted. The photo could not be saved. Retry from the incident." : "Report submitted.");
      onSubmitted(incident);
      request.current = null;
      form.reset();
      setPhoto(undefined);
    },
  });
  const errors = form.formState.errors;
  const invalid = Object.values(errors).find(Boolean)?.message;
  return (
    <form className="campus-panel space-y-5" onSubmit={form.handleSubmit((values) => submission.mutate(values))}>
      <div>
        <h2 className="text-lg font-semibold">Report an issue</h2>
        <p className="text-sm">Confirm the location and tell the campus team what needs attention.</p>
      </div>
      <fieldset disabled={!hydrated || submission.isPending} className="grid gap-4">
        <label className="campus-field">Issue type
          <select defaultValue="" {...form.register("category")} aria-invalid={!!errors.category}>
            <option value="" disabled>Choose a category</option>
            {Object.entries(catalog.categories).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
          </select>
        </label>
        <label className="campus-field">Campus location
          <select defaultValue="" {...form.register("location")} aria-invalid={!!errors.location}>
            <option value="" disabled>Choose a location</option>
            {catalog.locations.map(({ path, label }) => <option key={path.at(-1)} value={path.at(-1)}>{label}</option>)}
          </select>
        </label>
        <label className="campus-field">What happened?
          <textarea rows={4} maxLength={5000} {...form.register("description")} aria-invalid={!!errors.description} />
        </label>
        <label className="campus-field">Photo (optional)
          <input key={notice} type="file" accept="image/jpeg,image/png,image/webp" onChange={(event) => setPhoto(event.target.files?.[0])} />
        </label>
        <button className="campus-button justify-self-start" type="submit">{submission.isPending ? "Submitting…" : "Submit report"}</button>
      </fieldset>
      {invalid && <p role="alert">{invalid}</p>}
      {submission.error && <p role="alert">{submission.error.message}</p>}
      {notice && <p role="status">{notice}</p>}
    </form>
  );
}
