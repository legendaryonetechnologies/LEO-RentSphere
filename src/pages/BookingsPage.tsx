import React, { useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { addDays, format, parseISO } from 'date-fns';
import {
  AlertTriangle,
  Archive,
  CalendarDays,
  CheckCircle2,
  Copy,
  Download,
  Eye,
  FileSignature,
  Kanban,
  List,
  Plus,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import { useRentSphereStore } from '../store/useRentSphereStore';
import {
  calculateBookingTotals,
  calculateDurationUnits,
  checkAssetAvailability,
} from '../lib/calculations';
import { canPerform } from '../lib/permissions';
import {
  cn,
  exportToCSV,
  exportToExcel,
  formatDate,
  formatINR,
  getTodayISO,
} from '../lib/format';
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
  Textarea,
} from '../components/ui/Primitives';
import { DataTable, type ColumnDef } from '../components/ui/DataTable';
import type { Booking, BookingStage, RateBasis } from '../types/domain';

const STAGES: BookingStage[] = [
  'Draft',
  'Confirmed',
  'Checked Out',
  'Returned',
  'Reconciled',
  'Cancelled',
];

export const BookingsPage: React.FC = () => {
  const {
    bookings,
    assets,
    customers,
    branches,
    staff,
    maintenance,
    settings,
    createBooking,
    updateBookingStage,
    duplicateBooking,
    toggleArchiveBooking,
    addCustomer,
  } = useRentSphereStore();

  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const todayISO = getTodayISO();

  const [viewMode, setViewMode] = useState<'calendar' | 'list' | 'kanban'>(
    searchParams.get('filter') ? 'list' : 'calendar'
  );
  const [stageFilter, setStageFilter] = useState(
    searchParams.get('filter') === 'overdue'
      ? 'OVERDUE'
      : searchParams.get('filter') === 'future'
      ? 'FUTURE'
      : 'ALL'
  );
  const [showArchived, setShowArchived] = useState(false);

  // Calendar anchor
  const [calStart, setCalStart] = useState(addDays(parseISO(todayISO), -2));
  const calDays = useMemo(
    () => Array.from({ length: 14 }, (_, i) => format(addDays(calStart, i), 'yyyy-MM-dd')),
    [calStart]
  );

  // Create Booking Modal
  const [modalOpen, setModalOpen] = useState(searchParams.get('new') === '1');
  const [customerId, setCustomerId] = useState(customers[0]?.id ?? '');
  const [branchId, setBranchId] = useState(branches[0]?.id ?? 'br-chn');
  const [pickupDate, setPickupDate] = useState(todayISO);
  const [returnDate, setReturnDate] = useState(format(addDays(parseISO(todayISO), 2), 'yyyy-MM-dd'));
  const [rateBasis, setRateBasis] = useState<RateBasis>('daily');
  const [discountAmount, setDiscountAmount] = useState(0);
  const [taxPercent, setTaxPercent] = useState(settings.defaultTaxPercent);
  const [assignedAgentId, setAssignedAgentId] = useState(staff[1]?.id ?? staff[0]?.id ?? '');
  const [purpose, setPurpose] = useState('');
  const [notes, setNotes] = useState('');
  const [bookingStage, setBookingStage] = useState<BookingStage>('Confirmed');
  const [selectedItems, setSelectedItems] = useState<Array<{ assetId: string; quantity: number }>>([
    { assetId: assets.find((a) => !a.archived && a.status === 'Available')?.id ?? assets[0]?.id ?? '', quantity: 1 },
  ]);
  const [formError, setFormError] = useState('');

  // Quick customer add
  const [showNewCustomer, setShowNewCustomer] = useState(false);
  const [newCustCompany, setNewCustCompany] = useState('');
  const [newCustName, setNewCustName] = useState('');
  const [newCustPhone, setNewCustPhone] = useState('');

  const [detailBooking, setDetailBooking] = useState<Booking | null>(null);

  const canCreate = canPerform(settings.activeRole, 'bookings', 'create');
  const canEdit = canPerform(settings.activeRole, 'bookings', 'edit');
  const canArchive = canPerform(settings.activeRole, 'bookings', 'archive');
  const canExport = canPerform(settings.activeRole, 'bookings', 'export');

  const activeAssets = useMemo(
    () =>
      assets.filter(
        (a) =>
          !a.archived &&
          a.status !== 'Retired' &&
          (settings.activeBranchFilter === 'ALL' || a.branchId === settings.activeBranchFilter)
      ),
    [assets, settings.activeBranchFilter]
  );

  const filteredBookings = useMemo(() => {
    return bookings.filter((b) => {
      if (b.archived !== showArchived) return false;
      if (settings.activeBranchFilter !== 'ALL' && b.branchId !== settings.activeBranchFilter) return false;
      if (stageFilter === 'OVERDUE') {
        return b.stage === 'Checked Out' && b.returnDate < todayISO;
      }
      if (stageFilter === 'FUTURE') {
        return (b.stage === 'Confirmed' || b.stage === 'Draft') && b.pickupDate >= todayISO;
      }
      if (stageFilter !== 'ALL' && b.stage !== stageFilter) return false;
      return true;
    });
  }, [bookings, showArchived, settings.activeBranchFilter, stageFilter, todayISO]);

  // Live availability & pricing preview in modal
  const durationUnits = useMemo(
    () => calculateDurationUnits(pickupDate, returnDate, rateBasis),
    [pickupDate, returnDate, rateBasis]
  );

  const itemPreviews = useMemo(() => {
    return selectedItems.map((line) => {
      const asset = assets.find((a) => a.id === line.assetId);
      if (!asset) return null;
      const avail = checkAssetAvailability({
        asset,
        pickupDate,
        returnDate,
        bookings,
        maintenance,
      });
      const unitRate = rateBasis === 'hourly' ? asset.hourlyRate : asset.dailyRate;
      return {
        asset,
        quantity: line.quantity,
        unitRateSnapshot: unitRate,
        depositPerUnitSnapshot: asset.depositAmount,
        availability: avail,
        hasConflict: avail.maintenanceBlocked || line.quantity > avail.availableQuantity,
      };
    });
  }, [selectedItems, assets, pickupDate, returnDate, bookings, maintenance, rateBasis]);

  const previewTotals = useMemo(() => {
    const valid = itemPreviews.filter((p): p is NonNullable<typeof p> => Boolean(p));
    return calculateBookingTotals({
      items: valid,
      durationUnits,
      discountAmount,
      taxPercent,
    });
  }, [itemPreviews, durationUnits, discountAmount, taxPercent]);

  const hasAnyConflict = itemPreviews.some((p) => p?.hasConflict);

  const handleQuickAddCustomer = () => {
    const res = addCustomer({
      company: newCustCompany,
      name: newCustName,
      phone: newCustPhone || '+91 98400 00000',
      email: 'demo@customer.local',
      gstNumber: '33DEMO0000A1Z1',
      city: 'Chennai',
      address: 'Tamil Nadu (Demo)',
      idProofLabel: 'Demo ID',
      notes: 'Added via quick booking form',
    });
    if (res.ok && res.id) {
      setCustomerId(res.id);
      setShowNewCustomer(false);
      setNewCustCompany('');
      setNewCustName('');
      setNewCustPhone('');
    }
  };

  const handleCreateBooking = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    if (!customerId) return setFormError('Please select a customer.');
    if (!purpose.trim()) return setFormError('Please enter project / usage purpose.');
    if (returnDate < pickupDate) return setFormError('Return date must be on or after pickup date.');
    if (selectedItems.length === 0) return setFormError('Add at least one equipment item.');

    const res = createBooking({
      customerId,
      branchId,
      pickupDate,
      returnDate,
      rateBasis,
      discountAmount,
      taxPercent,
      assignedAgentId,
      purpose,
      notes,
      items: selectedItems,
      stage: bookingStage,
    });
    if (!res.ok) {
      setFormError(res.error ?? 'Booking could not be created.');
      return;
    }
    setModalOpen(false);
    setSearchParams({});
    setPurpose('');
    setNotes('');
    setDiscountAmount(0);
  };

  const handleExport = (fmt: 'csv' | 'xlsx') => {
    const rows = filteredBookings.map((b) => ({
      'Reference ID': b.referenceId,
      Customer: b.customerNameSnapshot,
      Assets: b.items.map((i) => `${i.quantity}x ${i.assetNameSnapshot}`).join('; '),
      Pickup: b.pickupDate,
      Return: b.returnDate,
      Duration: `${b.durationUnits} ${b.rateBasis === 'hourly' ? 'hrs' : 'days'}`,
      Subtotal: b.subtotal,
      Discount: b.discountAmount,
      Tax: b.taxAmount,
      Total: b.totalAmount,
      Deposit: b.depositExpected,
      Stage: b.stage,
    }));
    if (fmt === 'csv') exportToCSV('leo-rentsphere-bookings.csv', rows);
    else exportToExcel('leo-rentsphere-bookings.xlsx', 'Bookings', rows);
  };

  const columns: ColumnDef<Booking>[] = [
    {
      key: 'referenceId',
      label: 'Ref ID',
      sortable: true,
      sortValue: (b) => b.referenceId,
      render: (b) => <span className="font-semibold text-[var(--accent-primary)] whitespace-nowrap">{b.referenceId}</span>,
    },
    {
      key: 'customer',
      label: 'Customer',
      sortable: true,
      sortValue: (b) => b.customerNameSnapshot,
      render: (b) => (
        <div>
          <div className="font-semibold text-[var(--text-primary)]">{b.customerNameSnapshot}</div>
          <div className="text-[10px] text-[var(--text-muted)] truncate max-w-[180px]">{b.purpose}</div>
        </div>
      ),
    },
    {
      key: 'assets',
      label: 'Assets & Qty',
      render: (b) => (
        <div className="max-w-[210px] truncate text-[var(--text-secondary)]">
          {b.items.map((i) => `${i.quantity}× ${i.assetNameSnapshot}`).join(', ')}
        </div>
      ),
    },
    {
      key: 'dates',
      label: 'Pickup / Return',
      sortable: true,
      sortValue: (b) => b.pickupDate,
      render: (b) => {
        const overdue = b.stage === 'Checked Out' && b.returnDate < todayISO;
        return (
          <div className="whitespace-nowrap">
            <span>{formatDate(b.pickupDate, settings.dateFormat)}</span>
            <span className="mx-1 text-[var(--text-muted)]">→</span>
            <span className={overdue ? 'text-rose-600 font-semibold' : ''}>
              {formatDate(b.returnDate, settings.dateFormat)}
            </span>
          </div>
        );
      },
    },
    {
      key: 'total',
      label: 'Total / Deposit',
      sortable: true,
      sortValue: (b) => b.totalAmount,
      render: (b) => (
        <div className="whitespace-nowrap">
          <div className="font-semibold">{formatINR(b.totalAmount, settings.currencySymbol)}</div>
          <div className="text-[10px] text-[var(--text-muted)]">Dep: {formatINR(b.depositExpected, settings.currencySymbol)}</div>
        </div>
      ),
    },
    {
      key: 'stage',
      label: 'Booking Stage',
      sortable: true,
      sortValue: (b) => b.stage,
      render: (b) => {
        const overdue = b.stage === 'Checked Out' && b.returnDate < todayISO;
        return (
          <div className="flex items-center gap-1">
            <StatusChip label={b.stage} />
            {overdue && <StatusChip label="Overdue" />}
          </div>
        );
      },
    },
    {
      key: 'actions',
      label: 'Actions',
      render: (b) => (
        <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
          <Button variant="ghost" size="xs" onClick={() => setDetailBooking(b)} title="Details">
            <Eye className="w-3.5 h-3.5" />
          </Button>
          {canCreate && (
            <Button variant="ghost" size="xs" onClick={() => duplicateBooking(b.id)} title="Duplicate as Draft">
              <Copy className="w-3.5 h-3.5" />
            </Button>
          )}
          {canArchive && (
            <Button variant="ghost" size="xs" onClick={() => toggleArchiveBooking(b.id)} title={b.archived ? 'Restore' : 'Archive'}>
              {b.archived ? <RotateCcw className="w-3.5 h-3.5" /> : <Archive className="w-3.5 h-3.5" />}
            </Button>
          )}
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-4">
      <PageHeader
        title="Availability & Bookings"
        subtitle="Check date-range conflicts, schedule equipment pools and track booking pipeline stages"
        actions={
          <>
            <div className="inline-flex rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-0.5">
              <button
                onClick={() => setViewMode('calendar')}
                className={cn(
                  'px-2.5 py-1 rounded-md text-xs font-medium inline-flex items-center gap-1 cursor-pointer',
                  viewMode === 'calendar' ? 'bg-[var(--accent-soft)] text-[var(--accent-primary)]' : 'text-[var(--text-secondary)]'
                )}
              >
                <CalendarDays className="w-3.5 h-3.5" />
                Calendar
              </button>
              <button
                onClick={() => setViewMode('list')}
                className={cn(
                  'px-2.5 py-1 rounded-md text-xs font-medium inline-flex items-center gap-1 cursor-pointer',
                  viewMode === 'list' ? 'bg-[var(--accent-soft)] text-[var(--accent-primary)]' : 'text-[var(--text-secondary)]'
                )}
              >
                <List className="w-3.5 h-3.5" />
                List
              </button>
              <button
                onClick={() => setViewMode('kanban')}
                className={cn(
                  'px-2.5 py-1 rounded-md text-xs font-medium inline-flex items-center gap-1 cursor-pointer',
                  viewMode === 'kanban' ? 'bg-[var(--accent-soft)] text-[var(--accent-primary)]' : 'text-[var(--text-secondary)]'
                )}
              >
                <Kanban className="w-3.5 h-3.5" />
                Board
              </button>
            </div>
            {canExport && (
              <>
                <Button variant="secondary" size="sm" onClick={() => handleExport('csv')}>
                  <Download className="w-3.5 h-3.5" />
                  CSV
                </Button>
                <Button variant="secondary" size="sm" onClick={() => handleExport('xlsx')}>
                  <Download className="w-3.5 h-3.5" />
                  Excel
                </Button>
              </>
            )}
            {canCreate && (
              <Button variant="primary" size="sm" onClick={() => { setFormError(''); setModalOpen(true); }}>
                <Plus className="w-3.5 h-3.5" />
                New Booking
              </Button>
            )}
          </>
        }
      />

      {/* VIEW 1: Availability Calendar Timeline */}
      {viewMode === 'calendar' && (
        <Card className="overflow-hidden">
          <div className="px-4 py-3 border-b border-[var(--border-subtle)] flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Button variant="secondary" size="xs" onClick={() => setCalStart((d) => addDays(d, -7))}>
                ← Prev 7d
              </Button>
              <Button variant="secondary" size="xs" onClick={() => setCalStart(addDays(parseISO(todayISO), -2))}>
                Today
              </Button>
              <Button variant="secondary" size="xs" onClick={() => setCalStart((d) => addDays(d, 7))}>
                Next 7d →
              </Button>
            </div>
            <div className="flex flex-wrap items-center gap-3 text-[11px] text-[var(--text-secondary)]">
              <span className="inline-flex items-center gap-1"><span className="w-3 h-3 rounded bg-emerald-500/20 border border-emerald-500/50" /> Free</span>
              <span className="inline-flex items-center gap-1"><span className="w-3 h-3 rounded bg-sky-500/70" /> Reserved</span>
              <span className="inline-flex items-center gap-1"><span className="w-3 h-3 rounded bg-[#0f4c5c]" /> Checked Out</span>
              <span className="inline-flex items-center gap-1"><span className="w-3 h-3 rounded bg-amber-500/80" /> Maintenance Hold</span>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-[11px] border-collapse min-w-[920px]">
              <thead>
                <tr className="bg-[var(--bg-surface-muted)] border-b border-[var(--border-subtle)]">
                  <th className="py-2 px-3 text-left font-semibold sticky left-0 bg-[var(--bg-surface-muted)] z-10 w-56 border-r border-[var(--border-subtle)]">
                    Equipment / Pool
                  </th>
                  {calDays.map((day) => {
                    const isToday = day === todayISO;
                    return (
                      <th
                        key={day}
                        className={cn(
                          'py-2 px-1 text-center font-medium border-r border-[var(--border-subtle)] min-w-[54px]',
                          isToday && 'bg-[var(--amber-soft)] text-[var(--amber-text)] font-bold'
                        )}
                      >
                        <div>{format(parseISO(day), 'EEE')}</div>
                        <div>{format(parseISO(day), 'dd')}</div>
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {activeAssets.map((asset) => (
                  <tr key={asset.id} className="hover:bg-[var(--bg-surface-hover)]/40">
                    <td className="py-2 px-3 sticky left-0 bg-[var(--bg-surface)] z-10 border-r border-[var(--border-subtle)]">
                      <div className="font-semibold text-[var(--text-primary)] truncate max-w-[200px]">{asset.name}</div>
                      <div className="text-[10px] text-[var(--text-muted)]">
                        {asset.assetCode} · Qty: {asset.totalQuantity}
                      </div>
                    </td>
                    {calDays.map((day) => {
                      const avail = checkAssetAvailability({
                        asset,
                        pickupDate: day,
                        returnDate: day,
                        bookings,
                        maintenance,
                      });
                      const isCheckedOut = bookings.some(
                        (b) =>
                          !b.archived &&
                          b.stage === 'Checked Out' &&
                          b.pickupDate <= day &&
                          b.returnDate >= day &&
                          b.items.some((i) => i.assetId === asset.id)
                      );

                      let cellClass = 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300';
                      let label = `${avail.availableQuantity}`;
                      let title = `${avail.availableQuantity} of ${asset.totalQuantity} available on ${day}`;

                      if (avail.maintenanceBlocked) {
                        cellClass = 'bg-amber-500/80 text-white font-semibold';
                        label = 'MNT';
                        title = `Maintenance hold: ${avail.conflictingMaintenance[0]?.fault ?? 'Blocked'}`;
                      } else if (avail.bookedQuantity > 0 && isCheckedOut) {
                        cellClass = 'bg-[#0f4c5c] text-white font-semibold';
                        label = avail.availableQuantity > 0 ? `${avail.bookedQuantity}/${asset.totalQuantity}` : 'OUT';
                        title = avail.conflictingBookings.map((c) => `${c.referenceId} (${c.customer})`).join(', ');
                      } else if (avail.bookedQuantity > 0) {
                        cellClass = 'bg-sky-600/80 text-white font-semibold';
                        label = avail.availableQuantity > 0 ? `${avail.bookedQuantity}/${asset.totalQuantity}` : 'RSV';
                        title = avail.conflictingBookings.map((c) => `${c.referenceId} (${c.customer})`).join(', ');
                      }

                      return (
                        <td
                          key={day}
                          title={title}
                          className="p-1 border-r border-[var(--border-subtle)] text-center align-middle"
                        >
                          <div className={cn('rounded-md py-1.5 text-[10px] leading-none', cellClass)}>
                            {label}
                          </div>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {/* VIEW 2: List Table */}
      {viewMode === 'list' && (
        <DataTable
          rows={filteredBookings}
          columns={columns}
          searchPlaceholder="Search booking ref, customer, purpose..."
          searchFilter={(b, q) =>
            b.referenceId.toLowerCase().includes(q) ||
            b.customerNameSnapshot.toLowerCase().includes(q) ||
            b.purpose.toLowerCase().includes(q) ||
            b.items.some((i) => i.assetNameSnapshot.toLowerCase().includes(q))
          }
          filterBar={
            <>
              <Select
                value={stageFilter}
                onChange={(e) => setStageFilter(e.target.value)}
                className="w-auto text-xs py-1.5"
              >
                <option value="ALL">All Stages</option>
                <option value="OVERDUE">Overdue Returns</option>
                <option value="FUTURE">Future Bookings</option>
                {STAGES.map((s) => <option key={s} value={s}>{s}</option>)}
              </Select>
              <Button
                variant={showArchived ? 'amber' : 'secondary'}
                size="sm"
                onClick={() => setShowArchived((v) => !v)}
              >
                {showArchived ? 'Archived' : 'Active'}
              </Button>
            </>
          }
          onRowClick={(row) => setDetailBooking(row)}
        />
      )}

      {/* VIEW 3: Kanban Stage Board */}
      {viewMode === 'kanban' && (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5">
          {STAGES.filter((s) => s !== 'Cancelled').map((stage) => {
            const list = bookings.filter(
              (b) =>
                !b.archived &&
                b.stage === stage &&
                (settings.activeBranchFilter === 'ALL' || b.branchId === settings.activeBranchFilter)
            );
            return (
              <Card key={stage} className="p-3 bg-[var(--bg-surface-muted)]">
                <div className="flex items-center justify-between mb-2.5 px-1">
                  <span className="text-xs font-bold text-[var(--text-primary)]">{stage}</span>
                  <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-[var(--bg-surface)] border border-[var(--border-subtle)]">
                    {list.length}
                  </span>
                </div>
                <div className="space-y-2">
                  {list.length === 0 ? (
                    <div className="text-[11px] text-[var(--text-muted)] text-center py-6 border border-dashed border-[var(--border-strong)] rounded-lg">
                      No bookings in {stage}
                    </div>
                  ) : (
                    list.map((b) => {
                      const overdue = b.stage === 'Checked Out' && b.returnDate < todayISO;
                      return (
                        <div
                          key={b.id}
                          onClick={() => setDetailBooking(b)}
                          className="p-3 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] hover:border-[var(--accent-primary)] cursor-pointer transition-colors"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-bold text-[var(--accent-primary)]">{b.referenceId}</span>
                            {overdue && <StatusChip label="Overdue" />}
                          </div>
                          <div className="text-xs font-semibold mt-1">{b.customerNameSnapshot}</div>
                          <div className="text-[11px] text-[var(--text-muted)] mt-0.5 truncate">
                            {b.items.map((i) => `${i.quantity}× ${i.assetNameSnapshot}`).join(', ')}
                          </div>
                          <div className="flex items-center justify-between mt-2 pt-2 border-t border-[var(--border-subtle)] text-[11px]">
                            <span className="text-[var(--text-secondary)]">
                              {formatDate(b.pickupDate, 'dd MMM')} → {formatDate(b.returnDate, 'dd MMM')}
                            </span>
                            <span className="font-bold">{formatINR(b.totalAmount, settings.currencySymbol)}</span>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </Card>
            );
          })}
        </div>
      )}

      {/* Create Booking Modal */}
      <Modal
        open={modalOpen}
        onClose={() => { setModalOpen(false); setSearchParams({}); }}
        title="New Equipment Booking"
        subtitle="Real-time date-range conflict checks prevent double booking and maintenance overlaps."
        size="xl"
        footer={
          <>
            <Button variant="secondary" onClick={() => setModalOpen(false)}>Cancel</Button>
            <Button variant="primary" disabled={hasAnyConflict} onClick={handleCreateBooking}>
              {hasAnyConflict ? 'Resolve Conflict to Save' : 'Create Booking'}
            </Button>
          </>
        }
      >
        <form onSubmit={handleCreateBooking} className="space-y-4">
          {formError && (
            <div className="p-3 rounded-lg bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              {formError}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <FormField label="Customer" required>
              <div className="flex gap-1.5">
                <Select value={customerId} onChange={(e) => setCustomerId(e.target.value)}>
                  {customers.map((c) => (
                    <option key={c.id} value={c.id}>{c.company}</option>
                  ))}
                </Select>
                <Button variant="secondary" size="sm" onClick={() => setShowNewCustomer((v) => !v)} title="Quick add customer">
                  <Plus className="w-3.5 h-3.5" />
                </Button>
              </div>
            </FormField>
            <FormField label="Branch" required>
              <Select value={branchId} onChange={(e) => setBranchId(e.target.value)}>
                {branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
              </Select>
            </FormField>
            <FormField label="Booking Stage">
              <Select value={bookingStage} onChange={(e) => setBookingStage(e.target.value as BookingStage)}>
                <option value="Draft">Draft</option>
                <option value="Confirmed">Confirmed</option>
              </Select>
            </FormField>
          </div>

          {showNewCustomer && (
            <div className="p-3 rounded-xl bg-[var(--bg-surface-muted)] border border-[var(--border-subtle)] grid grid-cols-1 sm:grid-cols-4 gap-2.5 items-end">
              <Input placeholder="Company name" value={newCustCompany} onChange={(e) => setNewCustCompany(e.target.value)} />
              <Input placeholder="Contact person" value={newCustName} onChange={(e) => setNewCustName(e.target.value)} />
              <Input placeholder="Phone" value={newCustPhone} onChange={(e) => setNewCustPhone(e.target.value)} />
              <Button variant="amber" size="sm" onClick={handleQuickAddCustomer}>Save Customer</Button>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
            <FormField label="Pickup Date" required>
              <Input type="date" value={pickupDate} onChange={(e) => setPickupDate(e.target.value)} />
            </FormField>
            <FormField label="Return Date" required>
              <Input type="date" value={returnDate} onChange={(e) => setReturnDate(e.target.value)} />
            </FormField>
            <FormField label="Rate Basis">
              <Select value={rateBasis} onChange={(e) => setRateBasis(e.target.value as RateBasis)}>
                <option value="daily">Daily Rate</option>
                <option value="hourly">Hourly (8h shift/day)</option>
              </Select>
            </FormField>
            <FormField label="Assigned Agent">
              <Select value={assignedAgentId} onChange={(e) => setAssignedAgentId(e.target.value)}>
                {staff.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </Select>
            </FormField>
          </div>

          {/* Line items with live availability check */}
          <div className="border border-[var(--border-subtle)] rounded-xl overflow-hidden">
            <div className="px-3.5 py-2 bg-[var(--bg-surface-muted)] border-b border-[var(--border-subtle)] flex items-center justify-between">
              <span className="text-xs font-bold">Equipment Line Items & Conflict Check</span>
              <Button
                variant="secondary"
                size="xs"
                onClick={() =>
                  setSelectedItems((prev) => [
                    ...prev,
                    { assetId: activeAssets[0]?.id ?? assets[0]?.id ?? '', quantity: 1 },
                  ])
                }
              >
                <Plus className="w-3 h-3" /> Add Item
              </Button>
            </div>
            <div className="divide-y divide-[var(--border-subtle)] p-3 space-y-2.5">
              {selectedItems.map((line, idx) => {
                const preview = itemPreviews[idx];
                return (
                  <div key={idx} className="pt-2 first:pt-0 space-y-1.5">
                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
                      <div className="sm:col-span-6">
                        <Select
                          value={line.assetId}
                          onChange={(e) =>
                            setSelectedItems((prev) =>
                              prev.map((p, i) => (i === idx ? { ...p, assetId: e.target.value } : p))
                            )
                          }
                        >
                          {assets.filter((a) => !a.archived && a.status !== 'Retired').map((a) => (
                            <option key={a.id} value={a.id}>
                              {a.assetCode} — {a.name} ({formatINR(rateBasis === 'hourly' ? a.hourlyRate : a.dailyRate)}/{rateBasis === 'hourly' ? 'h' : 'd'})
                            </option>
                          ))}
                        </Select>
                      </div>
                      <div className="sm:col-span-2">
                        <Input
                          type="number"
                          min={1}
                          value={line.quantity}
                          onChange={(e) =>
                            setSelectedItems((prev) =>
                              prev.map((p, i) => (i === idx ? { ...p, quantity: Math.max(1, Number(e.target.value)) } : p))
                            )
                          }
                        />
                      </div>
                      <div className="sm:col-span-3 text-xs font-semibold text-right">
                        {preview
                          ? formatINR(preview.unitRateSnapshot * line.quantity * durationUnits)
                          : '—'}
                      </div>
                      <div className="sm:col-span-1 text-right">
                        {selectedItems.length > 1 && (
                          <Button
                            variant="ghost"
                            size="xs"
                            onClick={() => setSelectedItems((prev) => prev.filter((_, i) => i !== idx))}
                          >
                            <Trash2 className="w-3.5 h-3.5 text-rose-500" />
                          </Button>
                        )}
                      </div>
                    </div>
                    {preview && (
                      <div
                        className={cn(
                          'text-[11px] px-2.5 py-1 rounded-md inline-flex items-center gap-1.5',
                          preview.hasConflict
                            ? 'bg-rose-50 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300'
                            : 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                        )}
                      >
                        {preview.hasConflict ? (
                          <>
                            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                            {preview.availability.maintenanceBlocked
                              ? `Blocked by maintenance (${preview.availability.conflictingMaintenance[0]?.referenceId})`
                              : `Conflict: Only ${preview.availability.availableQuantity} of ${preview.availability.totalQuantity} available`}
                          </>
                        ) : (
                          <>
                            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                            Available: {preview.availability.availableQuantity} of {preview.availability.totalQuantity} unit(s) free
                          </>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <FormField label="Project / Usage Purpose" required>
              <Input value={purpose} onChange={(e) => setPurpose(e.target.value)} placeholder="e.g. Substation civil work" />
            </FormField>
            <FormField label="Discount (₹)">
              <Input type="number" min={0} value={discountAmount} onChange={(e) => setDiscountAmount(Number(e.target.value))} />
            </FormField>
            <FormField label="Demo GST / Tax (%)">
              <Input type="number" min={0} max={50} value={taxPercent} onChange={(e) => setTaxPercent(Number(e.target.value))} />
            </FormField>
          </div>

          <FormField label="Notes">
            <Textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Delivery, operator, or site access notes..." />
          </FormField>

          {/* Summary Box */}
          <div className="p-3.5 rounded-xl bg-[var(--bg-surface-muted)] border border-[var(--border-subtle)] grid grid-cols-2 sm:grid-cols-5 gap-3 text-xs">
            <div><span className="text-[var(--text-muted)] block">Duration</span><strong>{durationUnits} {rateBasis === 'hourly' ? 'hrs' : 'days'}</strong></div>
            <div><span className="text-[var(--text-muted)] block">Subtotal</span><strong>{formatINR(previewTotals.subtotal)}</strong></div>
            <div><span className="text-[var(--text-muted)] block">Tax ({taxPercent}%)</span><strong>{formatINR(previewTotals.taxAmount)}</strong></div>
            <div><span className="text-[var(--text-muted)] block">Payable Total</span><strong className="text-[var(--accent-primary)] text-sm">{formatINR(previewTotals.totalAmount)}</strong></div>
            <div><span className="text-[var(--text-muted)] block">Expected Deposit</span><strong className="text-amber-700 dark:text-amber-400">{formatINR(previewTotals.depositExpected)}</strong></div>
          </div>
        </form>
      </Modal>

      {/* Detail Drawer */}
      <Drawer
        open={Boolean(detailBooking)}
        onClose={() => setDetailBooking(null)}
        title={detailBooking?.referenceId ?? ''}
        subtitle={detailBooking ? `${detailBooking.customerNameSnapshot} · ${detailBooking.purpose}` : ''}
      >
        {detailBooking && (
          <div className="space-y-4 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <StatusChip label={detailBooking.stage} />
              {detailBooking.stage === 'Checked Out' && detailBooking.returnDate < todayISO && (
                <StatusChip label="Overdue" />
              )}
            </div>

            <div className="grid grid-cols-2 gap-3 p-3.5 rounded-xl bg-[var(--bg-surface-muted)] border border-[var(--border-subtle)]">
              <div><span className="text-[var(--text-muted)] block">Pickup Date</span><strong>{formatDate(detailBooking.pickupDate, settings.dateFormat)}</strong></div>
              <div><span className="text-[var(--text-muted)] block">Return Date</span><strong>{formatDate(detailBooking.returnDate, settings.dateFormat)}</strong></div>
              <div><span className="text-[var(--text-muted)] block">Total Payable</span><strong className="text-[var(--accent-primary)]">{formatINR(detailBooking.totalAmount)}</strong></div>
              <div><span className="text-[var(--text-muted)] block">Expected Deposit</span><strong>{formatINR(detailBooking.depositExpected)}</strong></div>
            </div>

            <div>
              <h3 className="font-bold mb-1.5">Booked Equipment</h3>
              <div className="space-y-1.5">
                {detailBooking.items.map((item) => (
                  <div key={item.assetId} className="p-2.5 rounded-lg border border-[var(--border-subtle)] flex items-center justify-between">
                    <div>
                      <div className="font-semibold">{item.assetNameSnapshot}</div>
                      <div className="text-[11px] text-[var(--text-muted)]">{item.assetCodeSnapshot} · {item.quantity} unit(s) @ {formatINR(item.unitRateSnapshot)}/{item.rateBasis === 'hourly' ? 'h' : 'd'}</div>
                    </div>
                    <span className="font-bold">{formatINR(item.lineSubtotal)}</span>
                  </div>
                ))}
              </div>
            </div>

            {/* Workflow transitions */}
            {canEdit && (
              <div className="p-3.5 rounded-xl border border-[var(--border-subtle)] space-y-2">
                <div className="font-bold text-[var(--text-primary)]">Workflow Actions</div>
                <div className="flex flex-wrap gap-2">
                  {detailBooking.stage === 'Draft' && (
                    <Button size="xs" onClick={() => { updateBookingStage(detailBooking.id, 'Confirmed'); setDetailBooking(null); }}>
                      Confirm Booking
                    </Button>
                  )}
                  {(detailBooking.stage === 'Confirmed' || detailBooking.stage === 'Draft') && (
                    <Button variant="amber" size="xs" onClick={() => navigate(`/agreements?bookingId=${detailBooking.id}`)}>
                      <FileSignature className="w-3.5 h-3.5" />
                      Proceed to Checkout
                    </Button>
                  )}
                  {detailBooking.stage === 'Checked Out' && (
                    <Button variant="amber" size="xs" onClick={() => navigate(`/returns?bookingId=${detailBooking.id}`)}>
                      Log Return Inspection
                    </Button>
                  )}
                  {(detailBooking.stage === 'Draft' || detailBooking.stage === 'Confirmed') && (
                    <Button variant="danger" size="xs" onClick={() => { updateBookingStage(detailBooking.id, 'Cancelled'); setDetailBooking(null); }}>
                      Cancel Booking
                    </Button>
                  )}
                </div>
              </div>
            )}

            {detailBooking.notes && (
              <div>
                <h3 className="font-bold mb-1">Notes</h3>
                <p className="text-[var(--text-secondary)] whitespace-pre-line">{detailBooking.notes}</p>
              </div>
            )}
          </div>
        )}
      </Drawer>
    </div>
  );
};
