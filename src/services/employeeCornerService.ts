import { ApiClientError, apiFetch, apiGet, apiSend } from '../lib/api.ts';

export interface EmployeeProfileDTO {
  fullName: string;
  profilePhotoUrl: string | null;
  employeeId: string;
  officialEmail: string;
  contactNumber: string;
  address: string;
  department: string;
  designation: string;
  reportingManager: string;
  dateOfJoining: string;
  employmentType: string;
  employmentStatus: string;
  officeLocation: string;
  isMockData: boolean;
  lastSyncedAt: string;
}

export type ExperienceLetterStatus = 'NOT_ELIGIBLE' | 'PROCESSING' | 'AVAILABLE';
export type ExperienceLetterSourceType = 'GENERATED' | 'UPLOADED';

export interface ExperienceLetterDTO {
  id?: string;
  userId?: string;
  status: ExperienceLetterStatus;
  sourceType: ExperienceLetterSourceType;
  employeeName: string;
  employeeId: string | null;
  designation: string | null;
  department: string | null;
  dateOfJoining: string | null;
  lastWorkingDate: string | null;
  letterIssueDate: string | null;
  fileName: string | null;
  remarks: string | null;
  hasUploadedFile?: boolean;
  updatedAt?: string;
}

function parseFilenameFromDisposition(
  headerValue: string | null,
  fallback: string
): string {
  if (!headerValue) return fallback;
  const match = headerValue.match(/filename="?([^";]+)"?/i);
  if (match && match[1]) {
    return match[1].trim();
  }
  return fallback;
}

async function fetchPdfBlob(
  url: string,
  fallbackFileName: string
): Promise<{ blob: Blob; fileName: string }> {
  const res = await apiFetch(url, { method: 'GET' });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    const message =
      data.error || data.message || `Failed to load PDF (HTTP ${res.status})`;
    throw new ApiClientError(message, res.status, data);
  }
  const blob = await res.blob();
  const fileName = parseFilenameFromDisposition(
    res.headers.get('Content-Disposition'),
    fallbackFileName
  );
  return { blob, fileName };
}

export async function getEmployeeProfile(): Promise<EmployeeProfileDTO> {
  return apiGet<EmployeeProfileDTO>('/api/employee-corner/profile');
}

export async function getExperienceLetter(): Promise<ExperienceLetterDTO> {
  return apiGet<ExperienceLetterDTO>('/api/employee-corner/experience-letter');
}

export async function getExperienceLetterPdfBlob(
  inline = true
): Promise<{ blob: Blob; fileName: string }> {
  return fetchPdfBlob(
    `/api/employee-corner/experience-letter/pdf?inline=${inline}`,
    'Experience_Letter.pdf'
  );
}

// ============================================================================
// ADMIN EXPERIENCE LETTER MANAGEMENT
// ============================================================================

export interface AdminExperienceLetterUserRow {
  id: string;
  name: string;
  email: string;
  role: string;
  department: string | null;
  experienceLetter: ExperienceLetterDTO | null;
}

export interface AdminExperienceLettersResponse {
  items: AdminExperienceLetterUserRow[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export interface AdminExperienceLetterUpsertPayload {
  employeeName: string;
  employeeId: string;
  designation: string;
  department: string;
  dateOfJoining: string;
  lastWorkingDate: string | null;
  letterIssueDate: string | null;
  status: ExperienceLetterStatus;
  sourceType: ExperienceLetterSourceType;
  remarks: string | null;
}

export async function getAdminExperienceLetters(params?: {
  search?: string;
  page?: number;
  limit?: number;
}): Promise<AdminExperienceLettersResponse> {
  const qs = new URLSearchParams();
  if (params?.search?.trim()) qs.set('search', params.search.trim());
  if (params?.page) qs.set('page', String(params.page));
  if (params?.limit) qs.set('limit', String(params.limit));
  const query = qs.toString();
  return apiGet<AdminExperienceLettersResponse>(
    `/api/employee-corner/admin/experience-letters${query ? `?${query}` : ''}`
  );
}

export async function saveAdminExperienceLetter(
  userId: string,
  payload: AdminExperienceLetterUpsertPayload
): Promise<ExperienceLetterDTO> {
  return apiSend<ExperienceLetterDTO>(
    `/api/employee-corner/admin/experience-letters/${encodeURIComponent(userId)}`,
    'PUT',
    payload
  );
}

export async function uploadAdminExperienceLetterPdf(
  userId: string,
  file: File
): Promise<ExperienceLetterDTO> {
  const formData = new FormData();
  formData.append('file', file);

  const res = await apiFetch(
    `/api/employee-corner/admin/experience-letters/${encodeURIComponent(userId)}/upload`,
    {
      method: 'POST',
      body: formData,
    }
  );

  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new ApiClientError(
      data.error || data.message || `Failed to upload PDF (HTTP ${res.status})`,
      res.status,
      data
    );
  }

  return res.json() as Promise<ExperienceLetterDTO>;
}

export async function getAdminExperienceLetterPdfBlob(
  userId: string,
  inline = true
): Promise<{ blob: Blob; fileName: string }> {
  return fetchPdfBlob(
    `/api/employee-corner/admin/experience-letters/${encodeURIComponent(userId)}/pdf?inline=${inline}`,
    'Experience_Letter.pdf'
  );
}

export async function deleteAdminExperienceLetterPdf(
  userId: string
): Promise<ExperienceLetterDTO> {
  return apiSend<ExperienceLetterDTO>(
    `/api/employee-corner/admin/experience-letters/${encodeURIComponent(userId)}/pdf`,
    'DELETE'
  );
}

export type ExperienceLetterAssetType = 'signature' | 'stamp';

export interface ExperienceLetterAssetsStatus {
  hasSignature: boolean;
  hasStamp: boolean;
}

export async function getAdminExperienceLetterAssets(): Promise<ExperienceLetterAssetsStatus> {
  return apiGet<ExperienceLetterAssetsStatus>(
    '/api/employee-corner/admin/experience-letter-assets'
  );
}

export async function getAdminExperienceLetterAssetBlobUrl(
  assetType: ExperienceLetterAssetType
): Promise<string | null> {
  const res = await apiFetch(
    `/api/employee-corner/admin/experience-letter-assets/${assetType}/image`,
    { method: 'GET' }
  );
  if (!res.ok) return null;
  const blob = await res.blob();
  return URL.createObjectURL(blob);
}

export async function uploadAdminExperienceLetterAsset(
  assetType: ExperienceLetterAssetType,
  file: File
): Promise<ExperienceLetterAssetsStatus> {
  const formData = new FormData();
  formData.append('file', file);

  const res = await apiFetch(
    `/api/employee-corner/admin/experience-letter-assets/${assetType}`,
    {
      method: 'POST',
      body: formData,
    }
  );

  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new ApiClientError(
      data.error || data.message || `Failed to upload ${assetType} (HTTP ${res.status})`,
      res.status,
      data
    );
  }

  return res.json() as Promise<ExperienceLetterAssetsStatus>;
}

export async function deleteAdminExperienceLetterAsset(
  assetType: ExperienceLetterAssetType
): Promise<ExperienceLetterAssetsStatus> {
  return apiSend<ExperienceLetterAssetsStatus>(
    `/api/employee-corner/admin/experience-letter-assets/${assetType}`,
    'DELETE'
  );
}
