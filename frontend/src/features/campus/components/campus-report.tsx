"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation } from "@tanstack/react-query";
import { ArrowRight, BedDouble, Camera, Armchair, Droplet, GraduationCap, Plus as PlusIcon, Shield, Sparkles, Utensils, WashingMachine, Wifi, X, Zap } from "lucide-react";
import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { z } from "zod";

import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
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
}: { path: string; catalog: CampusCatalog; onSubmitted: (incident: Incident, photoFailed: boolean) => void }) {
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
  const [step, setStep] = useState(0);
  const picker = useRef<HTMLInputElement>(null);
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
  const [uploadProgress, setUploadProgress] = useState<{ label: string; percent: number } | null>(null);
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
        const label = `Uploading photo ${index + 1} of ${photos.length}`;
        setUploadProgress({ label, percent: 0 });
        try {
          await campusApi.addPhoto(`${path}/incidents/${incident.id}`, photo.file, (percent) => setUploadProgress({ label, percent }));
        } catch {
          photoFailed = true;
        }
      }
      return { incident, photoFailed };
    },
    onSuccess: ({ incident, photoFailed }) => {
      onSubmitted(incident, photoFailed);
      request.current = null;
      form.reset();
      setPhotos([]);
      photoUrls.current.forEach((src) => URL.revokeObjectURL(src));
      photoUrls.current.clear();
      setUploadProgress(null);
      setStep(0);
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
  const shortcuts = [
    ["Hostel", "hostel-maintenance", BedDouble], ["Wi-Fi", "wifi-network", Wifi],
    ["Classroom", "classroom-infrastructure", GraduationCap], ["Furniture", "furniture-damage", Armchair],
    ["Electrical", "electrical", Zap], ["Water", "plumbing-water", Droplet],
    ["Food", "dining-sanitation", Utensils], ["Laundry", "laundry", WashingMachine], ["Other", "other", PlusIcon],
  ] as const;
  const locationLabel = catalog.locations.find((item) => item.path.at(-1) === values.location)?.label;
  const readyForReview = !!values.description?.trim() && !!values.category && !!values.location;
  return (
    <form className="obs-composer" onSubmit={form.handleSubmit((values) => {
      if (!sensitive && step === 3) submission.mutate(values);
    })}>
      <header className="obs-section-heading">
        <div><span className="obs-feature-icon"><Sparkles size={16} aria-hidden /></span><h2>Report an issue</h2></div>
        <button type="button" className="obs-chip" aria-expanded={sensitive} onClick={() => setSensitive(!sensitive)}><Shield size={14} aria-hidden /> Privacy</button>
      </header>
      {sensitive ? <div className="obs-assist" role="status">For confidential grievances, use your institution&apos;s private support channel. For urgent danger or a medical emergency, seek immediate human assistance.</div> :
      <fieldset disabled={!hydrated || submission.isPending} className="obs-composer-inner">
        {step > 0 && <ol className="obs-steps" aria-label="Report steps">{["Describe", "AI review", "Location", "Submit"].map((label,index) => <li key={label} aria-current={index === step ? "step" : undefined}>{label}</li>)}</ol>}
        {step === 0 && <>
          <div className="obs-input-surface" onDragOver={(event) => event.preventDefault()} onDrop={(event) => {
            event.preventDefault(); if (!submission.isPending) addPhotos(event.dataTransfer.files);
          }}>
            <label className="sr-only" htmlFor="obs-description">What happened?</label>
            <textarea id="obs-description" rows={2} maxLength={5000} placeholder="What problem are you facing today?" {...form.register("description")} aria-invalid={!!errors.description} />
            <input ref={picker} type="file" hidden multiple accept="image/jpeg,image/png,image/webp" onChange={(event) => {
              addPhotos(event.target.files); event.target.value = "";
            }} />
            {!!photos.length && <ul className="obs-attachments">{photos.map(({ file, src }) => <li key={src}>
              <Image src={src} alt={file.name} width={80} height={60} unoptimized />
              <button type="button" aria-label={`Remove ${file.name}`} onClick={() => {
                URL.revokeObjectURL(src); photoUrls.current.delete(src);
                setPhotos((items) => items.filter((item) => item.src !== src));
              }}><X size={14} aria-hidden /></button>
            </li>)}</ul>}
            <div className="obs-composer-tools">
              <button type="button" className="obs-chip" onClick={() => picker.current?.click()}><Camera size={16} aria-hidden /> Attach photos</button>
              <button type="button" className="campus-button" disabled={!values.description?.trim()} onClick={() => setStep(1)}>Continue <ArrowRight size={15} aria-hidden /></button>
            </div>
          </div>
          {photoError && <p role="alert">{photoError}</p>}
          <div className="obs-shortcuts">{shortcuts.filter(([,category]) => category in catalog.categories).map(([label, category, Icon]) =>
            <button key={category} type="button" className="obs-chip" aria-pressed={values.category === category} onClick={() => form.setValue("category", category)}><Icon size={14} aria-hidden />{label}</button>
          )}</div>
        </>}
        {step === 1 && <>
          <div className="obs-assist">
            <button type="button" className="obs-chip" disabled={analysis.isPending} onClick={() => analysis.mutate()}><Sparkles size={15} aria-hidden />{analysis.isPending ? "Analyzing..." : "Suggest issue type"}</button>
            {analysis.isPending && <p role="status">Analyzing your description{photos.length ? " and first photo" : ""}...</p>}
            {analysis.error && <p role="alert">{analysis.error.message}</p>}
            {suggestion && <div className="obs-suggestion" aria-label="AI suggestion">
              <p>{suggestion.observation}</p>{suggestion.clarification && <p>{suggestion.clarification}</p>}
              <button type="button" className="obs-chip" onClick={() => form.setValue("category", suggestion.category, { shouldValidate: true })}>Use {catalog.categories[suggestion.category] ?? "Other"}</button>
            </div>}
          </div>
          <Select value={values.category ?? ""} onValueChange={(value) => form.setValue("category", value, {shouldValidate:true})}>
            <SelectTrigger aria-label="Issue type" className="obs-select"><SelectValue placeholder="Choose issue type" /></SelectTrigger>
            <SelectContent position="popper">{Object.entries(catalog.categories).map(([key,label]) => <SelectItem key={key} value={key}>{label}</SelectItem>)}</SelectContent>
          </Select>
          <div className="obs-step-actions"><button type="button" className="obs-chip" onClick={() => setStep(0)}>Back</button><button type="button" className="campus-button" disabled={!values.category} onClick={() => setStep(2)}>Confirm location <ArrowRight size={15} aria-hidden /></button></div>
        </>}
        {step === 2 && <>
          <Select value={values.location ?? ""} onValueChange={(value) => form.setValue("location", value, {shouldValidate:true})}>
            <SelectTrigger aria-label="Campus location" className="obs-select"><SelectValue placeholder="Choose campus location" /></SelectTrigger>
            <SelectContent position="popper">{catalog.locations.map(({path,label}) => <SelectItem key={path.at(-1)} value={path.at(-1)!}>{label}</SelectItem>)}</SelectContent>
          </Select>
          <div className="obs-step-actions"><button type="button" className="obs-chip" onClick={() => setStep(1)}>Back</button><button type="button" className="campus-button" disabled={!readyForReview} onClick={() => { setStep(3); preview.mutate(); }}>Review report <ArrowRight size={15} aria-hidden /></button></div>
        </>}
        {step === 3 && <>
          <dl className="obs-review">
            <div><dt>Issue</dt><dd>{values.category && catalog.categories[values.category]}</dd></div>
            <div><dt>Location</dt><dd>{locationLabel}</dd></div>
            <div><dt>Evidence</dt><dd>{photos.length} {photos.length === 1 ? "photo" : "photos"}</dd></div>
          </dl>
          <p className="obs-description">{values.description}</p>
          {preview.isPending && <p role="status">Checking campus routing...</p>}
          {preview.error && <p role="alert">{preview.error.message}</p>}
          {currentPreview && <div role="status" className="obs-assist">
            <strong>{currentPreview.recommended_department?.name ?? (currentPreview.outcome === "INVALID_INPUT" ? "Check the location" : "Manual triage")}</strong>
            <p>{currentPreview.explanations[0]}</p>
          </div>}
          <div className="obs-step-actions"><button type="button" className="obs-chip" onClick={() => setStep(2)}>Back</button>
            <button type="submit" className="campus-button" disabled={preview.isPending || currentPreview?.outcome === "INVALID_INPUT"}>{submission.isPending ? "Submitting..." : "Submit report"}</button>
          </div>
        </>}
      </fieldset>}
      {invalid && <p role="alert">{invalid}</p>}
      {submission.error && <p role="alert">{submission.error.message}</p>}
      {uploadProgress && <label className="obs-upload-progress">
        {uploadProgress.label}<progress value={uploadProgress.percent} max={100} />
      </label>}
    </form>
  );
}
