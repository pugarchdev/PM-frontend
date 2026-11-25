import React, { useState, useEffect, useRef } from 'react';
import {
  DollarSign,
  AlertTriangle,
  TrendingUp,
  ShieldAlert,
  Plus,
  ArrowUpRight,
  PieChart,
  CheckCircle2,
  Lock,
  Pencil,
  Loader2,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { apiFetch } from '../lib/api.ts';
import { BudgetHealthData } from '../types.ts';
import { useProjectBudgetQuery, invalidateProjectQueries } from '../lib/queries.ts';
import { queryClient } from '../lib/queryClient.ts';
import { formatCurrency, CURRENCY_SYMBOL } from '../lib/currency.ts';

interface ProjectBudgetTabProps {
  projectId: string;
  projectName: string;
}

export const ProjectBudgetTab: React.FC<ProjectBudgetTabProps> = ({ projectId, projectName }) => {
  const { currentUser, isCEO, isCTO, isUnrestricted, isProjectOwner, canAccessBudget } = useAuth();
  const canEditBudget = isCEO || isCTO || isUnrestricted;

  const {
    data: budgetData = null,
    isLoading: loading,
    error: budgetError,
    refetch: fetchBudget,
  } = useProjectBudgetQuery(projectId, canAccessBudget ? currentUser?.id : undefined);
  const [mutationError, setMutationError] = useState<string | null>(null);
  const error = mutationError || (budgetError ? (budgetError as Error).message : null);

  // Record Spend Modal
  const [showSpendModal, setShowSpendModal] = useState(false);
  const [spendAmount, setSpendAmount] = useState<string>('');
  const [spendPhaseId, setSpendPhaseId] = useState<string>('');
  const [spendDescription, setSpendDescription] = useState<string>('');
  const [submittingSpend, setSubmittingSpend] = useState(false);

  // Edit Budget Modal (CEO & CTO)
  const [showEditBudgetModal, setShowEditBudgetModal] = useState(false);
  const [editPlannedBudget, setEditPlannedBudget] = useState<string>('');
  const [editContingency, setEditContingency] = useState<string>('');
  const [submittingBudget, setSubmittingBudget] = useState(false);
  const [editBudgetError, setEditBudgetError] = useState<string | null>(null);

  const submittingRef = useRef(false);

  const openEditBudgetModal = () => {
    if (!budgetData) return;
    setEditPlannedBudget(String(budgetData.plannedBudget ?? 0));
    setEditContingency(String(budgetData.contingency ?? 0));
    setEditBudgetError(null);
    setShowEditBudgetModal(true);
  };

  const handleSaveBudget = async (e: React.FormEvent) => {
    e.preventDefault();
    const plannedNum = parseFloat(editPlannedBudget);
    const contingencyNum = parseFloat(editContingency || '0');
    if (isNaN(plannedNum) || plannedNum < 0) {
      setEditBudgetError('Planned budget must be 0 or greater.');
      return;
    }
    if (isNaN(contingencyNum) || contingencyNum < 0) {
      setEditBudgetError('Contingency must be 0 or greater.');
      return;
    }
    if (submittingBudget) return;

    try {
      setSubmittingBudget(true);
      setEditBudgetError(null);
      const res = await apiFetch(`/api/projects/${projectId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          plannedBudget: plannedNum,
          contingency: contingencyNum,
        }),
      });

      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || 'Failed to update project budget');
      }

      setShowEditBudgetModal(false);
      invalidateProjectQueries(queryClient, currentUser?.id, projectId, { budget: true, charter: true });
    } catch (err: any) {
      setEditBudgetError(err.message || 'Failed to update project budget');
    } finally {
      setSubmittingBudget(false);
    }
  };

  const handleRecordSpend = async (e: React.FormEvent) => {
    e.preventDefault();
    const amountNum = parseFloat(spendAmount);
    if (!amountNum || amountNum <= 0) {
      alert('Please enter a valid positive spend amount');
      return;
    }
    if (submittingRef.current || submittingSpend) return;
    submittingRef.current = true;

    try {
      setSubmittingSpend(true);
      const res = await apiFetch(`/api/projects/${projectId}/budget/spend`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          amount: amountNum,
          phaseId: spendPhaseId || undefined,
          description: spendDescription.trim() || undefined,
        }),
      });

      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || 'Failed to record spend');
      }

      setShowSpendModal(false);
      setSpendAmount('');
      setSpendDescription('');
      setSpendPhaseId('');
      invalidateProjectQueries(queryClient, currentUser?.id, projectId, { budget: true });
    } catch (err: any) {
      alert(err.message || 'Failed to record spend');
    } finally {
      submittingRef.current = false;
      setSubmittingSpend(false);
    }
  };

  // RBAC GATING: Budget restricted to authorized roles (CEO, HR, CTO, or view_budget)
  if (!canAccessBudget) {
    return (
      <div className="p-8 rounded-2xl bg-[#FBF9F4] border border-[#E8E2D5] text-center space-y-4 max-w-lg mx-auto my-8">
        <div className="w-12 h-12 rounded-2xl bg-[#F6EADB] border border-[#ECD8C3] flex items-center justify-center mx-auto text-[#C85A32]">
          <Lock className="w-6 h-6" />
        </div>
        <h3 className="font-serif font-bold text-base text-[#231E1B]">
          Confidential Budget Information
        </h3>
        <p className="text-xs text-[#70685F] leading-relaxed">
          Financial data, contingency funds, and spend metrics are restricted to Project Owners and Executive Leadership (CEO).
        </p>
      </div>
    );
  }

  if (loading) {
    return <div className="py-20 text-center text-xs text-[#70685F]">Loading project budget analysis...</div>;
  }

  if (error) {
    return (
      <div className="p-6 rounded-xl bg-[#FDF2F2] border border-[#F8D7D7] text-xs text-[#991B1B] text-center">
        {error}
      </div>
    );
  }

  if (!budgetData) return null;

  return (
    <div className="space-y-6">
      {/* 90% Threshold Alert Banner */}
      {budgetData.isWarning90Percent && (
        <div className="p-4 rounded-2xl bg-[#FFF8E6] border border-[#FEE29A] flex items-start gap-3 text-[#92400E]">
          <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5 text-[#D97706]" />
          <div>
            <h4 className="font-serif font-bold text-sm">Budget Threshold Warning (≥ 90%)</h4>
            <p className="text-xs mt-0.5 leading-relaxed">
              Spend to date ({formatCurrency(budgetData.spendToDate)}) has surpassed 90% of the planned baseline budget ({formatCurrency(budgetData.plannedBudget)}). Contingency reserve activation or CEO budget revision is recommended.
            </p>
          </div>
        </div>
      )}

      {/* Header Actions */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-2 border-b border-[#E8E2D5]">
        <div>
          <h3 className="font-serif font-bold text-sm sm:text-base text-[#231E1B]">Financial Control &amp; Budget</h3>
          <p className="text-xs text-[#70685F]">
            Baseline allocation, linear planned spend marker, and phase level expenditure
          </p>
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 w-full sm:w-auto">
          {canEditBudget && (
            <button
              id="btn-edit-budget"
              onClick={openEditBudgetModal}
              className="w-full sm:w-auto px-4 py-2.5 rounded-xl border border-[#DDD6C8] bg-white hover:bg-[#FAF7F2] active:scale-95 text-[#231E1B] text-xs font-semibold flex items-center justify-center gap-1.5 shadow-2xs transition-all cursor-pointer min-h-[44px]"
            >
              <Pencil className="w-3.5 h-3.5 text-[#C85A32]" />
              Edit Budget
            </button>
          )}
          {(isCEO || isCTO || isUnrestricted || isProjectOwner) && (
            <button
              id="btn-record-spend"
              onClick={() => setShowSpendModal(true)}
              className="w-full sm:w-auto px-4 py-2.5 rounded-xl bg-[#C85A32] hover:bg-[#A63C1E] active:scale-95 text-white text-xs font-semibold flex items-center justify-center gap-1.5 shadow-xs transition-transform cursor-pointer min-h-[44px]"
            >
              <Plus className="w-4 h-4" />
              Record Spend
            </button>
          )}
        </div>
      </div>

      {/* Core KPI Metrics Grid */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3.5">
        <div className="p-3.5 sm:p-4 rounded-2xl bg-white border border-[#E8E2D5] shadow-2xs">
          <div className="text-[10px] sm:text-[11px] font-bold text-[#70685F] uppercase tracking-wider">Planned Budget</div>
          <div className="text-lg sm:text-xl font-serif font-bold text-[#231E1B] mt-1">
            {formatCurrency(budgetData.plannedBudget)}
          </div>
          <div className="text-[10px] sm:text-[11px] text-[#70685F] mt-0.5 truncate">
            + {formatCurrency(budgetData.contingency)} cont.
          </div>
        </div>

        <div className="p-3.5 sm:p-4 rounded-2xl bg-white border border-[#E8E2D5] shadow-2xs">
          <div className="text-[10px] sm:text-[11px] font-bold text-[#70685F] uppercase tracking-wider">Spend to Date</div>
          <div className="text-lg sm:text-xl font-serif font-bold text-[#C85A32] mt-1">
            {formatCurrency(budgetData.spendToDate)}
          </div>
          <div className="text-[10px] sm:text-[11px] text-[#70685F] mt-0.5">
            {budgetData.spendPercent}% of planned
          </div>
        </div>

        <div className="p-3.5 sm:p-4 rounded-2xl bg-white border border-[#E8E2D5] shadow-2xs">
          <div className="text-[10px] sm:text-[11px] font-bold text-[#70685F] uppercase tracking-wider">Remaining Funds</div>
          <div className="text-lg sm:text-xl font-serif font-bold text-[#526E55] mt-1">
            {formatCurrency(budgetData.remaining)}
          </div>
          <div className="text-[10px] sm:text-[11px] text-[#70685F] mt-0.5 truncate">
            Total: {formatCurrency(budgetData.totalBudget)}
          </div>
        </div>

        <div className="p-3.5 sm:p-4 rounded-2xl bg-white border border-[#E8E2D5] shadow-2xs">
          <div className="text-[10px] sm:text-[11px] font-bold text-[#70685F] uppercase tracking-wider">Planned vs Actual</div>
          <div
            className={`text-lg sm:text-xl font-serif font-bold mt-1 ${
              budgetData.variance <= 0 ? 'text-[#526E55]' : 'text-[#991B1B]'
            }`}
          >
            {budgetData.variance > 0 ? `+${formatCurrency(budgetData.variance)}` : formatCurrency(budgetData.variance)}
          </div>
          <div className="text-[10px] sm:text-[11px] text-[#70685F] mt-0.5 truncate">
            {budgetData.variance <= 0 ? 'Under pace' : 'Over pace'}
          </div>
        </div>
      </div>

      {/* Plan Marker Progression Bar */}
      <div className="p-4 sm:p-5 rounded-2xl bg-white border border-[#E8E2D5] shadow-2xs space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 text-xs">
          <div className="flex items-center gap-2">
            <span className="font-serif font-bold text-xs sm:text-sm text-[#231E1B]">Schedule vs Spend Progress</span>
            <span className="text-[10px] sm:text-[11px] text-[#70685F]">(Plan Marker: {budgetData.planPercent}%)</span>
          </div>
          <div className="text-[11px] sm:text-xs text-[#70685F]">
            Expected spend: <strong className="text-[#231E1B]">{formatCurrency(budgetData.plannedSpendToDate)}</strong>
          </div>
        </div>

        {/* Multi-layered track */}
        <div className="relative w-full h-4 bg-[#F2EDE2] rounded-full overflow-hidden">
          {/* Actual Spend Fill */}
          <div
            className={`h-full rounded-full transition-all ${
              budgetData.isWarning90Percent ? 'bg-[#D97706]' : 'bg-[#C85A32]'
            }`}
            style={{ width: `${Math.min(100, budgetData.spendPercent)}%` }}
          />

          {/* Planned Progression Marker Line */}
          <div
            className="absolute top-0 bottom-0 w-1 bg-[#231E1B] shadow-sm z-10"
            style={{ left: `${Math.min(100, budgetData.planPercent)}%` }}
            title={`Schedule Plan Marker: ${budgetData.planPercent}%`}
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] sm:text-[11px] text-[#70685F] pt-1">
          <div className="flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-[#C85A32]" />
            <span>Actual Spend ({budgetData.spendPercent}%)</span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="w-1.5 h-3 bg-[#231E1B] rounded-xs" />
            <span>Linear Schedule Marker ({budgetData.planPercent}%)</span>
          </div>
        </div>
      </div>

      {/* Phase Spend Breakdown */}
      <div className="bg-white rounded-2xl border border-[#E8E2D5] shadow-2xs overflow-hidden">
        <div className="px-4 sm:px-5 py-3 sm:py-3.5 bg-[#FBF9F4] border-b border-[#E8E2D5]">
          <h4 className="font-serif font-bold text-xs sm:text-sm text-[#231E1B]">Phase Budget Allocations</h4>
          <p className="text-[10px] sm:text-[11px] text-[#70685F]">Expenditure tracked by project execution phase</p>
        </div>

        <div className="divide-y divide-[#E8E2D5]">
          {budgetData.phases.map((ph) => (
            <div key={ph.id} className="p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="space-y-1 sm:w-1/3">
                <div className="flex items-center gap-2">
                  <span className="text-xs sm:text-sm font-bold text-[#231E1B]">{ph.name}</span>
                  {ph.isWarning90Percent && (
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#FEF3C7] text-[#92400E]">
                      ≥ 90%
                    </span>
                  )}
                </div>
                <div className="text-[10px] sm:text-[11px] text-[#70685F]">
                  {new Date(ph.plannedStart).toLocaleDateString()} – {new Date(ph.plannedEnd).toLocaleDateString()}
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2 sm:gap-4 sm:w-1/2 text-xs bg-[#FAF7F2] sm:bg-transparent p-2.5 sm:p-0 rounded-xl">
                <div>
                  <div className="text-[9px] sm:text-[10px] text-[#70685F] uppercase font-bold">Planned</div>
                  <div className="font-semibold text-xs sm:text-sm text-[#231E1B]">{formatCurrency(ph.plannedBudget)}</div>
                </div>
                <div>
                  <div className="text-[9px] sm:text-[10px] text-[#70685F] uppercase font-bold">Spent</div>
                  <div className="font-semibold text-xs sm:text-sm text-[#C85A32]">{formatCurrency(ph.spendToDate)}</div>
                </div>
                <div>
                  <div className="text-[9px] sm:text-[10px] text-[#70685F] uppercase font-bold">Remaining</div>
                  <div className="font-semibold text-xs sm:text-sm text-[#526E55]">{formatCurrency(ph.remaining)}</div>
                </div>
              </div>

              <div className="sm:w-1/6 flex items-center justify-end">
                <span className="text-xs font-bold px-2.5 py-1 rounded-lg bg-[#F5F1E8] text-[#554E44]">
                  {ph.spendPercent}%
                </span>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Record Spend Modal / Bottom Sheet */}
      {showSpendModal && (
        <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4 animate-in fade-in duration-200">
          <div className="w-full max-w-md bg-white rounded-t-3xl sm:rounded-3xl p-5 sm:p-6 shadow-2xl border-t sm:border border-[#EAE3D5] space-y-4 max-h-[92vh] overflow-y-auto animate-in slide-in-from-bottom-4 sm:zoom-in-95 duration-200">
            <div className="w-12 h-1.5 bg-[#DDD6C8] rounded-full mx-auto sm:hidden" />

            <div>
              <h3 className="font-serif font-bold text-base sm:text-lg text-[#231E1B]">Record Actual Spend</h3>
              <p className="text-xs text-[#70685F]">
                Log project expenditures against budget and phase allocations.
              </p>
            </div>

            <form onSubmit={handleRecordSpend} className="space-y-3.5">
              <div>
                <label className="block text-xs font-semibold text-[#231E1B] mb-1">
                  Spend Amount ({CURRENCY_SYMBOL}) *
                </label>
                <input
                  type="number"
                  step="0.01"
                  required
                  value={spendAmount}
                  onChange={(e) => setSpendAmount(e.target.value)}
                  placeholder="e.g. 1500"
                  className="w-full bg-[#FAF7F2] border border-[#DDD6C8] rounded-xl px-3.5 py-2.5 text-xs sm:text-sm text-[#231E1B] focus:outline-hidden focus:ring-1 focus:ring-[#C85A32] min-h-[44px]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#231E1B] mb-1">
                  Allocate to Phase (Optional)
                </label>
                <select
                  value={spendPhaseId}
                  onChange={(e) => setSpendPhaseId(e.target.value)}
                  className="w-full bg-[#FAF7F2] border border-[#DDD6C8] rounded-xl px-3.5 py-2.5 text-xs sm:text-sm text-[#231E1B] focus:outline-hidden focus:ring-1 focus:ring-[#C85A32] min-h-[44px]"
                >
                  <option value="">-- Project Level / General --</option>
                  {budgetData.phases.map((ph) => (
                    <option key={ph.id} value={ph.id}>
                      {ph.name} (Planned: {formatCurrency(ph.plannedBudget)})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#231E1B] mb-1">
                  Description / Invoice Note
                </label>
                <input
                  type="text"
                  value={spendDescription}
                  onChange={(e) => setSpendDescription(e.target.value)}
                  placeholder="e.g. Contractor milestone disbursement"
                  className="w-full bg-[#FAF7F2] border border-[#DDD6C8] rounded-xl px-3.5 py-2.5 text-xs sm:text-sm text-[#231E1B] focus:outline-hidden focus:ring-1 focus:ring-[#C85A32] min-h-[44px]"
                />
              </div>

              <div className="flex flex-col-reverse sm:flex-row justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowSpendModal(false)}
                  className="w-full sm:w-auto px-4 py-2.5 rounded-xl border border-[#DDD6C8] text-xs font-semibold text-[#70685F] hover:bg-[#EDE7DC] active:scale-95 transition-all cursor-pointer min-h-[44px]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submittingSpend}
                  className="w-full sm:w-auto px-5 py-2.5 rounded-xl bg-[#C85A32] text-white text-xs font-semibold hover:bg-[#A63C1E] active:scale-95 transition-all shadow-xs cursor-pointer min-h-[44px] flex items-center justify-center gap-1.5 disabled:opacity-60 disabled:cursor-not-allowed"
                >
                  {submittingSpend && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  {submittingSpend ? 'Recording...' : 'Record Spend'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      {/* Edit Budget Modal (CEO & CTO) */}
      {showEditBudgetModal && (
        <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4 animate-in fade-in duration-200">
          <div className="w-full max-w-md bg-white rounded-t-3xl sm:rounded-3xl p-5 sm:p-6 shadow-2xl border-t sm:border border-[#EAE3D5] space-y-4 max-h-[92vh] overflow-y-auto animate-in slide-in-from-bottom-4 sm:zoom-in-95 duration-200">
            <div className="w-12 h-1.5 bg-[#DDD6C8] rounded-full mx-auto sm:hidden" />

            <div>
              <h3 className="font-serif font-bold text-base sm:text-lg text-[#231E1B]">Edit Project Budget</h3>
              <p className="text-xs text-[#70685F]">
                Update planned baseline budget and contingency reserve for {projectName}.
              </p>
            </div>

            {editBudgetError && (
              <div className="p-3 rounded-xl bg-[#FDF2F2] border border-[#F8D7D7] text-xs text-[#991B1B]">
                {editBudgetError}
              </div>
            )}

            <form onSubmit={handleSaveBudget} className="space-y-3.5">
              <div>
                <label className="block text-xs font-semibold text-[#231E1B] mb-1">
                  Planned Budget ({CURRENCY_SYMBOL}) *
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  required
                  value={editPlannedBudget}
                  onChange={(e) => setEditPlannedBudget(e.target.value)}
                  placeholder="e.g. 500000"
                  className="w-full bg-[#FAF7F2] border border-[#DDD6C8] rounded-xl px-3.5 py-2.5 text-xs sm:text-sm text-[#231E1B] focus:outline-hidden focus:ring-1 focus:ring-[#C85A32] min-h-[44px]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#231E1B] mb-1">
                  Contingency Reserve ({CURRENCY_SYMBOL}) *
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  required
                  value={editContingency}
                  onChange={(e) => setEditContingency(e.target.value)}
                  placeholder="e.g. 50000"
                  className="w-full bg-[#FAF7F2] border border-[#DDD6C8] rounded-xl px-3.5 py-2.5 text-xs sm:text-sm text-[#231E1B] focus:outline-hidden focus:ring-1 focus:ring-[#C85A32] min-h-[44px]"
                />
              </div>

              <div className="p-3 rounded-xl bg-[#FAF7F2] border border-[#EAE3D5] flex items-center justify-between text-xs">
                <span className="text-[#70685F] font-medium">Total Authorized Budget</span>
                <span className="font-bold text-[#231E1B]">
                  {formatCurrency((parseFloat(editPlannedBudget || '0') || 0) + (parseFloat(editContingency || '0') || 0))}
                </span>
              </div>

              <div className="flex flex-col-reverse sm:flex-row justify-end gap-2 pt-2">
                <button
                  type="button"
                  disabled={submittingBudget}
                  onClick={() => setShowEditBudgetModal(false)}
                  className="w-full sm:w-auto px-4 py-2.5 rounded-xl border border-[#DDD6C8] text-xs font-semibold text-[#70685F] hover:bg-[#EDE7DC] active:scale-95 transition-all cursor-pointer min-h-[44px] disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submittingBudget}
                  className="w-full sm:w-auto px-5 py-2.5 rounded-xl bg-[#C85A32] text-white text-xs font-semibold hover:bg-[#A63C1E] active:scale-95 transition-all shadow-xs cursor-pointer min-h-[44px] flex items-center justify-center gap-1.5 disabled:opacity-50"
                >
                  {submittingBudget && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  {submittingBudget ? 'Saving...' : 'Save Budget'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
