import React, { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { CheckCircle2, ClipboardCheck, Download, Eye, Plus } from 'lucide-react';
import { useRentSphereStore } from '../store/useRentSphereStore';
import { calculateLateUnitsAndFee } from '../lib/calculations';
import { canPerform } from '../lib/permissions';
import { exportToCSV, formatDate, formatINR, getTodayISO } from '../lib/format';
import {
  Button,
  Drawer,
  FormField,
  Input,
  Modal,
  PageHeader,
  Select,
  StatusChip,
  Textarea,
} from '../components/ui/Primitives';
import { DataTable, type ColumnDef } from '../components/ui/DataTable';
import type { AssetCondition, ReturnInspection } from '../types/domain';

export const ReturnsPage: React.FC = () => {
  const {
    returns,
    bookings,
    assets,
    staff,
    settings,
    logReturnInspection,
    approveReturnInspection,
  } = useRentSphereStore();

  const [searchParams, setSearchParams] = useSearchParams();
  const canCreate = canPerform(settings.activeRole, 'returns', 'create');
  const canApprove = canPerform(settings.activeRole, 'returns', 'approve');
  const canExport = canPerform(settings.activeRole, 'returns', 'export');

  const checkedOutBookings = useMemo(
    () => bookings.filter((b) => !b.archived && b.stage === 'Checked Out'),
    [bookings]
  );

  const [modalOpen, setModalOpen] = useState(false);
  const [selectedBookingId, setSelectedBookingId] = useState('');
  const [returnedDate, setReturnedDate] = useState(getTodayISO());
  const [condition, setCondition] = useState<AssetCondition>('Good');
  const [missingAccessories, setMissingAccessories] = useState('');
  const [missingAccessoryFee, setMissingAccessoryFee] = useState(0);
  const [damageFee, setDamageFee] = useState(0);
  const [lateFee, setLateFee] = useState(0);
  const [extraUsageFee, setExtraUsageFee] = useState(0);
  const [inspectorId, setInspectorId] = useState(staff.find((s) => s.roleId === 'inspector')?.id ?? staff[0]?.id ?? '');
  const [inspectionNotes, setInspectionNotes] = useState('');
  const [detailReturn, setDetailReturn] = useState<ReturnInspection | null>(null);

  const openForBooking = (bookingId: string) => {
    const b = bookings.find((x) => x.id === bookingId);
    if (!b) return;
    const retDate = getTodayISO();
    const dailyRateSum = b.items.reduce((sum, item) => {
      const ast = assets.find((a) => a.id === item.assetId);
      return sum + (ast ? ast.dailyRate * item.quantity : item.unitRateSnapshot * item.quantity);
    }, 0);
    const calc = calculateLateUnitsAndFee({
      scheduledReturnDate: b.returnDate,
      actualReturnDate: retDate,
      dailyRateSum,
      lateFeeMultiplier: settings.defaultLateFeeMultiplier,
    });
    setSelectedBookingId(bookingId);
    setReturnedDate(retDate);
    setLateFee(calc.lateFee);
    setCondition('Good');
    setMissingAccessories('');
    setMissingAccessoryFee(0);
    setDamageFee(0);
    setExtraUsageFee(0);
    setInspectionNotes('');
    setModalOpen(true);
  };

  useEffect(() => {
    const qId = searchParams.get('bookingId');
    if (qId) openForBooking(qId);
  }, [searchParams]);

  // Recompute late fee whenever date changes
  const handleReturnDateChange = (newDate: string) => {
    setReturnedDate(newDate);
    const b = bookings.find((x) => x.id === selectedBookingId);
    if (!b) return;
    const dailyRateSum = b.items.reduce((sum, item) => {
      const ast = assets.find((a) => a.id === item.assetId);
      return sum + (ast ? ast.dailyRate * item.quantity : item.unitRateSnapshot * item.quantity);
    }, 0);
    const calc = calculateLateUnitsAndFee({
      scheduledReturnDate: b.returnDate,
      actualReturnDate: newDate,
      dailyRateSum,
      lateFeeMultiplier: settings.defaultLateFeeMultiplier,
    });
    setLateFee(calc.lateFee);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedBookingId) return;
    const res = logReturnInspection({
      bookingId: selectedBookingId,
      returnedDate,
      condition,
      missingAccessories,
      missingAccessoryFee,
      damageFee,
      lateFee,
      extraUsageFee,
      inspectorId,
      inspectionNotes,
    });
    if (res.ok) {
      setModalOpen(false);
      setSearchParams({});
    }
  };

  const bookingLabel = (id: string) => {
    const b = bookings.find((x) => x.id === id);
    return b ? `${b.referenceId} · ${b.customerNameSnapshot}` : id;
  };

  const inspectorName = (id: string) => staff.find((s) => s.id === id)?.name ?? 'Inspector';

  const columns: ColumnDef<ReturnInspection>[] = [
    {
      key: 'referenceId',
      label: 'Ref ID',
      sortable: true,
      sortValue: (r) => r.referenceId,
      render: (r) => <span className="font-semibold text-[var(--accent-primary)]">{r.referenceId}</span>,
    },
    {
      key: 'booking',
      label: 'Booking & Customer',
      render: (r) => <span className="font-medium">{bookingLabel(r.bookingId)}</span>,
    },
    {
      key: 'returnedDate',
      label: 'Returned Date',
      sortable: true,
      sortValue: (r) => r.returnedDate,
      render: (r) => (
        <div>
          <div>{formatDate(r.returnedDate, settings.dateFormat)}</div>
          {r.lateUnits > 0 && (
            <span className="text-[10px] text-rose-600 font-semibold">{r.lateUnits}d late</span>
          )}
        </div>
      ),
    },
    {
      key: 'condition',
      label: 'Condition',
      render: (r) => <StatusChip label={r.condition} />,
    },
    {
      key: 'missing',
      label: 'Missing Items',
      render: (r) => <span className="text-[var(--text-secondary)]">{r.missingAccessories || 'None'}</span>,
    },
    {
      key: 'fees',
      label: 'Damage / Late Fee',
      sortable: true,
      sortValue: (r) => r.damageFee + r.lateFee + r.missingAccessoryFee,
      render: (r) => (
        <div className="whitespace-nowrap">
          <div>Dmg: <strong>{formatINR(r.damageFee + r.missingAccessoryFee)}</strong></div>
          <div className="text-[10px] text-[var(--text-muted)]">Late: {formatINR(r.lateFee)}</div>
        </div>
      ),
    },
    {
      key: 'status',
      label: 'Review Stage',
      sortable: true,
      sortValue: (r) => r.status,
      render: (r) => <StatusChip label={r.status} />,
    },
    {
      key: 'actions',
      label: 'Actions',
      render: (r) => (
        <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
          <Button variant="ghost" size="xs" onClick={() => setDetailReturn(r)} title="Inspect details">
            <Eye className="w-3.5 h-3.5" />
          </Button>
          {canApprove && !r.manualReviewApproved && (
            <Button variant="amber" size="xs" onClick={() => approveReturnInspection(r.id)}>
              <CheckCircle2 className="w-3.5 h-3.5" />
              Approve
            </Button>
          )}
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-4">
      <PageHeader
        title="Returns & Inspection"
        subtitle="Compute duration and policy-based late fees; manual review required before final billing"
        actions={
          <>
            {canExport && (
              <Button
                variant="secondary"
                size="sm"
                onClick={() =>
                  exportToCSV(
                    'leo-rentsphere-returns.csv',
                    returns.map((r) => ({
                      RefID: r.referenceId,
                      Booking: bookingLabel(r.bookingId),
                      ReturnedDate: r.returnedDate,
                      LateDays: r.lateUnits,
                      Condition: r.condition,
                      MissingAccessories: r.missingAccessories,
                      DamageFee: r.damageFee,
                      LateFee: r.lateFee,
                      ExtraUsageFee: r.extraUsageFee,
                      Status: r.status,
                    }))
                  )
                }
              >
                <Download className="w-3.5 h-3.5" />
                Export CSV
              </Button>
            )}
            {canCreate && checkedOutBookings.length > 0 && (
              <Button variant="primary" size="sm" onClick={() => openForBooking(checkedOutBookings[0].id)}>
                <Plus className="w-3.5 h-3.5" />
                Log Return Inspection
              </Button>
            )}
          </>
        }
      />

      <DataTable
        rows={returns.filter((r) => !r.archived)}
        columns={columns}
        searchPlaceholder="Search return ref, customer, missing items..."
        searchFilter={(r, q) =>
          r.referenceId.toLowerCase().includes(q) ||
          bookingLabel(r.bookingId).toLowerCase().includes(q) ||
          r.missingAccessories.toLowerCase().includes(q)
        }
        onRowClick={(row) => setDetailReturn(row)}
      />

      {/* Return Inspection Modal */}
      <Modal
        open={modalOpen}
        onClose={() => { setModalOpen(false); setSearchParams({}); }}
        title="Log Return & Inspection"
        subtitle="Fees are auto-calculated from configured late-fee policy and queued for manual review."
        footer={
          <>
            <Button variant="secondary" onClick={() => setModalOpen(false)}>Cancel</Button>
            <Button variant="primary" onClick={handleSubmit}>
              <ClipboardCheck className="w-4 h-4" />
              Save for Review
            </Button>
          </>
        }
      >
        <form onSubmit={handleSubmit} className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <div className="sm:col-span-2">
            <FormField label="Active Checked-Out Booking" required>
              <Select value={selectedBookingId} onChange={(e) => openForBooking(e.target.value)}>
                {checkedOutBookings.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.referenceId} — {b.customerNameSnapshot} (Due: {formatDate(b.returnDate)})
                  </option>
                ))}
              </Select>
            </FormField>
          </div>
          <FormField label="Actual Returned Date" required>
            <Input type="date" value={returnedDate} onChange={(e) => handleReturnDateChange(e.target.value)} />
          </FormField>
          <FormField label="Returned Condition">
            <Select value={condition} onChange={(e) => setCondition(e.target.value as AssetCondition)}>
              <option value="Excellent">Excellent</option>
              <option value="Good">Good</option>
              <option value="Fair">Fair</option>
              <option value="Needs Service">Needs Service (Auto-holds asset)</option>
              <option value="Damaged">Damaged (Auto-holds asset)</option>
            </Select>
          </FormField>
          <FormField label={`Late Fee (₹) · ${settings.defaultLateFeeMultiplier}× policy`}>
            <Input type="number" min={0} value={lateFee} onChange={(e) => setLateFee(Number(e.target.value))} />
          </FormField>
          <FormField label="Damage Fee (₹)">
            <Input type="number" min={0} value={damageFee} onChange={(e) => setDamageFee(Number(e.target.value))} />
          </FormField>
          <FormField label="Missing Accessories">
            <Input
              value={missingAccessories}
              onChange={(e) => setMissingAccessories(e.target.value)}
              placeholder="e.g. 1x Cable clamp missing"
            />
          </FormField>
          <FormField label="Missing Accessory Fee (₹)">
            <Input type="number" min={0} value={missingAccessoryFee} onChange={(e) => setMissingAccessoryFee(Number(e.target.value))} />
          </FormField>
          <FormField label="Extra Usage / Fuel Fee (₹)">
            <Input type="number" min={0} value={extraUsageFee} onChange={(e) => setExtraUsageFee(Number(e.target.value))} />
          </FormField>
          <FormField label="Inspector">
            <Select value={inspectorId} onChange={(e) => setInspectorId(e.target.value)}>
              {staff.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </Select>
          </FormField>
          <div className="sm:col-span-2">
            <FormField label="Inspection Notes">
              <Textarea
                rows={3}
                value={inspectionNotes}
                onChange={(e) => setInspectionNotes(e.target.value)}
                placeholder="Log condition findings, wear/tear observations, or required service..."
              />
            </FormField>
          </div>
          <div className="sm:col-span-2 p-3 rounded-xl bg-[var(--amber-soft)] text-[var(--amber-text)] text-xs flex items-center justify-between">
            <span>Total Extra Inspection Charges (before GST)</span>
            <strong className="text-sm">
              {formatINR(lateFee + damageFee + missingAccessoryFee + extraUsageFee)}
            </strong>
          </div>
        </form>
      </Modal>

      {/* Detail Drawer */}
      <Drawer
        open={Boolean(detailReturn)}
        onClose={() => setDetailReturn(null)}
        title={detailReturn?.referenceId ?? ''}
        subtitle={detailReturn ? bookingLabel(detailReturn.bookingId) : ''}
      >
        {detailReturn && (
          <div className="space-y-4 text-xs">
            <div className="flex flex-wrap gap-2">
              <StatusChip label={detailReturn.status} />
              <StatusChip label={detailReturn.condition} />
            </div>

            <div className="grid grid-cols-2 gap-3 p-3.5 rounded-xl bg-[var(--bg-surface-muted)] border border-[var(--border-subtle)]">
              <div><span className="text-[var(--text-muted)] block">Scheduled Return</span><strong>{formatDate(detailReturn.scheduledReturnDate, settings.dateFormat)}</strong></div>
              <div><span className="text-[var(--text-muted)] block">Actual Return</span><strong>{formatDate(detailReturn.returnedDate, settings.dateFormat)}</strong></div>
              <div><span className="text-[var(--text-muted)] block">Late Days / Fee</span><strong>{detailReturn.lateUnits}d · {formatINR(detailReturn.lateFee)}</strong></div>
              <div><span className="text-[var(--text-muted)] block">Damage Fee</span><strong>{formatINR(detailReturn.damageFee)}</strong></div>
              <div><span className="text-[var(--text-muted)] block">Missing Acc Fee</span><strong>{formatINR(detailReturn.missingAccessoryFee)}</strong></div>
              <div><span className="text-[var(--text-muted)] block">Extra Usage Fee</span><strong>{formatINR(detailReturn.extraUsageFee)}</strong></div>
              <div><span className="text-[var(--text-muted)] block">Inspector</span><strong>{inspectorName(detailReturn.inspectorId)}</strong></div>
              <div><span className="text-[var(--text-muted)] block">Manual Review</span><strong>{detailReturn.manualReviewApproved ? `Approved (${detailReturn.approvedBy})` : 'Pending'}</strong></div>
            </div>

            <div>
              <h3 className="font-bold mb-1">Missing Accessories</h3>
              <p className="text-[var(--text-secondary)]">{detailReturn.missingAccessories || 'None reported'}</p>
            </div>
            <div>
              <h3 className="font-bold mb-1">Inspection Notes</h3>
              <p className="text-[var(--text-secondary)]">{detailReturn.inspectionNotes || '—'}</p>
            </div>

            {canApprove && !detailReturn.manualReviewApproved && (
              <div className="pt-2">
                <Button
                  variant="amber"
                  onClick={() => {
                    approveReturnInspection(detailReturn.id);
                    setDetailReturn(null);
                  }}
                >
                  <CheckCircle2 className="w-4 h-4" />
                  Approve for Final Billing
                </Button>
                <p className="text-[10px] text-[var(--text-muted)] mt-1.5">
                  Approval posts fee line items and deposit adjustment to the linked Invoice & Deposit record.
                </p>
              </div>
            )}
          </div>
        )}
      </Drawer>
    </div>
  );
};
