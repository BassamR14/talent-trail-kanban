import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useRef, useState, type FormEvent } from "react";
import { Pencil, Plus, Save } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { createUserSchema, filterUsers, updateUserSchema, type CreateUserValues, type UpdateUserValues } from "@/lib/admin";
import { invalidateRelatedQueries, queryKeys } from "@/lib/ats";
import { useAdminCompany } from "@/lib/admin-company";
import { useAuth } from "@/lib/auth";
import { createUser } from "@/lib/users.functions";
import { cn } from "@/lib/utils";
import { UsersFilterBar, type RoleFilter } from "@/components/ats/UsersFilterBar";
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
  company_id: string | null;
  company: { name: string } | null;
};

type SavePayload = { mode: "create"; data: CreateUserValues } | { mode: "edit"; data: UpdateUserValues };

const empty: CreateUserValues = { email: "", full_name: "", password: "", role: "customer", company_id: "" };

function UsersPage() {
  const { profile } = useAuth();
  const { companies } = useAdminCompany();
  const [values, setValues] = useState<CreateUserValues>(empty);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState<RoleFilter>("all");
  const [companyFilter, setCompanyFilter] = useState("all");
  const formRef = useRef<HTMLFormElement>(null);
  const qc = useQueryClient();
  const isEditingSelf = Boolean(editingId && profile?.id === editingId);
  const usersQuery = useQuery({
    queryKey: queryKeys.adminUsers,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("profiles")
        .select("id,email,full_name,role,company_id,company:companies(name)")
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data as unknown as UserRow[];
    },
  });
  const visibleUsers = useMemo(
    () => filterUsers(usersQuery.data ?? [], search, roleFilter, companyFilter),
    [usersQuery.data, search, roleFilter, companyFilter],
  );

  const save = useMutation({
    mutationFn: async (payload: SavePayload) => {
      if (payload.mode === "edit") {
        const companyId = payload.data.role === "customer" ? payload.data.company_id : null;
        const { error } = await supabase
          .from("profiles")
          .update({
            full_name: payload.data.full_name,
            role: payload.data.role,
            company_id: companyId,
          })
          .eq("id", payload.data.id);
        if (error) throw error;
        return;
      }
      return createUser({ data: payload.data });
    },
    onSuccess: (_result, payload) => {
      setEditingId(null);
      setValues(empty);
      setError(null);
      void invalidateRelatedQueries(qc, "users");
      toast.success(payload.mode === "edit" ? "User updated" : "User created");
    },
    onError: (cause, payload) =>
      setError(cause instanceof Error ? cause.message : payload.mode === "edit" ? "Could not update the user." : "Could not create the user."),
  });

  function startEdit(user: UserRow) {
    setEditingId(user.id);
    setError(null);
    setValues({
      email: user.email ?? "",
      full_name: user.full_name ?? "",
      password: "",
      role: user.role,
      company_id: user.role === "customer" ? user.company_id ?? "" : "",
    });
    formRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }

  function cancelEdit() {
    setEditingId(null);
    setError(null);
    setValues(empty);
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    if (editingId) {
      if (isEditingSelf && values.role !== profile?.role) {
        setError("You cannot change your own role.");
        return;
      }
      const parsed = updateUserSchema.safeParse({
        id: editingId,
        full_name: values.full_name,
        role: isEditingSelf && profile ? profile.role : values.role,
        company_id: values.role === "admin" ? "" : values.company_id,
      });
      if (!parsed.success) {
        setError(parsed.error.issues[0]?.message ?? "Invalid user details");
        return;
      }
      setError(null);
      save.mutate({ mode: "edit", data: parsed.data });
      return;
    }
    const parsed = createUserSchema.safeParse(values);
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Invalid user details");
      return;
    }
    setError(null);
    save.mutate({ mode: "create", data: parsed.data });
  }

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-semibold tracking-tight">Users</h1>
        <p className="text-sm text-muted-foreground">Create accounts and control company access.</p>
      </div>
      <form ref={formRef} onSubmit={submit} className="space-y-4 rounded-lg border bg-card p-4">
        <div className={cn("grid gap-3", editingId ? "md:grid-cols-2" : "md:grid-cols-3")}>
          <div className="flex items-center gap-2"><Label htmlFor="user-email" className="shrink-0">Email</Label><Input id="user-email" type="email" className="min-w-0 flex-1" disabled={Boolean(editingId)} value={values.email} onChange={(e) => setValues({ ...values, email: e.target.value })} /></div>
          <div className="flex items-center gap-2"><Label htmlFor="user-name" className="shrink-0">Full name</Label><Input id="user-name" className="min-w-0 flex-1" value={values.full_name} onChange={(e) => setValues({ ...values, full_name: e.target.value })} /></div>
          {!editingId && (
            <div className="flex items-center gap-2">
              <Label htmlFor="user-password" className="shrink-0">Temporary password</Label>
              <Input
                id="user-password"
                type="password"
                autoComplete="new-password"
                className="min-w-0 flex-1"
                value={values.password}
                onChange={(e) => setValues({ ...values, password: e.target.value })}
              />
            </div>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-5">
          <div className="flex items-center gap-3">
            <Label className="shrink-0">Role</Label>
            <RadioGroup
              className="flex gap-4"
              disabled={isEditingSelf}
              value={values.role}
              onValueChange={(role) => {
                if (isEditingSelf) return;
                setValues({ ...values, role: role as CreateUserValues["role"], company_id: role === "admin" ? "" : values.company_id });
              }}
            >
              <div className="flex items-center gap-2"><RadioGroupItem value="customer" id="role-customer" disabled={isEditingSelf} /><Label htmlFor="role-customer">Customer</Label></div>
              <div className="flex items-center gap-2"><RadioGroupItem value="admin" id="role-admin" disabled={isEditingSelf} /><Label htmlFor="role-admin">Admin</Label></div>
            </RadioGroup>
            {isEditingSelf && <span className="text-xs text-muted-foreground">Cannot change your own role</span>}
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
          <div className="flex items-center gap-2">
            <Button type="submit" disabled={save.isPending}>
              {editingId ? (
                <><Save className="size-4" />{save.isPending ? "Saving…" : "Save changes"}</>
              ) : (
                <><Plus className="size-4" />{save.isPending ? "Creating…" : "Create user"}</>
              )}
            </Button>
            {editingId && (
              <Button type="button" variant="outline" onClick={cancelEdit} disabled={save.isPending}>Cancel</Button>
            )}
          </div>
        </div>
        {error && <p className="text-sm text-destructive">{error}</p>}
      </form>
      <UsersFilterBar
        search={search}
        onSearchChange={setSearch}
        roleFilter={roleFilter}
        onRoleFilterChange={setRoleFilter}
        companyFilter={companyFilter}
        onCompanyFilterChange={setCompanyFilter}
        companies={companies}
      />
      <div className="rounded-lg border bg-card">
        <Table>
          <TableHeader><TableRow><TableHead>Name</TableHead><TableHead>Email</TableHead><TableHead>Role</TableHead><TableHead>Company</TableHead><TableHead className="w-px whitespace-nowrap" /></TableRow></TableHeader>
          <TableBody>
            {usersQuery.isLoading ? (
              <TableRow><TableCell colSpan={5} className="text-muted-foreground">Loading…</TableCell></TableRow>
            ) : visibleUsers.length === 0 ? (
              <TableRow><TableCell colSpan={5} className="py-10 text-center text-muted-foreground">{(usersQuery.data?.length ?? 0) === 0 ? "No users yet." : "No matching users."}</TableCell></TableRow>
            ) : (
              visibleUsers.map((user) => (
                <TableRow key={user.id} className={cn(editingId === user.id && "bg-muted/50")}>
                  <TableCell className="font-medium">{user.full_name || "—"}</TableCell>
                  <TableCell>{user.email}</TableCell>
                  <TableCell><Badge variant={user.role === "admin" ? "default" : "secondary"}>{user.role === "admin" ? "Admin" : "Customer"}</Badge></TableCell>
                  <TableCell>{user.role === "admin" ? "—" : user.company?.name ?? "Unassigned"}</TableCell>
                  <TableCell className="whitespace-nowrap text-right">
                    <Button variant="ghost" size="sm" onClick={() => startEdit(user)}><Pencil className="size-3.5" /> Edit</Button>
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}
