import { describe, expect, it } from 'vitest';
import {
  calculateBookingTotals,
  calculateDurationUnits,
  calculateLateUnitsAndFee,
  checkAssetAvailability,
  computeDashboardMetrics,
  datesOverlap,
  reconcileInvoiceTotals,
} from '../lib/calculations';
import { createSeedDatabase } from '../data/seed';

describe('LEO RentSphere calculations & business logic', () => {
  it('detects inclusive date overlaps accurately', () => {
    expect(datesOverlap('2026-12-20', '2026-12-24', '2026-12-24', '2026-12-26')).toBe(true);
    expect(datesOverlap('2026-12-20', '2026-12-24', '2026-12-25', '2026-12-28')).toBe(false);
  });

  it('computes daily and hourly duration units', () => {
    expect(calculateDurationUnits('2026-12-20', '2026-12-22', 'daily')).toBe(3);
    expect(calculateDurationUnits('2026-12-20', '2026-12-21', 'hourly')).toBe(16);
  });

  it('blocks booking when maintenance hold overlaps', () => {
    const db = createSeedDatabase();
    const boomLift = db.assets.find((a) => a.id === 'as-4')!; // JLG 18m Boom Lift in service 2026-12-23..29
    const avail = checkAssetAvailability({
      asset: boomLift,
      pickupDate: '2026-12-24',
      returnDate: '2026-12-26',
      bookings: db.bookings,
      maintenance: db.maintenance,
    });
    expect(avail.maintenanceBlocked).toBe(true);
    expect(avail.availableQuantity).toBe(0);
  });

  it('prevents overbooking quantity pools accurately', () => {
    const db = createSeedDatabase();
    const lightingTower = db.assets.find((a) => a.id === 'as-7')!; // Total qty 3, bk-3 uses 2 (Dec 20-23)
    const avail = checkAssetAvailability({
      asset: lightingTower,
      pickupDate: '2026-12-21',
      returnDate: '2026-12-22',
      bookings: db.bookings,
      maintenance: db.maintenance,
    });
    expect(avail.bookedQuantity).toBe(2);
    expect(avail.availableQuantity).toBe(1);
  });

  it('calculates worked end-to-end pricing, late fee and deposit reconciliation', () => {
    // 1. Booking: 2 units × ₹2,000/day × 3 days = ₹12,000; discount ₹1,000; GST 18% = ₹1,980; total = ₹12,980
    const booking = calculateBookingTotals({
      items: [{ unitRateSnapshot: 2000, quantity: 2, depositPerUnitSnapshot: 5000 }],
      durationUnits: 3,
      discountAmount: 1000,
      taxPercent: 18,
    });
    expect(booking.subtotal).toBe(12000);
    expect(booking.taxAmount).toBe(1980);
    expect(booking.totalAmount).toBe(12980);
    expect(booking.depositExpected).toBe(10000);

    // 2. Late return: 2 days late × ₹4,000 daily sum × 1.25 = ₹10,000
    const late = calculateLateUnitsAndFee({
      scheduledReturnDate: '2026-12-20',
      actualReturnDate: '2026-12-22',
      dailyRateSum: 4000,
      lateFeeMultiplier: 1.25,
    });
    expect(late.lateUnits).toBe(2);
    expect(late.lateFee).toBe(10000);

    // 3. Invoice & deposit reconciliation
    const reconciled = reconcileInvoiceTotals({
      lineItems: [
        { amount: 12000, category: 'Rental Charge' },
        { amount: -1000, category: 'Discount' },
        { amount: 10000, category: 'Late Fee' },
      ],
      taxPercent: 18,
      depositHeld: 10000,
      depositAdjustment: 2500,
      payments: [{ amount: 10000 }],
    });
    // Taxable = 12000 + 10000 - 1000 = 21000; tax 18% = 3780; total = 24780; paid 10000 => due 14780
    expect(reconciled.totalCharges).toBe(24780);
    expect(reconciled.outstandingAmount).toBe(14780);
    expect(reconciled.refundAmount).toBe(7500);
  });

  it('computes dashboard KPIs directly from seeded records', () => {
    const db = createSeedDatabase();
    const metrics = computeDashboardMetrics({
      assets: db.assets,
      bookings: db.bookings,
      maintenance: db.maintenance,
      invoices: db.invoices,
      returns: db.returns,
      todayISO: '2026-12-25',
      branchFilter: 'ALL',
    });
    expect(metrics.totalAssetsCount).toBe(14);
    expect(metrics.overdueReturnsCount).toBe(2); // bk-1 & bk-3
    expect(metrics.maintenanceHoldCount).toBeGreaterThanOrEqual(2);
    expect(metrics.depositsHeldTotal).toBeGreaterThan(0);
  });
});
