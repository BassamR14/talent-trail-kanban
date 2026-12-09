import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useMemo, useRef, useState, type FormEvent } from "react";
import { KeyRound, MoreHorizontal, Pencil, Plus, Save, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { createUserSchema, filterUsers, updateUserSchema, type CreateUserValues, type UpdateUserValues } from "@/lib/admin";
import { invalidateRelatedQueries, queryKeys } from "@/lib/ats";
import { useAdminCompany } from "@/lib/admin-company";
import { useAuth } from "@/lib/auth";
import { createUser, setUserPassword } from "@/lib/users.functions";
import { deleteUser } from "@/lib/admin-deletion.functions";
import { cn } from "@/lib/utils";
import { UsersFilterBar, type RoleFilter } from "@/components/ats/UsersFilterBar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { QueryState } from "@/components/ats/QueryState";
import { RequiredLabel } from "@/components/ats/RequiredLabel";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";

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
  const [userToDelete, setUserToDelete] = useState<UserRow | null>(null);
  const [userToResetPassword, setUserToResetPassword] = useState<UserRow | null>(null);
  const [newPassword, setNewPassword] = useState("");
  const formRef = useRef<HTMLFormElement>(null);
  const qc = useQueryClient();
  const deleteUserFn = useServerFn(deleteUser);
  const setUserPasswordFn = useServerFn(setUserPassword);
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

  const remove = useMutation({
    mutationFn: (user: UserRow) => deleteUserFn({ data: { userId: user.id } }),
    onSuccess: (_result, user) => {
      setUserToDelete(null);
      if (editingId === user.id) cancelEdit();
      void invalidateRelatedQueries(qc, "adminDeletion");
      toast.success("User deleted");
    },
    onError: (cause) => toast.error(cause instanceof Error ? cause.message : "Could not delete the user."),
  });

  const passwordReset = useMutation({
    mutationFn: () => {
      if (!userToResetPassword) throw new Error("Choose a user first");
      return setUserPasswordFn({ data: { userId: userToResetPassword.id, password: newPassword } });
    },
    onSuccess: () => {
      setUserToResetPassword(null);
      setNewPassword("");
      toast.success("Password updated. Share it with the user securely.");
    },
    onError: (cause) => toast.error(cause instanceof Error ? cause.message : "Could not set the user's password."),
  });

  function openPasswordDialog(user: UserRow) {
    setNewPassword("");
    setUserToResetPassword(user);
  }

  function generatePassword() {
    const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%";
    const bytes = crypto.getRandomValues(new Uint8Array(14));
    setNewPassword(Array.from(bytes, (byte) => alphabet[byte % alphabet.length]).join(""));
  }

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
          <div className="flex items-center gap-2">{editingId ? <Label htmlFor="user-email" className="shrink-0">Email</Label> : <RequiredLabel htmlFor="user-email" className="shrink-0">Email</RequiredLabel>}<Input id="user-email" aria-required={!editingId} type="email" className="min-w-0 flex-1" disabled={Boolean(editingId)} value={values.email} onChange={(e) => setValues({ ...values, email: e.target.value })} /></div>
          <div className="flex items-center gap-2"><RequiredLabel htmlFor="user-name" className="shrink-0">Full name</RequiredLabel><Input id="user-name" aria-required="true" className="min-w-0 flex-1" value={values.full_name} onChange={(e) => setValues({ ...values, full_name: e.target.value })} /></div>
          {!editingId && (
            <div className="flex items-center gap-2">
              <RequiredLabel htmlFor="user-password" className="shrink-0">Temporary password</RequiredLabel>
              <Input
                id="user-password"
                aria-required="true"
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
            <RequiredLabel id="user-role-label" className="shrink-0">Role</RequiredLabel>
            <RadioGroup
              aria-required="true"
              aria-labelledby="user-role-label"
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
              <RequiredLabel id="user-company-label" className="shrink-0">Company</RequiredLabel>
              <Select value={values.company_id} onValueChange={(company_id) => setValues({ ...values, company_id })} required>
                <SelectTrigger aria-labelledby="user-company-label" aria-required="true" className="min-w-48"><SelectValue placeholder="Choose a company" /></SelectTrigger>
                <SelectContent>{companies.map((company) => <SelectItem key={company.id} value={company.id}>{company.name}</SelectItem>)}</SelectContent>
              </Select>
            </div>
          )}
          <div className="flex items-center gap-2">
            <Button type="submit" variant="default" disabled={save.isPending}>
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
      <QueryState
        label="users"
        loading={usersQuery.isLoading}
        error={usersQuery.error}
        onRetry={() => void usersQuery.refetch()}
        empty={visibleUsers.length === 0}
        emptyState={<div className="rounded-lg border bg-card py-10 text-center text-sm text-muted-foreground">{(usersQuery.data?.length ?? 0) === 0 ? "No users yet." : "No matching users."}</div>}
        loadingState={<div className="space-y-3 rounded-lg border bg-card p-4">{[1, 2, 3].map((row) => <div key={row} className="flex gap-3"><div className="h-6 flex-1 animate-pulse rounded bg-primary/10" /><div className="h-6 w-28 animate-pulse rounded bg-primary/10" /></div>)}</div>}
      >
      <div className="space-y-3 lg:hidden">
        {visibleUsers.map((user) => (
          <article key={user.id} className={cn("rounded-lg border bg-card p-4", editingId === user.id && "bg-muted/50")}>
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <h2 className="break-words font-semibold">{user.full_name || "Unnamed user"}</h2>
                <p className="mt-0.5 break-all text-sm text-muted-foreground">{user.email}</p>
              </div>
              <DropdownMenu>
                <DropdownMenuTrigger asChild><Button variant="ghost" size="icon" className="size-8 shrink-0" aria-label={`Actions for ${user.full_name || user.email || "user"}`}><MoreHorizontal className="size-4" /></Button></DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuItem onSelect={() => startEdit(user)}><Pencil className="size-4" /> Edit</DropdownMenuItem>
                  <DropdownMenuItem onSelect={() => openPasswordDialog(user)}><KeyRound className="size-4" /> Set new password</DropdownMenuItem>
                  {profile?.id === user.id ? (
                    <DropdownMenuItem disabled><Trash2 className="size-4" /> Delete (signed-in admin)</DropdownMenuItem>
                  ) : (
                    <DropdownMenuItem className="text-destructive focus:text-destructive" onSelect={() => setUserToDelete(user)}><Trash2 className="size-4" /> Delete</DropdownMenuItem>
                  )}
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <Badge variant={user.role === "admin" ? "default" : "secondary"}>{user.role === "admin" ? "Admin" : "Customer"}</Badge>
              <span className="break-words text-sm text-muted-foreground">{user.role === "admin" ? "Platform access" : user.company?.name ?? "Unassigned"}</span>
            </div>
          </article>
        ))}
      </div>
      <div className="hidden rounded-lg border bg-card lg:block">
        <Table>
          <TableHeader><TableRow><TableHead>Name</TableHead><TableHead>Email</TableHead><TableHead>Role</TableHead><TableHead>Company</TableHead><TableHead className="w-px whitespace-nowrap" /></TableRow></TableHeader>
          <TableBody>
            {
              visibleUsers.map((user) => (
                <TableRow key={user.id} className={cn(editingId === user.id && "bg-muted/50")}>
                  <TableCell className="font-medium">{user.full_name || "—"}</TableCell>
                  <TableCell>{user.email}</TableCell>
                  <TableCell><Badge variant={user.role === "admin" ? "default" : "secondary"}>{user.role === "admin" ? "Admin" : "Customer"}</Badge></TableCell>
                  <TableCell>{user.role === "admin" ? "—" : user.company?.name ?? "Unassigned"}</TableCell>
                  <TableCell className="whitespace-nowrap text-right">
                    <Button variant="ghost" size="sm" onClick={() => startEdit(user)}><Pencil className="size-3.5" /> Edit</Button>
                    <Button variant="ghost" size="sm" onClick={() => openPasswordDialog(user)}><KeyRound className="size-3.5" /> Set new password</Button>
                    {profile?.id === user.id ? (
                      <TooltipProvider>
                        <Tooltip>
                          <TooltipTrigger asChild><span tabIndex={0}><Button variant="ghost" size="sm" disabled aria-label="Delete signed-in admin"><Trash2 className="size-3.5" /> Delete</Button></span></TooltipTrigger>
                          <TooltipContent>You cannot delete the admin account you are signed in with.</TooltipContent>
                        </Tooltip>
                      </TooltipProvider>
                    ) : (
                      <Button variant="ghost" size="sm" className="text-destructive hover:text-destructive" onClick={() => setUserToDelete(user)}><Trash2 className="size-3.5" /> Delete</Button>
                    )}
                  </TableCell>
                </TableRow>
              ))
            }
          </TableBody>
        </Table>
      </div>
      </QueryState>
      <Dialog open={userToDelete !== null} onOpenChange={(open) => { if (!open && !remove.isPending) setUserToDelete(null); }}>
        <DialogContent>
          <DialogHeader><DialogTitle>Delete {userToDelete?.full_name || userToDelete?.email || "user"}?</DialogTitle></DialogHeader>
          <div className="space-y-2 text-sm text-muted-foreground">
            <p><span className="font-medium text-foreground">Email:</span> {userToDelete?.email ?? "Unknown"}</p>
            <p><span className="font-medium text-foreground">Company:</span> {userToDelete?.role === "admin" ? "Admin" : userToDelete?.company?.name ?? "Unassigned"}</p>
            <p>They will no longer be able to log in; their past activity remains in timelines.</p>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" disabled={remove.isPending} onClick={() => setUserToDelete(null)}>Cancel</Button>
            <Button type="button" variant="destructive" disabled={remove.isPending || !userToDelete} onClick={() => userToDelete && remove.mutate(userToDelete)}>{remove.isPending ? "Deleting…" : "Delete user"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <Dialog open={userToResetPassword !== null} onOpenChange={(open) => {
        if (!open && !passwordReset.isPending) {
          setUserToResetPassword(null);
          setNewPassword("");
        }
      }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Set new password</DialogTitle>
            <DialogDescription>Set a new password for {userToResetPassword?.full_name || userToResetPassword?.email || "this user"}.</DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Label htmlFor="reset-user-password">New password</Label>
            <div className="flex gap-2">
              <Input id="reset-user-password" type="password" autoComplete="new-password" value={newPassword} onChange={(event) => setNewPassword(event.target.value)} />
              <Button type="button" variant="outline" onClick={generatePassword}>Generate</Button>
            </div>
            <p className="text-sm text-muted-foreground">Share this password with the user securely. It will not be saved here.</p>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" disabled={passwordReset.isPending} onClick={() => { setUserToResetPassword(null); setNewPassword(""); }}>Cancel</Button>
            <Button type="button" disabled={passwordReset.isPending || newPassword.length < 8 || newPassword.length > 128} onClick={() => passwordReset.mutate()}>{passwordReset.isPending ? "Updating…" : "Set password"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
