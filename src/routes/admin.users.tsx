import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { Plus } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { createUserSchema, type CreateUserValues } from "@/lib/admin";
import { useAdminCompany } from "@/lib/admin-company";
import { createUser } from "@/lib/users.functions";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

const headMeta = [
  { title: "Users — Hirebase Admin" },
  { name: "description", content: "Create users and assign their role and company access." },
  { property: "og:title", content: "Users — Hirebase Admin" },
  { property: "og:description", content: "Create users and assign their role and company access." },
  { property: "og:type", content: "website" },
  { name: "twitter:card", content: "summary" },
];

export const Route = createFileRoute("/admin/users")({
  ssr: false,
  head: () => ({ meta: headMeta }),
  component: UsersPage,
});

type UserRow = {
  id: string;
  email: string | null;
  full_name: string | null;
  role: "admin" | "customer";
  company: { name: string } | null;
};

const empty: CreateUserValues = { email: "", full_name: "", password: "", role: "customer", company_id: "" };

function UsersPage() {
  const { companies } = useAdminCompany();
  const [values, setValues] = useState<CreateUserValues>(empty);
  const [error, setError] = useState<string | null>(null);
  const qc = useQueryClient();
  const usersQuery = useQuery({
    queryKey: ["admin-users"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("profiles")
        .select("id,email,full_name,role,company:companies(name)")
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data as unknown as UserRow[];
    },
  });

  const create = useMutation({
    mutationFn: async (input: CreateUserValues) => createUser({ data: input }),
    onSuccess: () => {
      setValues(empty);
      setError(null);
      qc.invalidateQueries({ queryKey: ["admin-users"] });
      qc.invalidateQueries({ queryKey: ["companies"] });
      toast.success("User created");
    },
    onError: (cause) => setError(cause instanceof Error ? cause.message : "Could not create the user."),
  });

  function submit(event: FormEvent) {
    event.preventDefault();
    const parsed = createUserSchema.safeParse(values);
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Invalid user details");
      return;
    }
    setError(null);
    create.mutate(parsed.data);
  }

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-semibold tracking-tight">Users</h1>
        <p className="text-sm text-muted-foreground">Create accounts and control company access.</p>
      </div>
      <form onSubmit={submit} className="space-y-4 rounded-lg border bg-card p-4">
        <div className="grid gap-3 md:grid-cols-3">
          <div className="flex items-center gap-2"><Label htmlFor="user-email" className="shrink-0">Email</Label><Input id="user-email" type="email" className="min-w-0 flex-1" value={values.email} onChange={(e) => setValues({ ...values, email: e.target.value })} /></div>
          <div className="flex items-center gap-2"><Label htmlFor="user-name" className="shrink-0">Full name</Label><Input id="user-name" className="min-w-0 flex-1" value={values.full_name} onChange={(e) => setValues({ ...values, full_name: e.target.value })} /></div>
          <div className="flex items-center gap-2"><Label htmlFor="user-password" className="shrink-0">Temporary password</Label><Input id="user-password" type="password" autoComplete="new-password" className="min-w-0 flex-1" value={values.password} onChange={(e) => setValues({ ...values, password: e.target.value })} /></div>
        </div>
        <div className="flex flex-wrap items-center gap-5">
          <div className="flex items-center gap-3">
            <Label className="shrink-0">Role</Label>
            <RadioGroup className="flex gap-4" value={values.role} onValueChange={(role) => setValues({ ...values, role: role as CreateUserValues["role"], company_id: role === "admin" ? "" : values.company_id })}>
              <div className="flex items-center gap-2"><RadioGroupItem value="customer" id="role-customer" /><Label htmlFor="role-customer">Customer</Label></div>
              <div className="flex items-center gap-2"><RadioGroupItem value="admin" id="role-admin" /><Label htmlFor="role-admin">Admin</Label></div>
            </RadioGroup>
          </div>
          {values.role === "customer" && (
            <div className="flex items-center gap-2">
              <Label className="shrink-0">Company</Label>
              <Select value={values.company_id} onValueChange={(company_id) => setValues({ ...values, company_id })} required>
                <SelectTrigger aria-label="Company" className="min-w-48"><SelectValue placeholder="Choose a company" /></SelectTrigger>
                <SelectContent>{companies.map((company) => <SelectItem key={company.id} value={company.id}>{company.name}</SelectItem>)}</SelectContent>
              </Select>
            </div>
          )}
          <Button type="submit" disabled={create.isPending}><Plus className="size-4" />{create.isPending ? "Creating…" : "Create user"}</Button>
        </div>
        {error && <p className="text-sm text-destructive">{error}</p>}
      </form>
      <div className="rounded-lg border bg-card">
        <Table>
          <TableHeader><TableRow><TableHead>Name</TableHead><TableHead>Email</TableHead><TableHead>Role</TableHead><TableHead>Company</TableHead></TableRow></TableHeader>
          <TableBody>
            {usersQuery.isLoading ? (
              <TableRow><TableCell colSpan={4} className="text-muted-foreground">Loading…</TableCell></TableRow>
            ) : (usersQuery.data ?? []).length === 0 ? (
              <TableRow><TableCell colSpan={4} className="py-10 text-center text-muted-foreground">No users yet.</TableCell></TableRow>
            ) : (
              (usersQuery.data ?? []).map((user) => (
                <TableRow key={user.id}>
                  <TableCell className="font-medium">{user.full_name || "—"}</TableCell>
                  <TableCell>{user.email}</TableCell>
                  <TableCell><Badge variant={user.role === "admin" ? "default" : "secondary"}>{user.role === "admin" ? "Admin" : "Customer"}</Badge></TableCell>
                  <TableCell>{user.role === "admin" ? "—" : user.company?.name ?? "Unassigned"}</TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}
