import { Building2 } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <main className="campus-auth campus-surface">
      <section className="campus-auth-visual" aria-label="CampusOS AI">
        <Link href="/" className="campus-wordmark"><Building2 aria-hidden size={21} /> CampusOS AI</Link>
        <div className="campus-auth-story">
          <p className="campus-eyebrow">Campus operations</p>
          <h2>From reported<br />to resolved.</h2>
          <p>One place for students, department teams, and administrators.</p>
        </div>
        <div className="campus-editorial" aria-hidden="true"><div className="campus-structure"><i /><i /><i /><i /><i /><i /></div></div>
      </section>
      <div className="campus-auth-content">{children}</div>
    </main>
  );
}
