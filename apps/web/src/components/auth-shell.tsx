import Link from "next/link";
import type { ReactNode } from "react";

export function AuthShell({ title, description, children }: {
  title: string; description: string; children: ReactNode;
}) {
  return (
    <main className="flex min-h-screen items-center justify-center px-5 py-12">
      <div className="w-full max-w-md">
        <Link href="/" className="mb-10 inline-block text-sm font-semibold tracking-[0.25em] text-cyan-400">PULSEBOARD</Link>
        <div className="rounded-3xl border border-zinc-800 bg-zinc-900/70 p-7 shadow-2xl shadow-black/30 sm:p-9">
          <h1 className="text-3xl font-semibold tracking-tight">{title}</h1>
          <p className="mt-2 text-sm leading-6 text-zinc-400">{description}</p>
          <div className="mt-8">{children}</div>
        </div>
      </div>
    </main>
  );
}

export const fieldClass = "mt-2 w-full rounded-xl border border-zinc-700 bg-zinc-950 px-4 py-3 text-sm text-white outline-none placeholder:text-zinc-600 focus:border-cyan-400";
export const submitClass = "mt-4 w-full rounded-xl bg-cyan-400 px-5 py-3 font-semibold text-zinc-950 hover:bg-cyan-300 disabled:cursor-not-allowed disabled:opacity-60";
