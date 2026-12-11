import { apiFetch } from '../lib/api.ts';
import { PayslipDataDTO } from '../components/PayslipDocument.tsx';

export interface PayslipFetchResponseDTO {
  found: boolean;
  payslip: PayslipDataDTO | null;
}

export async function fetchSelfPayslip(
  month: number,
  year: number,
  signal?: AbortSignal
): Promise<PayslipFetchResponseDTO> {
  const res = await apiFetch('/api/payslips/fetch', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ month, year }),
    signal,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || 'Failed to fetch salary payslip.');
  }
  return data as PayslipFetchResponseDTO;
}

export async function downloadOrPrintPayslip(
  month: number,
  year: number
): Promise<{ mode: 'pdf_downloaded' | 'print_client'; payslip?: PayslipDataDTO }> {
  const res = await apiFetch('/api/payslips/download', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ month, year }),
  });

  if (!res.ok) {
    const errBody = await res.json().catch(() => ({}));
    throw new Error(errBody.error || 'Failed to download salary payslip.');
  }

  const contentType = res.headers.get('content-type') || '';
  if (contentType.includes('application/pdf')) {
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `Payslip_${year}_${String(month).padStart(2, '0')}.pdf`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    return { mode: 'pdf_downloaded' };
  }

  const data = await res.json().catch(() => ({}));
  return { mode: 'print_client', payslip: data.payslip };
}
