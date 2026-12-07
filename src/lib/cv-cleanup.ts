export type ApplicationCvRecord = {
  id: string;
  cv_path: string | null;
  company_id: string;
};

export type CompanyCvListingEntry = { name: string; id: string | null };

export function buildCompanyCvPaths(folderPath: string, entries: CompanyCvListingEntry[]) {
  return entries.filter((entry) => entry.id !== null).map((entry) => `${folderPath}/${entry.name}`);
}

export function buildApplicationCvPaths(applications: ApplicationCvRecord[]) {
  return [
    ...new Set(
      applications.flatMap(({ id, cv_path, company_id }) => [
        ...(cv_path ? [cv_path] : []),
        `${company_id}/${id}.pdf`,
      ]),
    ),
  ];
}
