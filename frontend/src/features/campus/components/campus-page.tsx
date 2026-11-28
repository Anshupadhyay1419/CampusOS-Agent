import { Suspense } from "react";

import type { Role } from "@/features/campus/api";
import { CampusWorkspace } from "@/features/campus/components/campus-workspace";

export function CampusPage({ role, studio, explorer }: { role?: Role; studio?: boolean; explorer?: boolean }) {
  return (
    <Suspense fallback={<main className="campus-shell campus-surface" role="status">Loading CampusOS…</main>}>
      <CampusWorkspace role={role} studio={studio} explorer={explorer} />
    </Suspense>
  );
}
