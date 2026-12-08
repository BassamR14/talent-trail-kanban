import { useEffect, useState, type FormEvent } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { z } from "zod";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { invalidateRelatedQueries, makeSlug, type Job } from "@/lib/ats";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { RequiredLabel } from "@/components/ats/RequiredLabel";

const schema = z.object({
  title: z.string().trim().min(1, "Title is required").max(150),
  description: z.string().trim().max(10000),
  contact_name: z.string().trim().max(120),
  contact_email: z.union([z.literal(""), z.string().trim().email("Invalid email").max(255)]),
  status: z.enum(["open", "closed"]),
});
type Values = z.infer<typeof schema>;
const empty: Values = { title: "", description: "", contact_name: "", contact_email: "", status: "open" };

export function JobFormDialog({ open, onOpenChange, job, companyId }: { open: boolean; onOpenChange: (o: boolean) => void; job: Job | null; companyId: string | undefined }) {
  const qc = useQueryClient();
  const [values, setValues] = useState<Values>(empty);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setError(null);
      setValues(job ? { title: job.title, description: job.description, contact_name: job.contact_name, contact_email: job.contact_email, status: job.status } : empty);
    }
  }, [open, job]);

  const save = useMutation({
    mutationFn: async (v: Values) => {
      const res = job
        ? await supabase.from("jobs").update(v).eq("id", job.id)
        : await supabase.from("jobs").insert({ ...v, slug: makeSlug(v.title), ...(companyId ? { company_id: companyId } : {}) });
      if (res.error) throw res.error;
    },
    onSuccess: () => {
      void invalidateRelatedQueries(qc, "jobs");
      toast.success(job ? "Job updated" : "Job created");
      onOpenChange(false);
    },
    onError: () => setError("Could not save the job. Please try again."),
  });

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    const parsed = schema.safeParse(values);
    if (!parsed.success) return setError(parsed.error.issues[0]?.message ?? "Invalid input");
    save.mutate(parsed.data);
  }
  const set = (k: keyof Values) => (e: { target: { value: string } }) => setValues((s) => ({ ...s, [k]: e.target.value }));

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader><DialogTitle>{job ? "Edit job" : "New job"}</DialogTitle></DialogHeader>
        <form onSubmit={onSubmit} className="space-y-3">
          <div className="space-y-1.5"><RequiredLabel htmlFor="title">Title</RequiredLabel><Input id="title" aria-required="true" value={values.title} onChange={set("title")} /></div>
          <div className="space-y-1.5"><Label htmlFor="description">Description</Label><Textarea id="description" rows={5} value={values.description} onChange={set("description")} /></div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5"><Label htmlFor="contact_name">Contact name</Label><Input id="contact_name" value={values.contact_name} onChange={set("contact_name")} /></div>
            <div className="space-y-1.5"><Label htmlFor="contact_email">Contact email</Label><Input id="contact_email" type="email" value={values.contact_email} onChange={set("contact_email")} /></div>
          </div>
          <div className="space-y-1.5">
            <Label>Status</Label>
            <Select value={values.status} onValueChange={(v) => setValues((s) => ({ ...s, status: v as Values["status"] }))}>
              <SelectTrigger className="w-40"><SelectValue /></SelectTrigger>
              <SelectContent><SelectItem value="open">Open</SelectItem><SelectItem value="closed">Closed</SelectItem></SelectContent>
            </Select>
          </div>
          {error && <p className="text-sm text-destructive">{error}</p>}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
            <Button type="submit" variant="default" disabled={save.isPending}>{save.isPending ? "Saving…" : "Save"}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
