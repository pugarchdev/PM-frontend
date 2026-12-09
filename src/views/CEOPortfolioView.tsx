import React, { useState, useEffect } from 'react';
import {
  Briefcase,
  TrendingUp,
  AlertTriangle,
  AlertOctagon,
  CheckCircle2,
  DollarSign,
  ChevronRight,
  Filter,
  ArrowUpRight,
  ShieldAlert,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { apiFetch } from '../lib/api.ts';
import { useCEOPortfolioQuery } from '../lib/queries.ts';
import { StatusBadge } from '../components/StatusBadge.tsx';
import { CEOPortfolioKPIs, CEOPortfolioProject } from '../types.ts';
import { formatCurrency } from '../lib/currency.ts';

interface CEOPortfolioViewProps {
  onSelectProject: (projectId: string) => void;
}

export const CEOPortfolioView: React.FC<CEOPortfolioViewProps> = ({ onSelectProject }) => {
  const { currentUser, isCEO } = useAuth();
  const {
    data: portfolioData,
    isLoading: loading,
    error: portfolioError,
  } = useCEOPortfolioQuery(currentUser?.id, isCEO);

  const kpis = portfolioData?.kpis || null;
  const projects = portfolioData?.projects || [];
  const error = portfolioError ? (portfolioError as Error).message : null;
  const [activeFilter, setActiveFilter] = useState<string>('ALL');

  const filteredProjects = projects.filter((p) => {
    if (activeFilter === 'ALL') return true;
    if (activeFilter === 'ON_TRACK') return p.status === 'ON_TRACK';
    if (activeFilter === 'AT_RISK') return p.status === 'AT_RISK';
    if (activeFilter === 'OFF_TRACK') return p.status === 'OFF_TRACK';
    if (activeFilter === 'FINANCIAL_CONCERN') return p.isWarning90Percent || p.isOverBudget;
    if (activeFilter === 'CRITICAL') return p.criticalIssuesCount > 0;
    return true;
  });

  return (
    <div className="space-y-3.5 sm:space-y-4 pb-20 sm:pb-24 max-w-full overflow-hidden sm:overflow-visible">
      {/* Header Banner - Compact & Simplified */}
      <div className="py-3 px-4 sm:py-3.5 sm:px-5 rounded-xl crest-surface text-ink flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1.5 sm:gap-4">
        <div className="min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <h2 className="text-base sm:text-lg font-bold tracking-tight text-ink">
              Portfolio Health &amp; Capital Allocation
            </h2>
            <div className="flex items-center gap-1.5">
              <span className="text-[10px] uppercase font-bold tracking-wider px-2.5 py-0.5 rounded-full bg-surface-subtle text-ink border border-line">
                Executive Command
              </span>
              <span className="text-[10px] uppercase font-bold tracking-wider px-2.5 py-0.5 rounded-full bg-accent-soft text-brand border border-brand/35">
                CEO Dashboard
              </span>
            </div>
          </div>
          <p className="text-[11px] sm:text-xs text-muted mt-1 max-w-2xl leading-normal">
            Consolidated oversight across active initiatives, financial burn rates, schedule variance, and critical risk escalations.
          </p>
        </div>
      </div>

      {loading ? (
        <div role="status" aria-label="Loading CEO portfolio intelligence" className="space-y-4 animate-pulse">
          {/* KPI Summary Skeleton Cards */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3.5">
            {Array.from({ length: 4 }).map((_, idx) => (
              <div
                key={idx}
                className="p-3.5 sm:p-4 rounded-2xl bg-surface border border-line space-y-2.5"
              >
                <div className="h-3 w-24 rounded bg-surface-subtle" />
                <div className="h-7 w-20 rounded-lg bg-surface-subtle" />
                <div className="h-2.5 w-32 rounded bg-surface-subtle" />
              </div>
            ))}
          </div>

          {/* Filter Strip Skeleton */}
          <div className="flex items-center gap-2 overflow-hidden">
            {Array.from({ length: 5 }).map((_, idx) => (
              <div
                key={idx}
                className="h-9 w-24 rounded-full bg-surface border border-line shrink-0"
              />
            ))}
          </div>

          {/* Portfolio Project Rows Skeleton */}
          <div className="space-y-3">
            {Array.from({ length: 3 }).map((_, idx) => (
              <div
                key={idx}
                className="p-4 sm:p-5 rounded-2xl bg-surface border border-line space-y-3"
              >
                <div className="flex items-center justify-between gap-4">
                  <div className="space-y-2 flex-1 min-w-0">
                    <div className="flex items-center gap-2.5">
                      <div className="h-4 w-44 rounded bg-surface-subtle" />
                      <div className="h-5 w-16 rounded-full bg-surface-subtle" />
                    </div>
                    <div className="h-3 w-3/4 rounded bg-surface-subtle" />
                  </div>
                  <div className="hidden sm:flex items-center gap-4 shrink-0">
                    <div className="h-8 w-24 rounded-lg bg-surface-subtle" />
                    <div className="h-8 w-20 rounded-lg bg-surface-subtle" />
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                  <div className="h-2 rounded-full bg-surface-subtle" />
                  <div className="h-2 rounded-full bg-surface-subtle" />
                </div>
              </div>
            ))}
          </div>
          <span className="sr-only">Loading CEO portfolio intelligence...</span>
        </div>
      ) : error ? (
        <div className="p-4 sm:p-6 rounded-2xl bg-[#FDF2F2] border border-[#F8D7D7] text-xs text-[#991B1B] text-center">
          {error}
        </div>
      ) : kpis ? (
        <>
          {/* High-Level KPI Summary Cards */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3.5">
            <div className="p-3.5 sm:p-4 rounded-2xl bg-surface border border-line shadow-2xs flex flex-col justify-between">
              <div className="text-[10px] sm:text-[11px] font-bold text-muted uppercase tracking-wider truncate">
                Active Initiatives
              </div>
              <div className="text-xl sm:text-2xl font-display font-bold text-ink mt-1">
                {kpis.totalProjects}
              </div>
              <div className="flex items-center gap-1.5 text-[10px] sm:text-[11px] text-muted mt-1 truncate">
                <span className="text-[#2D5A34] font-semibold">{kpis.onTrackCount} on track</span>
                <span>&bull;</span>
                <span className="text-[#991B1B] font-semibold">{kpis.offTrackCount} off track</span>
              </div>
            </div>

            <div className="p-3.5 sm:p-4 rounded-2xl bg-surface border border-line shadow-2xs flex flex-col justify-between">
              <div className="text-[10px] sm:text-[11px] font-bold text-muted uppercase tracking-wider truncate">
                <span className="lg:hidden">Portfolio Capital</span>
                <span className="hidden lg:inline">Committed Portfolio Capital</span>
              </div>
              <div className="text-xl sm:text-2xl font-display font-bold text-ink mt-1">
                {formatCurrency(kpis.totalPortfolioFunds)}
              </div>
              <div className="text-[10px] sm:text-[11px] text-muted mt-1 truncate">
                <span className="lg:hidden">({formatCurrency(kpis.totalContingency)} reserved)</span>
                <span className="hidden lg:inline">({formatCurrency(kpis.totalContingency)} reserved contingency)</span>
              </div>
            </div>

            <div className="p-3.5 sm:p-4 rounded-2xl bg-surface border border-line shadow-2xs flex flex-col justify-between">
              <div className="text-[10px] sm:text-[11px] font-bold text-muted uppercase tracking-wider truncate">
                Portfolio Spend
              </div>
              <div className="text-xl sm:text-2xl font-display font-bold text-accent mt-1">
                {formatCurrency(kpis.totalSpend)}
              </div>
              <div className="text-[10px] sm:text-[11px] text-muted mt-1 truncate">
                <span className="lg:hidden">{kpis.overallSpendPercent}% &bull; {formatCurrency(kpis.portfolioRemaining)} rem</span>
                <span className="hidden lg:inline">{kpis.overallSpendPercent}% utilized &bull; {formatCurrency(kpis.portfolioRemaining)} remaining</span>
              </div>
            </div>

            <div className="p-3.5 sm:p-4 rounded-2xl bg-surface border border-line shadow-2xs flex flex-col justify-between">
              <div className="text-[10px] sm:text-[11px] font-bold text-muted uppercase tracking-wider truncate">
                Risk Escalations
              </div>
              <div className="text-xl sm:text-2xl font-display font-bold text-[#991B1B] mt-1">
                {kpis.totalCriticalIssues} Critical
              </div>
              <div className="text-[10px] sm:text-[11px] text-muted mt-1 truncate">
                <span className="lg:hidden">+{kpis.totalHighRisks} High-risk conditions</span>
                <span className="hidden lg:inline">+{kpis.totalHighRisks} High-risk conditions open</span>
              </div>
            </div>
          </div>

          {/* Filter — compact select on mobile, pills on desktop */}
          <div className="flex items-center gap-2 pt-1">
            <Filter className="w-3.5 h-3.5 text-accent sm:text-muted shrink-0" />
            <span className="hidden sm:inline text-xs font-semibold text-ink">Filter:</span>
            {/* Mobile select */}
            <select
              className="sm:hidden flex-1 px-3 py-2 rounded-full border border-line-strong bg-surface text-xs font-semibold text-ink focus:outline-none min-h-[36px] cursor-pointer"
              value={activeFilter}
              onChange={(e) => setActiveFilter(e.target.value)}
            >
              <option value="ALL">All ({projects.length})</option>
              <option value="OFF_TRACK">Off Track ({kpis.offTrackCount})</option>
              <option value="AT_RISK">At Risk ({kpis.atRiskCount})</option>
              <option value="FINANCIAL_CONCERN">Financial Concern (=90%)</option>
              <option value="CRITICAL">Critical Issues ({kpis.totalCriticalIssues})</option>
            </select>
            {/* Desktop chips */}
            <div className="hidden sm:flex items-center gap-1.5 text-xs overflow-x-auto no-scrollbar pb-1">
              {[
                { id: 'ALL', label: `All (${projects.length})` },
                { id: 'OFF_TRACK', label: `Off Track (${kpis.offTrackCount})` },
                { id: 'AT_RISK', label: `At Risk (${kpis.atRiskCount})` },
                { id: 'FINANCIAL_CONCERN', label: 'Financial Concern (=90%)' },
                { id: 'CRITICAL', label: `Critical Issues (${kpis.totalCriticalIssues})` },
              ].map((btn) => (
                <button
                  key={btn.id}
                  onClick={() => setActiveFilter(btn.id)}
                  className={`px-3 py-1.5 rounded-xl font-semibold border transition-all cursor-pointer whitespace-nowrap min-h-[36px] sm:min-h-[40px] shrink-0 active:scale-95 flex items-center justify-center ${
                    activeFilter === btn.id
                      ? 'bg-accent-soft text-ink border-[#A8245B]/50'
                      : 'bg-surface text-muted border-line hover:bg-surface-subtle hover:text-ink'
                  }`}
                >
                  {btn.label}
                </button>
              ))}
            </div>
          </div>

          {/* Projects Table / Cards */}
          <div className="space-y-3">
            {filteredProjects.map((p) => (
              <div
                key={p.id}
                onClick={() => onSelectProject(p.id)}
                className="p-5 rounded-2xl bg-surface border border-line hover:border-accent/60 transition-all shadow-2xs hover:shadow-xs cursor-pointer space-y-4"
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <h3 className="font-display font-bold text-base text-ink hover:text-accent transition-colors">
                        {p.name}
                      </h3>
                      <StatusBadge status={p.status} />
                      {p.isOverridden && (
                        <span className="text-[10px] px-2 py-0.5 rounded-full bg-[#FEF3C7] text-[#92400E] font-bold">
                          Override
                        </span>
                      )}
                      {p.isWarning90Percent && (
                        <span className="text-[10px] px-2 py-0.5 rounded-full bg-[#FDF2F2] text-[#991B1B] font-bold border border-[#F8D7D7]">
                          ≥90% Budget
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-muted line-clamp-1">{p.goal}</p>
                  </div>

                  <div className="flex items-center gap-3 text-xs text-muted">
                    <div>
                      Owner: <strong className="text-ink">{p.owner.name}</strong>
                    </div>
                    <span>&bull;</span>
                    <div>
                      Client: <strong className="text-ink">{p.sponsor}</strong>
                    </div>
                    <ChevronRight className="w-4 h-4 text-accent" />
                  </div>
                </div>

                {/* Progress & Financial Track */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-line text-xs">
                  {/* Schedule Progress */}
                  <div>
                    <div className="flex justify-between text-[11px] text-muted mb-1">
                      <span>Schedule: {p.progress}% progress</span>
                      <span>Plan Marker: {p.plan}%</span>
                    </div>
                    <div className="relative w-full h-2.5 bg-surface-hover rounded-full overflow-hidden">
                      <div
                        className="h-full bg-[#526E55] rounded-full"
                        style={{ width: `${Math.min(100, p.progress)}%` }}
                      />
                      <div
                        className="absolute top-0 bottom-0 w-1 bg-ink"
                        style={{ left: `${Math.min(100, p.plan)}%` }}
                      />
                    </div>
                  </div>

                  {/* Financial Overview */}
                  <div>
                    <div className="flex justify-between text-[11px] text-muted mb-1">
                      <span>
                        Spent: {formatCurrency(p.spendToDate)} / {formatCurrency(p.plannedBudget)}
                      </span>
                      <span className={p.remainingBudget < 0 ? 'text-[#991B1B] font-bold' : 'text-[#2D5A34]'}>
                        Rem: {formatCurrency(p.remainingBudget)}
                      </span>
                    </div>
                    <div className="w-full h-2.5 bg-surface-hover rounded-full overflow-hidden">
                      <div
                        className={`h-full rounded-full ${
                          p.isWarning90Percent ? 'bg-[#D97706]' : 'bg-accent'
                        }`}
                        style={{
                          width: `${Math.min(100, (p.spendToDate / (p.plannedBudget || 1)) * 100)}%`,
                        }}
                      />
                    </div>
                  </div>
                </div>

                {/* Issue / Risk Counters */}
                <div className="flex items-center gap-4 text-[11px] text-muted">
                  {p.criticalIssuesCount > 0 ? (
                    <span className="text-[#991B1B] font-bold flex items-center gap-1">
                      <AlertOctagon className="w-3.5 h-3.5" />
                      {p.criticalIssuesCount} Critical Issues Open
                    </span>
                  ) : (
                    <span className="text-[#526E55] flex items-center gap-1">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      No Critical Issues
                    </span>
                  )}

                  {p.highRisksCount > 0 && (
                    <span className="text-[#B45309] font-semibold flex items-center gap-1">
                      <AlertTriangle className="w-3.5 h-3.5" />
                      {p.highRisksCount} High Risks
                    </span>
                  )}
                </div>
              </div>
            ))}
          </div>
        </>
      ) : null}
    </div>
  );
};
