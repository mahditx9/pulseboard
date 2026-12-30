"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AuthApiError } from "@/lib/auth-api";
import { useAuth } from "@/components/auth-provider";
import { AuthShell, fieldClass, submitClass } from "@/components/auth-shell";

export default function RegisterPage() {
  const router = useRouter();
  const { register } = useAuth();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const name = String(data.get("name") ?? "");
    const email = String(data.get("email") ?? "");
    const password = String(data.get("password") ?? "");
    const confirmation = String(data.get("confirm") ?? "");
    if (password !== confirmation) { setError("Passwords do not match."); return; }
    if (password.length < 12) { setError("Password must be at least 12 characters."); return; }
    setPending(true);
    setError(null);
    try {
      await register({ name, email, password });
      router.replace("/login"); // Registration doesn't issue tokens yet.
    } catch (reason) {
      if (reason instanceof AuthApiError && reason.code === "EMAIL_ALREADY_EXISTS") {
        setError("That email address is already registered.");
      } else if (reason instanceof AuthApiError && reason.status === 429) {
        setError("Too many attempts. Please try again later.");
      } else {
        setError("Could not create your account. Check your details and retry.");
      }
    } finally {
      setPending(false);
    }
  }

  return (
    <AuthShell title="Start with PulseBoard" description="Create your account to organize projects and tasks.">
      <form onSubmit={onSubmit} className="space-y-5">
        <label className="block text-sm font-medium">Full name
          <input name="name" autoComplete="name" required minLength={2} maxLength={80} className={fieldClass} placeholder="Your name" />
        </label>
        <label className="block text-sm font-medium">Email address
          <input name="email" type="email" autoComplete="email" required maxLength={254} className={fieldClass} placeholder="you@example.com" />
        </label>
        <label className="block text-sm font-medium">Password
          <input name="password" type="password" autoComplete="new-password" required minLength={12} maxLength={128} className={fieldClass} placeholder="12 characters or more" />
        </label>
        <label className="block text-sm font-medium">Confirm password
          <input name="confirm" type="password" autoComplete="new-password" required className={fieldClass} />
        </label>
        {error && <p role="alert" className="rounded-lg border border-rose-900 bg-rose-950/30 p-3 text-sm text-rose-300">{error}</p>}
        <button type="submit" disabled={pending} className={submitClass}>{pending ? "Creating account…" : "Create account"}</button>
      </form>
      <p className="mt-7 text-center text-sm text-zinc-400">Already have an account? <Link href="/login" className="font-semibold text-cyan-400 hover:underline">Sign in</Link></p>
    </AuthShell>
  );
}
