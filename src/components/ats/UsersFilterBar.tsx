import { useMemo } from "react";
import { SearchInput } from "@/components/ats/SearchInput";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

export type RoleFilter = "all" | "admin" | "customer";

export function UsersFilterBar({
  search,
  onSearchChange,
  roleFilter,
  onRoleFilterChange,
  companyFilter,
  onCompanyFilterChange,
  companies,
}: {
  search: string;
  onSearchChange: (value: string) => void;
  roleFilter: RoleFilter;
  onRoleFilterChange: (value: RoleFilter) => void;
  companyFilter: string;
  onCompanyFilterChange: (value: string) => void;
  companies: { id: string; name: string }[];
}) {
  const sortedCompanies = useMemo(
    () => [...companies].sort((a, b) => a.name.localeCompare(b.name)),
    [companies],
  );
  return (
    <div className="flex flex-wrap items-center gap-3">
      <SearchInput
        value={search}
        onChange={onSearchChange}
        placeholder="Search name or email…"
        aria-label="Search users"
        className="w-64"
      />
      <Select value={roleFilter} onValueChange={(v) => onRoleFilterChange(v as RoleFilter)}>
        <SelectTrigger className="h-9 w-40" aria-label="Filter by role">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="all">All roles</SelectItem>
          <SelectItem value="admin">Admin</SelectItem>
          <SelectItem value="customer">Customer</SelectItem>
        </SelectContent>
      </Select>
      <Select value={companyFilter} onValueChange={onCompanyFilterChange}>
        <SelectTrigger className="h-9 w-52" aria-label="Filter by company">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="all">All companies</SelectItem>
          {sortedCompanies.map((company) => (
            <SelectItem key={company.id} value={company.id}>
              {company.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}
