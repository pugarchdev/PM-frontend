import React from 'react';
import { numberToIndianWords } from '../utils/numberToIndianWords.ts';

export interface PayslipLineItem {
  name?: string;
  label?: string;
  title?: string;
  amount?: number;
  value?: number;
}

export interface PayslipDataDTO {
  source?: string | null;
  id?: string | number | null;
  ref_no?: string | null;
  generated_date?: string | null;
  user_id?: number | string | null;
  company_name?: string | null;
  company_subtitle?: string | null;
  company_address?: string | null;
  company_phone?: string | null;
  company_email?: string | null;
  employee?: {
    name?: string | null;
    contact?: string | null;
    email?: string | null;
    gen_id?: string | null;
    role_id?: number | null;
    role_name?: string | null;
    designation?: string | null;
    bank_name?: string | null;
    bank_account_no?: string | null;
    bank_ifsc?: string | null;
    payment_mode?: string | null;
  } | null;
  period?: {
    month: number;
    year: number;
    month_name: string;
  } | null;
  attendance_summary?: {
    days_in_month?: number | null;
    present_days?: number | null;
    half_days_count?: number | null;
    paid_leave_days?: number | null;
    unpaid_leave_days?: number | null;
    weekly_off_days?: number | null;
    holiday_days?: number | null;
    payable_days?: number | null;
    late_marks_count?: number | null;
    overtime_hours?: number | null;
  } | null;
  earnings?: {
    base_earned?: number | null;
    allowances?: PayslipLineItem[] | null;
    overtime_earned?: number | null;
    encashment_earned?: number | null;
    gross_total?: number | null;
  } | null;
  deductions?: {
    statutory_deductions?: PayslipLineItem[] | null;
    cash_advance_recovered?: number | null;
    late_deduction_amount?: number | null;
    unpaid_leave_deduction_amount?: number | null;
    total_deductions?: number | null;
  } | null;
  net_salary: number;
  status?: string | null;
  payslip_token?: string | null;
  pdf_url?: string | null;
  ref_fields?: {
    bank_name?: string | null;
    bank_account_no?: string | null;
    bank_ifsc?: string | null;
    payment_mode?: string | null;
  } | null;
}

function fmtMoney(val?: number | null): string {
  const n = Number(val ?? 0);
  if (!Number.isFinite(n)) return '0.00';
  return n.toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function hasText(val: unknown): val is string {
  return typeof val === 'string' && val.trim().length > 0;
}

export const PayslipDocument: React.FC<{ payslip: PayslipDataDTO }> = ({ payslip }) => {
  const emp = payslip.employee || {};
  const refs = payslip.ref_fields || {};

  const bankName = emp.bank_name || refs.bank_name;
  const bankAcct = emp.bank_account_no || refs.bank_account_no;
  const bankIfsc = emp.bank_ifsc || refs.bank_ifsc;
  const paymentMode = emp.payment_mode || refs.payment_mode;
  const designation = emp.designation || emp.role_name;
  const contactOrEmail = emp.email || emp.contact;
  const refLabel = payslip.ref_no || (payslip.id !== null && payslip.id !== undefined ? String(payslip.id) : null);

  // Build dynamic Employee Information pairs (zero fake placeholders)
  const employeeInfoRows: Array<{ label: string; value: React.ReactNode }> = [];
  if (hasText(emp.name)) {
    employeeInfoRows.push({ label: 'Employee Name', value: emp.name });
  }
  if (hasText(emp.gen_id)) {
    employeeInfoRows.push({ label: 'Employee ID / Gen ID', value: emp.gen_id });
  }
  if (hasText(designation)) {
    employeeInfoRows.push({ label: 'Designation / Role', value: designation });
  }
  if (hasText(contactOrEmail)) {
    employeeInfoRows.push({ label: emp.email ? 'Email' : 'Contact', value: contactOrEmail });
  }
  if (hasText(bankName)) {
    employeeInfoRows.push({ label: 'Bank Name', value: bankName });
  }
  if (hasText(bankAcct)) {
    employeeInfoRows.push({ label: 'Bank Account No', value: bankAcct });
  }
  if (hasText(bankIfsc)) {
    employeeInfoRows.push({ label: 'Bank IFSC Code', value: bankIfsc });
  }
  if (hasText(paymentMode)) {
    employeeInfoRows.push({ label: 'Payment Mode', value: paymentMode });
  }
  if (hasText(payslip.status)) {
    employeeInfoRows.push({
      label: 'Record Status',
      value: (
        <span className="inline-block px-2 py-0.5 rounded bg-[#F3F4F6] border border-[#D1D5DB] text-[10px] font-bold uppercase tracking-wider text-[#111827]">
          {payslip.status}
        </span>
      ),
    });
  }
  if (hasText(payslip.period?.month_name)) {
    employeeInfoRows.push({ label: 'Batch Month / Year', value: payslip.period!.month_name });
  }

  // Build dynamic Attendance & Working Days columns
  const att = payslip.attendance_summary;
  const attendanceColumns: Array<{ label: string; value: string | number }> = [];
  if (att) {
    if (att.days_in_month !== null && att.days_in_month !== undefined) {
      attendanceColumns.push({ label: 'CALENDAR DAYS', value: att.days_in_month });
    }
    if (att.present_days !== null && att.present_days !== undefined) {
      attendanceColumns.push({ label: 'PRESENT DAYS', value: att.present_days });
    }
    if (att.half_days_count !== null && att.half_days_count !== undefined && att.half_days_count > 0) {
      attendanceColumns.push({ label: 'HALF DAYS', value: att.half_days_count });
    }
    if (att.paid_leave_days !== null && att.paid_leave_days !== undefined) {
      attendanceColumns.push({ label: 'PAID LEAVES', value: att.paid_leave_days });
    }
    if (att.unpaid_leave_days !== null && att.unpaid_leave_days !== undefined && att.unpaid_leave_days > 0) {
      attendanceColumns.push({ label: 'UNPAID LEAVES', value: att.unpaid_leave_days });
    }
    if (att.weekly_off_days !== null && att.weekly_off_days !== undefined) {
      attendanceColumns.push({ label: 'WEEKLY OFFS', value: att.weekly_off_days });
    }
    if (att.holiday_days !== null && att.holiday_days !== undefined) {
      attendanceColumns.push({ label: 'HOLIDAYS', value: att.holiday_days });
    }
    if (att.late_marks_count !== null && att.late_marks_count !== undefined && att.late_marks_count > 0) {
      attendanceColumns.push({ label: 'LATE MARKS', value: att.late_marks_count });
    }
    if (att.overtime_hours !== null && att.overtime_hours !== undefined) {
      attendanceColumns.push({ label: 'OT HOURS', value: `${att.overtime_hours} hrs` });
    }
    if (att.payable_days !== null && att.payable_days !== undefined) {
      attendanceColumns.push({ label: 'PAYABLE DAYS', value: att.payable_days });
    }
  }

  // Build Earnings & Deductions items
  const earnings = payslip.earnings;
  const deductions = payslip.deductions;

  const earningRows: Array<{ label: string; amount: number }> = [];
  if (earnings) {
    if (earnings.base_earned !== null && earnings.base_earned !== undefined) {
      earningRows.push({ label: 'Basic Wage / Base Pay', amount: Number(earnings.base_earned) });
    }
    if (Array.isArray(earnings.allowances)) {
      for (const item of earnings.allowances) {
        const label = item?.name || item?.label || item?.title;
        const amt = Number(item?.amount ?? item?.value ?? 0);
        if (label) earningRows.push({ label, amount: amt });
      }
    }
    if (earnings.overtime_earned && Number(earnings.overtime_earned) > 0) {
      earningRows.push({ label: 'Overtime Earned', amount: Number(earnings.overtime_earned) });
    }
    if (earnings.encashment_earned && Number(earnings.encashment_earned) > 0) {
      earningRows.push({ label: 'Encashment Earned', amount: Number(earnings.encashment_earned) });
    }
  }

  const deductionRows: Array<{ label: string; amount: number }> = [];
  if (deductions) {
    if (Array.isArray(deductions.statutory_deductions)) {
      for (const item of deductions.statutory_deductions) {
        const label = item?.name || item?.label || item?.title;
        const amt = Number(item?.amount ?? item?.value ?? 0);
        if (label) deductionRows.push({ label, amount: amt });
      }
    }
    if (deductions.cash_advance_recovered && Number(deductions.cash_advance_recovered) > 0) {
      deductionRows.push({ label: 'Cash Advance Recovered', amount: Number(deductions.cash_advance_recovered) });
    }
    if (deductions.late_deduction_amount && Number(deductions.late_deduction_amount) > 0) {
      deductionRows.push({ label: 'Late Deduction', amount: Number(deductions.late_deduction_amount) });
    }
    if (deductions.unpaid_leave_deduction_amount && Number(deductions.unpaid_leave_deduction_amount) > 0) {
      deductionRows.push({ label: 'Unpaid Leave Deduction', amount: Number(deductions.unpaid_leave_deduction_amount) });
    }
  }

  const hasCompensation = Boolean(earnings || deductions);
  const netSalary = Number(payslip.net_salary ?? 0);

  return (
    <>
      <style>{`
        @media print {
          body * {
            visibility: hidden !important;
          }
          #payslip-print-sheet,
          #payslip-print-sheet * {
            visibility: visible !important;
          }
          #payslip-print-sheet {
            position: fixed !important;
            left: 0 !important;
            top: 0 !important;
            width: 100% !important;
            max-width: none !important;
            margin: 0 !important;
            padding: 20px 28px !important;
            border: none !important;
            box-shadow: none !important;
            background: #ffffff !important;
            color: #111827 !important;
          }
        }
      `}</style>

      <div
        id="payslip-print-sheet"
        className="max-w-[850px] mx-auto bg-white text-[#111827] border border-[#D1D5DB] p-6 sm:p-10 shadow-sm rounded-sm"
      >
        {/* Top Header */}
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-4 border-b-[1.5px] border-[#1F2937]">
          <div className="space-y-1">
            {hasText(payslip.company_name) && (
              <h2 className="text-xl font-extrabold tracking-tight uppercase text-[#111827]">
                {payslip.company_name}
              </h2>
            )}
            {hasText(payslip.company_subtitle) && (
              <p className="text-xs font-medium text-[#4B5563]">{payslip.company_subtitle}</p>
            )}
            {hasText(payslip.company_address) && (
              <p className="text-xs text-[#4B5563]">{payslip.company_address}</p>
            )}
            {(hasText(payslip.company_phone) || hasText(payslip.company_email)) && (
              <p className="text-xs text-[#4B5563]">
                {[
                  hasText(payslip.company_phone) ? `Tel: ${payslip.company_phone}` : null,
                  hasText(payslip.company_email) ? `Email: ${payslip.company_email}` : null,
                ]
                  .filter(Boolean)
                  .join(' | ')}
              </p>
            )}
          </div>

          <div className="sm:text-right space-y-0.5 shrink-0">
            <div className="text-sm font-bold tracking-wider uppercase text-[#374151]">
              SALARY PAYSLIP
            </div>
            {hasText(payslip.period?.month_name) && (
              <div className="text-base font-extrabold text-[#111827]">
                {payslip.period!.month_name}
              </div>
            )}
            {refLabel && (
              <div className="text-[11px] text-[#4B5563]">Ref: {refLabel}</div>
            )}
            {hasText(payslip.generated_date) && (
              <div className="text-[11px] text-[#4B5563]">Date: {payslip.generated_date}</div>
            )}
          </div>
        </div>

        {/* Section 1: EMPLOYEE INFORMATION */}
        {employeeInfoRows.length > 0 && (
          <div className="mt-6">
            <h3 className="border-l-[3px] border-[#1F2937] pl-2.5 text-xs font-bold uppercase tracking-wider text-[#111827] mb-3">
              EMPLOYEE INFORMATION
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-10 gap-y-2 text-xs">
              {employeeInfoRows.map((row) => (
                <div
                  key={row.label}
                  className="flex items-center justify-between gap-3 py-1 border-b border-[#E5E7EB]"
                >
                  <span className="text-[#4B5563] font-semibold">{row.label}</span>
                  <span className="text-[#111827] font-medium text-right">{row.value}</span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Section 2: ATTENDANCE & WORKING DAYS RECONCILIATION */}
        {attendanceColumns.length > 0 && (
          <div className="mt-6">
            <h3 className="border-l-[3px] border-[#1F2937] pl-2.5 text-xs font-bold uppercase tracking-wider text-[#111827] mb-3">
              ATTENDANCE &amp; WORKING DAYS RECONCILIATION
            </h3>
            <div className="overflow-x-auto border border-[#D1D5DB]">
              <table className="w-full text-center border-collapse">
                <thead>
                  <tr className="bg-[#F9FAFB] border-b border-[#D1D5DB]">
                    {attendanceColumns.map((col) => (
                      <th
                        key={col.label}
                        className="py-2 px-2.5 text-[10px] font-bold uppercase tracking-wider text-[#4B5563] border-r last:border-r-0 border-[#E5E7EB]"
                      >
                        {col.label}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  <tr className="bg-white">
                    {attendanceColumns.map((col) => (
                      <td
                        key={col.label}
                        className="py-2.5 px-2.5 text-xs font-bold text-[#111827] tabular-nums border-r last:border-r-0 border-[#E5E7EB]"
                      >
                        {col.value}
                      </td>
                    ))}
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Section 3: COMPENSATION & SALARY BREAKDOWN */}
        {hasCompensation && (
          <div className="mt-6">
            <h3 className="border-l-[3px] border-[#1F2937] pl-2.5 text-xs font-bold uppercase tracking-wider text-[#111827] mb-3">
              COMPENSATION &amp; SALARY BREAKDOWN
            </h3>
            <div
              className={`grid grid-cols-1 ${
                earnings && deductions ? 'md:grid-cols-2' : ''
              } border border-[#D1D5DB] border-t-[1.5px] border-t-[#1F2937]`}
            >
              {/* Left: EARNINGS & ALLOWANCES */}
              {earnings && (
                <div className={deductions ? 'md:border-r border-[#D1D5DB] flex flex-col justify-between' : 'flex flex-col justify-between'}>
                  <div>
                    <div className="bg-[#F3F4F6] px-3 py-2 text-[11px] font-bold uppercase tracking-wider text-[#111827] border-b border-[#D1D5DB]">
                      EARNINGS &amp; ALLOWANCES
                    </div>
                    <div className="flex items-center justify-between px-3 py-1.5 text-[10px] font-bold uppercase tracking-wider text-[#4B5563] bg-[#F9FAFB] border-b border-[#E5E7EB]">
                      <span>ITEM DESCRIPTION</span>
                      <span>AMOUNT (RS.)</span>
                    </div>
                    <div className="divide-y divide-[#E5E7EB] text-xs">
                      {earningRows.length > 0 ? (
                        earningRows.map((row, i) => (
                          <div key={`${row.label}-${i}`} className="flex items-center justify-between px-3 py-2">
                            <span className="text-[#111827]">{row.label}</span>
                            <span className="font-medium text-[#111827] tabular-nums">
                              {fmtMoney(row.amount)}
                            </span>
                          </div>
                        ))
                      ) : (
                        <div className="px-3 py-2.5 text-[#6B7280] italic">No earnings recorded</div>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center justify-between px-3 py-2.5 bg-[#F9FAFB] border-t border-[#D1D5DB] text-xs font-bold text-[#111827]">
                    <span>TOTAL GROSS EARNINGS (A):</span>
                    <span className="tabular-nums">Rs. {fmtMoney(earnings.gross_total ?? 0)}</span>
                  </div>
                </div>
              )}

              {/* Right: DEDUCTIONS & RECOVERIES */}
              {deductions && (
                <div className="flex flex-col justify-between border-t md:border-t-0 border-[#D1D5DB]">
                  <div>
                    <div className="bg-[#F3F4F6] px-3 py-2 text-[11px] font-bold uppercase tracking-wider text-[#111827] border-b border-[#D1D5DB]">
                      DEDUCTIONS &amp; RECOVERIES
                    </div>
                    <div className="flex items-center justify-between px-3 py-1.5 text-[10px] font-bold uppercase tracking-wider text-[#4B5563] bg-[#F9FAFB] border-b border-[#E5E7EB]">
                      <span>ITEM DESCRIPTION</span>
                      <span>AMOUNT (RS.)</span>
                    </div>
                    <div className="divide-y divide-[#E5E7EB] text-xs">
                      {deductionRows.length > 0 ? (
                        deductionRows.map((row, i) => (
                          <div key={`${row.label}-${i}`} className="flex items-center justify-between px-3 py-2">
                            <span className="text-[#111827]">{row.label}</span>
                            <span className="font-medium text-[#111827] tabular-nums">
                              {fmtMoney(row.amount)}
                            </span>
                          </div>
                        ))
                      ) : (
                        <div className="px-3 py-2.5 text-[#6B7280] italic">No deductions applicable</div>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center justify-between px-3 py-2.5 bg-[#F9FAFB] border-t border-[#D1D5DB] text-xs font-bold text-[#111827]">
                    <span>TOTAL DEDUCTIONS (B):</span>
                    <span className="tabular-nums">Rs. {fmtMoney(deductions.total_deductions ?? 0)}</span>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Section 4: NET SALARY PAYABLE */}
        <div className="bg-[#F3F4F6] border border-[#D1D5DB] px-5 py-4 mt-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-1">
            <div className="text-xs font-extrabold uppercase tracking-wider text-[#111827]">
              NET SALARY PAYABLE: (A - B)
            </div>
            <div className="text-xs italic text-[#4B5563]">
              {numberToIndianWords(netSalary)}
            </div>
          </div>
          <div className="sm:text-right shrink-0 space-y-0.5">
            <div className="text-xl font-extrabold text-[#111827] tabular-nums">
              Rs. {fmtMoney(netSalary)}
            </div>
            {hasText(payslip.status) && (
              <div className="text-[10px] font-bold uppercase tracking-wider text-[#374151]">
                Payment Status: {payslip.status}
              </div>
            )}
          </div>
        </div>

        {/* Section 5: Signatures & Footer */}
        <div className="mt-12 grid grid-cols-2 gap-12 text-xs">
          <div className="border-t border-dashed border-[#9CA3AF] pt-1.5 font-semibold text-[#374151]">
            Employee Signature
          </div>
          <div className="border-t border-dashed border-[#9CA3AF] pt-1.5 font-semibold text-[#374151] text-right">
            Employer / Authorised Signatory
          </div>
        </div>

        <p className="mt-6 text-center text-[11px] italic text-[#6B7280]">
          This is a computer-generated salary slip. No physical signature is required.
        </p>
      </div>
    </>
  );
};
