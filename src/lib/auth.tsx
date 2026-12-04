import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import type { Session } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";

export type Profile = {
  id: string;
  email: string | null;
  role: "admin" | "customer";
  company_id: string | null;
};

type AuthState = { session: Session | null; profile: Profile | null; loading: boolean };
const AuthContext = createContext<AuthState>({ session: null, profile: null, loading: true });

export async function fetchProfile(userId: string): Promise<Profile | null> {
  const { data } = await supabase
    .from("profiles")
    .select("id,email,role,company_id")
    .eq("id", userId)
    .maybeSingle();
  return (data as Profile | null) ?? null;
}

export function homeForRole(role: Profile["role"] | undefined) {
  return role === "admin" ? "/admin" : "/jobs";
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AuthState>({ session: null, profile: null, loading: true });

  useEffect(() => {
    let active = true;
    const load = async (session: Session | null) => {
      const profile = session ? await fetchProfile(session.user.id) : null;
      if (active) setState({ session, profile, loading: false });
    };
    const { data: sub } = supabase.auth.onAuthStateChange((_e, session) => {
      setTimeout(() => void load(session), 0);
    });
    supabase.auth.getSession().then(({ data }) => load(data.session));
    return () => {
      active = false;
      sub.subscription.unsubscribe();
    };
  }, []);

  return <AuthContext.Provider value={state}>{children}</AuthContext.Provider>;
}

export const useAuth = () => useContext(AuthContext);
