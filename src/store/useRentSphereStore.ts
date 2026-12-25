import { create } from 'zustand';
import { createSeedDatabase, SCHEMA_VERSION } from '../data/seed';
import {
  calculateBookingTotals,
  calculateDurationUnits,
  checkAssetAvailability,
  reconcileInvoiceTotals,
} from '../lib/calculations';
import { generateId, generateReferenceId, getTodayISO, roundCurrency } from '../lib/format';
import { ROLE_DEFINITIONS } from '../lib/permissions';
import { databaseBackupSchema } from '../lib/validation';
import type {
  ActivityLogEntry,
  AppSettings,
  Asset,
  Booking,
  BookingStage,
  Branch,
  Customer,
  InvoiceDepositRecord,
  InvoiceLineItem,
  MaintenanceRecord,
  ModuleKey,
  PaymentEntry,
  RateBasis,
  RefundStatus,
  RentalAgreement,
  RentSphereDatabase,
  ReturnInspection,
  RoleId,
} from '../types/domain';

const STORAGE_KEY = 'leo_rentsphere_db_v1';

export interface ToastMessage {
  id: string;
  title: string;
  description?: string;
  type: 'success' | 'error' | 'warning' | 'info';
}

function loadDatabase(): RentSphereDatabase {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return createSeedDatabase();
    const parsed = JSON.parse(raw) as RentSphereDatabase;
    if (!parsed || parsed.schemaVersion !== SCHEMA_VERSION || !Array.isArray(parsed.assets)) {
      return createSeedDatabase();
    }
    return parsed;
  } catch {
    return createSeedDatabase();
  }
}

function persistDatabase(db: RentSphereDatabase): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(db));
  } catch (err) {
    console.error('Failed to persist LEO RentSphere state:', err);
  }
}

function makeActivity(
  settings: AppSettings,
  module: ModuleKey,
  action: string,
  entityRef: string,
  summary: string
): ActivityLogEntry {
  const roleDef = ROLE_DEFINITIONS[settings.activeRole];
  return {
    id: generateId('act'),
    timestamp: new Date().toISOString(),
    actorName: `${roleDef.label} (Demo)`,
    actorRole: settings.activeRole,
    module,
    action,
    entityRef,
    summary,
  };
}

interface RentSphereStore extends RentSphereDatabase {
  toasts: ToastMessage[];
  dismissToast: (id: string) => void;
  pushToast: (title: string, type?: ToastMessage['type'], description?: string) => void;

  // Settings / Role / Branch
  setRole: (role: RoleId) => void;
  setBranchFilter: (branchId: string) => void;
  toggleTheme: () => void;
  updateSettings: (patch: Partial<AppSettings>) => void;
  addBranch: (branch: Omit<Branch, 'id'>) => { ok: boolean; error?: string };
  addCustomer: (customer: Omit<Customer, 'id' | 'referenceId'>) => { ok: boolean; id?: string; error?: string };

  // Module 01: Assets
  addAsset: (input: Omit<Asset, 'id' | 'referenceId' | 'archived' | 'createdAt' | 'updatedAt' | 'imageLabel'>) => { ok: boolean; error?: string; id?: string };
  updateAsset: (id: string, patch: Partial<Asset>) => { ok: boolean; error?: string };
  duplicateAsset: (id: string) => void;
  toggleArchiveAsset: (id: string) => void;

  // Module 02: Bookings
  createBooking: (input: {
    customerId: string;
    branchId: string;
    pickupDate: string;
    returnDate: string;
    rateBasis: RateBasis;
    discountAmount: number;
    taxPercent: number;
    assignedAgentId: string;
    purpose: string;
    notes: string;
    items: Array<{ assetId: string; quantity: number }>;
    stage?: BookingStage;
  }) => { ok: boolean; error?: string; id?: string };
  updateBookingStage: (id: string, nextStage: BookingStage, note?: string) => { ok: boolean; error?: string };
  duplicateBooking: (id: string) => void;
  toggleArchiveBooking: (id: string) => void;

  // Module 03: Rental Agreement & Checkout
  createOrUpdateCheckout: (input: {
    bookingId: string;
    terms: string;
    depositReceived: number;
    depositPaymentMode: RentalAgreement['depositPaymentMode'];
    checkoutConditionNote: RentalAgreement['checkoutConditionNote'];
    meterSummary: string;
    accessories: RentalAgreement['accessories'];
    signatureLabel: string;
    staffSignatureLabel: string;
    handoverDate: string;
    checklistCompleted: RentalAgreement['checklistCompleted'];
    notes: string;
    completeCheckout: boolean;
  }) => { ok: boolean; error?: string; id?: string };
  voidAgreement: (id: string) => void;

  // Module 04: Returns & Inspection
  logReturnInspection: (input: {
    bookingId: string;
    returnedDate: string;
    condition: ReturnInspection['condition'];
    missingAccessories: string;
    missingAccessoryFee: number;
    damageFee: number;
    lateFee: number;
    extraUsageFee: number;
    inspectorId: string;
    inspectionNotes: string;
  }) => { ok: boolean; error?: string; id?: string };
  approveReturnInspection: (id: string) => { ok: boolean; error?: string };

  // Module 05: Maintenance & Stock
  createMaintenance: (input: Omit<MaintenanceRecord, 'id' | 'referenceId' | 'actualCost' | 'completionDate' | 'archived' | 'createdAt' | 'updatedAt'>) => { ok: boolean; error?: string };
  updateMaintenanceStatus: (id: string, status: MaintenanceRecord['status'], completionNote?: string, actualCost?: number) => void;
  toggleArchiveMaintenance: (id: string) => void;

  // Module 06: Invoices & Deposits
  postInvoice: (id: string) => void;
  voidInvoice: (id: string) => void;
  recordPayment: (id: string, payment: Omit<PaymentEntry, 'id' | 'recordedBy'>) => { ok: boolean; error?: string };
  updateDepositReconciliation: (id: string, depositAdjustment: number, refundStatus: RefundStatus, note?: string) => void;
  addInvoiceLineItem: (id: string, line: Omit<InvoiceLineItem, 'id'>) => void;

  // Persistence utilities
  exportDatabaseSnapshot: () => RentSphereDatabase;
  importDatabaseSnapshot: (rawJson: string) => { ok: boolean; error?: string };
  resetDemoData: () => void;
}

const initialDb = loadDatabase();

function extractDb(state: RentSphereStore): RentSphereDatabase {
  return {
    schemaVersion: SCHEMA_VERSION,
    assets: state.assets,
    customers: state.customers,
    branches: state.branches,
    staff: state.staff,
    bookings: state.bookings,
    agreements: state.agreements,
    returns: state.returns,
    maintenance: state.maintenance,
    invoices: state.invoices,
    activityLog: state.activityLog,
    settings: state.settings,
  };
}

export const useRentSphereStore = create<RentSphereStore>((set, get) => {
  const commit = (updater: (state: RentSphereStore) => Partial<RentSphereStore>) => {
    set((state) => {
      const patch = updater(state);
      const next = { ...state, ...patch } as RentSphereStore;
      persistDatabase(extractDb(next));
      return patch;
    });
  };

  return {
    ...initialDb,
    toasts: [],

    dismissToast: (id) =>
      set((state) => ({ toasts: state.toasts.filter((t) => t.id !== id) })),

    pushToast: (title, type = 'success', description) => {
      const id = generateId('toast');
      set((state) => ({ toasts: [...state.toasts, { id, title, type, description }] }));
      setTimeout(() => {
        set((state) => ({ toasts: state.toasts.filter((t) => t.id !== id) }));
      }, 4200);
    },

    setRole: (activeRole) => {
      commit((state) => {
        const nextSettings = { ...state.settings, activeRole };
        return {
          settings: nextSettings,
          activityLog: [
            makeActivity(
              nextSettings,
              'settings',
              'Role Switched',
              activeRole,
              `Demo session switched to ${ROLE_DEFINITIONS[activeRole].label}.`
            ),
            ...state.activityLog,
          ],
        };
      });
      get().pushToast(`Role switched to ${ROLE_DEFINITIONS[activeRole].label}`, 'info', 'Frontend demo visibility updated.');
    },

    setBranchFilter: (activeBranchFilter) => {
      commit((state) => ({ settings: { ...state.settings, activeBranchFilter } }));
    },

    toggleTheme: () => {
      commit((state) => {
        const nextTheme: AppSettings['theme'] = state.settings.theme === 'dark' ? 'light' : 'dark';
        return { settings: { ...state.settings, theme: nextTheme } };
      });
    },

    updateSettings: (patch) => {
      commit((state) => {
        const nextSettings = { ...state.settings, ...patch };
        return {
          settings: nextSettings,
          activityLog: [
            makeActivity(nextSettings, 'settings', 'Settings Updated', 'CONFIG', 'Business or policy configuration updated.'),
            ...state.activityLog,
          ],
        };
      });
      get().pushToast('Settings saved', 'success', 'Changes apply immediately across documents and calculations.');
    },

    addBranch: (branch) => {
      if (!branch.name.trim() || !branch.code.trim()) {
        return { ok: false, error: 'Branch code and name are required.' };
      }
      commit((state) => ({
        branches: [...state.branches, { ...branch, id: generateId('br') }],
        activityLog: [
          makeActivity(state.settings, 'settings', 'Branch Added', branch.code, `Added branch ${branch.name}.`),
          ...state.activityLog,
        ],
      }));
      get().pushToast('Branch added', 'success', branch.name);
      return { ok: true };
    },

    addCustomer: (customer) => {
      if (!customer.company.trim() || !customer.name.trim()) {
        return { ok: false, error: 'Company and contact name are required.' };
      }
      const id = generateId('cu');
      const referenceId = generateReferenceId('CUS', get().customers.map((c) => c.referenceId));
      commit((state) => ({
        customers: [{ ...customer, id, referenceId }, ...state.customers],
        activityLog: [
          makeActivity(state.settings, 'bookings', 'Customer Added', referenceId, `Added customer ${customer.company}.`),
          ...state.activityLog,
        ],
      }));
      get().pushToast('Customer added', 'success', `${customer.company} (${referenceId})`);
      return { ok: true, id };
    },

    // Module 01: Assets
    addAsset: (input) => {
      const state = get();
      const duplicateCode = state.assets.some(
        (a) => a.assetCode.toLowerCase() === input.assetCode.trim().toLowerCase()
      );
      if (duplicateCode) {
        return { ok: false, error: `Asset ID "${input.assetCode}" already exists.` };
      }
      const id = generateId('as');
      const referenceId = generateReferenceId(
        state.settings.referencePrefixes.asset,
        state.assets.map((a) => a.referenceId)
      );
      const now = new Date().toISOString();
      const newAsset: Asset = {
        ...input,
        id,
        referenceId,
        imageLabel: input.type.toLowerCase(),
        archived: false,
        createdAt: now,
        updatedAt: now,
      };
      commit((s) => ({
        assets: [newAsset, ...s.assets],
        activityLog: [
          makeActivity(s.settings, 'assets', 'Asset Created', referenceId, `Added ${newAsset.name} (${newAsset.assetCode}).`),
          ...s.activityLog,
        ],
      }));
      get().pushToast('Asset added to catalogue', 'success', `${newAsset.name} (${referenceId})`);
      return { ok: true, id };
    },

    updateAsset: (id, patch) => {
      const state = get();
      const existing = state.assets.find((a) => a.id === id);
      if (!existing) return { ok: false, error: 'Asset not found.' };
      if (
        patch.assetCode &&
        state.assets.some(
          (a) => a.id !== id && a.assetCode.toLowerCase() === patch.assetCode!.trim().toLowerCase()
        )
      ) {
        return { ok: false, error: `Asset ID "${patch.assetCode}" is already used.` };
      }
      commit((s) => ({
        assets: s.assets.map((a) =>
          a.id === id ? { ...a, ...patch, updatedAt: new Date().toISOString() } : a
        ),
        activityLog: [
          makeActivity(s.settings, 'assets', 'Asset Updated', existing.referenceId, `Updated ${existing.name}.`),
          ...s.activityLog,
        ],
      }));
      get().pushToast('Asset updated', 'success', existing.referenceId);
      return { ok: true };
    },

    duplicateAsset: (id) => {
      const state = get();
      const existing = state.assets.find((a) => a.id === id);
      if (!existing) return;
      const newRef = generateReferenceId(
        state.settings.referencePrefixes.asset,
        state.assets.map((a) => a.referenceId)
      );
      const now = new Date().toISOString();
      const copy: Asset = {
        ...existing,
        id: generateId('as'),
        referenceId: newRef,
        assetCode: `${existing.assetCode}-COPY`,
        serial: `${existing.serial}-CP`,
        status: 'Available',
        archived: false,
        createdAt: now,
        updatedAt: now,
      };
      commit((s) => ({
        assets: [copy, ...s.assets],
        activityLog: [
          makeActivity(s.settings, 'assets', 'Asset Duplicated', newRef, `Duplicated from ${existing.referenceId}.`),
          ...s.activityLog,
        ],
      }));
      get().pushToast('Asset duplicated', 'info', `Created ${newRef}`);
    },

    toggleArchiveAsset: (id) => {
      const state = get();
      const existing = state.assets.find((a) => a.id === id);
      if (!existing) return;
      if (!existing.archived && existing.status === 'Rented Out') {
        get().pushToast('Cannot archive rented asset', 'error', 'Complete return inspection before archiving.');
        return;
      }
      commit((s) => ({
        assets: s.assets.map((a) =>
          a.id === id ? { ...a, archived: !a.archived, updatedAt: new Date().toISOString() } : a
        ),
        activityLog: [
          makeActivity(
            s.settings,
            'assets',
            existing.archived ? 'Asset Restored' : 'Asset Archived',
            existing.referenceId,
            `${existing.archived ? 'Restored' : 'Archived'} ${existing.name}.`
          ),
          ...s.activityLog,
        ],
      }));
      get().pushToast(existing.archived ? 'Asset restored' : 'Asset archived', 'info', existing.referenceId);
    },

    // Module 02: Bookings
    createBooking: (input) => {
      const state = get();
      const customer = state.customers.find((c) => c.id === input.customerId);
      if (!customer) return { ok: false, error: 'Selected customer does not exist.' };
      if (!input.items.length) return { ok: false, error: 'Add at least one asset.' };
      if (input.returnDate < input.pickupDate) {
        return { ok: false, error: 'Return date must be on or after pickup date.' };
      }

      // Availability & conflict check
      const lineItems: Booking['items'] = [];
      const durationUnits = calculateDurationUnits(input.pickupDate, input.returnDate, input.rateBasis);

      for (const reqItem of input.items) {
        const asset = state.assets.find((a) => a.id === reqItem.assetId);
        if (!asset) return { ok: false, error: 'Referenced asset not found.' };
        const availability = checkAssetAvailability({
          asset,
          pickupDate: input.pickupDate,
          returnDate: input.returnDate,
          bookings: state.bookings,
          maintenance: state.maintenance,
        });
        if (availability.maintenanceBlocked) {
          return {
            ok: false,
            error: `${asset.name} is blocked by maintenance during ${input.pickupDate} to ${input.returnDate}.`,
          };
        }
        if (reqItem.quantity > availability.availableQuantity) {
          return {
            ok: false,
            error: `Conflict: Only ${availability.availableQuantity} of ${asset.name} available for those dates (requested ${reqItem.quantity}).`,
          };
        }
        const unitRate = input.rateBasis === 'hourly' ? asset.hourlyRate : asset.dailyRate;
        lineItems.push({
          assetId: asset.id,
          assetNameSnapshot: asset.name,
          assetCodeSnapshot: asset.assetCode,
          quantity: reqItem.quantity,
          rateBasis: input.rateBasis,
          unitRateSnapshot: unitRate,
          depositPerUnitSnapshot: asset.depositAmount,
          lineSubtotal: roundCurrency(unitRate * reqItem.quantity * durationUnits),
        });
      }

      const totals = calculateBookingTotals({
        items: lineItems,
        durationUnits,
        discountAmount: input.discountAmount,
        taxPercent: input.taxPercent,
      });

      const id = generateId('bk');
      const referenceId = generateReferenceId(
        state.settings.referencePrefixes.booking,
        state.bookings.map((b) => b.referenceId)
      );
      const now = new Date().toISOString();
      const booking: Booking = {
        id,
        referenceId,
        customerId: customer.id,
        customerNameSnapshot: customer.company,
        branchId: input.branchId,
        items: lineItems,
        pickupDate: input.pickupDate,
        returnDate: input.returnDate,
        rateBasis: input.rateBasis,
        durationUnits,
        subtotal: totals.subtotal,
        discountAmount: totals.discountAmount,
        taxPercent: input.taxPercent,
        taxAmount: totals.taxAmount,
        totalAmount: totals.totalAmount,
        depositExpected: totals.depositExpected,
        stage: input.stage ?? 'Confirmed',
        assignedAgentId: input.assignedAgentId,
        purpose: input.purpose,
        notes: input.notes,
        archived: false,
        createdAt: now,
        updatedAt: now,
      };

      commit((s) => {
        const reservedAssetIds = new Set(lineItems.map((l) => l.assetId));
        return {
          bookings: [booking, ...s.bookings],
          assets: s.assets.map((a) =>
            reservedAssetIds.has(a.id) && a.trackingMode === 'Unique' && a.status === 'Available' && booking.stage === 'Confirmed'
              ? { ...a, status: 'Reserved', updatedAt: now }
              : a
          ),
          activityLog: [
            makeActivity(
              s.settings,
              'bookings',
              'Booking Created',
              referenceId,
              `${booking.stage} booking for ${customer.company} (${input.pickupDate} → ${input.returnDate}).`
            ),
            ...s.activityLog,
          ],
        };
      });

      get().pushToast('Booking created', 'success', `${referenceId} confirmed for ${customer.company}`);
      return { ok: true, id };
    },

    updateBookingStage: (id, nextStage, note) => {
      const state = get();
      const booking = state.bookings.find((b) => b.id === id);
      if (!booking) return { ok: false, error: 'Booking not found.' };
      if (booking.stage === 'Reconciled' && nextStage === 'Cancelled') {
        return { ok: false, error: 'Cannot cancel a reconciled booking.' };
      }
      const now = new Date().toISOString();
      commit((s) => {
        const affectedAssets = new Set(booking.items.map((i) => i.assetId));
        const nextAssets: Asset[] = s.assets.map((a) => {
          if (!affectedAssets.has(a.id) || a.trackingMode !== 'Unique') return a;
          if (nextStage === 'Cancelled' || nextStage === 'Returned' || nextStage === 'Reconciled') {
            return a.status === 'Maintenance' ? a : { ...a, status: 'Available' as const, updatedAt: now };
          }
          if (nextStage === 'Confirmed' && a.status === 'Available') {
            return { ...a, status: 'Reserved' as const, updatedAt: now };
          }
          if (nextStage === 'Checked Out') {
            return { ...a, status: 'Rented Out' as const, updatedAt: now };
          }
          return a;
        });

        const nextInvoices =
          nextStage === 'Cancelled'
            ? s.invoices.map((inv) =>
                inv.bookingId === id && inv.status === 'Draft'
                  ? { ...inv, status: 'Voided' as const, outstandingAmount: 0, updatedAt: now }
                  : inv
              )
            : s.invoices;

        return {
          bookings: s.bookings.map((b) =>
            b.id === id ? { ...b, stage: nextStage, notes: note ? `${b.notes}\n${note}`.trim() : b.notes, updatedAt: now } : b
          ),
          assets: nextAssets,
          invoices: nextInvoices,
          activityLog: [
            makeActivity(s.settings, 'bookings', 'Stage Updated', booking.referenceId, `Moved ${booking.referenceId} from ${booking.stage} to ${nextStage}.`),
            ...s.activityLog,
          ],
        };
      });
      get().pushToast(`Booking moved to ${nextStage}`, 'success', booking.referenceId);
      return { ok: true };
    },

    duplicateBooking: (id) => {
      const state = get();
      const orig = state.bookings.find((b) => b.id === id);
      if (!orig) return;
      const newRef = generateReferenceId(
        state.settings.referencePrefixes.booking,
        state.bookings.map((b) => b.referenceId)
      );
      const now = new Date().toISOString();
      const copy: Booking = {
        ...orig,
        id: generateId('bk'),
        referenceId: newRef,
        stage: 'Draft',
        archived: false,
        createdAt: now,
        updatedAt: now,
      };
      commit((s) => ({
        bookings: [copy, ...s.bookings],
        activityLog: [
          makeActivity(s.settings, 'bookings', 'Booking Duplicated', newRef, `Draft cloned from ${orig.referenceId}.`),
          ...s.activityLog,
        ],
      }));
      get().pushToast('Booking duplicated as Draft', 'info', newRef);
    },

    toggleArchiveBooking: (id) => {
      const state = get();
      const b = state.bookings.find((item) => item.id === id);
      if (!b) return;
      if (!b.archived && b.stage === 'Checked Out') {
        get().pushToast('Cannot archive active rental', 'error', 'Complete return inspection first.');
        return;
      }
      commit((s) => ({
        bookings: s.bookings.map((item) =>
          item.id === id ? { ...item, archived: !item.archived, updatedAt: new Date().toISOString() } : item
        ),
        activityLog: [
          makeActivity(s.settings, 'bookings', b.archived ? 'Booking Restored' : 'Booking Archived', b.referenceId, `${b.archived ? 'Restored' : 'Archived'} ${b.referenceId}.`),
          ...s.activityLog,
        ],
      }));
      get().pushToast(b.archived ? 'Booking restored' : 'Booking archived', 'info', b.referenceId);
    },

    // Module 03: Agreements & Checkout
    createOrUpdateCheckout: (input) => {
      const state = get();
      const booking = state.bookings.find((b) => b.id === input.bookingId);
      if (!booking) return { ok: false, error: 'Booking not found.' };
      if (booking.stage === 'Cancelled') return { ok: false, error: 'Cannot check out a cancelled booking.' };

      const existing = state.agreements.find((a) => a.bookingId === input.bookingId && !a.archived);
      const now = new Date().toISOString();
      const agreementId = existing?.id ?? generateId('ag');
      const referenceId =
        existing?.referenceId ??
        generateReferenceId(
          state.settings.referencePrefixes.agreement,
          state.agreements.map((a) => a.referenceId)
        );

      const record: RentalAgreement = {
        id: agreementId,
        referenceId,
        bookingId: booking.id,
        terms: input.terms,
        depositReceived: input.depositReceived,
        depositPaymentMode: input.depositPaymentMode,
        checkoutConditionNote: input.checkoutConditionNote,
        meterSummary: input.meterSummary,
        accessories: input.accessories,
        signatureLabel: input.signatureLabel || 'Customer Sign (Demo)',
        staffSignatureLabel: input.staffSignatureLabel || 'Depot Staff (Demo)',
        handoverDate: input.handoverDate,
        checklistCompleted: input.checklistCompleted,
        status: input.completeCheckout ? 'Signed & Active' : 'Ready for Pickup',
        notes: input.notes,
        archived: false,
        createdAt: existing?.createdAt ?? now,
        updatedAt: now,
      };

      commit((s) => {
        const nextAgreements = existing
          ? s.agreements.map((a) => (a.id === agreementId ? record : a))
          : [record, ...s.agreements];

        let nextBookings = s.bookings;
        let nextAssets = s.assets;
        let nextInvoices = s.invoices;

        if (input.completeCheckout) {
          nextBookings = s.bookings.map((b) =>
            b.id === booking.id ? { ...b, stage: 'Checked Out' as const, updatedAt: now } : b
          );
          const affectedAssetIds = new Set(booking.items.map((i) => i.assetId));
          nextAssets = s.assets.map((a) =>
            affectedAssetIds.has(a.id) && a.trackingMode === 'Unique'
              ? { ...a, status: 'Rented Out' as const, updatedAt: now }
              : a
          );

          // Automatically ensure a linked Invoice & Deposit ledger record exists
          const existingInv = s.invoices.find((inv) => inv.bookingId === booking.id && !inv.archived);
          if (!existingInv) {
            const invRef = generateReferenceId(
              s.settings.referencePrefixes.invoice,
              s.invoices.map((inv) => inv.referenceId)
            );
            const lines: InvoiceLineItem[] = booking.items.map((item) => ({
              id: generateId('li'),
              description: `${item.assetNameSnapshot} (${booking.durationUnits} ${booking.rateBasis === 'hourly' ? 'hrs' : 'days'} × ₹${item.unitRateSnapshot})`,
              quantity: item.quantity * booking.durationUnits,
              unitPrice: item.unitRateSnapshot,
              amount: item.lineSubtotal,
              category: 'Rental Charge',
            }));
            if (booking.discountAmount > 0) {
              lines.push({
                id: generateId('li'),
                description: 'Booking discount',
                quantity: 1,
                unitPrice: booking.discountAmount,
                amount: -booking.discountAmount,
                category: 'Discount',
              });
            }
            const totals = reconcileInvoiceTotals({
              lineItems: lines,
              taxPercent: booking.taxPercent,
              depositHeld: input.depositReceived,
              depositAdjustment: 0,
              payments: [],
            });
            const newInvoice: InvoiceDepositRecord = {
              id: generateId('inv'),
              referenceId: invRef,
              bookingId: booking.id,
              customerId: booking.customerId,
              customerNameSnapshot: booking.customerNameSnapshot,
              branchId: booking.branchId,
              lineItems: lines,
              subtotal: totals.subtotal,
              discountAmount: totals.discountAmount,
              taxPercent: booking.taxPercent,
              taxAmount: totals.taxAmount,
              totalCharges: totals.totalCharges,
              depositHeld: input.depositReceived,
              depositAdjustment: 0,
              refundAmount: totals.refundAmount,
              refundStatus: 'Pending',
              payments: [],
              paidAmount: 0,
              outstandingAmount: totals.outstandingAmount,
              dueDate: booking.returnDate,
              issuedDate: input.handoverDate,
              status: 'Draft',
              notes: `Auto-generated on checkout ${referenceId}. Deposit held separately.`,
              archived: false,
              createdAt: now,
              updatedAt: now,
            };
            nextInvoices = [newInvoice, ...s.invoices];
          }
        }

        return {
          agreements: nextAgreements,
          bookings: nextBookings,
          assets: nextAssets,
          invoices: nextInvoices,
          activityLog: [
            makeActivity(
              s.settings,
              'agreements',
              input.completeCheckout ? 'Equipment Checked Out' : 'Agreement Saved',
              referenceId,
              `${input.completeCheckout ? 'Completed handover' : 'Saved draft agreement'} for ${booking.referenceId}. Deposit ₹${input.depositReceived}.`
            ),
            ...s.activityLog,
          ],
        };
      });

      get().pushToast(
        input.completeCheckout ? 'Checkout completed' : 'Agreement saved',
        'success',
        `${referenceId} linked to ${booking.referenceId}`
      );
      return { ok: true, id: agreementId };
    },

    voidAgreement: (id) => {
      commit((s) => ({
        agreements: s.agreements.map((a) =>
          a.id === id ? { ...a, status: 'Voided', updatedAt: new Date().toISOString() } : a
        ),
        activityLog: [
          makeActivity(s.settings, 'agreements', 'Agreement Voided', id, 'Agreement marked as voided.'),
          ...s.activityLog,
        ],
      }));
      get().pushToast('Agreement voided', 'warning');
    },

    // Module 04: Returns & Inspection
    logReturnInspection: (input) => {
      const state = get();
      const booking = state.bookings.find((b) => b.id === input.bookingId);
      if (!booking) return { ok: false, error: 'Booking not found.' };
      const agreement = state.agreements.find((a) => a.bookingId === booking.id && !a.archived);
      const id = generateId('rt');
      const referenceId = generateReferenceId(
        state.settings.referencePrefixes.return,
        state.returns.map((r) => r.referenceId)
      );
      const now = new Date().toISOString();
      const actualUnits = calculateDurationUnits(booking.pickupDate, input.returnedDate, booking.rateBasis);
      const lateUnits = Math.max(
        0,
        calculateDurationUnits(booking.returnDate, input.returnedDate, 'daily') - 1
      );

      const ret: ReturnInspection = {
        id,
        referenceId,
        bookingId: booking.id,
        agreementId: agreement?.id ?? '',
        returnedDate: input.returnedDate,
        scheduledReturnDate: booking.returnDate,
        actualDurationUnits: actualUnits,
        lateUnits: input.returnedDate > booking.returnDate ? Math.max(1, lateUnits) : 0,
        condition: input.condition,
        missingAccessories: input.missingAccessories,
        missingAccessoryFee: input.missingAccessoryFee,
        damageFee: input.damageFee,
        lateFee: input.lateFee,
        extraUsageFee: input.extraUsageFee,
        inspectorId: input.inspectorId,
        inspectionNotes: input.inspectionNotes,
        manualReviewApproved: false,
        status: 'Pending Review',
        archived: false,
        createdAt: now,
        updatedAt: now,
      };

      commit((s) => {
        const assetIds = new Set(booking.items.map((i) => i.assetId));
        return {
          returns: [ret, ...s.returns],
          bookings: s.bookings.map((b) =>
            b.id === booking.id ? { ...b, stage: 'Returned' as const, updatedAt: now } : b
          ),
          agreements: agreement
            ? s.agreements.map((a) => (a.id === agreement.id ? { ...a, status: 'Closed' as const, updatedAt: now } : a))
            : s.agreements,
          assets: s.assets.map((a) => {
            if (!assetIds.has(a.id) || a.trackingMode !== 'Unique') return a;
            return {
              ...a,
              condition: input.condition,
              status: input.condition === 'Damaged' || input.condition === 'Needs Service' ? 'Maintenance' : 'Available',
              updatedAt: now,
            };
          }),
          activityLog: [
            makeActivity(
              s.settings,
              'returns',
              'Return Logged',
              referenceId,
              `Return inspection created for ${booking.referenceId}. Condition: ${input.condition}. Awaiting manual review.`
            ),
            ...s.activityLog,
          ],
        };
      });

      get().pushToast('Return inspection logged', 'success', `${referenceId} queued for manual review`);
      return { ok: true, id };
    },

    approveReturnInspection: (id) => {
      const state = get();
      const ret = state.returns.find((r) => r.id === id);
      if (!ret) return { ok: false, error: 'Return record not found.' };
      if (ret.manualReviewApproved) return { ok: false, error: 'Already approved.' };

      const booking = state.bookings.find((b) => b.id === ret.bookingId);
      const now = new Date().toISOString();
      const actor = ROLE_DEFINITIONS[state.settings.activeRole].label;

      commit((s) => {
        const extraLines: InvoiceLineItem[] = [];
        if (ret.lateFee > 0) {
          extraLines.push({
            id: generateId('li'),
            description: `Late return fee (${ret.lateUnits} day${ret.lateUnits === 1 ? '' : 's'})`,
            quantity: ret.lateUnits || 1,
            unitPrice: roundCurrency(ret.lateFee / (ret.lateUnits || 1)),
            amount: ret.lateFee,
            category: 'Late Fee',
          });
        }
        if (ret.damageFee > 0) {
          extraLines.push({
            id: generateId('li'),
            description: `Inspection damage fee (${ret.referenceId})`,
            quantity: 1,
            unitPrice: ret.damageFee,
            amount: ret.damageFee,
            category: 'Damage Fee',
          });
        }
        if (ret.missingAccessoryFee > 0) {
          extraLines.push({
            id: generateId('li'),
            description: `Missing accessories: ${ret.missingAccessories || 'Logged items'}`,
            quantity: 1,
            unitPrice: ret.missingAccessoryFee,
            amount: ret.missingAccessoryFee,
            category: 'Missing Accessory',
          });
        }
        if (ret.extraUsageFee > 0) {
          extraLines.push({
            id: generateId('li'),
            description: `Extra usage / fuel adjustment`,
            quantity: 1,
            unitPrice: ret.extraUsageFee,
            amount: ret.extraUsageFee,
            category: 'Extra Usage',
          });
        }

        const totalPenalty = ret.lateFee + ret.damageFee + ret.missingAccessoryFee + ret.extraUsageFee;
        let nextInvoices = s.invoices;
        const linkedInv = s.invoices.find((inv) => inv.bookingId === ret.bookingId && !inv.archived && inv.status !== 'Voided');

        if (linkedInv) {
          const mergedLines = [...linkedInv.lineItems, ...extraLines];
          const nextDepAdj = Math.min(linkedInv.depositHeld, linkedInv.depositAdjustment + ret.damageFee + ret.missingAccessoryFee);
          const totals = reconcileInvoiceTotals({
            lineItems: mergedLines,
            taxPercent: linkedInv.taxPercent,
            depositHeld: linkedInv.depositHeld,
            depositAdjustment: nextDepAdj,
            payments: linkedInv.payments,
          });
          nextInvoices = s.invoices.map((inv) =>
            inv.id === linkedInv.id
              ? {
                  ...inv,
                  lineItems: mergedLines,
                  ...totals,
                  notes: `${inv.notes}\nInspection ${ret.referenceId} approved (${totalPenalty > 0 ? `fees ₹${totalPenalty}` : 'no extra fees'}).`.trim(),
                  updatedAt: now,
                }
              : inv
          );
        }

        return {
          returns: s.returns.map((r) =>
            r.id === id
              ? {
                  ...r,
                  manualReviewApproved: true,
                  approvedBy: actor,
                  approvedAt: now,
                  status: 'Approved for Billing' as const,
                  updatedAt: now,
                }
              : r
          ),
          activityLog: [
            makeActivity(
              s.settings,
              'returns',
              'Inspection Approved',
              ret.referenceId,
              `Approved ${ret.referenceId} for billing${booking ? ` (${booking.referenceId})` : ''}. Extra fees: ₹${totalPenalty}.`
            ),
            ...s.activityLog,
          ],
          invoices: nextInvoices,
        };
      });

      get().pushToast('Inspection approved for billing', 'success', `${ret.referenceId} synced to Invoices & Deposits`);
      return { ok: true };
    },

    // Module 05: Maintenance & Stock
    createMaintenance: (input) => {
      const state = get();
      const asset = state.assets.find((a) => a.id === input.assetId);
      if (!asset) return { ok: false, error: 'Asset not found.' };
      const id = generateId('mn');
      const referenceId = generateReferenceId(
        state.settings.referencePrefixes.maintenance,
        state.maintenance.map((m) => m.referenceId)
      );
      const now = new Date().toISOString();
      const record: MaintenanceRecord = {
        ...input,
        id,
        referenceId,
        actualCost: 0,
        archived: false,
        createdAt: now,
        updatedAt: now,
      };

      commit((s) => ({
        maintenance: [record, ...s.maintenance],
        assets:
          input.blocksAvailability && input.status !== 'Completed' && input.status !== 'Cancelled'
            ? s.assets.map((a) => (a.id === input.assetId ? { ...a, status: 'Maintenance', updatedAt: now } : a))
            : s.assets,
        activityLog: [
          makeActivity(
            s.settings,
            'maintenance',
            'Service Logged',
            referenceId,
            `${asset.name} (${input.status}): ${input.faultDescription}`
          ),
          ...s.activityLog,
        ],
      }));

      get().pushToast('Maintenance record created', 'success', `${referenceId} for ${asset.name}`);
      return { ok: true };
    },

    updateMaintenanceStatus: (id, status, completionNote, actualCost) => {
      const state = get();
      const rec = state.maintenance.find((m) => m.id === id);
      if (!rec) return;
      const now = new Date().toISOString();
      const today = getTodayISO();

      commit((s) => {
        const nextAssets = s.assets.map((a) => {
          if (a.id !== rec.assetId) return a;
          if (status === 'Completed' || status === 'Cancelled') {
            return {
              ...a,
              status: a.status === 'Maintenance' ? ('Available' as const) : a.status,
              lastServiceDate: status === 'Completed' ? today : a.lastServiceDate,
              condition: status === 'Completed' && a.condition === 'Needs Service' ? ('Good' as const) : a.condition,
              updatedAt: now,
            };
          }
          if (rec.blocksAvailability && (status === 'In Service' || status === 'Parts Pending')) {
            return { ...a, status: 'Maintenance' as const, updatedAt: now };
          }
          return a;
        });

        return {
          maintenance: s.maintenance.map((m) =>
            m.id === id
              ? {
                  ...m,
                  status,
                  completionDate: status === 'Completed' ? today : m.completionDate,
                  completionNote: completionNote ?? m.completionNote,
                  actualCost: actualCost ?? m.actualCost,
                  updatedAt: now,
                }
              : m
          ),
          assets: nextAssets,
          activityLog: [
            makeActivity(s.settings, 'maintenance', 'Service Updated', rec.referenceId, `Moved ${rec.referenceId} to ${status}.`),
            ...s.activityLog,
          ],
        };
      });

      get().pushToast(`Maintenance marked ${status}`, 'success', rec.referenceId);
    },

    toggleArchiveMaintenance: (id) => {
      commit((s) => ({
        maintenance: s.maintenance.map((m) =>
          m.id === id ? { ...m, archived: !m.archived, updatedAt: new Date().toISOString() } : m
        ),
      }));
      get().pushToast('Maintenance archive status updated', 'info');
    },

    // Module 06: Invoices & Deposits
    postInvoice: (id) => {
      commit((s) => {
        const inv = s.invoices.find((i) => i.id === id);
        if (!inv) return {};
        return {
          invoices: s.invoices.map((i) =>
            i.id === id ? { ...i, status: i.outstandingAmount === 0 ? 'Paid' : 'Posted', updatedAt: new Date().toISOString() } : i
          ),
          activityLog: [
            makeActivity(s.settings, 'invoices', 'Invoice Posted', inv.referenceId, `Posted invoice for ${inv.customerNameSnapshot} (₹${inv.totalCharges}).`),
            ...s.activityLog,
          ],
        };
      });
      get().pushToast('Invoice posted', 'success', 'Marked as finalized demo invoice.');
    },

    voidInvoice: (id) => {
      commit((s) => {
        const inv = s.invoices.find((i) => i.id === id);
        if (!inv) return {};
        return {
          invoices: s.invoices.map((i) =>
            i.id === id ? { ...i, status: 'Voided', outstandingAmount: 0, updatedAt: new Date().toISOString() } : i
          ),
          activityLog: [
            makeActivity(s.settings, 'invoices', 'Invoice Voided', inv.referenceId, `Voided ${inv.referenceId}.`),
            ...s.activityLog,
          ],
        };
      });
      get().pushToast('Invoice voided', 'warning');
    },

    recordPayment: (id, payment) => {
      const state = get();
      const inv = state.invoices.find((i) => i.id === id);
      if (!inv) return { ok: false, error: 'Invoice not found.' };
      if (payment.amount <= 0) return { ok: false, error: 'Payment amount must be greater than zero.' };
      if (payment.amount > inv.outstandingAmount) {
        return { ok: false, error: `Amount exceeds outstanding balance of ₹${inv.outstandingAmount}.` };
      }
      const entry: PaymentEntry = {
        ...payment,
        id: generateId('pay'),
        recordedBy: ROLE_DEFINITIONS[state.settings.activeRole].label,
      };
      const now = new Date().toISOString();

      commit((s) => {
        const payments = [...inv.payments, entry];
        const totals = reconcileInvoiceTotals({
          lineItems: inv.lineItems,
          taxPercent: inv.taxPercent,
          depositHeld: inv.depositHeld,
          depositAdjustment: inv.depositAdjustment,
          payments,
        });
        const nextStatus: InvoiceDepositRecord['status'] =
          totals.outstandingAmount === 0 ? 'Paid' : 'Partially Paid';

        return {
          invoices: s.invoices.map((i) =>
            i.id === id ? { ...i, payments, ...totals, status: nextStatus, updatedAt: now } : i
          ),
          bookings:
            nextStatus === 'Paid'
              ? s.bookings.map((b) =>
                  b.id === inv.bookingId && b.stage === 'Returned'
                    ? { ...b, stage: 'Reconciled' as const, updatedAt: now }
                    : b
                )
              : s.bookings,
          activityLog: [
            makeActivity(
              s.settings,
              'invoices',
              'Payment Recorded (Demo)',
              inv.referenceId,
              `Recorded demo payment of ₹${payment.amount} (${payment.mode}) for ${inv.customerNameSnapshot}.`
            ),
            ...s.activityLog,
          ],
        };
      });

      get().pushToast('Demo payment recorded', 'success', `₹${payment.amount} logged against ${inv.referenceId}`);
      return { ok: true };
    },

    updateDepositReconciliation: (id, depositAdjustment, refundStatus, note) => {
      const state = get();
      const inv = state.invoices.find((i) => i.id === id);
      if (!inv) return;
      const now = new Date().toISOString();
      const totals = reconcileInvoiceTotals({
        lineItems: inv.lineItems,
        taxPercent: inv.taxPercent,
        depositHeld: inv.depositHeld,
        depositAdjustment,
        payments: inv.payments,
      });

      commit((s) => ({
        invoices: s.invoices.map((i) =>
          i.id === id
            ? {
                ...i,
                depositAdjustment: totals.depositAdjustment,
                refundAmount: totals.refundAmount,
                refundStatus,
                refundApprovedBy:
                  refundStatus === 'Approved' || refundStatus === 'Refunded'
                    ? ROLE_DEFINITIONS[s.settings.activeRole].label
                    : i.refundApprovedBy,
                notes: note ? `${i.notes}\n${note}`.trim() : i.notes,
                updatedAt: now,
              }
            : i
        ),
        bookings:
          refundStatus === 'Refunded' && inv.outstandingAmount === 0
            ? s.bookings.map((b) =>
                b.id === inv.bookingId && b.stage === 'Returned'
                  ? { ...b, stage: 'Reconciled' as const, updatedAt: now }
                  : b
              )
            : s.bookings,
        activityLog: [
          makeActivity(
            s.settings,
            'invoices',
            'Deposit Reconciled',
            inv.referenceId,
            `Deposit adj ₹${totals.depositAdjustment}, Refund ₹${totals.refundAmount} → ${refundStatus}.`
          ),
          ...s.activityLog,
        ],
      }));
      get().pushToast('Deposit reconciliation updated', 'success', `${inv.referenceId} → ${refundStatus}`);
    },

    addInvoiceLineItem: (id, line) => {
      const state = get();
      const inv = state.invoices.find((i) => i.id === id);
      if (!inv) return;
      const merged = [...inv.lineItems, { ...line, id: generateId('li') }];
      const totals = reconcileInvoiceTotals({
        lineItems: merged,
        taxPercent: inv.taxPercent,
        depositHeld: inv.depositHeld,
        depositAdjustment: inv.depositAdjustment,
        payments: inv.payments,
      });
      commit((s) => ({
        invoices: s.invoices.map((i) =>
          i.id === id ? { ...i, lineItems: merged, ...totals, updatedAt: new Date().toISOString() } : i
        ),
      }));
      get().pushToast('Line item added', 'success', inv.referenceId);
    },

    exportDatabaseSnapshot: () => extractDb(get()),

    importDatabaseSnapshot: (rawJson) => {
      try {
        const parsed = JSON.parse(rawJson);
        const result = databaseBackupSchema.safeParse(parsed);
        if (!result.success) {
          return { ok: false, error: 'Backup JSON does not match LEO RentSphere schema.' };
        }
        const incoming = parsed as RentSphereDatabase;
        persistDatabase(incoming);
        set({ ...incoming });
        get().pushToast('Backup restored', 'success', 'All records loaded from JSON backup.');
        return { ok: true };
      } catch {
        return { ok: false, error: 'Invalid JSON file.' };
      }
    },

    resetDemoData: () => {
      const fresh = createSeedDatabase();
      persistDatabase(fresh);
      set({ ...fresh });
      get().pushToast('Demo data reset', 'info', 'Initial Tamil Nadu equipment rental dataset restored.');
    },
  };
});
