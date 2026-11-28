import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { LoginForm } from "@/features/authentication/components/login-form";

export const metadata: Metadata = { title: "Log in" };

export default function LoginPage() {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-2xl">
          <h1>Welcome back</h1>
        </CardTitle>
        <CardDescription>Sign in with your campus account to open your workspace.</CardDescription>
      </CardHeader>
      <CardContent>
        {/* LoginForm reads ?next= from the URL, which must sit inside a Suspense boundary. */}
        <Suspense>
          <LoginForm />
        </Suspense>
        <nav aria-label="Sign-in portals" className="mt-6 flex flex-wrap justify-center gap-3 border-t pt-4 text-sm">
          <Link className="underline" href="/login/student">Student</Link>
          <Link className="underline" href="/login/department">Department team</Link>
          <Link className="underline" href="/login/admin">Administrator</Link>
        </nav>
      </CardContent>
    </Card>
  );
}
