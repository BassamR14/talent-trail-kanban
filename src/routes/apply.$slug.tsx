import { createFileRoute, type ErrorComponentProps } from "@tanstack/react-router";
import { useMutation, useSuspenseQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState, type FormEvent } from "react";
import { Briefcase, CheckCircle2, Mail, User } from "lucide-react";
import { getPublicJob, submitApplication } from "@/lib/apply.functions";
import { applicationSchema, cvError } from "@/lib/apply";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { RequiredLabel } from "@/components/ats/RequiredLabel";

const jobQuery = (slug: string) => ({
  queryKey: ["public-job", slug] as const,
  queryFn: () => getPublicJob({ data: { slug } }),
});

export const Route = createFileRoute("/apply/$slug")({
  loader: ({ context, params }) => context.queryClient.ensureQueryData(jobQuery(params.slug)),
  head: ({ loaderData }) => {
    const title = loaderData
      ? `${loaderData.title} at ${loaderData.company_name} — Apply`
      : "Position not available";
    const description = loaderData
      ? `Apply for ${loaderData.title} at ${loaderData.company_name}.`
      : "This position is no longer open.";
    return {
      meta: [
        { title },
        { name: "description", content: description },
        { property: "og:title", content: title },
        { property: "og:description", content: description },
        { property: "og:type", content: "website" },
        { name: "twitter:card", content: "summary" },
        ...(loaderData ? [] : [{ name: "robots", content: "noindex" }]),
      ],
    };
  },
  component: ApplyPage,
  errorComponent: ({ error }: ErrorComponentProps) => (
    <Closed
      message={
        error instanceof Error ? "Something went wrong loading this job." : "Something went wrong."
      }
    />
  ),
  notFoundComponent: () => <Closed />,
});

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen bg-muted/30">
      <div className="mx-auto max-w-2xl px-4 py-10">{children}</div>
    </div>
  );
}

function Closed({ message = "This position is no longer open" }: { message?: string }) {
  return (
    <Shell>
      <div className="rounded-lg border bg-card p-10 text-center">
        <Briefcase className="mx-auto mb-3 size-8 text-muted-foreground" />
        <h1 className="text-lg font-semibold">{message}</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Thanks for your interest. The role may have been filled or the link may be out of date.
        </p>
      </div>
    </Shell>
  );
}

type Errors = Partial<
  Record<"full_name" | "email" | "phone" | "linkedin_url" | "github_url" | "consent" | "cv", string>
>;

function ApplyPage() {
  const { slug } = Route.useParams();
  const { data: job } = useSuspenseQuery(jobQuery(slug));
  const submit = useServerFn(submitApplication);
  const [errors, setErrors] = useState<Errors>({});
  const [done, setDone] = useState(false);
  const mutation = useMutation({ mutationFn: (fd: FormData) => submit({ data: fd }) });

  if (!job) return <Closed />;

  const onSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    fd.set("slug", slug);
    const parsed = applicationSchema.safeParse({
      slug,
      full_name: fd.get("full_name") ?? "",
      email: fd.get("email") ?? "",
      phone: fd.get("phone") ?? "",
      linkedin_url: fd.get("linkedin_url") ?? "",
      github_url: fd.get("github_url") ?? "",
      consent: fd.get("consent") === "on",
      website: fd.get("website") ?? "",
    });
    const next: Errors = {};
    if (!parsed.success) {
      for (const issue of parsed.error.issues) {
        const key = issue.path[0];
        if (typeof key === "string" && key !== "slug" && key !== "website")
          next[key as keyof Errors] ??= issue.message;
      }
    }
    const cv = fd.get("cv");
    const fileErr = cvError(cv instanceof File ? cv : null);
    if (fileErr) next.cv = fileErr;
    setErrors(next);
    if (Object.keys(next).length > 0 || !parsed.success) return;
    mutation.mutate(fd, {
      onSuccess: (r) => {
        if (r.ok) setDone(true);
      },
    });
  };

  const serverError =
    mutation.data && !mutation.data.ok
      ? mutation.data.error
      : mutation.isError
        ? "Could not submit your application. Please check your details and try again."
        : null;

  return (
    <Shell>
      <header className="mb-6">
        <p className="text-sm font-medium text-primary">{job.company_name}</p>
        <h1 className="text-2xl font-semibold tracking-tight">{job.title}</h1>
        {(job.contact_name || job.contact_email) && (
          <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted-foreground">
            {job.contact_name && (
              <span className="inline-flex items-center gap-1.5">
                <User className="size-3.5" />
                {job.contact_name}
              </span>
            )}
            {job.contact_email && (
              <a
                href={`mailto:${job.contact_email}`}
                className="inline-flex items-center gap-1.5 hover:text-foreground"
              >
                <Mail className="size-3.5" />
                {job.contact_email}
              </a>
            )}
          </div>
        )}
      </header>
      {job.description && (
        <div className="mb-6 whitespace-pre-wrap rounded-lg border bg-card p-5 text-sm leading-relaxed">
          {job.description}
        </div>
      )}

      <section className="rounded-lg border bg-card p-5">
        {done ? (
          <div className="py-6 text-center">
            <CheckCircle2 className="mx-auto mb-3 size-8 text-primary" />
            <h2 className="text-lg font-semibold">Application sent</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Thank you — {job.company_name} will be in touch.
            </p>
          </div>
        ) : (
          <form onSubmit={onSubmit} noValidate className="space-y-4">
            <h2 className="text-base font-semibold">Apply for this job</h2>
            <Field id="full_name" label="Full name" required error={errors.full_name}>
              <Input id="full_name" name="full_name" aria-required="true" autoComplete="name" maxLength={100} />
            </Field>
            <Field id="email" label="Email" required error={errors.email}>
              <Input id="email" name="email" aria-required="true" type="email" autoComplete="email" maxLength={255} />
            </Field>
            <Field id="phone" label="Phone (optional)" error={errors.phone}>
              <Input id="phone" name="phone" type="tel" autoComplete="tel" />
            </Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field id="linkedin_url" label="LinkedIn URL (optional)" error={errors.linkedin_url}>
                <Input
                  id="linkedin_url"
                  name="linkedin_url"
                  type="url"
                  placeholder="https://linkedin.com/in/…"
                />
              </Field>
              <Field id="github_url" label="GitHub URL (optional)" error={errors.github_url}>
                <Input
                  id="github_url"
                  name="github_url"
                  type="url"
                  placeholder="https://github.com/…"
                />
              </Field>
            </div>
            <Field id="cv" label="CV (optional, PDF, max 5 MB)" error={errors.cv}>
              <Input
                id="cv"
                name="cv"
                type="file"
                accept="application/pdf,.pdf"
                className="h-12 cursor-pointer border-0 bg-transparent px-0 shadow-none outline-none focus-visible:ring-0 focus-visible:ring-offset-0 leading-[3rem] file:mr-3 file:cursor-pointer file:align-middle file:rounded-md file:bg-primary file:px-3 file:py-1.5 file:text-sm file:font-medium file:text-primary-foreground hover:file:bg-primary/90"
              />
            </Field>
            <div aria-hidden="true" className="absolute -left-[9999px] h-0 w-0 overflow-hidden">
              <label htmlFor="website">Website</label>
              <input id="website" name="website" type="text" tabIndex={-1} autoComplete="off" />
            </div>
            <div className="space-y-1">
              <div className="flex items-start gap-2">
                <Checkbox id="consent" name="consent" aria-required="true" className="mt-0.5" />
                <RequiredLabel htmlFor="consent" className="text-sm font-normal leading-snug">
                  I agree that {job.company_name} may store my details to evaluate my application.
                </RequiredLabel>
              </div>
              {errors.consent && <p className="text-xs text-destructive">{errors.consent}</p>}
            </div>
            {serverError && (
              <p
                role="alert"
                className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive"
              >
                {serverError}
              </p>
            )}
            <Button type="submit" disabled={mutation.isPending} className="w-full sm:w-auto">
              {mutation.isPending ? "Submitting…" : "Submit application"}
            </Button>
          </form>
        )}
      </section>
    </Shell>
  );
}

function Field({
  id,
  label,
  required = false,
  error,
  children,
}: {
  id: string;
  label: string;
  required?: boolean;
  error?: string | undefined;
  children: React.ReactNode;
}) {
  return (
    <div className="space-y-1.5">
      {required ? <RequiredLabel htmlFor={id}>{label}</RequiredLabel> : <Label htmlFor={id}>{label}</Label>}
      {children}
      {error && <p className="text-xs text-destructive">{error}</p>}
    </div>
  );
}
