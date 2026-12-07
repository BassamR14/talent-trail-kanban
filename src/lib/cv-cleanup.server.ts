import { supabaseAdmin } from "@/integrations/supabase/client.server";
import {
  buildApplicationCvPaths,
  buildCompanyCvPaths,
  type ApplicationCvRecord,
  type CompanyCvListingEntry,
} from "@/lib/cv-cleanup";

export async function listCompanyCvPaths(companyId: string) {
  const pendingFolders = [companyId];
  const paths: string[] = [];
  while (pendingFolders.length) {
    const folderPath = pendingFolders.pop()!;
    let offset = 0;
    while (true) {
      const { data, error } = await supabaseAdmin.storage
        .from("cvs")
        .list(folderPath, { limit: 100, offset });
      if (error) throw new Error(`Could not list CV files in ${folderPath}: ${error.message}`);
      const entries = (data ?? []) as CompanyCvListingEntry[];
      paths.push(...buildCompanyCvPaths(folderPath, entries));
      pendingFolders.push(
        ...entries
          .filter((entry) => entry.id === null)
          .map((entry) => `${folderPath}/${entry.name}`),
      );
      if (entries.length < 100) break;
      offset += entries.length;
    }
  }
  return paths;
}

export async function removeCompanyCvFiles(companyId: string) {
  const paths = await listCompanyCvPaths(companyId);
  let files = 0;
  for (let index = 0; index < paths.length; index += 100) {
    const { data, error } = await supabaseAdmin.storage
      .from("cvs")
      .remove(paths.slice(index, index + 100));
    if (error) throw new Error(`Could not remove CV files: ${error.message}`);
    files += data?.length ?? 0;
  }
  return { files };
}

export async function removeApplicationCvFiles(applications: ApplicationCvRecord[]) {
  const paths = buildApplicationCvPaths(applications);
  let files = 0;
  for (let index = 0; index < paths.length; index += 100) {
    const { data, error } = await supabaseAdmin.storage
      .from("cvs")
      .remove(paths.slice(index, index + 100));
    if (error)
      throw new Error(
        "Could not remove the CV files. No candidate records were deleted; please retry.",
      );
    files += data?.length ?? 0;
  }
  return { files };
}
