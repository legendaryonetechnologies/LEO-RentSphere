import React, { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { CheckSquare, Download, Eye, FileSignature, Plus, Printer } from 'lucide-react';
import { useRentSphereStore } from '../store/useRentSphereStore';
import { canPerform } from '../lib/permissions';
import { exportToCSV, formatDate, formatINR, getTodayISO } from '../lib/format';
import {
  Button,
  FormField,
  Input,
  Modal,
  PageHeader,
  Select,
  StatusChip,
  Textarea,
} from '../components/ui/Primitives';
import { DataTable, type ColumnDef } from '../components/ui/DataTable';
import { BrandLogo } from '../components/ui/BrandLogo';
import type { AssetCondition, CheckoutAccessoryCheck, RentalAgreement } from '../types/domain';

export const AgreementsPage: React.FC = () => {
  const {
    agreements,
    bookings,
    assets,
    settings,
    createOrUpdateCheckout,
  } = useRentSphereStore();

  const [searchParams, setSearchParams] = useSearchParams();
  const canCreate = canPerform(settings.activeRole, 'agreements', 'create');
  const canExport = canPerform(settings.activeRole, 'agreements', 'export');

  const eligibleBookings = useMemo(
    () => bookings.filter((b) => !b.archived && (b.stage === 'Confirmed' || b.stage === 'Draft' || b.stage === 'Checked Out')),
    [bookings]
  );

  const [modalOpen, setModalOpen] = useState(false);
  const [selectedBookingId, setSelectedBookingId] = useState('');
  const [terms, setTerms] = useState(settings.defaultTerms);
  const [depositReceived, setDepositReceived] = useState(0);
  const [depositMode, setDepositMode] = useState<RentalAgreement['depositPaymentMode']>('UPI');
  const [conditionNote, setConditionNote] = useState<AssetCondition>('Good');
  const [meterSummary, setMeterSummary] = useState('');
  const [signatureLabel, setSignatureLabel] = useState('');
  const [staffSignatureLabel, setStaffSignatureLabel] = useState('Warehouse Clerk (Demo)');
  const [handoverDate, setHandoverDate] = useState(getTodayISO());
  const [notes, setNotes] = useState('');
  const [accessories, setAccessories] = useState<CheckoutAccessoryCheck[]>([]);
  const [checklist, setChecklist] = useState({
    idVerified: true,
    conditionPhotoLogged: true,
    safetyBriefingDone: true,
    accessoriesCounted: true,
    depositCollected: true,
  });

  const [printAgreement, setPrintAgreement] = useState<RentalAgreement | null>(null);

  const openForBooking = (bookingId: string) => {
    const b = bookings.find((x) => x.id === bookingId);
    if (!b) return;
    const existing = agreements.find((a) => a.bookingId === bookingId && !a.archived);
    setSelectedBookingId(bookingId);
    setTerms(existing?.terms ?? settings.defaultTerms);
    setDepositReceived(existing?.depositReceived ?? b.depositExpected);
    setDepositMode(existing?.depositPaymentMode ?? 'UPI');
    setConditionNote(existing?.checkoutConditionNote ?? 'Good');
    setMeterSummary(
      existing?.meterSummary ??
        b.items
          .map((i) => {
            const ast = assets.find((a) => a.id === i.assetId);
            return ast && ast.meterUnit !== 'none'
              ? `${i.assetCodeSnapshot}: ${ast.meterReading} ${ast.meterUnit}`
              : `${i.assetCodeSnapshot}: Visual OK`;
          })
          .join(' | ')
    );
    setSignatureLabel(existing?.signatureLabel ?? `${b.customerNameSnapshot} (Demo Sign)`);
    setStaffSignatureLabel(existing?.staffSignatureLabel ?? 'Depot Officer (Demo)');
    setHandoverDate(existing?.handoverDate ?? getTodayISO());
    setNotes(existing?.notes ?? '');
    setChecklist(
      existing?.checklistCompleted ?? {
        idVerified: true,
        conditionPhotoLogged: true,
        safetyBriefingDone: true,
        accessoriesCounted: true,
        depositCollected: true,
      }
    );

    if (existing?.accessories?.length) {
      setAccessories(existing.accessories);
    } else {
      const built: CheckoutAccessoryCheck[] = [];
      b.items.forEach((item) => {
        const ast = assets.find((a) => a.id === item.assetId);
        ast?.accessories.forEach((accName) => {
          built.push({
            name: `${accName} (${item.assetCodeSnapshot})`,
            expected: item.quantity,
            handedOver: item.quantity,
            conditionNote: 'Good',
          });
        });
      });
      setAccessories(built);
    }
    setModalOpen(true);
  };

  useEffect(() => {
    const qBookingId = searchParams.get('bookingId');
    if (qBookingId) {
      openForBooking(qBookingId);
    }
  }, [searchParams]);

  const handleSave = (completeCheckout: boolean) => {
    if (!selectedBookingId) return;
    const res = createOrUpdateCheckout({
      bookingId: selectedBookingId,
      terms,
      depositReceived,
      depositPaymentMode: depositMode,
      checkoutConditionNote: conditionNote,
      meterSummary,
      accessories,
      signatureLabel,
      staffSignatureLabel,
      handoverDate,
      checklistCompleted: checklist,
      notes,
      completeCheckout,
    });
    if (res.ok) {
      setModalOpen(false);
      setSearchParams({});
    }
  };

  const bookingLabel = (bookingId: string) => {
    const b = bookings.find((x) => x.id === bookingId);
    return b ? `${b.referenceId} · ${b.customerNameSnapshot}` : bookingId;
  };

  const columns: ColumnDef<RentalAgreement>[] = [
    {
      key: 'referenceId',
      label: 'Ref ID',
      sortable: true,
      sortValue: (a) => a.referenceId,
      render: (a) => <span className="font-semibold text-[var(--accent-primary)]">{a.referenceId}</span>,
    },
    {
      key: 'booking',
      label: 'Booking & Customer',
      render: (a) => <span className="font-medium">{bookingLabel(a.bookingId)}</span>,
    },
    {
      key: 'depositReceived',
      label: 'Deposit Received',
      sortable: true,
      sortValue: (a) => a.depositReceived,
      render: (a) => (
        <div>
          <div className="font-semibold">{formatINR(a.depositReceived, settings.currencySymbol)}</div>
          <div className="text-[10px] text-[var(--text-muted)]">{a.depositPaymentMode}</div>
        </div>
      ),
    },
    {
      key: 'condition',
      label: 'Checkout Condition',
      render: (a) => <StatusChip label={a.checkoutConditionNote} />,
    },
    {
      key: 'meter',
      label: 'Meter / Note',
      defaultHidden: true,
      render: (a) => <span className="text-[var(--text-secondary)] truncate max-w-[180px] block">{a.meterSummary}</span>,
    },
    {
      key: 'signature',
      label: 'Signatures',
      render: (a) => <span className="text-[var(--text-secondary)]">{a.signatureLabel}</span>,
    },
    {
      key: 'status',
      label: 'Status',
      sortable: true,
      sortValue: (a) => a.status,
      render: (a) => <StatusChip label={a.status} />,
    },
    {
      key: 'updated',
      label: 'Handover',
      render: (a) => formatDate(a.handoverDate, settings.dateFormat),
    },
    {
      key: 'actions',
      label: 'Actions',
      render: (a) => (
        <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
          <Button variant="ghost" size="xs" onClick={() => setPrintAgreement(a)} title="Print Preview">
            <Eye className="w-3.5 h-3.5" />
          </Button>
          {canCreate && a.status === 'Ready for Pickup' && (
            <Button variant="amber" size="xs" onClick={() => openForBooking(a.bookingId)}>
              Checkout
            </Button>
          )}
        </div>
      ),
    },
  ];

  const printBooking = printAgreement ? bookings.find((b) => b.id === printAgreement.bookingId) : undefined;

  return (
    <div className="space-y-4">
      <PageHeader
        title="Rental Agreement & Checkout"
        subtitle="Printable demo agreements, handover checklists, deposit collection and meter notes"
        actions={
          <>
            {canExport && (
              <Button
                variant="secondary"
                size="sm"
                onClick={() =>
                  exportToCSV(
                    'leo-rentsphere-agreements.csv',
                    agreements.map((a) => ({
                      RefID: a.referenceId,
                      Booking: bookingLabel(a.bookingId),
                      DepositReceived: a.depositReceived,
                      PaymentMode: a.depositPaymentMode,
                      Condition: a.checkoutConditionNote,
                      HandoverDate: a.handoverDate,
                      Status: a.status,
                    }))
                  )
                }
              >
                <Download className="w-3.5 h-3.5" />
                Export CSV
              </Button>
            )}
            {canCreate && eligibleBookings.length > 0 && (
              <Button variant="primary" size="sm" onClick={() => openForBooking(eligibleBookings[0].id)}>
                <Plus className="w-3.5 h-3.5" />
                New Checkout Handover
              </Button>
            )}
          </>
        }
      />

      <DataTable
        rows={agreements.filter((a) => !a.archived)}
        columns={columns}
        searchPlaceholder="Search agreement ref, customer, signature..."
        searchFilter={(a, q) =>
          a.referenceId.toLowerCase().includes(q) ||
          bookingLabel(a.bookingId).toLowerCase().includes(q) ||
          a.signatureLabel.toLowerCase().includes(q)
        }
        onRowClick={(row) => setPrintAgreement(row)}
      />

      {/* Checkout / Agreement Form Modal */}
      <Modal
        open={modalOpen}
        onClose={() => { setModalOpen(false); setSearchParams({}); }}
        title="Agreement & Checkout Handover"
        subtitle="Completing checkout moves the booking to Checked Out, updates asset status and creates a draft invoice."
        size="xl"
        footer={
          <>
            <Button variant="secondary" onClick={() => setModalOpen(false)}>Cancel</Button>
            <Button variant="secondary" onClick={() => handleSave(false)}>Save Draft</Button>
            <Button variant="amber" onClick={() => handleSave(true)}>
              <FileSignature className="w-4 h-4" />
              Complete Checkout
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <FormField label="Linked Booking" required>
              <Select value={selectedBookingId} onChange={(e) => openForBooking(e.target.value)}>
                {eligibleBookings.map((b) => (
                  <option key={b.id} value={b.id}>{b.referenceId} — {b.customerNameSnapshot}</option>
                ))}
              </Select>
            </FormField>
            <FormField label="Handover Date" required>
              <Input type="date" value={handoverDate} onChange={(e) => setHandoverDate(e.target.value)} />
            </FormField>
            <FormField label="Checkout Condition">
              <Select value={conditionNote} onChange={(e) => setConditionNote(e.target.value as AssetCondition)}>
                <option value="Excellent">Excellent</option>
                <option value="Good">Good</option>
                <option value="Fair">Fair</option>
                <option value="Needs Service">Needs Service</option>
              </Select>
            </FormField>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <FormField label="Deposit Received (₹)">
              <Input type="number" min={0} value={depositReceived} onChange={(e) => setDepositReceived(Number(e.target.value))} />
            </FormField>
            <FormField label="Deposit Payment Mode">
              <Select value={depositMode} onChange={(e) => setDepositMode(e.target.value as RentalAgreement['depositPaymentMode'])}>
                <option value="UPI">UPI</option>
                <option value="Bank Transfer">Bank Transfer</option>
                <option value="Card">Card</option>
                <option value="Cash">Cash</option>
                <option value="Cheque">Cheque</option>
              </Select>
            </FormField>
            <FormField label="Meter / Condition Note">
              <Input value={meterSummary} onChange={(e) => setMeterSummary(e.target.value)} />
            </FormField>
          </div>

          <div className="p-3 rounded-xl bg-[var(--bg-surface-muted)] border border-[var(--border-subtle)]">
            <div className="text-xs font-bold mb-2 flex items-center gap-1.5">
              <CheckSquare className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
              Handover Safety & Verification Checklist
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 text-xs">
              {(
                [
                  ['idVerified', 'Customer ID Verified (Demo)'],
                  ['conditionPhotoLogged', 'Condition Photos Logged'],
                  ['safetyBriefingDone', 'Safety Briefing Completed'],
                  ['accessoriesCounted', 'Accessories Counted'],
                  ['depositCollected', 'Refundable Deposit Logged'],
                ] as const
              ).map(([key, label]) => (
                <label key={key} className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={checklist[key]}
                    onChange={(e) => setChecklist((c) => ({ ...c, [key]: e.target.checked }))}
                  />
                  <span>{label}</span>
                </label>
              ))}
            </div>
          </div>

          {accessories.length > 0 && (
            <div className="border border-[var(--border-subtle)] rounded-xl overflow-hidden">
              <div className="px-3 py-2 bg-[var(--bg-surface-muted)] text-xs font-bold border-b border-[var(--border-subtle)]">
                Accessory Handover Count
              </div>
              <div className="divide-y divide-[var(--border-subtle)]">
                {accessories.map((acc, idx) => (
                  <div key={idx} className="grid grid-cols-12 gap-2 px-3 py-2 items-center text-xs">
                    <span className="col-span-5 font-medium truncate">{acc.name}</span>
                    <span className="col-span-2 text-[var(--text-muted)]">Exp: {acc.expected}</span>
                    <div className="col-span-2">
                      <Input
                        type="number"
                        min={0}
                        value={acc.handedOver}
                        onChange={(e) =>
                          setAccessories((prev) =>
                            prev.map((a, i) => (i === idx ? { ...a, handedOver: Number(e.target.value) } : a))
                          )
                        }
                        className="py-1 text-xs"
                      />
                    </div>
                    <div className="col-span-3">
                      <Input
                        value={acc.conditionNote}
                        onChange={(e) =>
                          setAccessories((prev) =>
                            prev.map((a, i) => (i === idx ? { ...a, conditionNote: e.target.value } : a))
                          )
                        }
                        className="py-1 text-xs"
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <FormField label="Customer Signature Label (Demo)">
              <Input value={signatureLabel} onChange={(e) => setSignatureLabel(e.target.value)} />
            </FormField>
            <FormField label="Depot Staff Signature Label">
              <Input value={staffSignatureLabel} onChange={(e) => setStaffSignatureLabel(e.target.value)} />
            </FormField>
          </div>

          <FormField label="Agreement Terms">
            <Textarea rows={4} value={terms} onChange={(e) => setTerms(e.target.value)} />
          </FormField>
          <FormField label="Handover Notes">
            <Textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} />
          </FormField>
        </div>
      </Modal>

      {/* Printable Agreement Preview Modal */}
      <Modal
        open={Boolean(printAgreement)}
        onClose={() => setPrintAgreement(null)}
        title={`Printable Agreement — ${printAgreement?.referenceId ?? ''}`}
        subtitle="Demo rental handover agreement (not a legally binding contract)."
        size="xl"
        footer={
          <>
            <Button variant="secondary" onClick={() => setPrintAgreement(null)}>Close</Button>
            <Button variant="primary" onClick={() => window.print()}>
              <Printer className="w-4 h-4" />
              Print / Save PDF
            </Button>
          </>
        }
      >
        {printAgreement && (
          <div className="print-surface bg-white text-slate-900 p-6 rounded-xl border border-slate-200 space-y-5 text-xs">
            <div className="flex items-start justify-between border-b border-slate-300 pb-4">
              <div className="flex items-center gap-3">
                <BrandLogo />
                <div>
                  <h2 className="text-lg font-bold text-slate-900">{settings.businessName}</h2>
                  <p className="text-[11px] text-slate-600">{settings.tagline}</p>
                  <p className="text-[10px] text-slate-500 mt-0.5">{settings.address}</p>
                </div>
              </div>
              <div className="text-right">
                <div className="text-sm font-bold text-teal-900">RENTAL AGREEMENT</div>
                <div className="font-mono font-semibold">{printAgreement.referenceId}</div>
                <div className="text-[10px] text-slate-500">GSTIN: {settings.gstNumber}</div>
                <div className="text-[10px] text-slate-500">Date: {formatDate(printAgreement.handoverDate, settings.dateFormat)}</div>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4 bg-slate-50 p-3 rounded-lg">
              <div>
                <div className="text-[10px] uppercase text-slate-500 font-semibold">Hirer / Booking</div>
                <div className="font-bold text-sm">{printBooking?.customerNameSnapshot ?? 'Customer'}</div>
                <div>Ref: {printBooking?.referenceId ?? printAgreement.bookingId}</div>
                <div>Purpose: {printBooking?.purpose ?? '—'}</div>
              </div>
              <div className="text-right">
                <div className="text-[10px] uppercase text-slate-500 font-semibold">Schedule & Deposit</div>
                <div>{printBooking ? `${formatDate(printBooking.pickupDate)} → ${formatDate(printBooking.returnDate)}` : '—'}</div>
                <div className="font-bold mt-1">Deposit Received: {formatINR(printAgreement.depositReceived)}</div>
                <div>Mode: {printAgreement.depositPaymentMode}</div>
              </div>
            </div>

            {printBooking && (
              <table className="w-full border border-slate-300 text-xs">
                <thead className="bg-slate-100">
                  <tr>
                    <th className="p-2 text-left border-b border-slate-300">Equipment</th>
                    <th className="p-2 text-center border-b border-slate-300">Qty</th>
                    <th className="p-2 text-right border-b border-slate-300">Rate</th>
                    <th className="p-2 text-right border-b border-slate-300">Subtotal</th>
                  </tr>
                </thead>
                <tbody>
                  {printBooking.items.map((item) => (
                    <tr key={item.assetId} className="border-b border-slate-200">
                      <td className="p-2">{item.assetNameSnapshot} ({item.assetCodeSnapshot})</td>
                      <td className="p-2 text-center">{item.quantity}</td>
                      <td className="p-2 text-right">{formatINR(item.unitRateSnapshot)}/{item.rateBasis === 'hourly' ? 'h' : 'd'}</td>
                      <td className="p-2 text-right font-semibold">{formatINR(item.lineSubtotal)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}

            <div>
              <div className="font-bold mb-1">Checkout Meter & Condition Note</div>
              <p className="text-slate-700">{printAgreement.checkoutConditionNote} — {printAgreement.meterSummary}</p>
            </div>

            <div>
              <div className="font-bold mb-1">Terms & Conditions (Demo)</div>
              <p className="whitespace-pre-line text-[11px] text-slate-600 leading-relaxed">{printAgreement.terms}</p>
            </div>

            <div className="grid grid-cols-2 gap-8 pt-6 border-t border-slate-300">
              <div>
                <div className="border-b border-slate-400 h-8 mb-1" />
                <div className="font-semibold">{printAgreement.signatureLabel}</div>
                <div className="text-[10px] text-slate-500">Customer / Authorized Representative</div>
              </div>
              <div>
                <div className="border-b border-slate-400 h-8 mb-1" />
                <div className="font-semibold">{printAgreement.staffSignatureLabel}</div>
                <div className="text-[10px] text-slate-500">For {settings.businessName} · Powered by Legendary One</div>
              </div>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
};
