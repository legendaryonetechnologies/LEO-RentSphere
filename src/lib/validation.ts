import { z } from 'zod';

export const assetSchema = z.object({
  assetCode: z.string().trim().min(2, 'Asset ID is required'),
  name: z.string().trim().min(2, 'Equipment name is required'),
  type: z.enum([
    'Earthmoving',
    'Power & Generators',
    'Aerial Lifts',
    'Concrete & Masonry',
    'Audio-Visual',
    'Site Lighting',
    'Welding & Tools',
    'Scaffolding Pool',
  ]),
  model: z.string().trim().min(1, 'Model is required'),
  serial: z.string().trim().min(1, 'Serial / pool code is required'),
  trackingMode: z.enum(['Unique', 'Quantity Pool']),
  totalQuantity: z.coerce.number().int().min(1, 'Quantity must be at least 1'),
  replacementValue: z.coerce.number().min(0, 'Cannot be negative'),
  dailyRate: z.coerce.number().min(0, 'Cannot be negative'),
  hourlyRate: z.coerce.number().min(0, 'Cannot be negative'),
  depositAmount: z.coerce.number().min(0, 'Cannot be negative'),
  condition: z.enum(['Excellent', 'Good', 'Fair', 'Needs Service', 'Damaged']),
  status: z.enum(['Available', 'Reserved', 'Rented Out', 'Maintenance', 'Retired']),
  branchId: z.string().min(1, 'Branch is required'),
  accessories: z.array(z.string()).default([]),
  lastServiceDate: z.string().default(''),
  nextServiceDue: z.string().default(''),
  meterReading: z.coerce.number().min(0, 'Cannot be negative').default(0),
  meterUnit: z.enum(['hrs', 'km', 'cycles', 'none']).default('hrs'),
  notes: z.string().default(''),
});

export const bookingSchema = z
  .object({
    customerId: z.string().min(1, 'Select a customer'),
    branchId: z.string().min(1, 'Select a branch'),
    pickupDate: z.string().min(10, 'Pickup date is required'),
    returnDate: z.string().min(10, 'Return date is required'),
    rateBasis: z.enum(['daily', 'hourly']),
    discountAmount: z.coerce.number().min(0, 'Discount cannot be negative'),
    taxPercent: z.coerce.number().min(0).max(50),
    assignedAgentId: z.string().min(1, 'Assign a staff member'),
    purpose: z.string().trim().min(2, 'Enter project / usage purpose'),
    notes: z.string().default(''),
    items: z
      .array(
        z.object({
          assetId: z.string().min(1),
          quantity: z.coerce.number().int().min(1),
        })
      )
      .min(1, 'Add at least one equipment item'),
  })
  .refine((data) => data.returnDate >= data.pickupDate, {
    message: 'Return date must be on or after pickup date',
    path: ['returnDate'],
  });

export const maintenanceSchema = z
  .object({
    assetId: z.string().min(1, 'Select an asset'),
    branchId: z.string().min(1, 'Select a branch'),
    serviceDueDate: z.string().min(10, 'Service due date is required'),
    faultDescription: z.string().trim().min(3, 'Describe the fault or service scope'),
    outOfServiceStart: z.string().min(10, 'Start date is required'),
    outOfServiceEnd: z.string().min(10, 'End date is required'),
    technicianName: z.string().trim().min(2, 'Technician name is required'),
    estimatedCost: z.coerce.number().min(0, 'Cannot be negative'),
    priority: z.enum(['Low', 'Medium', 'High', 'Critical']),
    blocksAvailability: z.boolean(),
    status: z.enum(['Scheduled', 'In Service', 'Parts Pending', 'Completed', 'Cancelled']),
    completionNote: z.string().default(''),
  })
  .refine((data) => data.outOfServiceEnd >= data.outOfServiceStart, {
    message: 'End date must be on or after start date',
    path: ['outOfServiceEnd'],
  });

export const databaseBackupSchema = z.object({
  schemaVersion: z.number(),
  assets: z.array(z.record(z.unknown())),
  customers: z.array(z.record(z.unknown())),
  branches: z.array(z.record(z.unknown())),
  staff: z.array(z.record(z.unknown())),
  bookings: z.array(z.record(z.unknown())),
  agreements: z.array(z.record(z.unknown())),
  returns: z.array(z.record(z.unknown())),
  maintenance: z.array(z.record(z.unknown())),
  invoices: z.array(z.record(z.unknown())),
  activityLog: z.array(z.record(z.unknown())),
  settings: z.record(z.unknown()),
});
