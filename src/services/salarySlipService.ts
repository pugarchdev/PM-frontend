import { apiGet } from '../lib/api.ts';

const USE_MOCK_SALARY_SLIPS = true;

export type SalarySlipStatus = 'AVAILABLE' | 'PROCESSING' | 'NOT_AVAILABLE';

export interface SalarySlipDTO {
  id: string;
  monthLabel: string;
  year: number;
  financialYear: string;
  status: SalarySlipStatus;
  pdfUrl: string | null;
  fileName: string | null;
}

export interface SalarySlipsResponseDTO {
  slips: SalarySlipDTO[];
  availableFinancialYears: string[];
  isMockData: boolean;
}

/**
 * Validates that a PDF URL uses a safe protocol (https, http, blob, or same-origin relative path).
 */
export function isSafePdfUrl(url?: string | null): url is string {
  if (!url || typeof url !== 'string') return false;
  const trimmed = url.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) {
    return true;
  }
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:' || parsed.protocol === 'blob:';
  } catch {
    return false;
  }
}

let cachedPlaceholderPdfUrl: string | null = null;

function getMockPlaceholderPdfUrl(): string {
  if (cachedPlaceholderPdfUrl) return cachedPlaceholderPdfUrl;
  const pdf = `%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Count 1/Kids[3 0 R]>>endobj\n3 0 obj<</Type/Page/MediaBox[0 0 595 842]/Parent 2 0 R/Resources<</Font<</F1 4 0 R>>>>/Contents 5 0 R>>endobj\n4 0 obj<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>endobj\n5 0 obj<</Length 56>>stream\nBT /F1 14 Tf 72 760 Td (Sample Salary Slip PDF) Tj ET\nendstream\nendobj\nxref\n0 6\n0000000000 65535 f \n0000000009 00000 n \n0000000054 00000 n \n0000000105 00000 n \n0000000222 00000 n \n0000000290 00000 n \ntrailer<</Size 6/Root 1 0 R>>\nstartxref\n395\n%%EOF`;
  cachedPlaceholderPdfUrl = URL.createObjectURL(new Blob([pdf], { type: 'application/pdf' }));
  return cachedPlaceholderPdfUrl;
}

function buildMockSalarySlips(): SalarySlipDTO[] {
  const placeholderUrl = getMockPlaceholderPdfUrl();
  return [
    {
      id: 'slip-2026-03',
      monthLabel: 'March',
      year: 2026,
      financialYear: 'FY 2025-26',
      status: 'AVAILABLE',
      pdfUrl: placeholderUrl,
      fileName: 'Salary_Slip_March_2026.pdf',
    },
    {
      id: 'slip-2026-02',
      monthLabel: 'February',
      year: 2026,
      financialYear: 'FY 2025-26',
      status: 'AVAILABLE',
      pdfUrl: placeholderUrl,
      fileName: 'Salary_Slip_February_2026.pdf',
    },
    {
      id: 'slip-2026-01',
      monthLabel: 'January',
      year: 2026,
      financialYear: 'FY 2025-26',
      status: 'AVAILABLE',
      pdfUrl: placeholderUrl,
      fileName: 'Salary_Slip_January_2026.pdf',
    },
    {
      id: 'slip-2025-12',
      monthLabel: 'December',
      year: 2025,
      financialYear: 'FY 2025-26',
      status: 'PROCESSING',
      pdfUrl: null,
      fileName: null,
    },
    {
      id: 'slip-2025-03',
      monthLabel: 'March',
      year: 2025,
      financialYear: 'FY 2024-25',
      status: 'AVAILABLE',
      pdfUrl: placeholderUrl,
      fileName: 'Salary_Slip_March_2025.pdf',
    },
  ];
}

export async function getSalarySlips(financialYear?: string): Promise<SalarySlipsResponseDTO> {
  if (USE_MOCK_SALARY_SLIPS) {
    const allSlips = buildMockSalarySlips();
    const availableFinancialYears = Array.from(new Set(allSlips.map((s) => s.financialYear)));
    const slips =
      financialYear && financialYear !== 'ALL'
        ? allSlips.filter((s) => s.financialYear === financialYear)
        : allSlips;

    return {
      slips,
      availableFinancialYears,
      isMockData: true,
    };
  }

  const qs = new URLSearchParams();
  if (financialYear && financialYear !== 'ALL') {
    qs.set('financialYear', financialYear);
  }
  const query = qs.toString();
  return apiGet<SalarySlipsResponseDTO>(
    `/api/employee-corner/salary-slips${query ? `?${query}` : ''}`
  );
}
