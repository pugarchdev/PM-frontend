import { apiGet, apiSend } from '../lib/api.ts';

export type CompanyStatus = 'ACTIVE' | 'SUSPENDED';

export interface SuperAdminCompany {
  id: number;
  name: string;
  slug: string;
  status: CompanyStatus;
  contactEmail: string | null;
  contactPhone: string | null;
  address: string | null;
  logoUrl: string | null;
  maxUsers: number | null;
  createdAt: string;
  updatedAt: string;
  _count?: {
    users: number;
    projects: number;
    roles: number;
  };
}

export interface SuperAdminCompaniesSummary {
  totalCompanies: number;
  activeCompanies: number;
  suspendedCompanies: number;
  totalUsers: number;
  totalProjects: number;
}

export interface SuperAdminCompaniesResponse {
  items: SuperAdminCompany[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  summary: SuperAdminCompaniesSummary;
}

export interface SuperAdminRoleItem {
  id: string;
  companyId: number | null;
  name: string;
  rank: number;
  isSuperAdmin: boolean;
  isSystemRole: boolean;
  isExecutive: boolean;
  canManageUsers: boolean;
  bypassPermissions: boolean;
  autoAddToProjects: boolean;
  isActive: boolean;
}

export interface SuperAdminUserItem {
  id: string;
  companyId: number | null;
  name: string;
  email: string;
  phone: string | null;
  role: string;
  roleId: string | null;
  department: string | null;
  avatarUrl: string | null;
  isSignupCompleted: boolean;
  createdAt: string;
}

export interface SuperAdminCompanyDetailResponse {
  company: SuperAdminCompany;
  roles: SuperAdminRoleItem[];
  users: {
    items: SuperAdminUserItem[];
    total: number;
    page: number;
    limit: number;
    totalPages: number;
  };
  projectCount: number;
}

export interface CreateCompanyPayload {
  name: string;
  slug: string;
  contactEmail?: string | null;
  contactPhone?: string | null;
  address?: string | null;
  maxUsers?: number | null;
  adminName: string;
  adminEmail: string;
  adminPassword: string;
  adminPhone?: string | null;
}

export interface UpdateCompanyPayload {
  name?: string;
  slug?: string;
  contactEmail?: string | null;
  contactPhone?: string | null;
  address?: string | null;
  logoUrl?: string | null;
  maxUsers?: number | null;
  status?: CompanyStatus;
}

export interface CreateCompanyAdminPayload {
  name: string;
  email: string;
  password: string;
  phone?: string | null;
}

export async function getCompanies(params?: {
  search?: string;
  status?: 'ALL' | 'ACTIVE' | 'SUSPENDED';
  page?: number;
  limit?: number;
}): Promise<SuperAdminCompaniesResponse> {
  const qs = new URLSearchParams();
  if (params?.search?.trim()) qs.set('search', params.search.trim());
  if (params?.status && params.status !== 'ALL') qs.set('status', params.status);
  if (params?.page) qs.set('page', String(params.page));
  if (params?.limit) qs.set('limit', String(params.limit));
  const query = qs.toString();
  return apiGet<SuperAdminCompaniesResponse>(
    `/api/super-admin/companies${query ? `?${query}` : ''}`
  );
}

export async function getCompanyDetail(
  companyId: number,
  params?: { page?: number; limit?: number }
): Promise<SuperAdminCompanyDetailResponse> {
  const qs = new URLSearchParams();
  if (params?.page) qs.set('page', String(params.page));
  if (params?.limit) qs.set('limit', String(params.limit));
  const query = qs.toString();
  return apiGet<SuperAdminCompanyDetailResponse>(
    `/api/super-admin/companies/${encodeURIComponent(String(companyId))}${query ? `?${query}` : ''}`
  );
}

export async function createCompany(
  payload: CreateCompanyPayload
): Promise<{ company: SuperAdminCompany; rolesCount: number; admin: SuperAdminUserItem }> {
  return apiSend('/api/super-admin/companies', 'POST', payload);
}

export async function updateCompany(
  companyId: number,
  payload: UpdateCompanyPayload
): Promise<{ company: SuperAdminCompany }> {
  return apiSend(`/api/super-admin/companies/${encodeURIComponent(String(companyId))}`, 'PATCH', payload);
}

export async function createCompanyAdmin(
  companyId: number,
  payload: CreateCompanyAdminPayload
): Promise<{ admin: SuperAdminUserItem }> {
  return apiSend(
    `/api/super-admin/companies/${encodeURIComponent(String(companyId))}/admins`,
    'POST',
    payload
  );
}
