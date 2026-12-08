import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useState, type FormEvent } from "react";
import { Briefcase, LoaderCircle } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { fetchProfile, homeForRole, useAuth } from "@/lib/auth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export const Route = createFileRoute("/login")({
  head: () => ({ meta: [
    { title: "Sign in — Hirebase" },
    { name: "description", content: "Sign in to your Hirebase recruiting workspace." },
    { property: "og:title", content: "Sign in — Hirebase" },
    { property: "og:description", content: "Sign in to your Hirebase recruiting workspace." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary" },
  ] }),
  component: LoginPage,
});

function LoginPage() {
  const navigate = useNavigate();
  const { session, profile, loading } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!loading && session) {
      void navigate({ to: homeForRole(profile?.role), replace: true }).catch((cause) => {
        console.error("Could not redirect the signed-in user", cause);
        setError("Your session is active, but we couldn't open your workspace. Please retry.");
      });
    }
  }, [loading, session, profile, navigate]);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const { data, error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
      if (error || !data.user) {
        setBusy(false);
        setError("Incorrect email or password.");
        return;
      }
      const p = await fetchProfile(data.user.id);
      if (!p) throw new Error("Could not load your profile");
      await navigate({ to: homeForRole(p.role), replace: true });
    } catch (cause) {
      console.error("Sign-in succeeded but the workspace could not be loaded", cause);
      setBusy(false);
      setError("We couldn't load your workspace. Please try signing in again.");
    }
  }

  if (loading || (session && !error)) return <div className="flex min-h-screen items-center justify-center bg-muted" role="status" aria-label="Checking your session"><LoaderCircle className="size-6 animate-spin text-muted-foreground" /></div>;

  return (
    <div className="flex min-h-screen items-center justify-center bg-muted px-4">
      <div className="w-full max-w-sm rounded-lg border bg-card p-6 shadow-sm">
        <div className="mb-6 flex items-center gap-2">
          <div className="flex size-8 items-center justify-center rounded-md bg-primary text-primary-foreground">
            <Briefcase className="size-4" />
          </div>
          <span className="text-lg font-semibold tracking-tight">Hirebase</span>
        </div>
        <h1 className="text-xl font-semibold">Sign in</h1>
        <p className="mb-5 text-sm text-muted-foreground">Use the account your administrator gave you.</p>
        <form onSubmit={onSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="email">Email</Label>
            <Input id="email" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="password">Password</Label>
            <Input id="password" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
          </div>
          {error && <p className="text-sm text-destructive">{error}</p>}
          <Button type="submit" className="w-full" disabled={busy}>
            {busy ? "Signing in…" : "Sign in"}
          </Button>
        </form>
      </div>
    </div>
  );
}
