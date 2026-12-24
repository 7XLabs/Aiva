import type { Metadata } from "next";
import Link from "next/link";
import LoginForm from "@/components/LoginForm";
import Logo from "@/components/Logo";
import { dashboardAccess } from "@/lib/auth";

export const metadata: Metadata = { title: "Sign in", robots: { index: false } };
export const dynamic = "force-dynamic";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const { next = "/dashboard" } = await searchParams;
  // Same-origin paths only: "//evil.com" is a path to a browser.
  const target = /^\/(?![/\\])/.test(next) ? next : "/dashboard";
  return (
    <main className="container-page flex min-h-screen items-center justify-center py-12">
      <div className="card w-full max-w-md">
        <Link href="/" aria-label="AIVA home">
          <Logo />
        </Link>
        {dashboardAccess() === "locked" ? (
          <>
            <h1 className="mt-6 text-xl font-semibold">Set a dashboard token first</h1>
            <p className="mt-2 text-sm leading-relaxed text-slate-400">
              The dashboard holds customer names, phone numbers and transcripts, so it stays
              closed in production until you choose a token. Add this to your environment and
              restart:
            </p>
            <pre className="mt-4 overflow-x-auto rounded-xl bg-slate-950 p-4 text-sm text-slate-200">
              DASHBOARD_TOKEN=a-long-random-string
            </pre>
            <p className="mt-4 text-xs text-slate-500">
              Running only on your own machine? AIVA_OPEN_DASHBOARD=true skips the sign-in.
            </p>
          </>
        ) : (
          <LoginForm next={target} />
        )}
      </div>
    </main>
  );
}
