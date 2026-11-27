import { Suspense } from "react";

import { CampusWorkspace } from "@/features/campus/components/campus-workspace";

export default function CampusPage() {
  return <Suspense fallback={<p role="status">Loading campus workspace…</p>}><CampusWorkspace /></Suspense>;
}
