import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { companiesQuery, type Company } from "@/lib/ats";
import { useAuth } from "@/lib/auth";

export const ADMIN_COMPANY_STORAGE_KEY = "hirebase.admin.companyId";

type AdminCompanyState = {
  companies: Company[];
  companiesLoading: boolean;
  companiesError: unknown;
  retryCompanies: () => void;
  selectedCompany: Company | null;
  selectedCompanyId: string | null;
  selectionReady: boolean;
  selectCompany: (companyId: string) => void;
  clearCompany: () => void;
};

const AdminCompanyContext = createContext<AdminCompanyState>({
  companies: [],
  companiesLoading: false,
  companiesError: null,
  retryCompanies: () => {},
  selectedCompany: null,
  selectedCompanyId: null,
  selectionReady: false,
  selectCompany: () => {},
  clearCompany: () => {},
});

export function AdminCompanyProvider({ children }: { children: ReactNode }) {
  const { profile, loading: authLoading } = useAuth();
  const isAdmin = profile?.role === "admin";
  const [selectedCompanyId, setSelectedCompanyId] = useState<string | null>(null);
  const [selectionReady, setSelectionReady] = useState(false);
  const { data: companies = [], isLoading: companiesLoading, error: companiesError, refetch } = useQuery({
    ...companiesQuery,
    enabled: isAdmin,
  });

  useEffect(() => {
    if (authLoading) return;
    if (!isAdmin) {
      setSelectedCompanyId(null);
      setSelectionReady(true);
      return;
    }
    setSelectedCompanyId(window.localStorage.getItem(ADMIN_COMPANY_STORAGE_KEY));
    setSelectionReady(true);
  }, [authLoading, isAdmin]);

  useEffect(() => {
    if (!isAdmin || !selectionReady || companiesLoading || companiesError || !selectedCompanyId) return;
    if (!companies.some((company) => company.id === selectedCompanyId)) {
      window.localStorage.removeItem(ADMIN_COMPANY_STORAGE_KEY);
      setSelectedCompanyId(null);
    }
  }, [companies, companiesError, companiesLoading, isAdmin, selectedCompanyId, selectionReady]);

  const selectedCompany = useMemo(
    () => companies.find((company) => company.id === selectedCompanyId) ?? null,
    [companies, selectedCompanyId],
  );

  function selectCompany(companyId: string) {
    window.localStorage.setItem(ADMIN_COMPANY_STORAGE_KEY, companyId);
    setSelectedCompanyId(companyId);
  }

  function clearCompany() {
    window.localStorage.removeItem(ADMIN_COMPANY_STORAGE_KEY);
    setSelectedCompanyId(null);
  }

  return (
    <AdminCompanyContext.Provider
      value={{
        companies,
        companiesLoading,
        companiesError,
        retryCompanies: () => { void refetch(); },
        selectedCompany,
        selectedCompanyId,
        selectionReady,
        selectCompany,
        clearCompany,
      }}
    >
      {children}
    </AdminCompanyContext.Provider>
  );
}

export const useAdminCompany = () => useContext(AdminCompanyContext);
