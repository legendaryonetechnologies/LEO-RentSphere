import React, { useMemo, useState } from 'react';
import { Archive, CheckCircle2, Download, Eye, Plus, RotateCcw, Wrench } from 'lucide-react';
import { useRentSphereStore } from '../store/useRentSphereStore';
import { maintenanceSchema } from '../lib/validation';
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
import type { MaintenancePriority, MaintenanceRecord, MaintenanceStatus } from '../types/domain';

export const MaintenancePage: React.FC = () => {
  const {
    maintenance,
    assets,
    branches,
    settings,
    createMaintenance,
    updateMaintenanceStatus,
    toggleArchiveMaintenance,
  } = useRentSphereStore();

  const canCreate = canPerform(settings.activeRole, 'maintenance', 'create');
  const canEdit = canPerform(settings.activeRole, 'maintenance', 'edit');
  const canExport = canPerform(settings.activeRole, 'maintenance', 'export');

  const [statusFilter, setStatusFilter] = useState('ALL');
  const [showArchived, setShowArchived] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [detailRec, setDetailRec] = useState<MaintenanceRecord | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});

  const todayISO = getTodayISO();
  const [form, setForm] = useState({
    assetId: assets[0]?.id ?? '',
    branchId: branches[0]?.id ?? 'br-chn',
    serviceDueDate: todayISO,
    faultDescription: '',
    outOfServiceStart: todayISO,
    outOfServiceEnd: todayISO,
    technicianName: '',
    estimatedCost: 2500,
    priority: 'Medium' as MaintenancePriority,
    blocksAvailability: true,
    status: 'Scheduled' as MaintenanceStatus,
    completionNote: '',
  });

  const filtered = useMemo(() => {
    return maintenance.filter((m) => {
      if (m.archived !== showArchived) return false;
      if (settings.activeBranchFilter !== 'ALL' && m.branchId !== settings.activeBranchFilter) return false;
      if (statusFilter !== 'ALL' && m.status !== statusFilter) return false;
      return true;
    });
  }, [maintenance, showArchived, settings.activeBranchFilter, statusFilter]);

  const assetLabel = (id: string) => {
    const a = assets.find((x) => x.id === id);
    return a ? `${a.assetCode} — ${a.name}` : id;
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = maintenanceSchema.safeParse(form);
    if (!parsed.success) {
      const nextErr: Record<string, string> = {};
      parsed.error.issues.forEach((i) => {
        nextErr[String(i.path[0])] = i.message;
      });
      setErrors(nextErr);
      return;
    }
    const res = createMaintenance(parsed.data);
    if (res.ok) {
      setModalOpen(false);
      setErrors({});
      setForm((f) => ({ ...f, faultDescription: '', technicianName: '' }));
    }
  };

  const columns: ColumnDef<MaintenanceRecord>[] = [
    {
      key: 'referenceId',
      label: 'Ref ID',
      sortable: true,
      sortValue: (m) => m.referenceId,
      render: (m) => <span className="font-semibold text-[var(--accent-primary)]">{m.referenceId}</span>,
    },
    {
      key: 'asset',
      label: 'Equipment',
      render: (m) => <span className="font-medium">{assetLabel(m.assetId)}</span>,
    },
    {
      key: 'serviceDueDate',
      label: 'Service Due',
      sortable: true,
      sortValue: (m) => m.serviceDueDate,
      render: (m) => formatDate(m.serviceDueDate, settings.dateFormat),
    },
    {
      key: 'fault',
      label: 'Fault / Scope',
      render: (m) => <span className="text-[var(--text-secondary)] truncate max-w-[210px] block">{m.faultDescription}</span>,
    },
    {
      key: 'period',
      label: 'Out-of-Service',
      render: (m) => (
        <div className="whitespace-nowrap">
          <div>{formatDate(m.outOfServiceStart, 'dd MMM')} → {formatDate(m.outOfServiceEnd, 'dd MMM')}</div>
          {m.blocksAvailability && m.status !== 'Completed' && m.status !== 'Cancelled' && (
            <span className="text-[10px] text-amber-700 dark:text-amber-400 font-semibold">Blocks booking</span>
          )}
        </div>
      ),
    },
    {
      key: 'technicianName',
      label: 'Technician',
      render: (m) => m.technicianName,
    },
    {
      key: 'priority',
      label: 'Priority',
      render: (m) => <StatusChip label={m.priority} />,
    },
    {
      key: 'status',
      label: 'Status',
      sortable: true,
      sortValue: (m) => m.status,
      render: (m) => <StatusChip label={m.status} />,
    },
    {
      key: 'actions',
      label: 'Actions',
      render: (m) => (
        <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
          <Button variant="ghost" size="xs" onClick={() => setDetailRec(m)} title="Details">
            <Eye className="w-3.5 h-3.5" />
          </Button>
          {canEdit && m.status !== 'Completed' && m.status !== 'Cancelled' && (
            <Button
              variant="secondary"
              size="xs"
              onClick={() => updateMaintenanceStatus(m.id, 'Completed', 'Serviced and released back to fleet.', m.estimatedCost)}
              title="Complete & Release"
            >
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
            </Button>
          )}
          <Button variant="ghost" size="xs" onClick={() => toggleArchiveMaintenance(m.id)} title="Archive/Restore">
            {m.archived ? <RotateCcw className="w-3.5 h-3.5" /> : <Archive className="w-3.5 h-3.5" />}
          </Button>
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-4">
      <PageHeader
        title="Maintenance & Stock"
        subtitle="Block unavailable assets from new bookings and record service & repair history"
        actions={
          <>
            {canExport && (
              <Button
                variant="secondary"
                size="sm"
                onClick={() =>
                  exportToCSV(
                    'leo-rentsphere-maintenance.csv',
                    filtered.map((m) => ({
                      RefID: m.referenceId,
                      Asset: assetLabel(m.assetId),
                      ServiceDue: m.serviceDueDate,
                      Fault: m.faultDescription,
                      OutStart: m.outOfServiceStart,
                      OutEnd: m.outOfServiceEnd,
                      Technician: m.technicianName,
                      BlocksBooking: m.blocksAvailability ? 'Yes' : 'No',
                      EstCost: m.estimatedCost,
                      Status: m.status,
                    }))
                  )
                }
              >
                <Download className="w-3.5 h-3.5" />
                Export CSV
              </Button>
            )}
            {canCreate && (
              <Button variant="primary" size="sm" onClick={() => setModalOpen(true)}>
                <Plus className="w-3.5 h-3.5" />
                Log Maintenance Hold
              </Button>
            )}
          </>
        }
      />

      <DataTable
        rows={filtered}
        columns={columns}
        searchPlaceholder="Search ref ID, asset, fault, technician..."
        searchFilter={(m, q) =>
          m.referenceId.toLowerCase().includes(q) ||
          assetLabel(m.assetId).toLowerCase().includes(q) ||
          m.faultDescription.toLowerCase().includes(q) ||
          m.technicianName.toLowerCase().includes(q)
        }
        filterBar={
          <>
            <Select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="w-auto text-xs py-1.5">
              <option value="ALL">All Statuses</option>
              <option value="Scheduled">Scheduled</option>
              <option value="In Service">In Service</option>
              <option value="Parts Pending">Parts Pending</option>
              <option value="Completed">Completed</option>
              <option value="Cancelled">Cancelled</option>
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
        onRowClick={(row) => setDetailRec(row)}
      />

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Schedule Maintenance / Service Hold"
        subtitle="When availability blocking is enabled, overlapping rental bookings are automatically rejected."
        footer={
          <>
            <Button variant="secondary" onClick={() => setModalOpen(false)}>Cancel</Button>
            <Button variant="primary" onClick={handleSave}>
              <Wrench className="w-4 h-4" />
              Save Service Order
            </Button>
          </>
        }
      >
        <form onSubmit={handleSave} className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <div className="sm:col-span-2">
            <FormField label="Asset" required error={errors.assetId}>
              <Select
                value={form.assetId}
                onChange={(e) => {
                  const ast = assets.find((a) => a.id === e.target.value);
                  setForm({ ...form, assetId: e.target.value, branchId: ast?.branchId ?? form.branchId });
                }}
              >
                {assets.filter((a) => !a.archived).map((a) => (
                  <option key={a.id} value={a.id}>{a.assetCode} — {a.name}</option>
                ))}
              </Select>
            </FormField>
          </div>
          <FormField label="Service Due Date" required error={errors.serviceDueDate}>
            <Input type="date" value={form.serviceDueDate} onChange={(e) => setForm({ ...form, serviceDueDate: e.target.value })} />
          </FormField>
          <FormField label="Priority">
            <Select value={form.priority} onChange={(e) => setForm({ ...form, priority: e.target.value as MaintenancePriority })}>
              <option value="Low">Low</option>
              <option value="Medium">Medium</option>
              <option value="High">High</option>
              <option value="Critical">Critical</option>
            </Select>
          </FormField>
          <FormField label="Out-of-Service Start" required error={errors.outOfServiceStart}>
            <Input type="date" value={form.outOfServiceStart} onChange={(e) => setForm({ ...form, outOfServiceStart: e.target.value })} />
          </FormField>
          <FormField label="Out-of-Service End" required error={errors.outOfServiceEnd}>
            <Input type="date" value={form.outOfServiceEnd} onChange={(e) => setForm({ ...form, outOfServiceEnd: e.target.value })} />
          </FormField>
          <FormField label="Technician / Vendor" required error={errors.technicianName}>
            <Input value={form.technicianName} onChange={(e) => setForm({ ...form, technicianName: e.target.value })} placeholder="e.g. Suresh Mechanical Team" />
          </FormField>
          <FormField label="Estimated Cost (₹)">
            <Input type="number" min={0} value={form.estimatedCost} onChange={(e) => setForm({ ...form, estimatedCost: Number(e.target.value) })} />
          </FormField>
          <FormField label="Status">
            <Select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value as MaintenanceStatus })}>
              <option value="Scheduled">Scheduled</option>
              <option value="In Service">In Service</option>
              <option value="Parts Pending">Parts Pending</option>
            </Select>
          </FormField>
          <label className="flex items-center gap-2 text-xs font-medium self-end pb-2 cursor-pointer">
            <input
              type="checkbox"
              checked={form.blocksAvailability}
              onChange={(e) => setForm({ ...form, blocksAvailability: e.target.checked })}
            />
            Block asset availability in calendar
          </label>
          <div className="sm:col-span-2">
            <FormField label="Fault / Service Scope" required error={errors.faultDescription}>
              <Textarea rows={3} value={form.faultDescription} onChange={(e) => setForm({ ...form, faultDescription: e.target.value })} />
            </FormField>
          </div>
        </form>
      </Modal>

      <Drawer
        open={Boolean(detailRec)}
        onClose={() => setDetailRec(null)}
        title={detailRec?.referenceId ?? ''}
        subtitle={detailRec ? assetLabel(detailRec.assetId) : ''}
      >
        {detailRec && (
          <div className="space-y-4 text-xs">
            <div className="flex flex-wrap gap-2">
              <StatusChip label={detailRec.status} />
              <StatusChip label={detailRec.priority} />
            </div>
            <div className="grid grid-cols-2 gap-3 p-3.5 rounded-xl bg-[var(--bg-surface-muted)] border border-[var(--border-subtle)]">
              <div><span className="text-[var(--text-muted)] block">Out of Service</span><strong>{formatDate(detailRec.outOfServiceStart)} → {formatDate(detailRec.outOfServiceEnd)}</strong></div>
              <div><span className="text-[var(--text-muted)] block">Technician</span><strong>{detailRec.technicianName}</strong></div>
              <div><span className="text-[var(--text-muted)] block">Estimated Cost</span><strong>{formatINR(detailRec.estimatedCost)}</strong></div>
              <div><span className="text-[var(--text-muted)] block">Actual Cost</span><strong>{formatINR(detailRec.actualCost)}</strong></div>
            </div>
            <div>
              <h3 className="font-bold mb-1">Fault Description</h3>
              <p className="text-[var(--text-secondary)]">{detailRec.faultDescription}</p>
            </div>
            {detailRec.completionNote && (
              <div>
                <h3 className="font-bold mb-1">Completion Note</h3>
                <p className="text-[var(--text-secondary)]">{detailRec.completionNote}</p>
              </div>
            )}
            {canEdit && detailRec.status !== 'Completed' && detailRec.status !== 'Cancelled' && (
              <div className="flex flex-wrap gap-2 pt-2">
                <Button size="sm" variant="secondary" onClick={() => { updateMaintenanceStatus(detailRec.id, 'In Service'); setDetailRec(null); }}>
                  Mark In Service
                </Button>
                <Button size="sm" variant="amber" onClick={() => { updateMaintenanceStatus(detailRec.id, 'Parts Pending'); setDetailRec(null); }}>
                  Parts Pending
                </Button>
                <Button size="sm" variant="primary" onClick={() => { updateMaintenanceStatus(detailRec.id, 'Completed', 'Completed and cleared for rental.', detailRec.estimatedCost); setDetailRec(null); }}>
                  Complete & Release Asset
                </Button>
              </div>
            )}
          </div>
        )}
      </Drawer>
    </div>
  );
};
