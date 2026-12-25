import React, { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Archive,
  Boxes,
  Copy,
  Download,
  Edit3,
  Eye,
  LayoutGrid,
  List,
  Plus,
  RotateCcw,
  Wrench,
} from 'lucide-react';
import { useRentSphereStore } from '../store/useRentSphereStore';
import { assetSchema } from '../lib/validation';
import { canPerform } from '../lib/permissions';
import { exportToCSV, exportToExcel, formatDate, formatINR } from '../lib/format';
import {
  Button,
  Card,
  Drawer,
  EmptyState,
  FormField,
  Input,
  Modal,
  PageHeader,
  Select,
  StatusChip,
  Textarea,
} from '../components/ui/Primitives';
import { DataTable, type ColumnDef } from '../components/ui/DataTable';
import type { Asset, AssetCondition, AssetStatus, AssetType, TrackingMode } from '../types/domain';

const ASSET_TYPES: AssetType[] = [
  'Earthmoving',
  'Power & Generators',
  'Aerial Lifts',
  'Concrete & Masonry',
  'Audio-Visual',
  'Site Lighting',
  'Welding & Tools',
  'Scaffolding Pool',
];
const CONDITIONS: AssetCondition[] = ['Excellent', 'Good', 'Fair', 'Needs Service', 'Damaged'];
const STATUSES: AssetStatus[] = ['Available', 'Reserved', 'Rented Out', 'Maintenance', 'Retired'];

const EMPTY_FORM = {
  assetCode: '',
  name: '',
  type: 'Earthmoving' as AssetType,
  model: '',
  serial: '',
  trackingMode: 'Unique' as TrackingMode,
  totalQuantity: 1,
  replacementValue: 100000,
  dailyRate: 2500,
  hourlyRate: 450,
  depositAmount: 10000,
  condition: 'Good' as AssetCondition,
  status: 'Available' as AssetStatus,
  branchId: 'br-chn',
  accessoriesText: '',
  lastServiceDate: '',
  nextServiceDue: '',
  meterReading: 0,
  meterUnit: 'hrs' as Asset['meterUnit'],
  notes: '',
};

export const AssetsPage: React.FC = () => {
  const {
    assets,
    branches,
    bookings,
    maintenance,
    settings,
    addAsset,
    updateAsset,
    duplicateAsset,
    toggleArchiveAsset,
  } = useRentSphereStore();

  const [searchParams, setSearchParams] = useSearchParams();
  const [viewMode, setViewMode] = useState<'grid' | 'table'>('grid');
  const [typeFilter, setTypeFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [showArchived, setShowArchived] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');

  const [modalOpen, setModalOpen] = useState(searchParams.get('new') === '1');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState({ ...EMPTY_FORM, branchId: branches[0]?.id ?? 'br-chn' });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [detailAsset, setDetailAsset] = useState<Asset | null>(null);

  const canCreate = canPerform(settings.activeRole, 'assets', 'create');
  const canEdit = canPerform(settings.activeRole, 'assets', 'edit');
  const canArchive = canPerform(settings.activeRole, 'assets', 'archive');
  const canExport = canPerform(settings.activeRole, 'assets', 'export');

  const filteredAssets = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return assets.filter((a) => {
      if (a.archived !== showArchived) return false;
      if (settings.activeBranchFilter !== 'ALL' && a.branchId !== settings.activeBranchFilter) return false;
      if (typeFilter !== 'ALL' && a.type !== typeFilter) return false;
      if (statusFilter !== 'ALL' && a.status !== statusFilter) return false;
      if (
        q &&
        !(
          a.name.toLowerCase().includes(q) ||
          a.referenceId.toLowerCase().includes(q) ||
          a.assetCode.toLowerCase().includes(q) ||
          a.model.toLowerCase().includes(q) ||
          a.serial.toLowerCase().includes(q)
        )
      ) {
        return false;
      }
      return true;
    });
  }, [assets, showArchived, settings.activeBranchFilter, typeFilter, statusFilter, searchTerm]);

  const branchName = (id: string) => branches.find((b) => b.id === id)?.code ?? id;

  const openCreate = () => {
    setEditingId(null);
    setForm({ ...EMPTY_FORM, branchId: settings.activeBranchFilter !== 'ALL' ? settings.activeBranchFilter : branches[0]?.id ?? 'br-chn' });
    setErrors({});
    setModalOpen(true);
  };

  const openEdit = (asset: Asset) => {
    setEditingId(asset.id);
    setForm({
      assetCode: asset.assetCode,
      name: asset.name,
      type: asset.type,
      model: asset.model,
      serial: asset.serial,
      trackingMode: asset.trackingMode,
      totalQuantity: asset.totalQuantity,
      replacementValue: asset.replacementValue,
      dailyRate: asset.dailyRate,
      hourlyRate: asset.hourlyRate,
      depositAmount: asset.depositAmount,
      condition: asset.condition,
      status: asset.status,
      branchId: asset.branchId,
      accessoriesText: asset.accessories.join(', '),
      lastServiceDate: asset.lastServiceDate,
      nextServiceDue: asset.nextServiceDue,
      meterReading: asset.meterReading,
      meterUnit: asset.meterUnit,
      notes: asset.notes,
    });
    setErrors({});
    setModalOpen(true);
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const accessories = form.accessoriesText
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    const parsed = assetSchema.safeParse({ ...form, accessories });
    if (!parsed.success) {
      const nextErr: Record<string, string> = {};
      parsed.error.issues.forEach((issue) => {
        nextErr[String(issue.path[0])] = issue.message;
      });
      setErrors(nextErr);
      return;
    }

    const res = editingId
      ? updateAsset(editingId, parsed.data)
      : addAsset(parsed.data);

    if (!res.ok) {
      setErrors({ assetCode: res.error ?? 'Failed to save asset.' });
      return;
    }
    setModalOpen(false);
    setSearchParams({});
  };

  const handleExport = (format: 'csv' | 'xlsx') => {
    const rows = filteredAssets.map((a) => ({
      'Reference ID': a.referenceId,
      'Asset ID': a.assetCode,
      Name: a.name,
      Type: a.type,
      Model: a.model,
      Serial: a.serial,
      Mode: a.trackingMode,
      Quantity: a.totalQuantity,
      'Replacement Value (INR)': a.replacementValue,
      'Daily Rate (INR)': a.dailyRate,
      'Hourly Rate (INR)': a.hourlyRate,
      'Deposit (INR)': a.depositAmount,
      Condition: a.condition,
      Status: a.status,
      Branch: branchName(a.branchId),
    }));
    if (format === 'csv') exportToCSV('leo-rentsphere-assets.csv', rows);
    else exportToExcel('leo-rentsphere-assets.xlsx', 'Asset Catalogue', rows);
  };

  const columns: ColumnDef<Asset>[] = [
    {
      key: 'referenceId',
      label: 'Ref ID',
      sortable: true,
      sortValue: (a) => a.referenceId,
      render: (a) => <span className="font-semibold text-[var(--accent-primary)] whitespace-nowrap">{a.referenceId}</span>,
    },
    {
      key: 'assetCode',
      label: 'Asset ID',
      sortable: true,
      sortValue: (a) => a.assetCode,
      render: (a) => (
        <div>
          <div className="font-semibold text-[var(--text-primary)]">{a.assetCode}</div>
          <div className="text-[11px] text-[var(--text-muted)]">{a.name}</div>
        </div>
      ),
    },
    { key: 'type', label: 'Type', sortable: true, sortValue: (a) => a.type, render: (a) => a.type },
    { key: 'model', label: 'Model', render: (a) => a.model },
    { key: 'serial', label: 'Serial', defaultHidden: true, render: (a) => <span className="font-mono text-[11px]">{a.serial}</span> },
    {
      key: 'qty',
      label: 'Qty',
      sortable: true,
      sortValue: (a) => a.totalQuantity,
      render: (a) => (
        <span>
          {a.totalQuantity} <span className="text-[10px] text-[var(--text-muted)]">{a.trackingMode === 'Quantity Pool' ? 'pool' : 'uniq'}</span>
        </span>
      ),
    },
    {
      key: 'replacementValue',
      label: 'Replacement',
      sortable: true,
      defaultHidden: true,
      sortValue: (a) => a.replacementValue,
      render: (a) => formatINR(a.replacementValue, settings.currencySymbol),
    },
    {
      key: 'dailyRate',
      label: 'Daily / Hourly',
      sortable: true,
      sortValue: (a) => a.dailyRate,
      render: (a) => (
        <div className="whitespace-nowrap">
          <div className="font-semibold">{formatINR(a.dailyRate, settings.currencySymbol)}/d</div>
          <div className="text-[10px] text-[var(--text-muted)]">{formatINR(a.hourlyRate, settings.currencySymbol)}/h</div>
        </div>
      ),
    },
    {
      key: 'condition',
      label: 'Condition',
      render: (a) => <StatusChip label={a.condition} />,
    },
    {
      key: 'status',
      label: 'Status',
      sortable: true,
      sortValue: (a) => a.status,
      render: (a) => <StatusChip label={a.status} />,
    },
    {
      key: 'updatedAt',
      label: 'Updated',
      defaultHidden: true,
      render: (a) => formatDate(a.updatedAt, settings.dateFormat),
    },
    {
      key: 'actions',
      label: 'Actions',
      render: (a) => (
        <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
          <Button variant="ghost" size="xs" onClick={() => setDetailAsset(a)} title="View details">
            <Eye className="w-3.5 h-3.5" />
          </Button>
          {canEdit && (
            <Button variant="ghost" size="xs" onClick={() => openEdit(a)} title="Edit asset">
              <Edit3 className="w-3.5 h-3.5" />
            </Button>
          )}
          {canCreate && (
            <Button variant="ghost" size="xs" onClick={() => duplicateAsset(a.id)} title="Duplicate">
              <Copy className="w-3.5 h-3.5" />
            </Button>
          )}
          {canArchive && (
            <Button variant="ghost" size="xs" onClick={() => toggleArchiveAsset(a.id)} title={a.archived ? 'Restore' : 'Archive'}>
              {a.archived ? <RotateCcw className="w-3.5 h-3.5" /> : <Archive className="w-3.5 h-3.5" />}
            </Button>
          )}
        </div>
      ),
    },
  ];

  const linkedBookings = detailAsset
    ? bookings.filter((b) => !b.archived && b.items.some((i) => i.assetId === detailAsset.id))
    : [];
  const linkedMaintenance = detailAsset
    ? maintenance.filter((m) => !m.archived && m.assetId === detailAsset.id)
    : [];

  return (
    <div className="space-y-4">
      <PageHeader
        title="Asset Catalogue"
        subtitle="Unique serialized equipment & quantity pools with rates, deposits and maintenance status"
        actions={
          <>
            <div className="inline-flex rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-0.5">
              <button
                onClick={() => setViewMode('grid')}
                className={`px-2.5 py-1 rounded-md text-xs font-medium inline-flex items-center gap-1 cursor-pointer ${
                  viewMode === 'grid' ? 'bg-[var(--accent-soft)] text-[var(--accent-primary)]' : 'text-[var(--text-secondary)]'
                }`}
              >
                <LayoutGrid className="w-3.5 h-3.5" />
                Cards
              </button>
              <button
                onClick={() => setViewMode('table')}
                className={`px-2.5 py-1 rounded-md text-xs font-medium inline-flex items-center gap-1 cursor-pointer ${
                  viewMode === 'table' ? 'bg-[var(--accent-soft)] text-[var(--accent-primary)]' : 'text-[var(--text-secondary)]'
                }`}
              >
                <List className="w-3.5 h-3.5" />
                Table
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
              <Button variant="primary" size="sm" onClick={openCreate}>
                <Plus className="w-3.5 h-3.5" />
                Add Asset
              </Button>
            )}
          </>
        }
      />

      {/* Filter bar for Grid view */}
      {viewMode === 'grid' && (
        <Card className="p-3 flex flex-col md:flex-row md:items-center gap-2.5">
          <Input
            type="search"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Search equipment name, code, model or serial..."
            className="md:max-w-xs"
          />
          <div className="flex flex-wrap items-center gap-2 md:ml-auto">
            <Select value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)} className="w-auto text-xs py-1.5">
              <option value="ALL">All Types</option>
              {ASSET_TYPES.map((t) => (
                <option key={t} value={t}>{t}</option>
              ))}
            </Select>
            <Select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="w-auto text-xs py-1.5">
              <option value="ALL">All Statuses</option>
              {STATUSES.map((s) => (
                <option key={s} value={s}>{s}</option>
              ))}
            </Select>
            <Button
              variant={showArchived ? 'amber' : 'secondary'}
              size="sm"
              onClick={() => setShowArchived((v) => !v)}
            >
              <Archive className="w-3.5 h-3.5" />
              {showArchived ? 'Viewing Archived' : 'Active Only'}
            </Button>
          </div>
        </Card>
      )}

      {viewMode === 'grid' ? (
        filteredAssets.length === 0 ? (
          <Card>
            <EmptyState
              icon={<Boxes className="w-6 h-6" />}
              title="No equipment matches filters"
              description="Adjust your search, type, status, or archive toggle."
              action={canCreate ? <Button onClick={openCreate}>Add Equipment</Button> : undefined}
            />
          </Card>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {filteredAssets.map((a) => (
              <Card
                key={a.id}
                onClick={() => setDetailAsset(a)}
                className="p-4 flex flex-col justify-between gap-3 cursor-pointer hover:border-[var(--accent-primary)] hover:shadow-md transition-all"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <span className="text-[11px] font-semibold text-[var(--accent-primary)]">
                        {a.assetCode} · {branchName(a.branchId)}
                      </span>
                      <h3 className="text-sm font-bold text-[var(--text-primary)] mt-0.5">{a.name}</h3>
                      <p className="text-[11px] text-[var(--text-secondary)]">
                        {a.type} · {a.model}
                      </p>
                    </div>
                    <StatusChip label={a.status} />
                  </div>

                  <div className="grid grid-cols-3 gap-2 mt-3 p-2.5 rounded-lg bg-[var(--bg-surface-muted)] text-center">
                    <div>
                      <div className="text-[10px] text-[var(--text-muted)]">Daily</div>
                      <div className="text-xs font-bold text-[var(--text-primary)]">
                        {formatINR(a.dailyRate, settings.currencySymbol)}
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] text-[var(--text-muted)]">Deposit</div>
                      <div className="text-xs font-bold text-[var(--text-primary)]">
                        {formatINR(a.depositAmount, settings.currencySymbol)}
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] text-[var(--text-muted)]">Units</div>
                      <div className="text-xs font-bold text-[var(--text-primary)]">
                        {a.totalQuantity}
                      </div>
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-between pt-2 border-t border-[var(--border-subtle)] text-[11px]">
                  <div className="flex items-center gap-1.5">
                    <StatusChip label={a.condition} />
                    <span className="text-[var(--text-muted)]">
                      {a.trackingMode === 'Quantity Pool' ? 'Quantity Pool' : a.serial}
                    </span>
                  </div>
                  <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
                    {canEdit && (
                      <Button variant="ghost" size="xs" onClick={() => openEdit(a)} title="Edit">
                        <Edit3 className="w-3.5 h-3.5" />
                      </Button>
                    )}
                    {canCreate && (
                      <Button variant="ghost" size="xs" onClick={() => duplicateAsset(a.id)} title="Duplicate">
                        <Copy className="w-3.5 h-3.5" />
                      </Button>
                    )}
                  </div>
                </div>
              </Card>
            ))}
          </div>
        )
      ) : (
        <DataTable
          rows={filteredAssets}
          columns={columns}
          searchPlaceholder="Search ref ID, asset ID, model, serial..."
          searchFilter={(a, q) =>
            a.name.toLowerCase().includes(q) ||
            a.referenceId.toLowerCase().includes(q) ||
            a.assetCode.toLowerCase().includes(q) ||
            a.serial.toLowerCase().includes(q) ||
            a.model.toLowerCase().includes(q)
          }
          filterBar={
            <>
              <Select value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)} className="w-auto text-xs py-1.5">
                <option value="ALL">All Types</option>
                {ASSET_TYPES.map((t) => (
                  <option key={t} value={t}>{t}</option>
                ))}
              </Select>
              <Select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="w-auto text-xs py-1.5">
                <option value="ALL">All Statuses</option>
                {STATUSES.map((s) => (
                  <option key={s} value={s}>{s}</option>
                ))}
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
          bulkActions={
            canArchive
              ? (ids, clear) => (
                  <Button
                    variant="secondary"
                    size="xs"
                    onClick={() => {
                      ids.forEach((id) => toggleArchiveAsset(id));
                      clear();
                    }}
                  >
                    Toggle Archive ({ids.length})
                  </Button>
                )
              : undefined
          }
          onRowClick={(row) => setDetailAsset(row)}
        />
      )}

      {/* Create / Edit Asset Modal */}
      <Modal
        open={modalOpen}
        onClose={() => {
          setModalOpen(false);
          setSearchParams({});
        }}
        title={editingId ? 'Edit Equipment Asset' : 'Add Equipment Asset'}
        subtitle="Configure serialized equipment or a quantity pool for rental availability checks."
        footer={
          <>
            <Button variant="secondary" onClick={() => setModalOpen(false)}>Cancel</Button>
            <Button variant="primary" onClick={handleSave}>
              {editingId ? 'Save Changes' : 'Create Asset'}
            </Button>
          </>
        }
      >
        <form onSubmit={handleSave} className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <FormField label="Asset ID" required error={errors.assetCode}>
            <Input
              value={form.assetCode}
              onChange={(e) => setForm({ ...form, assetCode: e.target.value })}
              placeholder="e.g. GEN-KIR-85"
            />
          </FormField>
          <FormField label="Equipment Name" required error={errors.name}>
            <Input
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              placeholder="e.g. Kirloskar 85 kVA Silent DG"
            />
          </FormField>
          <FormField label="Type" required>
            <Select value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value as AssetType })}>
              {ASSET_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
            </Select>
          </FormField>
          <FormField label="Model" required error={errors.model}>
            <Input value={form.model} onChange={(e) => setForm({ ...form, model: e.target.value })} placeholder="Model number" />
          </FormField>
          <FormField label="Serial / Pool Code" required error={errors.serial}>
            <Input value={form.serial} onChange={(e) => setForm({ ...form, serial: e.target.value })} placeholder="Unique serial or pool ID" />
          </FormField>
          <FormField label="Branch" required>
            <Select value={form.branchId} onChange={(e) => setForm({ ...form, branchId: e.target.value })}>
              {branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
            </Select>
          </FormField>
          <FormField label="Tracking Mode">
            <Select
              value={form.trackingMode}
              onChange={(e) =>
                setForm({
                  ...form,
                  trackingMode: e.target.value as TrackingMode,
                  totalQuantity: e.target.value === 'Unique' ? 1 : Math.max(2, form.totalQuantity),
                })
              }
            >
              <option value="Unique">Unique Serialized Asset</option>
              <option value="Quantity Pool">Quantity Pool</option>
            </Select>
          </FormField>
          <FormField label="Total Quantity" required error={errors.totalQuantity}>
            <Input
              type="number"
              min={1}
              disabled={form.trackingMode === 'Unique'}
              value={form.totalQuantity}
              onChange={(e) => setForm({ ...form, totalQuantity: Number(e.target.value) })}
            />
          </FormField>
          <FormField label="Replacement Value (₹)" required error={errors.replacementValue}>
            <Input
              type="number"
              min={0}
              value={form.replacementValue}
              onChange={(e) => setForm({ ...form, replacementValue: Number(e.target.value) })}
            />
          </FormField>
          <FormField label="Security Deposit (₹)" required error={errors.depositAmount}>
            <Input
              type="number"
              min={0}
              value={form.depositAmount}
              onChange={(e) => setForm({ ...form, depositAmount: Number(e.target.value) })}
            />
          </FormField>
          <FormField label="Daily Rate (₹)" required error={errors.dailyRate}>
            <Input
              type="number"
              min={0}
              value={form.dailyRate}
              onChange={(e) => setForm({ ...form, dailyRate: Number(e.target.value) })}
            />
          </FormField>
          <FormField label="Hourly Rate (₹)" required error={errors.hourlyRate}>
            <Input
              type="number"
              min={0}
              value={form.hourlyRate}
              onChange={(e) => setForm({ ...form, hourlyRate: Number(e.target.value) })}
            />
          </FormField>
          <FormField label="Condition">
            <Select value={form.condition} onChange={(e) => setForm({ ...form, condition: e.target.value as AssetCondition })}>
              {CONDITIONS.map((c) => <option key={c} value={c}>{c}</option>)}
            </Select>
          </FormField>
          <FormField label="Operational Status">
            <Select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value as AssetStatus })}>
              {STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
            </Select>
          </FormField>
          <FormField label="Next Service Due">
            <Input
              type="date"
              value={form.nextServiceDue}
              onChange={(e) => setForm({ ...form, nextServiceDue: e.target.value })}
            />
          </FormField>
          <FormField label="Meter Reading">
            <div className="flex gap-2">
              <Input
                type="number"
                min={0}
                value={form.meterReading}
                onChange={(e) => setForm({ ...form, meterReading: Number(e.target.value) })}
              />
              <Select
                className="w-24"
                value={form.meterUnit}
                onChange={(e) => setForm({ ...form, meterUnit: e.target.value as Asset['meterUnit'] })}
              >
                <option value="hrs">hrs</option>
                <option value="km">km</option>
                <option value="cycles">cycles</option>
                <option value="none">none</option>
              </Select>
            </div>
          </FormField>
          <div className="sm:col-span-2">
            <FormField label="Standard Accessories (comma-separated)">
              <Input
                value={form.accessoriesText}
                onChange={(e) => setForm({ ...form, accessoriesText: e.target.value })}
                placeholder="e.g. Armored Cable, Earthing Rod, Fuel Funnel"
              />
            </FormField>
          </div>
          <div className="sm:col-span-2">
            <FormField label="Notes">
              <Textarea
                rows={2}
                value={form.notes}
                onChange={(e) => setForm({ ...form, notes: e.target.value })}
              />
            </FormField>
          </div>
        </form>
      </Modal>

      {/* Asset Detail Drawer */}
      <Drawer
        open={Boolean(detailAsset)}
        onClose={() => setDetailAsset(null)}
        title={detailAsset?.name ?? ''}
        subtitle={detailAsset ? `${detailAsset.referenceId} · ${detailAsset.assetCode}` : ''}
        actions={
          detailAsset && canEdit ? (
            <Button variant="secondary" size="xs" onClick={() => { openEdit(detailAsset); setDetailAsset(null); }}>
              <Edit3 className="w-3.5 h-3.5" />
              Edit
            </Button>
          ) : undefined
        }
      >
        {detailAsset && (
          <div className="space-y-5 text-xs">
            <div className="flex flex-wrap gap-2">
              <StatusChip label={detailAsset.status} />
              <StatusChip label={detailAsset.condition} />
              <StatusChip label={detailAsset.trackingMode} />
            </div>

            <div className="grid grid-cols-2 gap-3 p-3.5 rounded-xl bg-[var(--bg-surface-muted)] border border-[var(--border-subtle)]">
              <div><span className="text-[var(--text-muted)] block">Model</span><strong className="text-[var(--text-primary)]">{detailAsset.model}</strong></div>
              <div><span className="text-[var(--text-muted)] block">Serial / Pool</span><strong className="font-mono text-[var(--text-primary)]">{detailAsset.serial}</strong></div>
              <div><span className="text-[var(--text-muted)] block">Daily / Hourly Rate</span><strong className="text-[var(--text-primary)]">{formatINR(detailAsset.dailyRate)} / {formatINR(detailAsset.hourlyRate)}</strong></div>
              <div><span className="text-[var(--text-muted)] block">Refundable Deposit</span><strong className="text-[var(--text-primary)]">{formatINR(detailAsset.depositAmount)}</strong></div>
              <div><span className="text-[var(--text-muted)] block">Replacement Value</span><strong className="text-[var(--text-primary)]">{formatINR(detailAsset.replacementValue)}</strong></div>
              <div><span className="text-[var(--text-muted)] block">Meter / Next Service</span><strong className="text-[var(--text-primary)]">{detailAsset.meterUnit === 'none' ? 'N/A' : `${detailAsset.meterReading} ${detailAsset.meterUnit}`} · {formatDate(detailAsset.nextServiceDue, settings.dateFormat)}</strong></div>
            </div>

            <div>
              <h3 className="font-bold text-[var(--text-primary)] mb-1.5">Included Accessories</h3>
              <div className="flex flex-wrap gap-1.5">
                {detailAsset.accessories.length ? detailAsset.accessories.map((acc) => (
                  <span key={acc} className="px-2 py-1 rounded-md bg-[var(--accent-soft)] text-[var(--accent-primary)] font-medium">{acc}</span>
                )) : <span className="text-[var(--text-muted)]">None recorded</span>}
              </div>
            </div>

            <div>
              <h3 className="font-bold text-[var(--text-primary)] mb-2">Linked Bookings ({linkedBookings.length})</h3>
              <div className="space-y-2">
                {linkedBookings.length === 0 ? (
                  <p className="text-[var(--text-muted)]">No bookings linked yet.</p>
                ) : (
                  linkedBookings.map((b) => (
                    <div key={b.id} className="p-2.5 rounded-lg border border-[var(--border-subtle)] flex items-center justify-between">
                      <div>
                        <div className="font-semibold">{b.referenceId} · {b.customerNameSnapshot}</div>
                        <div className="text-[11px] text-[var(--text-muted)]">
                          {formatDate(b.pickupDate, settings.dateFormat)} → {formatDate(b.returnDate, settings.dateFormat)}
                        </div>
                      </div>
                      <StatusChip label={b.stage} />
                    </div>
                  ))
                )}
              </div>
            </div>

            <div>
              <h3 className="font-bold text-[var(--text-primary)] mb-2 flex items-center gap-1.5">
                <Wrench className="w-3.5 h-3.5 text-amber-600" />
                Maintenance History ({linkedMaintenance.length})
              </h3>
              <div className="space-y-2">
                {linkedMaintenance.length === 0 ? (
                  <p className="text-[var(--text-muted)]">No service records logged.</p>
                ) : (
                  linkedMaintenance.map((m) => (
                    <div key={m.id} className="p-2.5 rounded-lg border border-[var(--border-subtle)]">
                      <div className="flex items-center justify-between">
                        <span className="font-semibold">{m.referenceId}</span>
                        <StatusChip label={m.status} />
                      </div>
                      <p className="text-[11px] text-[var(--text-secondary)] mt-1">{m.faultDescription}</p>
                      <div className="text-[10px] text-[var(--text-muted)] mt-1">
                        Out of service: {formatDate(m.outOfServiceStart)} → {formatDate(m.outOfServiceEnd)}
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>

            {detailAsset.notes && (
              <div>
                <h3 className="font-bold text-[var(--text-primary)] mb-1">Notes</h3>
                <p className="text-[var(--text-secondary)]">{detailAsset.notes}</p>
              </div>
            )}
          </div>
        )}
      </Drawer>
    </div>
  );
};
