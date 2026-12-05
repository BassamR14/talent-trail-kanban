import { useEffect, useState, type FormEvent } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { z } from "zod";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { invalidateRelatedQueries, type Job } from "@/lib/ats";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

const url = z.union([z.literal(""), z.string().trim().url("Enter a full URL (https://…)").max(500)]);
const schema = z.object({
  job_id: z.string().uuid("Choose a job"),
  name: z.string().trim().min(1, "Name is required").max(150),
  email: z.string().trim().email("Invalid email").max(255),
  linkedin_url: url,
  github_url: url,
  notes: z.string().trim().max(5000),
});
type Values = z.infer<typeof schema>;

export function AddCandidateDialog({ open, onOpenChange, jobs, defaultJobId, companyId }: { open: boolean; onOpenChange: (o: boolean) => void; jobs: Job[]; defaultJobId?: string; companyId: string | undefined }) {
  const qc = useQueryClient();
  const [values, setValues] = useState<Values>({ job_id: "", name: "", email: "", linkedin_url: "", github_url: "", notes: "" });
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setError(null);
      setValues({ job_id: defaultJobId ?? "", name: "", email: "", linkedin_url: "", github_url: "", notes: "" });
    }
  }, [open, defaultJobId]);

  const save = useMutation({
    mutationFn: async ({ job_id, ...c }: Values) => {
      const { data, error } = await supabase
        .from("candidates")
        .insert({ ...c, linkedin_url: c.linkedin_url || null, github_url: c.github_url || null, notes: c.notes || null, ...(companyId ? { company_id: companyId } : {}) })
        .select("id")
        .single();
      if (error) throw error;
      const app = await supabase.from("applications").insert({ candidate_id: data.id, job_id });
      if (app.error) throw app.error;
    },
    onSuccess: () => {
      void invalidateRelatedQueries(qc, "applications");
      toast.success("Candidate added");
      onOpenChange(false);
    },
    onError: () => setError("Could not add the candidate. Please try again."),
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
        <DialogHeader><DialogTitle>Add candidate</DialogTitle></DialogHeader>
        <form onSubmit={onSubmit} className="space-y-3">
          <div className="space-y-1.5">
            <Label>Job</Label>
            <Select value={values.job_id} onValueChange={(v) => setValues((s) => ({ ...s, job_id: v }))}>
              <SelectTrigger aria-label="Job"><SelectValue placeholder="Choose a job" /></SelectTrigger>
              <SelectContent>{jobs.map((j) => <SelectItem key={j.id} value={j.id}>{j.title}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5"><Label htmlFor="c-name">Name</Label><Input id="c-name" value={values.name} onChange={set("name")} /></div>
            <div className="space-y-1.5"><Label htmlFor="c-email">Email</Label><Input id="c-email" type="email" value={values.email} onChange={set("email")} /></div>
            <div className="space-y-1.5"><Label htmlFor="c-li">LinkedIn URL</Label><Input id="c-li" value={values.linkedin_url} onChange={set("linkedin_url")} placeholder="https://linkedin.com/in/…" /></div>
            <div className="space-y-1.5"><Label htmlFor="c-gh">GitHub URL</Label><Input id="c-gh" value={values.github_url} onChange={set("github_url")} placeholder="https://github.com/…" /></div>
          </div>
          <div className="space-y-1.5"><Label htmlFor="c-notes">Notes</Label><Textarea id="c-notes" rows={3} value={values.notes} onChange={set("notes")} /></div>
          {error && <p className="text-sm text-destructive">{error}</p>}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
            <Button type="submit" disabled={save.isPending}>{save.isPending ? "Adding…" : "Add candidate"}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
