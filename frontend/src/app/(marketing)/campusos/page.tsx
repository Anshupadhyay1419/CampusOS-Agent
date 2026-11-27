import Link from "next/link";

export default function CampusLandingPage() {
  return (
    <section className="campus-surface mx-auto max-w-6xl space-y-10" data-theme="dark" aria-labelledby="campus-heading">
      <div className="max-w-3xl space-y-5 py-8 sm:py-14">
        <p className="text-sm font-semibold tracking-wide">CampusOS AI</p>
        <h1 id="campus-heading" className="text-4xl font-semibold tracking-tight sm:text-5xl">
          Report, route and resolve campus issues in one place.
        </h1>
        <p className="max-w-xl text-base">
          Students can report a problem, campus teams can act on assigned work, and the person
          who reported it can confirm the result.
        </p>
        <Link className="campus-button" href="/campus">Open campus workspace</Link>
      </div>
      <div className="grid gap-5 sm:grid-cols-3">
        <section className="campus-panel space-y-2">
          <h2 className="font-semibold">Students</h2>
          <p className="text-sm">Report a location and track progress through verification.</p>
        </section>
        <section className="campus-panel space-y-2">
          <h2 className="font-semibold">Departments</h2>
          <p className="text-sm">Review assigned work and share repair evidence.</p>
        </section>
        <section className="campus-panel space-y-2">
          <h2 className="font-semibold">Administrators</h2>
          <p className="text-sm">Review campus incidents and assign issues awaiting triage.</p>
        </section>
      </div>
    </section>
  );
}
