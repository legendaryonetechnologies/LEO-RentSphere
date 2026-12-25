import { differenceInCalendarDays, parseISO, isValid } from 'date-fns';
import type {
  Asset,
  Booking,
  InvoiceDepositRecord,
  MaintenanceRecord,
  RateBasis,
  ReturnInspection,
} from '../types/domain';
import { roundCurrency } from './format';

export function datesOverlap(
  startA: string,
  endA: string,
  startB: string,
  endB: string
): boolean {
  if (!startA || !endA || !startB || !endB) return false;
  // Inclusive range overlap: startA <= endB && startB <= endA
  return startA <= endB && startB <= endA;
}

export function calculateDurationUnits(
  pickupDate: string,
  returnDate: string,
  rateBasis: RateBasis
): number {
  const start = parseISO(pickupDate);
  const end = parseISO(returnDate);
  if (!isValid(start) || !isValid(end)) return 1;
  const days = Math.max(1, differenceInCalendarDays(end, start) + 1);
  if (rateBasis === 'hourly') {
    return days * 8; // standard 8-hour commercial shift per day when date-based
  }
  return days;
}

export interface AvailabilityResult {
  assetId: string;
  totalQuantity: number;
  bookedQuantity: number;
  maintenanceBlocked: boolean;
  availableQuantity: number;
  conflictingBookings: Array<{ id: string; referenceId: string; customer: string; pickupDate: string; returnDate: string; qty: number }>;
  conflictingMaintenance: Array<{ id: string; referenceId: string; fault: string; start: string; end: string }>;
}

export function checkAssetAvailability(params: {
  asset: Asset;
  pickupDate: string;
  returnDate: string;
  bookings: Booking[];
  maintenance: MaintenanceRecord[];
  excludeBookingId?: string;
}): AvailabilityResult {
  const { asset, pickupDate, returnDate, bookings, maintenance, excludeBookingId } = params;

  const conflictingMaintenance = maintenance
    .filter(
      (m) =>
        !m.archived &&
        m.blocksAvailability &&
        m.assetId === asset.id &&
        m.status !== 'Completed' &&
        m.status !== 'Cancelled' &&
        datesOverlap(pickupDate, returnDate, m.outOfServiceStart, m.outOfServiceEnd)
    )
    .map((m) => ({
      id: m.id,
      referenceId: m.referenceId,
      fault: m.faultDescription,
      start: m.outOfServiceStart,
      end: m.outOfServiceEnd,
    }));

  const maintenanceBlocked = conflictingMaintenance.length > 0 || asset.status === 'Retired';

  const conflictingBookings: AvailabilityResult['conflictingBookings'] = [];
  let bookedQuantity = 0;

  for (const booking of bookings) {
    if (booking.archived) continue;
    if (excludeBookingId && booking.id === excludeBookingId) continue;
    if (booking.stage === 'Cancelled' || booking.stage === 'Returned' || booking.stage === 'Reconciled') {
      continue;
    }
    if (!datesOverlap(pickupDate, returnDate, booking.pickupDate, booking.returnDate)) continue;

    const matchingLines = booking.items.filter((item) => item.assetId === asset.id);
    if (matchingLines.length > 0) {
      const qty = matchingLines.reduce((sum, item) => sum + item.quantity, 0);
      bookedQuantity += qty;
      conflictingBookings.push({
        id: booking.id,
        referenceId: booking.referenceId,
        customer: booking.customerNameSnapshot,
        pickupDate: booking.pickupDate,
        returnDate: booking.returnDate,
        qty,
      });
    }
  }

  const availableQuantity = maintenanceBlocked
    ? 0
    : Math.max(0, asset.totalQuantity - bookedQuantity);

  return {
    assetId: asset.id,
    totalQuantity: asset.totalQuantity,
    bookedQuantity,
    maintenanceBlocked,
    availableQuantity,
    conflictingBookings,
    conflictingMaintenance,
  };
}

export function calculateBookingTotals(params: {
  items: Array<{ unitRateSnapshot: number; quantity: number; depositPerUnitSnapshot: number }>;
  durationUnits: number;
  discountAmount: number;
  taxPercent: number;
}) {
  const subtotal = roundCurrency(
    params.items.reduce((sum, item) => sum + item.unitRateSnapshot * item.quantity * params.durationUnits, 0)
  );
  const safeDiscount = roundCurrency(Math.min(Math.max(0, params.discountAmount), subtotal));
  const taxableAmount = roundCurrency(subtotal - safeDiscount);
  const taxAmount = roundCurrency((taxableAmount * Math.max(0, params.taxPercent)) / 100);
  const totalAmount = roundCurrency(taxableAmount + taxAmount);
  const depositExpected = roundCurrency(
    params.items.reduce((sum, item) => sum + item.depositPerUnitSnapshot * item.quantity, 0)
  );

  return {
    subtotal,
    discountAmount: safeDiscount,
    taxableAmount,
    taxAmount,
    totalAmount,
    depositExpected,
  };
}

export function calculateLateUnitsAndFee(params: {
  scheduledReturnDate: string;
  actualReturnDate: string;
  dailyRateSum: number;
  lateFeeMultiplier: number;
}): { lateUnits: number; lateFee: number } {
  const scheduled = parseISO(params.scheduledReturnDate);
  const actual = parseISO(params.actualReturnDate);
  if (!isValid(scheduled) || !isValid(actual)) {
    return { lateUnits: 0, lateFee: 0 };
  }
  const lateDays = Math.max(0, differenceInCalendarDays(actual, scheduled));
  const lateFee = roundCurrency(lateDays * params.dailyRateSum * params.lateFeeMultiplier);
  return { lateUnits: lateDays, lateFee };
}

export function reconcileInvoiceTotals(record: {
  lineItems: Array<{ amount: number; category: string }>;
  taxPercent: number;
  depositHeld: number;
  depositAdjustment: number;
  payments: Array<{ amount: number }>;
}) {
  const positiveSum = record.lineItems
    .filter((l) => l.category !== 'Discount')
    .reduce((sum, l) => sum + l.amount, 0);
  const discountSum = record.lineItems
    .filter((l) => l.category === 'Discount')
    .reduce((sum, l) => sum + Math.abs(l.amount), 0);

  const subtotal = roundCurrency(positiveSum);
  const discountAmount = roundCurrency(Math.min(discountSum, subtotal));
  const taxable = roundCurrency(subtotal - discountAmount);
  const taxAmount = roundCurrency((taxable * Math.max(0, record.taxPercent)) / 100);
  const totalCharges = roundCurrency(taxable + taxAmount);

  const safeDepositAdj = roundCurrency(Math.min(Math.max(0, record.depositAdjustment), record.depositHeld));
  const refundAmount = roundCurrency(Math.max(0, record.depositHeld - safeDepositAdj));

  const paidAmount = roundCurrency(record.payments.reduce((sum, p) => sum + p.amount, 0));
  const outstandingAmount = roundCurrency(Math.max(0, totalCharges - paidAmount));

  return {
    subtotal,
    discountAmount,
    taxAmount,
    totalCharges,
    depositAdjustment: safeDepositAdj,
    refundAmount,
    paidAmount,
    outstandingAmount,
  };
}

export interface DashboardMetrics {
  totalAssetsCount: number;
  activeUnitCount: number;
  rentedOutUnits: number;
  utilisationPercent: number;
  futureBookingsCount: number;
  activeRentalsCount: number;
  overdueReturnsCount: number;
  depositsHeldTotal: number;
  pendingRefundTotal: number;
  maintenanceHoldCount: number;
  outstandingReceivables: number;
  totalRevenuePosted: number;
}

export function computeDashboardMetrics(params: {
  assets: Asset[];
  bookings: Booking[];
  maintenance: MaintenanceRecord[];
  invoices: InvoiceDepositRecord[];
  returns: ReturnInspection[];
  todayISO: string;
  branchFilter: string;
}): DashboardMetrics {
  const branchMatch = (bId: string) => params.branchFilter === 'ALL' || bId === params.branchFilter;

  const activeAssets = params.assets.filter((a) => !a.archived && a.status !== 'Retired' && branchMatch(a.branchId));
  const activeUnitCount = activeAssets.reduce((sum, a) => sum + a.totalQuantity, 0);

  const activeBookings = params.bookings.filter((b) => !b.archived && branchMatch(b.branchId));
  const checkedOutBookings = activeBookings.filter((b) => b.stage === 'Checked Out');
  const rentedOutUnits = checkedOutBookings.reduce(
    (sum, b) => sum + b.items.reduce((s, i) => s + i.quantity, 0),
    0
  );

  const maintenanceHolds = params.maintenance.filter(
    (m) =>
      !m.archived &&
      branchMatch(m.branchId) &&
      m.blocksAvailability &&
      (m.status === 'Scheduled' || m.status === 'In Service' || m.status === 'Parts Pending')
  );

  const utilisationPercent =
    activeUnitCount > 0 ? Math.min(100, Math.round((rentedOutUnits / activeUnitCount) * 100)) : 0;

  const futureBookingsCount = activeBookings.filter(
    (b) => (b.stage === 'Confirmed' || b.stage === 'Draft') && b.pickupDate >= params.todayISO
  ).length;

  const overdueReturnsCount = checkedOutBookings.filter((b) => b.returnDate < params.todayISO).length;

  const activeInvoices = params.invoices.filter(
    (inv) => !inv.archived && inv.status !== 'Voided' && branchMatch(inv.branchId)
  );

  const depositsHeldTotal = roundCurrency(
    activeInvoices
      .filter((i) => i.refundStatus === 'Pending' || i.refundStatus === 'Approved')
      .reduce((sum, i) => sum + i.depositHeld, 0)
  );

  const pendingRefundTotal = roundCurrency(
    activeInvoices
      .filter((i) => i.refundStatus === 'Pending' || i.refundStatus === 'Approved')
      .reduce((sum, i) => sum + i.refundAmount, 0)
  );

  const outstandingReceivables = roundCurrency(
    activeInvoices.reduce((sum, i) => sum + i.outstandingAmount, 0)
  );

  const totalRevenuePosted = roundCurrency(
    activeInvoices
      .filter((i) => i.status === 'Posted' || i.status === 'Partially Paid' || i.status === 'Paid')
      .reduce((sum, i) => sum + i.totalCharges, 0)
  );

  return {
    totalAssetsCount: activeAssets.length,
    activeUnitCount,
    rentedOutUnits,
    utilisationPercent,
    futureBookingsCount,
    activeRentalsCount: checkedOutBookings.length,
    overdueReturnsCount,
    depositsHeldTotal,
    pendingRefundTotal,
    maintenanceHoldCount: maintenanceHolds.length,
    outstandingReceivables,
    totalRevenuePosted,
  };
}
