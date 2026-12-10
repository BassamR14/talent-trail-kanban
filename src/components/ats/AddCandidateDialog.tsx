import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { uploadApplicationCv } from "@/lib/apply.functions";
import { cvError } from "@/lib/apply";
import { invalidateRelatedQueries, isValidCandidatePhone, normalizeEmail, type Job } from "@/lib/ats";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { RequiredLabel } from "@/components/ats/RequiredLabel";

const url = z.union([z.literal(""), z.string().trim().url("Enter a full URL (https://…)").max(500)]);
const schema = z.object({
  job_id: z.string().uuid("Choose a job"),
  name: z.string().trim().min(1, "Name is required").max(150),
  email: z.string().trim().email("Invalid email").max(255),
  phone: z.string().trim().refine(isValidCandidatePhone, "Enter a valid phone number"),
  linkedin_url: url,
  github_url: url,
  notes: z.string().trim().max(5000),
});
type Values = z.infer<typeof schema>;

export function AddCandidateDialog({ open, onOpenChange, jobs, defaultJobId, companyId }: { open: boolean; onOpenChange: (o: boolean) => void; jobs: Job[]; defaultJobId?: string; companyId: string | undefined }) {
  const qc = useQueryClient();
  const openJobs = useMemo(() => jobs.filter((job) => job.status === "open"), [jobs]);
  const uploadCv = useServerFn(uploadApplicationCv);
  const fileInput = useRef<HTMLInputElement>(null);
  const [values, setValues] = useState<Values>({ job_id: "", name: "", email: "", phone: "", linkedin_url: "", github_url: "", notes: "" });
  const [cv, setCv] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setError(null);
      const selectedJobId = defaultJobId && openJobs.some((job) => job.id === defaultJobId) ? defaultJobId : "";
      setValues({ job_id: selectedJobId, name: "", email: "", phone: "", linkedin_url: "", github_url: "", notes: "" });
      setCv(null);
      if (fileInput.current) fileInput.current.value = "";
    }
  }, [open, defaultJobId, openJobs]);

  const save = useMutation({
    mutationFn: async ({ values: { job_id, ...c }, cv }: { values: Values; cv: File | null }) => {
      const email = normalizeEmail(c.email);
      const findCandidate = async () => {
        let offset = 0;
        while (true) {
          let query = supabase.from("candidates").select("id,email,phone");
          if (companyId) query = query.eq("company_id", companyId);
          const { data, error } = await query.order("id").range(offset, offset + 499);
          if (error) throw error;
          const match = (data ?? []).find((candidate) => normalizeEmail(candidate.email) === email);
          if (match) return { id: match.id, phone: match.phone };
          if (!data || data.length < 500) return null;
          offset += data.length;
        }
      };

      let candidate = await findCandidate();
      let reusedCandidate = Boolean(candidate);
      if (candidate && !candidate.phone && c.phone) {
        const { error } = await supabase.from("candidates").update({ phone: c.phone }).eq("id", candidate.id).is("phone", null);
        if (error) throw error;
      }
      if (!candidate) {
        const result = await supabase
          .from("candidates")
          .insert({ ...c, phone: c.phone || null, email, linkedin_url: c.linkedin_url || null, github_url: c.github_url || null, notes: c.notes || null, ...(companyId ? { company_id: companyId } : {}) })
          .select("id,phone")
          .single();
        if (result.error?.code === "23505") {
          candidate = await findCandidate();
          reusedCandidate = Boolean(candidate);
          if (!candidate) throw new Error("Could not find the existing candidate after a duplicate email conflict.");
          if (!candidate.phone && c.phone) {
            const { error } = await supabase.from("candidates").update({ phone: c.phone }).eq("id", candidate.id).is("phone", null);
            if (error) throw error;
          }
        } else if (result.error || !result.data) {
          throw result.error ?? new Error("Could not create the candidate.");
        } else {
          candidate = result.data;
        }
      }

      const app = await supabase.from("applications").insert({ candidate_id: candidate.id, job_id }).select("id").single();
      if (app.error?.code === "23505") throw new Error("This candidate has already applied to this job");
      if (app.error || !app.data) throw app.error ?? new Error("Could not add the candidate to this job.");
      if (cv) {
        const formData = new FormData();
        formData.set("application_id", app.data.id);
        formData.set("cv", cv);
        try {
          await uploadCv({ data: formData });
          return { cvUploadFailed: false, reusedCandidate };
        } catch {
          return { cvUploadFailed: true, reusedCandidate };
        }
      }
      return { cvUploadFailed: false, reusedCandidate };
    },
    onSuccess: ({ cvUploadFailed, reusedCandidate }) => {
      void invalidateRelatedQueries(qc, "applications");
      if (cvUploadFailed) toast.error("Candidate added, but the CV could not be uploaded. You can upload it later.");
      if (reusedCandidate) toast.success("Existing candidate found, added to this job");
      else if (!cvUploadFailed) toast.success("Candidate added");
      onOpenChange(false);
    },
    onError: (cause) => setError(cause instanceof Error && cause.message === "This candidate has already applied to this job" ? cause.message : "Could not add the candidate. Please try again."),
  });

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    const parsed = schema.safeParse(values);
    if (!parsed.success) return setError(parsed.error.issues[0]?.message ?? "Invalid input");
    const cvValidationError = cvError(cv);
    if (cvValidationError) return setError(cvValidationError);
    save.mutate({ values: parsed.data, cv });
  }
  const set = (k: keyof Values) => (e: { target: { value: string } }) => setValues((s) => ({ ...s, [k]: e.target.value }));

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader><DialogTitle>Add candidate</DialogTitle></DialogHeader>
        <form onSubmit={onSubmit} className="space-y-3">
          <div className="space-y-1.5">
            <RequiredLabel id="add-job-label">Job</RequiredLabel>
            <Select value={values.job_id} onValueChange={(v) => setValues((s) => ({ ...s, job_id: v }))}>
              <SelectTrigger aria-labelledby="add-job-label" aria-required="true"><SelectValue placeholder="Choose a job" /></SelectTrigger>
              <SelectContent>{openJobs.map((j) => <SelectItem key={j.id} value={j.id}>{j.title}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5"><RequiredLabel htmlFor="c-name">Name</RequiredLabel><Input id="c-name" aria-required="true" value={values.name} onChange={set("name")} /></div>
            <div className="space-y-1.5"><RequiredLabel htmlFor="c-email">Email</RequiredLabel><Input id="c-email" aria-required="true" type="email" value={values.email} onChange={set("email")} /></div>
            <div className="space-y-1.5"><Label htmlFor="c-phone">Phone (optional)</Label><Input id="c-phone" type="tel" autoComplete="tel" value={values.phone} onChange={set("phone")} /></div>
            <div className="space-y-1.5"><Label htmlFor="c-li">LinkedIn URL</Label><Input id="c-li" value={values.linkedin_url} onChange={set("linkedin_url")} placeholder="https://linkedin.com/in/…" /></div>
            <div className="space-y-1.5"><Label htmlFor="c-gh">GitHub URL</Label><Input id="c-gh" value={values.github_url} onChange={set("github_url")} placeholder="https://github.com/…" /></div>
          </div>
          <div className="space-y-1.5"><Label htmlFor="c-notes">Notes</Label><Textarea id="c-notes" rows={3} value={values.notes} onChange={set("notes")} /></div>
          <div className="space-y-1.5"><Label htmlFor="c-cv">CV (optional, PDF, max 5 MB)</Label><Input ref={fileInput} id="c-cv" type="file" accept="application/pdf,.pdf" className="h-12 cursor-pointer border-0 bg-transparent px-0 shadow-none outline-none focus-visible:ring-0 focus-visible:ring-offset-0 leading-[3rem] file:mr-3 file:cursor-pointer file:align-middle file:rounded-md file:bg-primary file:px-3 file:py-1.5 file:text-sm file:font-medium file:text-primary-foreground hover:file:bg-primary/90" onChange={(e) => setCv(e.target.files?.[0] ?? null)} /></div>
          {error && <p className="text-sm text-destructive">{error}</p>}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
            <Button type="submit" variant="default" disabled={save.isPending}>{save.isPending ? "Adding…" : "Add candidate"}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
