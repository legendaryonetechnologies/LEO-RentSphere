import React, { useMemo, useState } from 'react';
import { Download, Printer } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useRentSphereStore } from '../store/useRentSphereStore';
import { exportToCSV, exportToExcel, formatDate, formatINR, getTodayISO } from '../lib/format';
import { Button, Card, Input, PageHeader, Select, StatusChip } from '../components/ui/Primitives';

type ReportTab = 'utilisation' | 'future' | 'overdue' | 'deposits' | 'maintenance';

export const ReportsPage: React.FC = () => {
  const { assets, bookings, maintenance, invoices, branches, settings } = useRentSphereStore();
  const [activeTab, setActiveTab] = useState<ReportTab>('utilisation');
  const [branchFilter, setBranchFilter] = useState(settings.activeBranchFilter);
  const [fromDate, setFromDate] = useState('2026-11-01');
  const [toDate, setToDate] = useState('2027-01-31');
  const todayISO = getTodayISO();

  const matchBranch = (bId: string) => branchFilter === 'ALL' || bId === branchFilter;

  const utilisationRows = useMemo(() => {
    return assets
      .filter((a) => !a.archived && matchBranch(a.branchId))
      .map((a) => {
        const bookedCount = bookings.filter(
          (b) =>
            !b.archived &&
            b.stage !== 'Cancelled' &&
            b.pickupDate <= toDate &&
            b.returnDate >= fromDate &&
            b.items.some((i) => i.assetId === a.id)
        ).length;
        const revenue = bookings
          .filter(
            (b) =>
              !b.archived &&
              b.stage !== 'Cancelled' &&
              b.pickupDate <= toDate &&
              b.returnDate >= fromDate
          )
          .reduce(
            (sum, b) =>
              sum + b.items.filter((i) => i.assetId === a.id).reduce((s, i) => s + i.lineSubtotal, 0),
            0
          );
        return {
          ref: a.referenceId,
          code: a.assetCode,
          name: a.name,
          type: a.type,
          qty: a.totalQuantity,
          status: a.status,
          bookings: bookedCount,
          revenue,
        };
      });
  }, [assets, bookings, branchFilter, fromDate, toDate]);

  const futureRows = useMemo(
    () =>
      bookings.filter(
        (b) =>
          !b.archived &&
          matchBranch(b.branchId) &&
          (b.stage === 'Confirmed' || b.stage === 'Draft') &&
          b.pickupDate >= todayISO &&
          b.pickupDate <= toDate
      ),
    [bookings, branchFilter, todayISO, toDate]
  );

  const overdueRows = useMemo(
    () =>
      bookings.filter(
        (b) =>
          !b.archived &&
          matchBranch(b.branchId) &&
          b.stage === 'Checked Out' &&
          b.returnDate < todayISO
      ),
    [bookings, branchFilter, todayISO]
  );

  const depositRows = useMemo(
    () =>
      invoices.filter(
        (i) =>
          !i.archived &&
          i.status !== 'Voided' &&
          matchBranch(i.branchId) &&
          i.issuedDate >= fromDate &&
          i.issuedDate <= toDate
      ),
    [invoices, branchFilter, fromDate, toDate]
  );

  const maintRows = useMemo(
    () =>
      maintenance.filter(
        (m) =>
          !m.archived &&
          matchBranch(m.branchId) &&
          m.outOfServiceStart <= toDate &&
          m.outOfServiceEnd >= fromDate
      ),
    [maintenance, branchFilter, fromDate, toDate]
  );

  const chartData = useMemo(() => {
    if (activeTab === 'utilisation') {
      return utilisationRows.slice(0, 8).map((r) => ({ name: r.code, value: r.revenue }));
    }
    if (activeTab === 'deposits') {
      return depositRows.map((i) => ({ name: i.referenceId, value: i.depositHeld, refund: i.refundAmount }));
    }
    if (activeTab === 'maintenance') {
      return maintRows.map((m) => ({ name: m.referenceId, value: m.actualCost || m.estimatedCost }));
    }
    if (activeTab === 'future') {
      return futureRows.map((b) => ({ name: b.referenceId, value: b.totalAmount }));
    }
    return overdueRows.map((b) => ({ name: b.referenceId, value: b.totalAmount }));
  }, [activeTab, utilisationRows, depositRows, maintRows, futureRows, overdueRows]);

  const handleExport = (fmt: 'csv' | 'xlsx') => {
    let rows: Record<string, string | number>[] = [];
    if (activeTab === 'utilisation') {
      rows = utilisationRows.map((r) => ({
        RefID: r.ref,
        AssetCode: r.code,
        Name: r.name,
        Type: r.type,
        Units: r.qty,
        Status: r.status,
        Bookings: r.bookings,
        RevenueINR: r.revenue,
      }));
    } else if (activeTab === 'future') {
      rows = futureRows.map((b) => ({
        RefID: b.referenceId,
        Customer: b.customerNameSnapshot,
        Pickup: b.pickupDate,
        Return: b.returnDate,
        Stage: b.stage,
        TotalINR: b.totalAmount,
      }));
    } else if (activeTab === 'overdue') {
      rows = overdueRows.map((b) => ({
        RefID: b.referenceId,
        Customer: b.customerNameSnapshot,
        Pickup: b.pickupDate,
        DueReturn: b.returnDate,
        TotalINR: b.totalAmount,
      }));
    } else if (activeTab === 'deposits') {
      rows = depositRows.map((i) => ({
        InvoiceRef: i.referenceId,
        Customer: i.customerNameSnapshot,
        DepositHeld: i.depositHeld,
        Adjusted: i.depositAdjustment,
        Refundable: i.refundAmount,
        RefundStatus: i.refundStatus,
      }));
    } else {
      rows = maintRows.map((m) => ({
        RefID: m.referenceId,
        Fault: m.faultDescription,
        Start: m.outOfServiceStart,
        End: m.outOfServiceEnd,
        Status: m.status,
        CostINR: m.actualCost || m.estimatedCost,
      }));
    }
    if (fmt === 'csv') exportToCSV(`leo-rentsphere-report-${activeTab}.csv`, rows);
    else exportToExcel(`leo-rentsphere-report-${activeTab}.xlsx`, activeTab, rows);
  };

  const tabs: Array<{ id: ReportTab; label: string; count: number }> = [
    { id: 'utilisation', label: 'Utilisation & Revenue', count: utilisationRows.length },
    { id: 'future', label: 'Future Bookings', count: futureRows.length },
    { id: 'overdue', label: 'Overdue Returns', count: overdueRows.length },
    { id: 'deposits', label: 'Deposits Reconciliation', count: depositRows.length },
    { id: 'maintenance', label: 'Maintenance Hold', count: maintRows.length },
  ];

  return (
    <div className="space-y-4">
      <PageHeader
        title="Report Center"
        subtitle="Filtered operational and financial demo reports — charts and exports share identical scope"
        actions={
          <>
            <Button variant="secondary" size="sm" onClick={() => handleExport('csv')}>
              <Download className="w-3.5 h-3.5" /> CSV
            </Button>
            <Button variant="secondary" size="sm" onClick={() => handleExport('xlsx')}>
              <Download className="w-3.5 h-3.5" /> Excel
            </Button>
            <Button variant="primary" size="sm" onClick={() => window.print()}>
              <Printer className="w-3.5 h-3.5" /> Print / PDF
            </Button>
          </>
        }
      />

      {/* Filters */}
      <Card className="p-3 flex flex-wrap items-end gap-3 no-print">
        <div className="space-y-1">
          <span className="text-[11px] font-medium text-[var(--text-secondary)]">From Date</span>
          <Input type="date" value={fromDate} onChange={(e) => setFromDate(e.target.value)} className="w-40 py-1.5 text-xs" />
        </div>
        <div className="space-y-1">
          <span className="text-[11px] font-medium text-[var(--text-secondary)]">To Date</span>
          <Input type="date" value={toDate} onChange={(e) => setToDate(e.target.value)} className="w-40 py-1.5 text-xs" />
        </div>
        <div className="space-y-1">
          <span className="text-[11px] font-medium text-[var(--text-secondary)]">Branch</span>
          <Select value={branchFilter} onChange={(e) => setBranchFilter(e.target.value)} className="w-48 py-1.5 text-xs">
            <option value="ALL">All Branches</option>
            {branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
          </Select>
        </div>
      </Card>

      {/* Report Selector Tabs */}
      <div className="flex flex-wrap gap-2 no-print">
        {tabs.map((t) => (
          <button
            key={t.id}
            onClick={() => setActiveTab(t.id)}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors cursor-pointer ${
              activeTab === t.id
                ? 'bg-[var(--accent-primary)] text-white border-[var(--accent-primary)]'
                : 'bg-[var(--bg-surface)] text-[var(--text-secondary)] border-[var(--border-subtle)] hover:bg-[var(--bg-surface-hover)]'
            }`}
          >
            {t.label} <span className="ml-1 opacity-75">({t.count})</span>
          </button>
        ))}
      </div>

      {/* Chart */}
      <Card className="p-4">
        <h2 className="text-sm font-bold mb-3">
          {tabs.find((t) => t.id === activeTab)?.label} Visualization
        </h2>
        <div className="h-64">
          {chartData.length === 0 ? (
            <div className="h-full flex items-center justify-center text-xs text-[var(--text-muted)]">
              No records match the selected date range and branch filter.
            </div>
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border-subtle)" vertical={false} />
                <XAxis dataKey="name" tick={{ fontSize: 11, fill: 'var(--text-secondary)' }} />
                <YAxis tick={{ fontSize: 11, fill: 'var(--text-secondary)' }} />
                <Tooltip
                  formatter={(v: number) => formatINR(v, settings.currencySymbol)}
                  contentStyle={{
                    backgroundColor: 'var(--bg-surface)',
                    borderColor: 'var(--border-strong)',
                    borderRadius: 10,
                    fontSize: 12,
                  }}
                />
                <Bar dataKey="value" name="Amount (₹)" fill="#0f4c5c" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          )}
        </div>
      </Card>

      {/* Tabular Breakdown */}
      <Card className="overflow-hidden">
        <div className="overflow-x-auto">
          {activeTab === 'utilisation' && (
            <table className="w-full text-xs text-left">
              <thead className="bg-[var(--bg-surface-muted)] border-b border-[var(--border-subtle)] text-[var(--text-secondary)]">
                <tr>
                  <th className="py-2.5 px-3">Asset Code</th>
                  <th className="py-2.5 px-3">Equipment</th>
                  <th className="py-2.5 px-3">Type</th>
                  <th className="py-2.5 px-3">Qty</th>
                  <th className="py-2.5 px-3">Status</th>
                  <th className="py-2.5 px-3 text-right">Bookings</th>
                  <th className="py-2.5 px-3 text-right">Rental Value</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {utilisationRows.map((r) => (
                  <tr key={r.ref}>
                    <td className="py-2 px-3 font-semibold text-[var(--accent-primary)]">{r.code}</td>
                    <td className="py-2 px-3">{r.name}</td>
                    <td className="py-2 px-3">{r.type}</td>
                    <td className="py-2 px-3">{r.qty}</td>
                    <td className="py-2 px-3"><StatusChip label={r.status} /></td>
                    <td className="py-2 px-3 text-right">{r.bookings}</td>
                    <td className="py-2 px-3 text-right font-semibold">{formatINR(r.revenue)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          {(activeTab === 'future' || activeTab === 'overdue') && (
            <table className="w-full text-xs text-left">
              <thead className="bg-[var(--bg-surface-muted)] border-b border-[var(--border-subtle)] text-[var(--text-secondary)]">
                <tr>
                  <th className="py-2.5 px-3">Ref ID</th>
                  <th className="py-2.5 px-3">Customer</th>
                  <th className="py-2.5 px-3">Pickup</th>
                  <th className="py-2.5 px-3">Return Due</th>
                  <th className="py-2.5 px-3">Stage</th>
                  <th className="py-2.5 px-3 text-right">Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {(activeTab === 'future' ? futureRows : overdueRows).map((b) => (
                  <tr key={b.id}>
                    <td className="py-2 px-3 font-semibold text-[var(--accent-primary)]">{b.referenceId}</td>
                    <td className="py-2 px-3">{b.customerNameSnapshot}</td>
                    <td className="py-2 px-3">{formatDate(b.pickupDate, settings.dateFormat)}</td>
                    <td className="py-2 px-3">{formatDate(b.returnDate, settings.dateFormat)}</td>
                    <td className="py-2 px-3"><StatusChip label={activeTab === 'overdue' ? 'Overdue' : b.stage} /></td>
                    <td className="py-2 px-3 text-right font-semibold">{formatINR(b.totalAmount)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          {activeTab === 'deposits' && (
            <table className="w-full text-xs text-left">
              <thead className="bg-[var(--bg-surface-muted)] border-b border-[var(--border-subtle)] text-[var(--text-secondary)]">
                <tr>
                  <th className="py-2.5 px-3">Invoice</th>
                  <th className="py-2.5 px-3">Customer</th>
                  <th className="py-2.5 px-3 text-right">Held</th>
                  <th className="py-2.5 px-3 text-right">Adjusted</th>
                  <th className="py-2.5 px-3 text-right">Refundable</th>
                  <th className="py-2.5 px-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {depositRows.map((i) => (
                  <tr key={i.id}>
                    <td className="py-2 px-3 font-semibold text-[var(--accent-primary)]">{i.referenceId}</td>
                    <td className="py-2 px-3">{i.customerNameSnapshot}</td>
                    <td className="py-2 px-3 text-right">{formatINR(i.depositHeld)}</td>
                    <td className="py-2 px-3 text-right text-rose-600">{formatINR(i.depositAdjustment)}</td>
                    <td className="py-2 px-3 text-right font-semibold text-emerald-700 dark:text-emerald-400">{formatINR(i.refundAmount)}</td>
                    <td className="py-2 px-3"><StatusChip label={i.refundStatus} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          {activeTab === 'maintenance' && (
            <table className="w-full text-xs text-left">
              <thead className="bg-[var(--bg-surface-muted)] border-b border-[var(--border-subtle)] text-[var(--text-secondary)]">
                <tr>
                  <th className="py-2.5 px-3">Ref ID</th>
                  <th className="py-2.5 px-3">Fault / Scope</th>
                  <th className="py-2.5 px-3">Out-of-Service Window</th>
                  <th className="py-2.5 px-3">Status</th>
                  <th className="py-2.5 px-3 text-right">Est / Actual Cost</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {maintRows.map((m) => (
                  <tr key={m.id}>
                    <td className="py-2 px-3 font-semibold text-[var(--accent-primary)]">{m.referenceId}</td>
                    <td className="py-2 px-3">{m.faultDescription}</td>
                    <td className="py-2 px-3">{formatDate(m.outOfServiceStart)} → {formatDate(m.outOfServiceEnd)}</td>
                    <td className="py-2 px-3"><StatusChip label={m.status} /></td>
                    <td className="py-2 px-3 text-right font-semibold">{formatINR(m.actualCost || m.estimatedCost)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </Card>
    </div>
  );
};
