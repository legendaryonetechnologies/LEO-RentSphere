export type RoleId =
  | 'owner'
  | 'reservation_agent'
  | 'warehouse_clerk'
  | 'inspector'
  | 'accountant';

export interface RoleDefinition {
  id: RoleId;
  label: string;
  description: string;
  permissions: {
    [module in ModuleKey]: {
      view: boolean;
      create: boolean;
      edit: boolean;
      approve: boolean;
      archive: boolean;
      export: boolean;
    };
  };
}

export type ModuleKey =
  | 'dashboard'
  | 'assets'
  | 'bookings'
  | 'agreements'
  | 'returns'
  | 'maintenance'
  | 'invoices'
  | 'reports'
  | 'settings';

export type AssetType =
  | 'Earthmoving'
  | 'Power & Generators'
  | 'Aerial Lifts'
  | 'Concrete & Masonry'
  | 'Audio-Visual'
  | 'Site Lighting'
  | 'Welding & Tools'
  | 'Scaffolding Pool';

export type AssetCondition = 'Excellent' | 'Good' | 'Fair' | 'Needs Service' | 'Damaged';
export type AssetStatus = 'Available' | 'Reserved' | 'Rented Out' | 'Maintenance' | 'Retired';
export type TrackingMode = 'Unique' | 'Quantity Pool';

export interface Asset {
  id: string;
  referenceId: string;
  assetCode: string;
  name: string;
  type: AssetType;
  model: string;
  serial: string;
  trackingMode: TrackingMode;
  totalQuantity: number;
  replacementValue: number;
  dailyRate: number;
  hourlyRate: number;
  depositAmount: number;
  condition: AssetCondition;
  status: AssetStatus;
  branchId: string;
  accessories: string[];
  lastServiceDate: string;
  nextServiceDue: string;
  meterReading: number;
  meterUnit: 'hrs' | 'km' | 'cycles' | 'none';
  imageLabel: string;
  notes: string;
  archived: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface Customer {
  id: string;
  referenceId: string;
  name: string;
  company: string;
  phone: string;
  email: string;
  gstNumber: string;
  city: string;
  address: string;
  idProofLabel: string;
  notes: string;
}

export interface Branch {
  id: string;
  code: string;
  name: string;
  city: string;
  address: string;
  phone: string;
  managerName: string;
}

export interface StaffMember {
  id: string;
  name: string;
  roleId: RoleId;
  branchId: string;
  phone: string;
  email: string;
  active: boolean;
}

export type BookingStage =
  | 'Draft'
  | 'Confirmed'
  | 'Checked Out'
  | 'Returned'
  | 'Reconciled'
  | 'Cancelled';

export type RateBasis = 'daily' | 'hourly';

export interface BookingLineItem {
  assetId: string;
  assetNameSnapshot: string;
  assetCodeSnapshot: string;
  quantity: number;
  rateBasis: RateBasis;
  unitRateSnapshot: number;
  depositPerUnitSnapshot: number;
  lineSubtotal: number;
}

export interface Booking {
  id: string;
  referenceId: string;
  customerId: string;
  customerNameSnapshot: string;
  branchId: string;
  items: BookingLineItem[];
  pickupDate: string; // YYYY-MM-DD or ISO
  returnDate: string; // YYYY-MM-DD or ISO
  rateBasis: RateBasis;
  durationUnits: number;
  subtotal: number;
  discountAmount: number;
  taxPercent: number;
  taxAmount: number;
  totalAmount: number;
  depositExpected: number;
  stage: BookingStage;
  assignedAgentId: string;
  purpose: string;
  notes: string;
  archived: boolean;
  createdAt: string;
  updatedAt: string;
}

export type AgreementStatus = 'Draft' | 'Ready for Pickup' | 'Signed & Active' | 'Closed' | 'Voided';

export interface CheckoutAccessoryCheck {
  name: string;
  expected: number;
  handedOver: number;
  conditionNote: string;
}

export interface RentalAgreement {
  id: string;
  referenceId: string;
  bookingId: string;
  terms: string;
  depositReceived: number;
  depositPaymentMode: 'UPI' | 'Bank Transfer' | 'Card' | 'Cash' | 'Cheque';
  checkoutConditionNote: AssetCondition;
  meterSummary: string;
  accessories: CheckoutAccessoryCheck[];
  signatureLabel: string;
  staffSignatureLabel: string;
  handoverDate: string;
  checklistCompleted: {
    idVerified: boolean;
    conditionPhotoLogged: boolean;
    safetyBriefingDone: boolean;
    accessoriesCounted: boolean;
    depositCollected: boolean;
  };
  status: AgreementStatus;
  notes: string;
  archived: boolean;
  createdAt: string;
  updatedAt: string;
}

export type ReturnStatus = 'Pending Review' | 'Inspected' | 'Approved for Billing' | 'Disputed';

export interface ReturnInspection {
  id: string;
  referenceId: string;
  bookingId: string;
  agreementId: string;
  returnedDate: string;
  scheduledReturnDate: string;
  actualDurationUnits: number;
  lateUnits: number;
  condition: AssetCondition;
  missingAccessories: string;
  missingAccessoryFee: number;
  damageFee: number;
  lateFee: number;
  extraUsageFee: number;
  inspectorId: string;
  inspectionNotes: string;
  manualReviewApproved: boolean;
  approvedBy?: string;
  approvedAt?: string;
  status: ReturnStatus;
  archived: boolean;
  createdAt: string;
  updatedAt: string;
}

export type MaintenanceStatus = 'Scheduled' | 'In Service' | 'Parts Pending' | 'Completed' | 'Cancelled';
export type MaintenancePriority = 'Low' | 'Medium' | 'High' | 'Critical';

export interface MaintenanceRecord {
  id: string;
  referenceId: string;
  assetId: string;
  branchId: string;
  serviceDueDate: string;
  faultDescription: string;
  outOfServiceStart: string;
  outOfServiceEnd: string;
  technicianName: string;
  estimatedCost: number;
  actualCost: number;
  priority: MaintenancePriority;
  completionDate?: string;
  completionNote: string;
  blocksAvailability: boolean;
  status: MaintenanceStatus;
  archived: boolean;
  createdAt: string;
  updatedAt: string;
}

export type InvoiceStatus = 'Draft' | 'Posted' | 'Partially Paid' | 'Paid' | 'Voided';
export type RefundStatus = 'Pending' | 'Approved' | 'Refunded' | 'Retained';

export interface InvoiceLineItem {
  id: string;
  description: string;
  quantity: number;
  unitPrice: number;
  amount: number;
  category: 'Rental Charge' | 'Late Fee' | 'Damage Fee' | 'Missing Accessory' | 'Extra Usage' | 'Discount';
}

export interface PaymentEntry {
  id: string;
  date: string;
  amount: number;
  mode: 'UPI' | 'Bank Transfer' | 'Card' | 'Cash' | 'Cheque' | 'Deposit Adjustment';
  reference: string;
  note: string;
  recordedBy: string;
}

export interface InvoiceDepositRecord {
  id: string;
  referenceId: string;
  bookingId: string;
  customerId: string;
  customerNameSnapshot: string;
  branchId: string;
  lineItems: InvoiceLineItem[];
  subtotal: number;
  discountAmount: number;
  taxPercent: number;
  taxAmount: number;
  totalCharges: number;
  depositHeld: number;
  depositAdjustment: number; // positive = deducted from deposit toward charges/damages
  refundAmount: number;
  refundStatus: RefundStatus;
  refundApprovedBy?: string;
  payments: PaymentEntry[];
  paidAmount: number;
  outstandingAmount: number;
  dueDate: string;
  issuedDate: string;
  status: InvoiceStatus;
  notes: string;
  archived: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ActivityLogEntry {
  id: string;
  timestamp: string;
  actorName: string;
  actorRole: RoleId;
  module: ModuleKey;
  action: string;
  entityRef: string;
  summary: string;
}

export interface AppSettings {
  businessName: string;
  tagline: string;
  gstNumber: string;
  phone: string;
  email: string;
  website: string;
  address: string;
  currencySymbol: string;
  dateFormat: 'dd MMM yyyy' | 'dd/MM/yyyy' | 'yyyy-MM-dd';
  theme: 'light' | 'dark';
  defaultTaxPercent: number;
  defaultLateFeeMultiplier: number; // e.g., 1.25x daily rate per late day
  defaultDepositPercent: number;
  referencePrefixes: {
    asset: string;
    booking: string;
    agreement: string;
    return: string;
    maintenance: string;
    invoice: string;
  };
  operatingHours: {
    start: string;
    end: string;
    workingDays: string[];
  };
  holidays: Array<{ date: string; name: string }>;
  defaultTerms: string;
  notificationsEnabled: boolean;
  language: 'en-IN' | 'en-GB';
  activeRole: RoleId;
  activeBranchFilter: string; // 'ALL' or branchId
}

export interface NotificationItem {
  id: string;
  title: string;
  description: string;
  severity: 'info' | 'warning' | 'danger' | 'success';
  linkTo: string;
  createdAt: string;
  read: boolean;
}

export interface RentSphereDatabase {
  schemaVersion: number;
  assets: Asset[];
  customers: Customer[];
  branches: Branch[];
  staff: StaffMember[];
  bookings: Booking[];
  agreements: RentalAgreement[];
  returns: ReturnInspection[];
  maintenance: MaintenanceRecord[];
  invoices: InvoiceDepositRecord[];
  activityLog: ActivityLogEntry[];
  settings: AppSettings;
}
