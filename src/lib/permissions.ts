import type { ModuleKey, RoleDefinition, RoleId } from '../types/domain';

type Perm = {
  view: boolean;
  create: boolean;
  edit: boolean;
  approve: boolean;
  archive: boolean;
  export: boolean;
};

const ALL: Perm = { view: true, create: true, edit: true, approve: true, archive: true, export: true };
const VIEW_EXPORT: Perm = { view: true, create: false, edit: false, approve: false, archive: false, export: true };
const VIEW_ONLY: Perm = { view: true, create: false, edit: false, approve: false, archive: false, export: false };
const NONE: Perm = { view: false, create: false, edit: false, approve: false, archive: false, export: false };
const OPS_RW: Perm = { view: true, create: true, edit: true, approve: false, archive: false, export: true };

export const ROLE_DEFINITIONS: Record<RoleId, RoleDefinition> = {
  owner: {
    id: 'owner',
    label: 'Rental Owner',
    description: 'Full operational, financial, approval and configuration access across branches.',
    permissions: {
      dashboard: ALL,
      assets: ALL,
      bookings: ALL,
      agreements: ALL,
      returns: ALL,
      maintenance: ALL,
      invoices: ALL,
      reports: ALL,
      settings: ALL,
    },
  },
  reservation_agent: {
    id: 'reservation_agent',
    label: 'Reservation Agent',
    description: 'Handles equipment availability checks, customer bookings and draft agreements.',
    permissions: {
      dashboard: VIEW_EXPORT,
      assets: VIEW_EXPORT,
      bookings: { view: true, create: true, edit: true, approve: true, archive: false, export: true },
      agreements: OPS_RW,
      returns: VIEW_ONLY,
      maintenance: VIEW_ONLY,
      invoices: VIEW_ONLY,
      reports: VIEW_EXPORT,
      settings: VIEW_ONLY,
    },
  },
  warehouse_clerk: {
    id: 'warehouse_clerk',
    label: 'Warehouse Clerk',
    description: 'Manages equipment handover checklists, checkout condition and maintenance scheduling.',
    permissions: {
      dashboard: VIEW_ONLY,
      assets: { view: true, create: false, edit: true, approve: false, archive: false, export: true },
      bookings: VIEW_EXPORT,
      agreements: { view: true, create: true, edit: true, approve: true, archive: false, export: true },
      returns: OPS_RW,
      maintenance: OPS_RW,
      invoices: NONE,
      reports: VIEW_ONLY,
      settings: NONE,
    },
  },
  inspector: {
    id: 'inspector',
    label: 'Inspector',
    description: 'Performs return inspections, logs damages/missing accessories and raises service orders.',
    permissions: {
      dashboard: VIEW_ONLY,
      assets: { view: true, create: false, edit: true, approve: false, archive: false, export: true },
      bookings: VIEW_ONLY,
      agreements: VIEW_ONLY,
      returns: { view: true, create: true, edit: true, approve: true, archive: false, export: true },
      maintenance: { view: true, create: true, edit: true, approve: true, archive: false, export: true },
      invoices: VIEW_ONLY,
      reports: VIEW_EXPORT,
      settings: NONE,
    },
  },
  accountant: {
    id: 'accountant',
    label: 'Accountant',
    description: 'Reconciles refundable deposits, posts invoices, records payments and exports financial reports.',
    permissions: {
      dashboard: VIEW_EXPORT,
      assets: VIEW_ONLY,
      bookings: VIEW_EXPORT,
      agreements: VIEW_EXPORT,
      returns: VIEW_EXPORT,
      maintenance: VIEW_ONLY,
      invoices: ALL,
      reports: ALL,
      settings: VIEW_ONLY,
    },
  },
};

export const ROLE_LIST: RoleDefinition[] = Object.values(ROLE_DEFINITIONS);

export function canPerform(
  roleId: RoleId,
  module: ModuleKey,
  action: keyof RoleDefinition['permissions'][ModuleKey]
): boolean {
  const def = ROLE_DEFINITIONS[roleId];
  return Boolean(def?.permissions?.[module]?.[action]);
}
