import React, { useMemo, useState } from 'react';
import { ArrowUpDown, ChevronLeft, ChevronRight, Columns3, Search } from 'lucide-react';
import { cn } from '../../lib/format';
import { Button, Card, EmptyState } from './Primitives';

export interface ColumnDef<T> {
  key: string;
  label: string;
  sortable?: boolean;
  defaultHidden?: boolean;
  sortValue?: (row: T) => string | number;
  render: (row: T) => React.ReactNode;
  className?: string;
}

interface DataTableProps<T extends { id: string }> {
  rows: T[];
  columns: ColumnDef<T>[];
  searchPlaceholder?: string;
  searchFilter?: (row: T, query: string) => boolean;
  filterBar?: React.ReactNode;
  bulkActions?: (selectedIds: string[], clear: () => void) => React.ReactNode;
  emptyIcon?: React.ReactNode;
  emptyTitle?: string;
  emptyDescription?: string;
  pageSize?: number;
  onRowClick?: (row: T) => void;
}

export function DataTable<T extends { id: string }>({
  rows,
  columns,
  searchPlaceholder = 'Search records...',
  searchFilter,
  filterBar,
  bulkActions,
  emptyIcon,
  emptyTitle = 'No matching records',
  emptyDescription = 'Try adjusting your search or filter criteria.',
  pageSize = 10,
  onRowClick,
}: DataTableProps<T>) {
  const [query, setQuery] = useState('');
  const [sortKey, setSortKey] = useState<string | null>(null);
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<string[]>([]);
  const [showColMenu, setShowColMenu] = useState(false);
  const [hiddenCols, setHiddenCols] = useState<string[]>(
    columns.filter((c) => c.defaultHidden).map((c) => c.key)
  );

  const visibleColumns = useMemo(
    () => columns.filter((c) => !hiddenCols.includes(c.key)),
    [columns, hiddenCols]
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    let result = q && searchFilter ? rows.filter((r) => searchFilter(r, q)) : rows;
    if (sortKey) {
      const col = columns.find((c) => c.key === sortKey);
      if (col?.sortValue) {
        result = [...result].sort((a, b) => {
          const va = col.sortValue!(a);
          const vb = col.sortValue!(b);
          if (typeof va === 'number' && typeof vb === 'number') {
            return sortDir === 'asc' ? va - vb : vb - va;
          }
          return sortDir === 'asc'
            ? String(va).localeCompare(String(vb))
            : String(vb).localeCompare(String(va));
        });
      }
    }
    return result;
  }, [rows, query, searchFilter, sortKey, sortDir, columns]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const paginated = useMemo(
    () => filtered.slice((safePage - 1) * pageSize, safePage * pageSize),
    [filtered, safePage, pageSize]
  );

  const toggleSort = (key: string) => {
    if (sortKey === key) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortKey(key);
      setSortDir('asc');
    }
  };

  const toggleAll = () => {
    const pageIds = paginated.map((r) => r.id);
    const allSelected = pageIds.every((id) => selected.includes(id));
    if (allSelected) {
      setSelected((s) => s.filter((id) => !pageIds.includes(id)));
    } else {
      setSelected((s) => Array.from(new Set([...s, ...pageIds])));
    }
  };

  const toggleOne = (id: string) => {
    setSelected((s) => (s.includes(id) ? s.filter((i) => i !== id) : [...s, id]));
  };

  return (
    <Card className="overflow-hidden">
      {/* Toolbar */}
      <div className="p-3 border-b border-[var(--border-subtle)] flex flex-col lg:flex-row lg:items-center gap-2.5">
        <div className="relative flex-1 max-w-sm">
          <Search className="w-4 h-4 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setPage(1);
            }}
            placeholder={searchPlaceholder}
            className="w-full pl-9 pr-3 py-1.5 text-sm rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-primary)]/30"
          />
        </div>
        <div className="flex flex-wrap items-center gap-2 flex-1 lg:justify-end">
          {filterBar}
          <div className="relative">
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setShowColMenu((v) => !v)}
              aria-label="Toggle columns"
            >
              <Columns3 className="w-3.5 h-3.5" />
              Columns
            </Button>
            {showColMenu && (
              <div className="absolute right-0 mt-1.5 w-48 bg-[var(--bg-surface)] border border-[var(--border-strong)] rounded-xl shadow-[var(--shadow-overlay)] p-2 z-20">
                <div className="text-[11px] font-semibold text-[var(--text-muted)] px-2 pb-1">
                  Visible Columns
                </div>
                {columns.map((c) => (
                  <label
                    key={c.key}
                    className="flex items-center gap-2 px-2 py-1 text-xs rounded hover:bg-[var(--bg-surface-hover)] cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      checked={!hiddenCols.includes(c.key)}
                      onChange={() =>
                        setHiddenCols((prev) =>
                          prev.includes(c.key)
                            ? prev.filter((k) => k !== c.key)
                            : [...prev, c.key]
                        )
                      }
                    />
                    <span className="truncate">{c.label}</span>
                  </label>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Bulk action bar */}
      {selected.length > 0 && bulkActions && (
        <div className="px-4 py-2 bg-[var(--accent-soft)] border-b border-[var(--border-subtle)] flex items-center justify-between gap-3 text-xs">
          <span className="font-semibold text-[var(--accent-primary)]">
            {selected.length} selected
          </span>
          <div className="flex items-center gap-2">
            {bulkActions(selected, () => setSelected([]))}
            <Button variant="ghost" size="xs" onClick={() => setSelected([])}>
              Clear
            </Button>
          </div>
        </div>
      )}

      {/* Table */}
      <div className="overflow-x-auto">
        {paginated.length === 0 ? (
          <EmptyState
            icon={emptyIcon ?? <Search className="w-5 h-5" />}
            title={emptyTitle}
            description={emptyDescription}
          />
        ) : (
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-[var(--bg-surface-muted)] border-b border-[var(--border-subtle)] text-[var(--text-secondary)]">
                {bulkActions && (
                  <th className="py-2.5 px-3 w-9">
                    <input
                      type="checkbox"
                      aria-label="Select all rows on page"
                      checked={paginated.length > 0 && paginated.every((r) => selected.includes(r.id))}
                      onChange={toggleAll}
                    />
                  </th>
                )}
                {visibleColumns.map((col) => (
                  <th
                    key={col.key}
                    className={cn(
                      'py-2.5 px-3 font-semibold whitespace-nowrap select-none',
                      col.sortable && 'cursor-pointer hover:text-[var(--text-primary)]',
                      col.className
                    )}
                    onClick={() => col.sortable && toggleSort(col.key)}
                  >
                    <span className="inline-flex items-center gap-1">
                      {col.label}
                      {col.sortable && <ArrowUpDown className="w-3 h-3 opacity-55" />}
                    </span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-subtle)]">
              {paginated.map((row) => (
                <tr
                  key={row.id}
                  onClick={() => onRowClick?.(row)}
                  className={cn(
                    'transition-colors hover:bg-[var(--bg-surface-hover)]/70',
                    onRowClick && 'cursor-pointer'
                  )}
                >
                  {bulkActions && (
                    <td className="py-2.5 px-3" onClick={(e) => e.stopPropagation()}>
                      <input
                        type="checkbox"
                        aria-label={`Select row ${row.id}`}
                        checked={selected.includes(row.id)}
                        onChange={() => toggleOne(row.id)}
                      />
                    </td>
                  )}
                  {visibleColumns.map((col) => (
                    <td key={col.key} className={cn('py-2.5 px-3 align-middle', col.className)}>
                      {col.render(row)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {/* Pagination */}
      {filtered.length > 0 && (
        <div className="px-4 py-2.5 border-t border-[var(--border-subtle)] flex items-center justify-between text-xs text-[var(--text-secondary)]">
          <span>
            Showing {(safePage - 1) * pageSize + 1}–{Math.min(safePage * pageSize, filtered.length)} of{' '}
            {filtered.length}
          </span>
          <div className="flex items-center gap-1.5">
            <Button
              variant="secondary"
              size="xs"
              disabled={safePage <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
            >
              <ChevronLeft className="w-3.5 h-3.5" />
              Prev
            </Button>
            <span className="px-2 font-medium">
              {safePage} / {totalPages}
            </span>
            <Button
              variant="secondary"
              size="xs"
              disabled={safePage >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            >
              Next
              <ChevronRight className="w-3.5 h-3.5" />
            </Button>
          </div>
        </div>
      )}
    </Card>
  );
}
