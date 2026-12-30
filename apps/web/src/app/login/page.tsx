"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AuthApiError } from "@/lib/auth-api";
import { useAuth } from "@/components/auth-provider";
import { AuthShell, fieldClass, submitClass } from "@/components/auth-shell";

function loginError(error: unknown): string {
  if (error instanceof AuthApiError) {
    if (error.code === "INVALID_CREDENTIALS") return "Incorrect email or password.";
    if (error.status === 429) return "Too many attempts. Please try again later.";
  }
  return "Could not sign in. Please try again.";
}

export default function LoginPage() {
  const router = useRouter();
  const { login } = useAuth();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    setPending(true);
    setError(null);
    try {
      await login({ email: String(data.get("email") ?? ""), password: String(data.get("password") ?? "") });
      router.replace("/dashboard");
    } catch (reason) {
      setError(loginError(reason));
    } finally {
      setPending(false);
    }
  }

  return (
    <AuthShell title="Welcome back" description="Sign in to continue to your workspace.">
      <form onSubmit={onSubmit} className="space-y-5">
        <label className="block text-sm font-medium">Email address
          <input name="email" type="email" autoComplete="email" required maxLength={254} className={fieldClass} placeholder="you@example.com" />
        </label>
        <label className="block text-sm font-medium">Password
          <input name="password" type="password" autoComplete="current-password" required className={fieldClass} />
        </label>
        {error && <p role="alert" className="rounded-lg border border-rose-900 bg-rose-950/30 p-3 text-sm text-rose-300">{error}</p>}
        <button disabled={pending} className={submitClass} type="submit">{pending ? "Signing in…" : "Sign in"}</button>
      </form>
      <p className="mt-7 text-center text-sm text-zinc-400">New to PulseBoard? <Link href="/register" className="font-semibold text-cyan-400 hover:underline">Create an account</Link></p>
    </AuthShell>
  );
}
