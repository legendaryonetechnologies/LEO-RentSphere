import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Download,
  Eye,
  Printer,
  ReceiptIndianRupee,
  Wallet,
} from 'lucide-react';
import { useRentSphereStore } from '../store/useRentSphereStore';
import { canPerform } from '../lib/permissions';
import { exportToCSV, exportToExcel, formatDate, formatINR, getTodayISO } from '../lib/format';
import {
  Button,
  Card,
  Drawer,
  FormField,
  Input,
  Modal,
  PageHeader,
  Select,
  StatusChip,
} from '../components/ui/Primitives';
import { DataTable, type ColumnDef } from '../components/ui/DataTable';
import { BrandLogo } from '../components/ui/BrandLogo';
import type { InvoiceDepositRecord, PaymentEntry, RefundStatus } from '../types/domain';

export const InvoicesPage: React.FC = () => {
  const {
    invoices,
    bookings,
    settings,
    postInvoice,
    voidInvoice,
    recordPayment,
    updateDepositReconciliation,
  } = useRentSphereStore();

  const canEdit = canPerform(settings.activeRole, 'invoices', 'edit');
  const canApprove = canPerform(settings.activeRole, 'invoices', 'approve');
  const canExport = canPerform(settings.activeRole, 'invoices', 'export');

  const [statusFilter, setStatusFilter] = useState('ALL');
  const [selectedInv, setSelectedInv] = useState<InvoiceDepositRecord | null>(null);
  const [printInv, setPrintInv] = useState<InvoiceDepositRecord | null>(null);

  // Record payment state
  const [payAmount, setPayAmount] = useState(0);
  const [payMode, setPayMode] = useState<PaymentEntry['mode']>('UPI');
  const [payRef, setPayRef] = useState('');
  const [payNote, setPayNote] = useState('');
  const [payError, setPayError] = useState('');

  // Deposit adjustment state
  const [depAdj, setDepAdj] = useState(0);
  const [depStatus, setDepStatus] = useState<RefundStatus>('Pending');

  const filtered = useMemo(() => {
    return invoices.filter((inv) => {
      if (inv.archived) return false;
      if (settings.activeBranchFilter !== 'ALL' && inv.branchId !== settings.activeBranchFilter) return false;
      if (statusFilter !== 'ALL' && inv.status !== statusFilter) return false;
      return true;
    });
  }, [invoices, settings.activeBranchFilter, statusFilter]);

  const summary = useMemo(() => {
    const valid = filtered.filter((i) => i.status !== 'Voided');
    return {
      totalCharges: valid.reduce((s, i) => s + i.totalCharges, 0),
      totalPaid: valid.reduce((s, i) => s + i.paidAmount, 0),
      totalOutstanding: valid.reduce((s, i) => s + i.outstandingAmount, 0),
      depositsHeld: valid.filter((i) => i.refundStatus === 'Pending' || i.refundStatus === 'Approved').reduce((s, i) => s + i.depositHeld, 0),
    };
  }, [filtered]);

  const openDetail = (inv: InvoiceDepositRecord) => {
    setSelectedInv(inv);
    setPayAmount(inv.outstandingAmount);
    setPayRef(`DEMO-${Math.floor(10000 + Math.random() * 90000)}`);
    setPayNote('');
    setPayError('');
    setDepAdj(inv.depositAdjustment);
    setDepStatus(inv.refundStatus);
  };

  const currentDetail = selectedInv ? invoices.find((i) => i.id === selectedInv.id) ?? selectedInv : null;

  const handleRecordPayment = () => {
    if (!currentDetail) return;
    setPayError('');
    const res = recordPayment(currentDetail.id, {
      date: getTodayISO(),
      amount: payAmount,
      mode: payMode,
      reference: payRef || 'DEMO-PAY',
      note: payNote,
    });
    if (!res.ok) setPayError(res.error ?? 'Payment rejected.');
    else setPayAmount(0);
  };

  const handleDepositSave = () => {
    if (!currentDetail) return;
    updateDepositReconciliation(currentDetail.id, depAdj, depStatus);
  };

  const bookingRef = (bookingId: string) =>
    bookings.find((b) => b.id === bookingId)?.referenceId ?? bookingId;

  const handleExport = (fmt: 'csv' | 'xlsx') => {
    const rows = filtered.map((i) => ({
      'Invoice Ref': i.referenceId,
      Booking: bookingRef(i.bookingId),
      Customer: i.customerNameSnapshot,
      Charges: i.totalCharges,
      Paid: i.paidAmount,
      Outstanding: i.outstandingAmount,
      'Deposit Held': i.depositHeld,
      'Deposit Adjustment': i.depositAdjustment,
      'Refund Amount': i.refundAmount,
      'Refund Status': i.refundStatus,
      Status: i.status,
    }));
    if (fmt === 'csv') exportToCSV('leo-rentsphere-invoices-deposits.csv', rows);
    else exportToExcel('leo-rentsphere-invoices-deposits.xlsx', 'Invoices & Deposits', rows);
  };

  const columns: ColumnDef<InvoiceDepositRecord>[] = [
    {
      key: 'referenceId',
      label: 'Invoice Ref',
      sortable: true,
      sortValue: (i) => i.referenceId,
      render: (i) => <span className="font-semibold text-[var(--accent-primary)]">{i.referenceId}</span>,
    },
    {
      key: 'booking',
      label: 'Booking & Customer',
      render: (i) => (
        <div>
          <div className="font-semibold text-[var(--text-primary)]">{i.customerNameSnapshot}</div>
          <div className="text-[10px] text-[var(--text-muted)]">{bookingRef(i.bookingId)}</div>
        </div>
      ),
    },
    {
      key: 'charges',
      label: 'Total Charges',
      sortable: true,
      sortValue: (i) => i.totalCharges,
      render: (i) => <span className="font-semibold">{formatINR(i.totalCharges, settings.currencySymbol)}</span>,
    },
    {
      key: 'deposit',
      label: 'Deposit / Refund',
      sortable: true,
      sortValue: (i) => i.depositHeld,
      render: (i) => (
        <div className="whitespace-nowrap">
          <div>Held: <strong>{formatINR(i.depositHeld)}</strong></div>
          <div className="text-[10px] text-[var(--text-muted)]">Adj: {formatINR(i.depositAdjustment)} · Ref: {formatINR(i.refundAmount)}</div>
        </div>
      ),
    },
    {
      key: 'refundStatus',
      label: 'Refund Status',
      render: (i) => <StatusChip label={i.refundStatus} />,
    },
    {
      key: 'paid',
      label: 'Paid / Due',
      sortable: true,
      sortValue: (i) => i.outstandingAmount,
      render: (i) => (
        <div className="whitespace-nowrap">
          <div className="text-emerald-700 dark:text-emerald-400 font-medium">{formatINR(i.paidAmount)}</div>
          <div className={i.outstandingAmount > 0 ? 'text-[10px] text-rose-600 font-semibold' : 'text-[10px] text-[var(--text-muted)]'}>
            Due: {formatINR(i.outstandingAmount)}
          </div>
        </div>
      ),
    },
    {
      key: 'status',
      label: 'Status',
      sortable: true,
      sortValue: (i) => i.status,
      render: (i) => <StatusChip label={i.status} />,
    },
    {
      key: 'actions',
      label: 'Actions',
      render: (i) => (
        <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
          <Button variant="ghost" size="xs" onClick={() => openDetail(i)} title="Reconcile">
            <Eye className="w-3.5 h-3.5" />
          </Button>
          <Button variant="ghost" size="xs" onClick={() => setPrintInv(i)} title="Print Receipt">
            <Printer className="w-3.5 h-3.5" />
          </Button>
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-4">
      <PageHeader
        title="Invoices & Deposits"
        subtitle="Reconcile refundable security deposits separately from rental charges and issue demo receipts"
        actions={
          canExport && (
            <>
              <Button variant="secondary" size="sm" onClick={() => handleExport('csv')}>
                <Download className="w-3.5 h-3.5" /> CSV
              </Button>
              <Button variant="secondary" size="sm" onClick={() => handleExport('xlsx')}>
                <Download className="w-3.5 h-3.5" /> Excel
              </Button>
            </>
          )
        }
      />

      {/* Financial summary strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Card className="p-3.5">
          <div className="text-[11px] text-[var(--text-muted)]">Total Billed (excl. Void)</div>
          <div className="text-lg font-display font-bold mt-1">{formatINR(summary.totalCharges)}</div>
        </Card>
        <Card className="p-3.5">
          <div className="text-[11px] text-[var(--text-muted)]">Collected (Demo Payments)</div>
          <div className="text-lg font-display font-bold text-emerald-700 dark:text-emerald-400 mt-1">{formatINR(summary.totalPaid)}</div>
        </Card>
        <Card className="p-3.5">
          <div className="text-[11px] text-[var(--text-muted)]">Outstanding Balance</div>
          <div className="text-lg font-display font-bold text-rose-600 dark:text-rose-400 mt-1">{formatINR(summary.totalOutstanding)}</div>
        </Card>
        <Card className="p-3.5">
          <div className="text-[11px] text-[var(--text-muted)]">Open Deposits Held</div>
          <div className="text-lg font-display font-bold text-amber-700 dark:text-amber-400 mt-1">{formatINR(summary.depositsHeld)}</div>
        </Card>
      </div>

      <DataTable
        rows={filtered}
        columns={columns}
        searchPlaceholder="Search invoice ref, customer, booking..."
        searchFilter={(i, q) =>
          i.referenceId.toLowerCase().includes(q) ||
          i.customerNameSnapshot.toLowerCase().includes(q) ||
          bookingRef(i.bookingId).toLowerCase().includes(q)
        }
        filterBar={
          <Select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="w-auto text-xs py-1.5">
            <option value="ALL">All Statuses</option>
            <option value="Draft">Draft</option>
            <option value="Posted">Posted</option>
            <option value="Partially Paid">Partially Paid</option>
            <option value="Paid">Paid</option>
            <option value="Voided">Voided</option>
          </Select>
        }
        onRowClick={(row) => openDetail(row)}
      />

      {/* Reconciliation Drawer */}
      <Drawer
        open={Boolean(currentDetail)}
        onClose={() => setSelectedInv(null)}
        title={currentDetail?.referenceId ?? ''}
        subtitle={currentDetail ? `${currentDetail.customerNameSnapshot} · ${bookingRef(currentDetail.bookingId)}` : ''}
        actions={
          currentDetail && (
            <Button variant="secondary" size="xs" onClick={() => setPrintInv(currentDetail)}>
              <Printer className="w-3.5 h-3.5" /> Receipt
            </Button>
          )
        }
      >
        {currentDetail && (
          <div className="space-y-5 text-xs">
            <div className="flex flex-wrap gap-2">
              <StatusChip label={currentDetail.status} />
              <StatusChip label={currentDetail.refundStatus} />
            </div>

            {/* Line Items */}
            <div className="border border-[var(--border-subtle)] rounded-xl overflow-hidden">
              <div className="px-3 py-2 bg-[var(--bg-surface-muted)] font-bold border-b border-[var(--border-subtle)]">
                Invoice Line Items
              </div>
              <div className="divide-y divide-[var(--border-subtle)]">
                {currentDetail.lineItems.map((li) => (
                  <div key={li.id} className="px-3 py-2 flex items-center justify-between gap-2">
                    <div>
                      <div className="font-medium">{li.description}</div>
                      <div className="text-[10px] text-[var(--text-muted)]">{li.category}</div>
                    </div>
                    <span className="font-semibold">{formatINR(li.amount)}</span>
                  </div>
                ))}
              </div>
              <div className="p-3 bg-[var(--bg-surface-muted)] border-t border-[var(--border-subtle)] space-y-1 text-right">
                <div>Subtotal: <strong>{formatINR(currentDetail.subtotal)}</strong></div>
                {currentDetail.discountAmount > 0 && <div>Discount: <strong>-{formatINR(currentDetail.discountAmount)}</strong></div>}
                <div>Demo GST ({currentDetail.taxPercent}%): <strong>{formatINR(currentDetail.taxAmount)}</strong></div>
                <div className="text-sm text-[var(--accent-primary)]">Total Payable: <strong>{formatINR(currentDetail.totalCharges)}</strong></div>
                <div className="text-emerald-700 dark:text-emerald-400">Paid: <strong>{formatINR(currentDetail.paidAmount)}</strong></div>
                <div className="text-rose-600">Outstanding: <strong>{formatINR(currentDetail.outstandingAmount)}</strong></div>
              </div>
            </div>

            {/* Post / Void Actions */}
            {canApprove && currentDetail.status === 'Draft' && (
              <div className="flex gap-2">
                <Button size="sm" variant="primary" onClick={() => postInvoice(currentDetail.id)}>
                  <CheckCircle2 className="w-3.5 h-3.5" /> Post Invoice
                </Button>
                <Button size="sm" variant="danger" onClick={() => voidInvoice(currentDetail.id)}>
                  Void Draft
                </Button>
              </div>
            )}

            {/* Deposit Reconciliation */}
            <div className="p-3.5 rounded-xl border border-[var(--border-subtle)] space-y-3 bg-[var(--bg-surface-muted)]">
              <div className="font-bold flex items-center gap-1.5">
                <Wallet className="w-3.5 h-3.5 text-amber-600" />
                Separate Security Deposit Reconciliation
              </div>
              <div className="grid grid-cols-3 gap-2 text-center">
                <div className="p-2 rounded bg-[var(--bg-surface)]">
                  <div className="text-[10px] text-[var(--text-muted)]">Held</div>
                  <div className="font-bold">{formatINR(currentDetail.depositHeld)}</div>
                </div>
                <div className="p-2 rounded bg-[var(--bg-surface)]">
                  <div className="text-[10px] text-[var(--text-muted)]">Adjusted</div>
                  <div className="font-bold text-rose-600">{formatINR(depAdj)}</div>
                </div>
                <div className="p-2 rounded bg-[var(--bg-surface)]">
                  <div className="text-[10px] text-[var(--text-muted)]">Refundable</div>
                  <div className="font-bold text-emerald-700 dark:text-emerald-400">
                    {formatINR(Math.max(0, currentDetail.depositHeld - depAdj))}
                  </div>
                </div>
              </div>
              {canEdit && currentDetail.status !== 'Voided' && (
                <div className="grid grid-cols-2 gap-2.5">
                  <FormField label="Deposit Deduction (₹)">
                    <Input
                      type="number"
                      min={0}
                      max={currentDetail.depositHeld}
                      value={depAdj}
                      onChange={(e) => setDepAdj(Number(e.target.value))}
                    />
                  </FormField>
                  <FormField label="Refund Status">
                    <Select value={depStatus} onChange={(e) => setDepStatus(e.target.value as RefundStatus)}>
                      <option value="Pending">Pending</option>
                      <option value="Approved">Approved</option>
                      <option value="Refunded">Refunded</option>
                      <option value="Retained">Retained</option>
                    </Select>
                  </FormField>
                  <div className="col-span-2">
                    <Button size="sm" variant="amber" onClick={handleDepositSave}>
                      Update Deposit Reconciliation
                    </Button>
                  </div>
                </div>
              )}
            </div>

            {/* Record Demo Payment */}
            {canEdit && currentDetail.status !== 'Voided' && currentDetail.outstandingAmount > 0 && (
              <div className="p-3.5 rounded-xl border border-[var(--border-subtle)] space-y-2.5">
                <div className="font-bold flex items-center gap-1.5">
                  <ReceiptIndianRupee className="w-3.5 h-3.5 text-emerald-600" />
                  Record Demo Payment (Simulated — No Real Gateway)
                </div>
                {payError && <div className="text-rose-600 text-[11px]">{payError}</div>}
                <div className="grid grid-cols-2 gap-2.5">
                  <FormField label="Amount (₹)">
                    <Input type="number" min={1} max={currentDetail.outstandingAmount} value={payAmount} onChange={(e) => setPayAmount(Number(e.target.value))} />
                  </FormField>
                  <FormField label="Mode">
                    <Select value={payMode} onChange={(e) => setPayMode(e.target.value as PaymentEntry['mode'])}>
                      <option value="UPI">UPI (Demo)</option>
                      <option value="Bank Transfer">Bank Transfer (Demo)</option>
                      <option value="Card">Card (Demo)</option>
                      <option value="Cash">Cash</option>
                      <option value="Cheque">Cheque</option>
                    </Select>
                  </FormField>
                  <FormField label="Reference No.">
                    <Input value={payRef} onChange={(e) => setPayRef(e.target.value)} />
                  </FormField>
                  <FormField label="Note">
                    <Input value={payNote} onChange={(e) => setPayNote(e.target.value)} placeholder="Optional" />
                  </FormField>
                </div>
                <Button size="sm" variant="primary" onClick={handleRecordPayment}>
                  Record Demo Payment
                </Button>
              </div>
            )}

            {/* Payment Ledger */}
            <div>
              <h3 className="font-bold mb-1.5">Payment History ({currentDetail.payments.length})</h3>
              {currentDetail.payments.length === 0 ? (
                <p className="text-[var(--text-muted)]">No payments recorded yet.</p>
              ) : (
                <div className="space-y-1.5">
                  {currentDetail.payments.map((p) => (
                    <div key={p.id} className="p-2.5 rounded-lg border border-[var(--border-subtle)] flex items-center justify-between">
                      <div>
                        <div className="font-semibold">{p.mode} · {p.reference}</div>
                        <div className="text-[10px] text-[var(--text-muted)]">{formatDate(p.date)} · {p.recordedBy}</div>
                      </div>
                      <span className="font-bold text-emerald-700 dark:text-emerald-400">{formatINR(p.amount)}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </Drawer>

      {/* Printable Invoice / Receipt */}
      <Modal
        open={Boolean(printInv)}
        onClose={() => setPrintInv(null)}
        title={`Demo Invoice & Receipt — ${printInv?.referenceId ?? ''}`}
        subtitle="Simulated commercial receipt — not a tax-compliant statutory invoice."
        size="xl"
        footer={
          <>
            <Button variant="secondary" onClick={() => setPrintInv(null)}>Close</Button>
            <Button variant="primary" onClick={() => window.print()}>
              <Printer className="w-4 h-4" /> Print / Save PDF
            </Button>
          </>
        }
      >
        {printInv && (
          <div className="print-surface bg-white text-slate-900 p-6 rounded-xl border border-slate-200 space-y-5 text-xs">
            <div className="flex items-start justify-between border-b border-slate-300 pb-4">
              <div className="flex items-center gap-3">
                <BrandLogo />
                <div>
                  <h2 className="text-lg font-bold">{settings.businessName}</h2>
                  <p className="text-[11px] text-slate-600">{settings.tagline}</p>
                  <p className="text-[10px] text-slate-500">{settings.address}</p>
                </div>
              </div>
              <div className="text-right">
                <div className="text-sm font-bold text-teal-900">INVOICE & DEPOSIT RECEIPT</div>
                <div className="font-mono font-semibold">{printInv.referenceId}</div>
                <div className="text-[10px] text-slate-500">Issued: {formatDate(printInv.issuedDate, settings.dateFormat)}</div>
                <div className="text-[10px] text-slate-500">Status: {printInv.status}</div>
              </div>
            </div>

            <div className="flex justify-between bg-slate-50 p-3 rounded-lg">
              <div>
                <div className="text-[10px] uppercase text-slate-500 font-semibold">Billed To</div>
                <div className="font-bold text-sm">{printInv.customerNameSnapshot}</div>
                <div>Booking Ref: {bookingRef(printInv.bookingId)}</div>
              </div>
              <div className="text-right">
                <div className="text-[10px] uppercase text-slate-500 font-semibold">Security Deposit (Separate)</div>
                <div>Held: <strong>{formatINR(printInv.depositHeld)}</strong></div>
                <div>Adjusted: {formatINR(printInv.depositAdjustment)} | Refund: <strong>{formatINR(printInv.refundAmount)}</strong> ({printInv.refundStatus})</div>
              </div>
            </div>

            <table className="w-full border border-slate-300">
              <thead className="bg-slate-100">
                <tr>
                  <th className="p-2 text-left border-b border-slate-300">Description</th>
                  <th className="p-2 text-left border-b border-slate-300">Type</th>
                  <th className="p-2 text-right border-b border-slate-300">Amount</th>
                </tr>
              </thead>
              <tbody>
                {printInv.lineItems.map((li) => (
                  <tr key={li.id} className="border-b border-slate-200">
                    <td className="p-2">{li.description}</td>
                    <td className="p-2">{li.category}</td>
                    <td className="p-2 text-right font-medium">{formatINR(li.amount)}</td>
                  </tr>
                ))}
              </tbody>
            </table>

            <div className="flex justify-end">
              <div className="w-64 space-y-1 text-right">
                <div>Subtotal: <strong>{formatINR(printInv.subtotal)}</strong></div>
                {printInv.discountAmount > 0 && <div>Discount: <strong>-{formatINR(printInv.discountAmount)}</strong></div>}
                <div>Demo Tax ({printInv.taxPercent}%): <strong>{formatINR(printInv.taxAmount)}</strong></div>
                <div className="text-sm font-bold border-t border-slate-300 pt-1">Total Charges: {formatINR(printInv.totalCharges)}</div>
                <div>Paid: {formatINR(printInv.paidAmount)}</div>
                <div className="font-bold text-rose-700">Outstanding: {formatINR(printInv.outstandingAmount)}</div>
              </div>
            </div>

            <div className="pt-4 border-t border-slate-200 text-[10px] text-slate-500 text-center">
              Demo receipt generated locally by {settings.businessName} · Powered by Legendary One · No real payment processed.
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
};
