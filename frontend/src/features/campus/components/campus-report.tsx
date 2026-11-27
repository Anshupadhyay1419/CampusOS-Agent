"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation } from "@tanstack/react-query";
import { ImagePlus, Sparkles, X } from "lucide-react";
import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { z } from "zod";

import { campusApi, type CampusCatalog, type Incident } from "@/features/campus/api";
import { useHydrated } from "@/lib/hydration";

const reportSchema = z.object({
  category: z.string().min(1, "Choose an issue type."),
  location: z.string().min(1, "Choose a campus location."),
  description: z.string().trim().min(1, "Describe what happened.").max(5000),
});
type ReportForm = z.infer<typeof reportSchema>;

function reportPayload(values: ReportForm, catalog: CampusCatalog) {
  const option = catalog.locations.find((item) => item.path.at(-1) === values.location);
  if (!option) throw new Error("Select a location from the campus catalog.");
  const [campus_id, building_id, floor_id, room_id] = option.path;
  return {
    category: values.category, description: values.description,
    location: { campus_id, building_id, floor_id, room_id },
  };
}

export function CampusReport({
  path, catalog, onSubmitted,
}: { path: string; catalog: CampusCatalog; onSubmitted: (incident: Incident) => void }) {
  const form = useForm<ReportForm>({ resolver: zodResolver(reportSchema) });
  const values = useWatch({ control: form.control });
  const hydrated = useHydrated();
  const request = useRef<{ payload: string; id: string } | null>(null);
  const [photos, setPhotos] = useState<{ file: File; src: string }[]>([]);
  const photoUrls = useRef(new Set<string>());
  useEffect(() => {
    const urls = photoUrls.current;
    return () => { urls.forEach((src) => URL.revokeObjectURL(src)); };
  }, []);
  const [photoError, setPhotoError] = useState("");
  const [sensitive, setSensitive] = useState(false);
  const [notice, setNotice] = useState("");
  function addPhotos(files: FileList | null) {
    if (!files?.length) return;
    const items = Array.from(files);
    if (items.some((file) => !["image/jpeg", "image/png", "image/webp"].includes(file.type) || file.size > 10 * 1024 * 1024)) {
      setPhotoError("Choose JPEG, PNG, or WebP photos up to 10 MB each.");
      return;
    }
    setPhotoError(photos.length + items.length > 5 ? "You can attach up to five photos." : "");
    const additions = items.slice(0, 5 - photos.length).map((file) => {
      const src = URL.createObjectURL(file);
      photoUrls.current.add(src);
      return { file, src };
    });
    setPhotos((previous) => [...previous, ...additions]);
  }
  const analysis = useMutation({
    mutationFn: () => {
      const description = form.getValues("description")?.trim();
      if (!description) throw new Error("Describe the problem before asking for AI suggestions.");
      return campusApi.analyze(path, description, photos[0]?.file);
    },
  });
  const [uploadProgress, setUploadProgress] = useState("");
  const preview = useMutation({
    mutationFn: async () => {
      const values = reportSchema.parse(form.getValues());
      return { values, result: await campusApi.preview(path, reportPayload(values, catalog)) };
    },
  });
  const submission = useMutation({
    mutationFn: async (values: ReportForm) => {
      const body = reportPayload(values, catalog);
      const payload = JSON.stringify(body);
      if (request.current?.payload !== payload) {
        request.current = { payload, id: crypto.randomUUID() };
      }
      const incident = await campusApi.submit(path, { ...body, request_id: request.current.id });
      let photoFailed = false;
      for (const [index, photo] of photos.entries()) {
        setUploadProgress(`Uploading photo ${index + 1} of ${photos.length}`);
        try {
          await campusApi.addPhoto(`${path}/incidents/${incident.id}`, photo.file);
        } catch {
          photoFailed = true;
        }
      }
      return { incident, photoFailed };
    },
    onSuccess: ({ incident, photoFailed }) => {
      setNotice(photoFailed ? "Report submitted. Some photos could not be saved. Retry from the incident." : "Report submitted.");
      onSubmitted(incident);
      request.current = null;
      form.reset();
      setPhotos([]);
      photoUrls.current.forEach((src) => URL.revokeObjectURL(src));
      photoUrls.current.clear();
      setUploadProgress("");
      analysis.reset();
      preview.reset();
    },
  });
  const errors = form.formState.errors;
  const invalid = Object.values(errors).find(Boolean)?.message;
  const suggestion = analysis.data?.suggestion;
  const currentPreview = preview.data && preview.data.values.category === values.category
    && preview.data.values.location === values.location
    && preview.data.values.description === values.description?.trim() ? preview.data.result : null;
  return (
    <form className="campus-panel campus-composer space-y-5" onSubmit={form.handleSubmit((values) => {
      if (!sensitive) submission.mutate(values);
    })}>
      <div>
        <h2 className="text-lg font-semibold">Report an issue</h2>
        <p className="text-sm">Describe the issue in your own words. CampusOS recommends the queue after you confirm the details.</p>
      </div>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={sensitive} onChange={(event) => setSensitive(event.target.checked)} /> This is a confidential grievance</label>
      {sensitive ? <p role="status">Use your institution’s confidential support channel. For urgent danger or a medical emergency, seek immediate human assistance. This form does not submit confidential reports.</p> :
      <fieldset disabled={!hydrated || submission.isPending} className="campus-composer-fields">
        <label className="campus-field campus-composer-description">What happened?
          <textarea rows={4} maxLength={5000} placeholder="What problem are you facing on campus?" {...form.register("description")} aria-invalid={!!errors.description} />
        </label>
        <div className="campus-composer-description campus-dropzone" onDragOver={(event) => event.preventDefault()} onDrop={(event) => {
          event.preventDefault();
          if (!submission.isPending) addPhotos(event.dataTransfer.files);
        }}>
          <label className="campus-field"><span className="flex gap-2"><ImagePlus aria-hidden size={16} /> Photos (optional)</span>
            <input multiple type="file" accept="image/jpeg,image/png,image/webp" onChange={(event) => {
              addPhotos(event.target.files); event.target.value = "";
            }} />
          </label>
          {photoError && <p role="alert">{photoError}</p>}
          <ul className="flex flex-wrap gap-2">
            {photos.map(({ file, src }) => <li key={src} className="campus-outline">
              <Image src={src} alt="" width={80} height={60} unoptimized className="h-12 w-16 rounded object-cover" />
              <button type="button" aria-label={`Remove ${file.name}`} onClick={() => {
                URL.revokeObjectURL(src);
                photoUrls.current.delete(src);
                setPhotos((items) => items.filter((item) => item.src !== src));
              }}><X size={17} aria-hidden /></button>
            </li>)}
          </ul>
        </div>
        <div className="campus-composer-description">
          <button className="campus-outline" type="button" disabled={analysis.isPending} onClick={() => analysis.mutate()}><Sparkles size={16} aria-hidden /> {analysis.isPending ? "Analyzing…" : "Suggest issue type"}</button>
          {analysis.error && <p role="alert">{analysis.error.message}</p>}
          {suggestion && <div className="mt-3 space-y-2" aria-label="AI suggestion">
            <p>{suggestion.observation}</p>
            {suggestion.clarification && <p>{suggestion.clarification}</p>}
            <button type="button" className="campus-outline" onClick={() => form.setValue("category", suggestion.category, { shouldValidate: true })}>
              Use {catalog.categories[suggestion.category] ?? "Other"}
            </button>
          </div>}
        </div>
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
        <div className="campus-composer-description flex flex-wrap gap-2">
          <button className="campus-outline" type="button" disabled={preview.isPending || !values.category || !values.location || !values.description?.trim()}
            onClick={() => preview.mutate()}>Preview department</button>
          <button className="campus-button" type="submit">{submission.isPending ? "Submitting…" : "Submit report"}</button>
        </div>
        {preview.error && <p role="alert" className="campus-composer-description">{preview.error.message}</p>}
        {currentPreview && <div role="status" className="campus-composer-description">
          <p className="font-semibold">{currentPreview.recommended_department?.name ?? (currentPreview.outcome === "INVALID_INPUT" ? "Check the location" : "Manual triage")}</p>
          <p>{currentPreview.explanations[0]}</p>
        </div>}
      </fieldset>}
      {invalid && <p role="alert">{invalid}</p>}
      {submission.error && <p role="alert">{submission.error.message}</p>}
      {notice && <p role="status">{notice}</p>}
      {uploadProgress && <p role="status">{uploadProgress}</p>}
    </form>
  );
}
