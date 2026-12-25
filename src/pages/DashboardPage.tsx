import React, { useMemo } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  Boxes,
  CalendarClock,
  ClipboardCheck,
  FileSignature,
  Gauge,
  Plus,
  ReceiptIndianRupee,
  Wrench,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useRentSphereStore } from '../store/useRentSphereStore';
import { computeDashboardMetrics } from '../lib/calculations';
import { cn, formatDate, formatDateTime, formatINR, getTodayISO } from '../lib/format';
import { Button, Card, PageHeader, StatusChip } from '../components/ui/Primitives';
import { canPerform } from '../lib/permissions';

const PIE_COLORS = ['#0f4c5c', '#146c78', '#d97706', '#64748b', '#94a3b8'];

export const DashboardPage: React.FC = () => {
  const { assets, bookings, maintenance, invoices, returns, branches, activityLog, settings } =
    useRentSphereStore();
  const navigate = useNavigate();
  const todayISO = getTodayISO();

  const metrics = useMemo(
    () =>
      computeDashboardMetrics({
        assets,
        bookings,
        maintenance,
        invoices,
        returns,
        todayISO,
        branchFilter: settings.activeBranchFilter,
      }),
    [assets, bookings, maintenance, invoices, returns, todayISO, settings.activeBranchFilter]
  );

  const branchFiltered = (branchId: string) =>
    settings.activeBranchFilter === 'ALL' || branchId === settings.activeBranchFilter;

  const assetStatusData = useMemo(() => {
    const counts: Record<string, number> = {
      Available: 0,
      Reserved: 0,
      'Rented Out': 0,
      Maintenance: 0,
    };
    assets
      .filter((a) => !a.archived && a.status !== 'Retired' && branchFiltered(a.branchId))
      .forEach((a) => {
        counts[a.status] = (counts[a.status] ?? 0) + a.totalQuantity;
      });
    return Object.entries(counts).map(([name, value]) => ({ name, value }));
  }, [assets, settings.activeBranchFilter]);

  const stageChartData = useMemo(() => {
    const stages = ['Draft', 'Confirmed', 'Checked Out', 'Returned', 'Reconciled', 'Cancelled'];
    return stages.map((stage) => ({
      stage,
      count: bookings.filter((b) => !b.archived && branchFiltered(b.branchId) && b.stage === stage).length,
    }));
  }, [bookings, settings.activeBranchFilter]);

  const upcomingMovements = useMemo(() => {
    return bookings
      .filter(
        (b) =>
          !b.archived &&
          branchFiltered(b.branchId) &&
          (b.stage === 'Confirmed' || b.stage === 'Checked Out')
      )
      .sort((a, b) => a.returnDate.localeCompare(b.returnDate))
      .slice(0, 6);
  }, [bookings, settings.activeBranchFilter]);

  const pendingReturns = useMemo(
    () => returns.filter((r) => !r.archived && r.status === 'Pending Review'),
    [returns]
  );

  const activeBranchLabel =
    settings.activeBranchFilter === 'ALL'
      ? 'All Tamil Nadu Branches'
      : branches.find((b) => b.id === settings.activeBranchFilter)?.name ?? 'Selected Branch';

  const kpis = [
    {
      label: 'Fleet Utilisation',
      value: `${metrics.utilisationPercent}%`,
      sub: `${metrics.rentedOutUnits} of ${metrics.activeUnitCount} units on rent`,
      icon: Gauge,
      to: '/assets',
      accent: 'text-teal-700 bg-teal-50 dark:bg-teal-950/60 dark:text-teal-300',
    },
    {
      label: 'Future Bookings',
      value: String(metrics.futureBookingsCount),
      sub: `${metrics.activeRentalsCount} currently checked out`,
      icon: CalendarClock,
      to: '/bookings?filter=future',
      accent: 'text-sky-700 bg-sky-50 dark:bg-sky-950/60 dark:text-sky-300',
    },
    {
      label: 'Overdue Returns',
      value: String(metrics.overdueReturnsCount),
      sub: metrics.overdueReturnsCount > 0 ? 'Action required immediately' : 'No overdue items',
      icon: AlertTriangle,
      to: '/bookings?filter=overdue',
      accent:
        metrics.overdueReturnsCount > 0
          ? 'text-rose-700 bg-rose-50 dark:bg-rose-950/60 dark:text-rose-300'
          : 'text-emerald-700 bg-emerald-50 dark:bg-emerald-950/60 dark:text-emerald-300',
    },
    {
      label: 'Deposits Held',
      value: formatINR(metrics.depositsHeldTotal, settings.currencySymbol),
      sub: `${formatINR(metrics.pendingRefundTotal, settings.currencySymbol)} refundable open`,
      icon: ReceiptIndianRupee,
      to: '/invoices',
      accent: 'text-amber-800 bg-amber-50 dark:bg-amber-950/60 dark:text-amber-300',
    },
    {
      label: 'Maintenance Hold',
      value: String(metrics.maintenanceHoldCount),
      sub: 'Assets blocked from booking',
      icon: Wrench,
      to: '/maintenance',
      accent: 'text-orange-700 bg-orange-50 dark:bg-orange-950/60 dark:text-orange-300',
    },
  ];

  return (
    <div className="space-y-5">
      <PageHeader
        title="Operations Dashboard"
        subtitle={`${activeBranchLabel} · Live metrics computed from local browser records`}
        actions={
          <>
            {canPerform(settings.activeRole, 'bookings', 'create') && (
              <Button variant="primary" size="sm" onClick={() => navigate('/bookings?new=1')}>
                <Plus className="w-3.5 h-3.5" />
                New Booking
              </Button>
            )}
            {canPerform(settings.activeRole, 'assets', 'create') && (
              <Button variant="secondary" size="sm" onClick={() => navigate('/assets?new=1')}>
                <Boxes className="w-3.5 h-3.5" />
                Add Asset
              </Button>
            )}
            <Button variant="amber" size="sm" onClick={() => navigate('/reports')}>
              Reports
              <ArrowRight className="w-3.5 h-3.5" />
            </Button>
          </>
        }
      />

      {/* Primary KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-5 gap-3.5">
        {kpis.map((kpi) => {
          const Icon = kpi.icon;
          return (
            <button
              key={kpi.label}
              onClick={() => navigate(kpi.to)}
              className="text-left group cursor-pointer"
            >
              <Card className="p-4 h-full transition-all hover:border-[var(--accent-primary)] hover:shadow-md">
                <div className="flex items-start justify-between gap-2">
                  <span className="text-xs font-medium text-[var(--text-secondary)]">
                    {kpi.label}
                  </span>
                  <div className={cn('p-1.5 rounded-lg shrink-0', kpi.accent)}>
                    <Icon className="w-4 h-4" />
                  </div>
                </div>
                <div className="text-2xl font-display font-bold text-[var(--text-primary)] mt-2 tracking-tight">
                  {kpi.value}
                </div>
                <div className="text-[11px] text-[var(--text-muted)] mt-1 flex items-center justify-between">
                  <span className="truncate">{kpi.sub}</span>
                  <ArrowRight className="w-3 h-3 opacity-0 group-hover:opacity-100 transition-opacity text-[var(--accent-primary)] shrink-0" />
                </div>
              </Card>
            </button>
          );
        })}
      </div>

      {/* Quick Action Bar + Secondary Summary */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <Card className="p-4 lg:col-span-2">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-sm font-bold text-[var(--text-primary)]">
              Booking Stage Distribution
            </h2>
            <span className="text-[11px] text-[var(--text-muted)]">
              Posted Revenue: <strong className="text-[var(--text-primary)]">{formatINR(metrics.totalRevenuePosted)}</strong>
              {' · '}Outstanding: <strong className="text-amber-600 dark:text-amber-400">{formatINR(metrics.outstandingReceivables)}</strong>
            </span>
          </div>
          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={stageChartData} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border-subtle)" vertical={false} />
                <XAxis dataKey="stage" tick={{ fontSize: 11, fill: 'var(--text-secondary)' }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: 'var(--text-secondary)' }} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: 'var(--bg-surface)',
                    borderColor: 'var(--border-strong)',
                    borderRadius: 10,
                    fontSize: 12,
                  }}
                />
                <Bar dataKey="count" name="Bookings" radius={[6, 6, 0, 0]} fill="#0f4c5c" />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card className="p-4">
          <div className="flex items-center justify-between mb-2">
            <h2 className="text-sm font-bold text-[var(--text-primary)]">Equipment Unit Status</h2>
            <Link to="/assets" className="text-[11px] font-medium text-[var(--accent-primary)] hover:underline">
              View catalogue
            </Link>
          </div>
          <div className="h-44">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={assetStatusData}
                  cx="50%"
                  cy="50%"
                  innerRadius={44}
                  outerRadius={70}
                  paddingAngle={3}
                  dataKey="value"
                >
                  {assetStatusData.map((_, idx) => (
                    <Cell key={idx} fill={PIE_COLORS[idx % PIE_COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip
                  contentStyle={{
                    backgroundColor: 'var(--bg-surface)',
                    borderColor: 'var(--border-strong)',
                    borderRadius: 10,
                    fontSize: 12,
                  }}
                />
              </PieChart>
            </ResponsiveContainer>
          </div>
          <div className="grid grid-cols-2 gap-x-3 gap-y-1.5 mt-1 text-[11px]">
            {assetStatusData.map((d, idx) => (
              <div key={d.name} className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 text-[var(--text-secondary)]">
                  <span className="h-2.5 w-2.5 rounded-sm" style={{ backgroundColor: PIE_COLORS[idx % PIE_COLORS.length] }} />
                  {d.name}
                </span>
                <span className="font-semibold text-[var(--text-primary)]">{d.value}</span>
              </div>
            ))}
          </div>
        </Card>
      </div>

      {/* Upcoming Pickups/Returns & Pending Reviews / Activity */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
        <Card className="xl:col-span-2 overflow-hidden">
          <div className="px-4 py-3 border-b border-[var(--border-subtle)] flex items-center justify-between">
            <div>
              <h2 className="text-sm font-bold text-[var(--text-primary)]">
                Active & Upcoming Movements
              </h2>
              <p className="text-[11px] text-[var(--text-muted)]">
                Scheduled pickups and expected returns sorted by due date
              </p>
            </div>
            <Link to="/bookings" className="text-xs font-medium text-[var(--accent-primary)] hover:underline">
              Open Calendar
            </Link>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-[var(--bg-surface-muted)] text-[var(--text-secondary)] border-b border-[var(--border-subtle)]">
                <tr>
                  <th className="py-2.5 px-3 font-semibold">Ref ID</th>
                  <th className="py-2.5 px-3 font-semibold">Customer</th>
                  <th className="py-2.5 px-3 font-semibold">Equipment</th>
                  <th className="py-2.5 px-3 font-semibold">Dates</th>
                  <th className="py-2.5 px-3 font-semibold">Stage</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {upcomingMovements.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-8 text-center text-[var(--text-muted)]">
                      No active or upcoming movements match the selected branch.
                    </td>
                  </tr>
                ) : (
                  upcomingMovements.map((b) => {
                    const isOverdue = b.stage === 'Checked Out' && b.returnDate < todayISO;
                    return (
                      <tr
                        key={b.id}
                        onClick={() => navigate('/bookings')}
                        className="hover:bg-[var(--bg-surface-hover)]/70 cursor-pointer"
                      >
                        <td className="py-2.5 px-3 font-semibold text-[var(--accent-primary)] whitespace-nowrap">
                          {b.referenceId}
                        </td>
                        <td className="py-2.5 px-3 font-medium text-[var(--text-primary)]">
                          {b.customerNameSnapshot}
                        </td>
                        <td className="py-2.5 px-3 text-[var(--text-secondary)] truncate max-w-[200px]">
                          {b.items.map((i) => `${i.quantity}× ${i.assetNameSnapshot}`).join(', ')}
                        </td>
                        <td className="py-2.5 px-3 whitespace-nowrap text-[var(--text-secondary)]">
                          {formatDate(b.pickupDate, settings.dateFormat)} →{' '}
                          <span className={isOverdue ? 'text-rose-600 font-semibold' : ''}>
                            {formatDate(b.returnDate, settings.dateFormat)}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          <div className="flex items-center gap-1">
                            <StatusChip label={b.stage} />
                            {isOverdue && <StatusChip label="Overdue" />}
                          </div>
                        </td>
                        <td className="py-2.5 px-3 text-right font-semibold whitespace-nowrap">
                          {formatINR(b.totalAmount, settings.currencySymbol)}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </Card>

        {/* Actionable Reminders + Activity */}
        <div className="space-y-4">
          <Card className="p-4">
            <h2 className="text-sm font-bold text-[var(--text-primary)] mb-2.5">Quick Workflow Actions</h2>
            <div className="grid grid-cols-2 gap-2">
              <Button variant="secondary" size="sm" onClick={() => navigate('/agreements')} className="justify-start">
                <FileSignature className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
                Checkout
              </Button>
              <Button variant="secondary" size="sm" onClick={() => navigate('/returns')} className="justify-start">
                <ClipboardCheck className="w-3.5 h-3.5 text-amber-600" />
                Inspect Return
              </Button>
              <Button variant="secondary" size="sm" onClick={() => navigate('/maintenance')} className="justify-start">
                <Wrench className="w-3.5 h-3.5 text-orange-600" />
                Log Service
              </Button>
              <Button variant="secondary" size="sm" onClick={() => navigate('/invoices')} className="justify-start">
                <ReceiptIndianRupee className="w-3.5 h-3.5 text-emerald-600" />
                Deposits
              </Button>
            </div>
            {pendingReturns.length > 0 && (
              <div className="mt-3 p-2.5 rounded-lg bg-[var(--amber-soft)] text-[var(--amber-text)] text-xs flex items-center justify-between gap-2">
                <span>
                  <strong>{pendingReturns.length}</strong> return inspection waiting manual review
                </span>
                <button
                  onClick={() => navigate('/returns')}
                  className="underline font-semibold whitespace-nowrap cursor-pointer"
                >
                  Review
                </button>
              </div>
            )}
          </Card>

          <Card className="p-4">
            <h2 className="text-sm font-bold text-[var(--text-primary)] mb-2.5">Recent Activity</h2>
            <div className="space-y-2.5 max-h-60 overflow-y-auto pr-1">
              {activityLog.slice(0, 7).map((act) => (
                <div key={act.id} className="text-xs border-l-2 border-[var(--accent-primary)]/40 pl-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-[var(--text-primary)]">{act.action}</span>
                    <span className="text-[10px] text-[var(--text-muted)] shrink-0">{act.entityRef}</span>
                  </div>
                  <p className="text-[11px] text-[var(--text-secondary)] mt-0.5 line-clamp-2">{act.summary}</p>
                  <span className="text-[10px] text-[var(--text-muted)]">
                    {act.actorName} · {formatDateTime(act.timestamp)}
                  </span>
                </div>
              ))}
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
};
