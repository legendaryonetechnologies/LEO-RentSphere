import React, { useRef, useState } from 'react';
import {
  Download,
  History,
  RotateCcw,
  Save,
  Shield,
  Upload,
} from 'lucide-react';
import { useRentSphereStore } from '../store/useRentSphereStore';
import { ROLE_LIST } from '../lib/permissions';
import { exportToJSON, formatDateTime } from '../lib/format';
import {
  Button,
  Card,
  ConfirmDialog,
  FormField,
  Input,
  PageHeader,
  Select,
  Textarea,
} from '../components/ui/Primitives';

type SettingsTab = 'profile' | 'branches' | 'policies' | 'roles' | 'data' | 'activity';

export const SettingsPage: React.FC = () => {
  const {
    settings,
    branches,
    staff,
    activityLog,
    updateSettings,
    addBranch,
    exportDatabaseSnapshot,
    importDatabaseSnapshot,
    resetDemoData,
    pushToast,
  } = useRentSphereStore();

  const [tab, setTab] = useState<SettingsTab>('profile');
  const [profile, setProfile] = useState({
    businessName: settings.businessName,
    tagline: settings.tagline,
    gstNumber: settings.gstNumber,
    phone: settings.phone,
    email: settings.email,
    address: settings.address,
    dateFormat: settings.dateFormat,
    theme: settings.theme,
  });

  const [policies, setPolicies] = useState({
    defaultTaxPercent: settings.defaultTaxPercent,
    defaultLateFeeMultiplier: settings.defaultLateFeeMultiplier,
    defaultDepositPercent: settings.defaultDepositPercent,
    defaultTerms: settings.defaultTerms,
    opStart: settings.operatingHours.start,
    opEnd: settings.operatingHours.end,
  });

  const [newBranch, setNewBranch] = useState({ code: '', name: '', city: '', address: '', phone: '', managerName: '' });
  const [confirmReset, setConfirmReset] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const handleSaveProfile = () => {
    updateSettings(profile);
  };

  const handleSavePolicies = () => {
    updateSettings({
      defaultTaxPercent: policies.defaultTaxPercent,
      defaultLateFeeMultiplier: policies.defaultLateFeeMultiplier,
      defaultDepositPercent: policies.defaultDepositPercent,
      defaultTerms: policies.defaultTerms,
      operatingHours: { ...settings.operatingHours, start: policies.opStart, end: policies.opEnd },
    });
  };

  const handleImportFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const res = importDatabaseSnapshot(String(reader.result ?? ''));
      if (!res.ok) pushToast('Backup restore failed', 'error', res.error);
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const tabs: Array<{ id: SettingsTab; label: string }> = [
    { id: 'profile', label: 'Business Profile' },
    { id: 'branches', label: 'Branches & Staff' },
    { id: 'policies', label: 'Policies & Hours' },
    { id: 'roles', label: 'Roles & Permissions' },
    { id: 'data', label: 'Backup & Reset' },
    { id: 'activity', label: 'Activity Log' },
  ];

  return (
    <div className="space-y-4">
      <PageHeader
        title="Settings & Administration"
        subtitle="Changes to business profile, GST/tax, late fee rules and format apply immediately across LEO RentSphere"
      />

      <div className="flex flex-wrap gap-2">
        {tabs.map((t) => (
          <button
            key={t.id}
            onClick={() => setTab(t.id)}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium border cursor-pointer ${
              tab === t.id
                ? 'bg-[var(--accent-primary)] text-white border-[var(--accent-primary)]'
                : 'bg-[var(--bg-surface)] text-[var(--text-secondary)] border-[var(--border-subtle)] hover:bg-[var(--bg-surface-hover)]'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === 'profile' && (
        <Card className="p-5 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <FormField label="Business Name">
              <Input value={profile.businessName} onChange={(e) => setProfile({ ...profile, businessName: e.target.value })} />
            </FormField>
            <FormField label="Tagline">
              <Input value={profile.tagline} onChange={(e) => setProfile({ ...profile, tagline: e.target.value })} />
            </FormField>
            <FormField label="GST Number (Demo)">
              <Input value={profile.gstNumber} onChange={(e) => setProfile({ ...profile, gstNumber: e.target.value })} />
            </FormField>
            <FormField label="Phone">
              <Input value={profile.phone} onChange={(e) => setProfile({ ...profile, phone: e.target.value })} />
            </FormField>
            <FormField label="Email">
              <Input value={profile.email} onChange={(e) => setProfile({ ...profile, email: e.target.value })} />
            </FormField>
            <FormField label="Date Display Format">
              <Select
                value={profile.dateFormat}
                onChange={(e) => setProfile({ ...profile, dateFormat: e.target.value as typeof profile.dateFormat })}
              >
                <option value="dd MMM yyyy">25 Dec 2026 (Indian Default)</option>
                <option value="dd/MM/yyyy">25/12/2026</option>
                <option value="yyyy-MM-dd">2026-12-25</option>
              </Select>
            </FormField>
            <div className="sm:col-span-2">
              <FormField label="Head Office Address (shown on printouts)">
                <Textarea rows={2} value={profile.address} onChange={(e) => setProfile({ ...profile, address: e.target.value })} />
              </FormField>
            </div>
          </div>
          <Button variant="primary" size="sm" onClick={handleSaveProfile}>
            <Save className="w-3.5 h-3.5" /> Save Profile
          </Button>
        </Card>
      )}

      {tab === 'branches' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <Card className="p-4 space-y-3">
            <h2 className="text-sm font-bold">Branches ({branches.length})</h2>
            <div className="space-y-2">
              {branches.map((b) => (
                <div key={b.id} className="p-3 rounded-lg bg-[var(--bg-surface-muted)] border border-[var(--border-subtle)] text-xs">
                  <div className="font-bold">{b.code} — {b.name}</div>
                  <div className="text-[var(--text-secondary)]">{b.address}</div>
                  <div className="text-[11px] text-[var(--text-muted)] mt-0.5">Mgr: {b.managerName} · {b.phone}</div>
                </div>
              ))}
            </div>
            <div className="pt-3 border-t border-[var(--border-subtle)] grid grid-cols-2 gap-2">
              <Input placeholder="Code (e.g. TRZ)" value={newBranch.code} onChange={(e) => setNewBranch({ ...newBranch, code: e.target.value.toUpperCase() })} />
              <Input placeholder="City" value={newBranch.city} onChange={(e) => setNewBranch({ ...newBranch, city: e.target.value })} />
              <Input placeholder="Branch name" className="col-span-2" value={newBranch.name} onChange={(e) => setNewBranch({ ...newBranch, name: e.target.value })} />
              <Button
                variant="amber"
                size="sm"
                className="col-span-2"
                onClick={() => {
                  const res = addBranch({
                    ...newBranch,
                    address: newBranch.address || `${newBranch.city}, Tamil Nadu`,
                    phone: newBranch.phone || '+91 44 0000 0000',
                    managerName: newBranch.managerName || 'Branch Supervisor',
                  });
                  if (res.ok) setNewBranch({ code: '', name: '', city: '', address: '', phone: '', managerName: '' });
                }}
              >
                Add Branch
              </Button>
            </div>
          </Card>

          <Card className="p-4 space-y-3">
            <h2 className="text-sm font-bold">Staff Directory ({staff.length})</h2>
            <div className="space-y-2">
              {staff.map((s) => (
                <div key={s.id} className="p-2.5 rounded-lg border border-[var(--border-subtle)] flex items-center justify-between text-xs">
                  <div>
                    <div className="font-semibold">{s.name}</div>
                    <div className="text-[11px] text-[var(--text-muted)]">{s.email} · {s.phone}</div>
                  </div>
                  <span className="px-2 py-0.5 rounded bg-[var(--accent-soft)] text-[var(--accent-primary)] font-medium text-[10px]">
                    {s.roleId.replace('_', ' ')}
                  </span>
                </div>
              ))}
            </div>
          </Card>
        </div>
      )}

      {tab === 'policies' && (
        <Card className="p-5 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <FormField label="Default Demo Tax / GST (%)" hint="Demo config only, not tax advice">
              <Input type="number" min={0} max={50} value={policies.defaultTaxPercent} onChange={(e) => setPolicies({ ...policies, defaultTaxPercent: Number(e.target.value) })} />
            </FormField>
            <FormField label="Late Fee Multiplier (× daily rate)">
              <Input type="number" step="0.05" min={1} max={5} value={policies.defaultLateFeeMultiplier} onChange={(e) => setPolicies({ ...policies, defaultLateFeeMultiplier: Number(e.target.value) })} />
            </FormField>
            <FormField label="Suggested Deposit (%)">
              <Input type="number" min={0} max={200} value={policies.defaultDepositPercent} onChange={(e) => setPolicies({ ...policies, defaultDepositPercent: Number(e.target.value) })} />
            </FormField>
            <FormField label="Operating Start">
              <Input type="time" value={policies.opStart} onChange={(e) => setPolicies({ ...policies, opStart: e.target.value })} />
            </FormField>
            <FormField label="Operating End">
              <Input type="time" value={policies.opEnd} onChange={(e) => setPolicies({ ...policies, opEnd: e.target.value })} />
            </FormField>
          </div>
          <FormField label="Default Agreement Terms (Demo)">
            <Textarea rows={5} value={policies.defaultTerms} onChange={(e) => setPolicies({ ...policies, defaultTerms: e.target.value })} />
          </FormField>
          <div>
            <h3 className="text-xs font-bold mb-1.5">Configured Holidays</h3>
            <div className="flex flex-wrap gap-2">
              {settings.holidays.map((h) => (
                <span key={h.date} className="text-xs px-2.5 py-1 rounded-lg bg-[var(--bg-surface-muted)] border border-[var(--border-subtle)]">
                  <strong>{h.date}</strong> · {h.name}
                </span>
              ))}
            </div>
          </div>
          <Button variant="primary" size="sm" onClick={handleSavePolicies}>
            <Save className="w-3.5 h-3.5" /> Save Policies
          </Button>
        </Card>
      )}

      {tab === 'roles' && (
        <Card className="p-4 space-y-3 overflow-x-auto">
          <div className="flex items-start gap-2.5 p-3 rounded-lg bg-[var(--amber-soft)] text-[var(--amber-text)] text-xs">
            <Shield className="w-4 h-4 shrink-0 mt-0.5" />
            <span>
              <strong>Frontend Demo Controls Only:</strong> Role switching adjusts UI visibility and button states locally in the browser. It is not production-grade authentication or security.
            </span>
          </div>
          <table className="w-full text-xs text-left min-w-[680px]">
            <thead className="bg-[var(--bg-surface-muted)] border-b border-[var(--border-subtle)]">
              <tr>
                <th className="py-2 px-3">Role</th>
                <th className="py-2 px-3">Assets</th>
                <th className="py-2 px-3">Bookings</th>
                <th className="py-2 px-3">Checkout</th>
                <th className="py-2 px-3">Returns</th>
                <th className="py-2 px-3">Maintenance</th>
                <th className="py-2 px-3">Invoices</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-subtle)]">
              {ROLE_LIST.map((r) => (
                <tr key={r.id}>
                  <td className="py-2.5 px-3 font-semibold">{r.label}</td>
                  {(['assets', 'bookings', 'agreements', 'returns', 'maintenance', 'invoices'] as const).map((mod) => {
                    const p = r.permissions[mod];
                    const tags = [
                      p.view ? 'V' : '',
                      p.create ? 'C' : '',
                      p.edit ? 'E' : '',
                      p.approve ? 'A' : '',
                    ].filter(Boolean);
                    return (
                      <td key={mod} className="py-2.5 px-3 font-mono text-[11px]">
                        {tags.length ? tags.join(' / ') : '—'}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
          <p className="text-[11px] text-[var(--text-muted)]">Legend: V = View, C = Create, E = Edit, A = Approve</p>
        </Card>
      )}

      {tab === 'data' && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <Card className="p-4 space-y-3">
            <h3 className="text-sm font-bold">JSON Backup Export</h3>
            <p className="text-xs text-[var(--text-secondary)]">
              Download the complete local LEO RentSphere database snapshot for safekeeping or transfer.
            </p>
            <Button
              variant="primary"
              size="sm"
              onClick={() => exportToJSON('leo-rentsphere-backup.json', exportDatabaseSnapshot())}
            >
              <Download className="w-3.5 h-3.5" /> Export JSON Backup
            </Button>
          </Card>

          <Card className="p-4 space-y-3">
            <h3 className="text-sm font-bold">Restore from Backup</h3>
            <p className="text-xs text-[var(--text-secondary)]">
              Import a validated JSON snapshot. Schema checks protect against malformed files.
            </p>
            <input ref={fileInputRef} type="file" accept=".json" className="hidden" onChange={handleImportFile} />
            <Button variant="secondary" size="sm" onClick={() => fileInputRef.current?.click()}>
              <Upload className="w-3.5 h-3.5" /> Upload Backup JSON
            </Button>
          </Card>

          <Card className="p-4 space-y-3 border-rose-200 dark:border-rose-900/60">
            <h3 className="text-sm font-bold text-rose-700 dark:text-rose-400">Reset Demo Data</h3>
            <p className="text-xs text-[var(--text-secondary)]">
              Wipes local edits and restores the initial interconnected Tamil Nadu rental seed dataset.
            </p>
            <Button variant="danger" size="sm" onClick={() => setConfirmReset(true)}>
              <RotateCcw className="w-3.5 h-3.5" /> Reset to Initial Seed
            </Button>
          </Card>
        </div>
      )}

      {tab === 'activity' && (
        <Card className="p-4 space-y-2.5">
          <h2 className="text-sm font-bold flex items-center gap-1.5">
            <History className="w-4 h-4 text-[var(--accent-primary)]" />
            Append-Only Activity Ledger ({activityLog.length})
          </h2>
          <div className="divide-y divide-[var(--border-subtle)] max-h-[520px] overflow-y-auto">
            {activityLog.map((act) => (
              <div key={act.id} className="py-2.5 text-xs flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1">
                <div>
                  <span className="font-semibold text-[var(--text-primary)]">{act.action}</span>
                  <span className="mx-1.5 text-[var(--text-muted)]">·</span>
                  <span className="font-mono text-[11px] text-[var(--accent-primary)]">{act.entityRef}</span>
                  <div className="text-[11px] text-[var(--text-secondary)] mt-0.5">{act.summary}</div>
                </div>
                <div className="text-[10px] text-[var(--text-muted)] whitespace-nowrap">
                  {act.actorName} · {formatDateTime(act.timestamp)}
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}

      <ConfirmDialog
        open={confirmReset}
        title="Reset all demo data?"
        message="This will clear all local changes stored in your browser and restore the initial fictional Tamil Nadu dataset."
        confirmLabel="Yes, Reset Data"
        onConfirm={() => {
          resetDemoData();
          setConfirmReset(false);
        }}
        onCancel={() => setConfirmReset(false)}
      />
    </div>
  );
};
