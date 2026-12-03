import { useMemo, useState } from 'react';
import {
  Search,
  Plus,
  Minus,
  AlertTriangle,
  CheckCircle2,
  RefreshCw,
  Pencil,
  Trash2,
  ShoppingCart,
  Package,
  X,
} from 'lucide-react';
import {
  CycleType,
  GroceryItem,
  InventoryItem,
  STORAGE_LOCATIONS,
  StockStatus,
  StorageLocation,
  getStockStatus,
  normalizeItemKey,
} from '../types/ledger';

interface HomeInventoryViewProps {
  inventoryItems: InventoryItem[];
  groceryItems: GroceryItem[];
  autoSyncLowStock: boolean;
  onToggleAutoSync: (enabled: boolean) => void;
  onStepInventoryQty: (id: string, delta: number) => void;
  onChangeRestockCycle: (id: string, cycle: CycleType) => void;
  onPushToGrocery: (item: InventoryItem) => void;
  onSyncAllLowStock: () => void;
  onOpenAddInventoryModal: () => void;
  onAddUntrackedListItems: () => void;
  onEditInventoryItem: (item: InventoryItem) => void;
  onDeleteInventoryItem: (id: string) => void;
}

export function HomeInventoryView({
  inventoryItems,
  groceryItems,
  autoSyncLowStock,
  onToggleAutoSync,
  onStepInventoryQty,
  onChangeRestockCycle,
  onPushToGrocery,
  onSyncAllLowStock,
  onOpenAddInventoryModal,
  onAddUntrackedListItems,
  onEditInventoryItem,
  onDeleteInventoryItem,
}: HomeInventoryViewProps) {
  const [search, setSearch] = useState('');
  const [locationFilter, setLocationFilter] = useState<StorageLocation | 'All'>('All');
  const [statusFilter, setStatusFilter] = useState<StockStatus | 'all'>('all');

  const counts = useMemo(() => {
    let ok = 0;
    let low = 0;
    let out = 0;
    for (const item of inventoryItems) {
      const s = getStockStatus(item);
      if (s === 'out') out += 1;
      else if (s === 'low') low += 1;
      else ok += 1;
    }
    return { total: inventoryItems.length, ok, low, out };
  }, [inventoryItems]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return inventoryItems
      .filter((item) => {
        if (locationFilter !== 'All' && item.location !== locationFilter) return false;
        const st = getStockStatus(item);
        if (statusFilter !== 'all' && st !== statusFilter) return false;
        if (q) {
          if (
            !item.name.toLowerCase().includes(q) &&
            !item.category.toLowerCase().includes(q) &&
            !item.location.toLowerCase().includes(q)
          ) {
            return false;
          }
        }
        return true;
      })
      .sort((a, b) => {
        const rank = { out: 0, low: 1, ok: 2 };
        const diff = rank[getStockStatus(a)] - rank[getStockStatus(b)];
        if (diff !== 0) return diff;
        return a.name.localeCompare(b.name);
      });
  }, [inventoryItems, locationFilter, statusFilter, search]);

  // Monthly list items that Home Inventory is not tracking yet.
  const untrackedMonthlyCount = useMemo(() => {
    const tracked = new Set(inventoryItems.map((inv) => normalizeItemKey(inv.name)));
    return groceryItems.filter(
      (g) => g.cycle === 'monthly' && !g.deferred && !tracked.has(normalizeItemKey(g.name))
    ).length;
  }, [groceryItems, inventoryItems]);

  const isOnActiveGroceryList = (inv: InventoryItem): boolean => {
    const key = normalizeItemKey(inv.name);
    return groceryItems.some(
      (g) =>
        !g.checked &&
        (g.linkedInventoryId === inv.id || normalizeItemKey(g.name) === key)
    );
  };

  return (
    <div className="space-y-6">
      {/* Flat Summary & Auto-Sync Control Header */}
      <section className="ledger-header-surface rounded-xl border border-[#E5DDD0] p-5 sm:p-6">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <h2 className="text-xl sm:text-2xl font-bold text-[#241F1A]">
              Home Inventory &amp; Par Levels
            </h2>
            <p className="mt-1 text-xs sm:text-sm text-[#6B6054]">
              Adjust current stock as you use items at home. Anything below its minimum par level
              flags for restocking.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <label className="inline-flex items-center gap-2.5 rounded-lg border border-[#D4C8B8] bg-[#FFFDF9] px-3.5 py-2 text-xs font-bold text-[#241F1A] cursor-pointer select-none">
              <input
                type="checkbox"
                checked={autoSyncLowStock}
                onChange={(e) => onToggleAutoSync(e.target.checked)}
                className="h-4 w-4 rounded border-[#D4C8B8] accent-[#3F5B3C]"
              />
              <span>Auto-add low stock to grocery list</span>
            </label>

            <button
              type="button"
              onClick={onSyncAllLowStock}
              className="inline-flex items-center gap-2 rounded-lg bg-[#3F5B3C] px-4 py-2 text-xs font-bold text-[#FFFDF9] hover:bg-[#32492F] transition-colors whitespace-nowrap"
            >
              <RefreshCw className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>Sync All Low Stock ({counts.low + counts.out})</span>
            </button>

            <button
              type="button"
              onClick={onAddUntrackedListItems}
              disabled={untrackedMonthlyCount === 0}
              title="Create a Home Inventory row for every monthly list item you are not tracking yet"
              className="inline-flex items-center gap-2 rounded-lg border border-[#D4C8B8] bg-[#FFFDF9] px-4 py-2 text-xs font-bold text-[#241F1A] hover:bg-[#F3EDE2] transition-colors whitespace-nowrap disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <Package className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>Add Untracked Monthly Items ({untrackedMonthlyCount})</span>
            </button>
          </div>
        </div>

        <div className="mt-5 pt-4 border-t border-[#E5DDD0] grid grid-cols-2 sm:grid-cols-4 gap-4 text-xs">
          <div>
            <p className="text-[#6B6054]">Total Tracked</p>
            <p className="mt-0.5 text-lg font-bold tabular-nums text-[#241F1A]">{counts.total}</p>
          </div>
          <div>
            <p className="text-[#6B6054]">In Stock</p>
            <p className="mt-0.5 text-lg font-bold tabular-nums text-[#3F5B3C]">{counts.ok}</p>
          </div>
          <div>
            <p className="text-[#6B6054]">Low Stock</p>
            <p className="mt-0.5 text-lg font-bold tabular-nums text-[#A96018]">{counts.low}</p>
          </div>
          <div>
            <p className="text-[#6B6054]">Out of Stock</p>
            <p className="mt-0.5 text-lg font-bold tabular-nums text-[#B84A39]">{counts.out}</p>
          </div>
        </div>
      </section>

      {/* Search, Location, and Status Filters */}
      <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
        <div className="flex-1 max-w-md space-y-1">
          <div className="relative">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#6B6054]"
              aria-hidden="true"
            />
            <input
              id="inventory-search-input"
              type="search"
              aria-label="Find inventory item by name"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Find item in pantry, fridge, freezer by name..."
              className="w-full rounded-lg border border-[#D4C8B8] bg-[#FFFDF9] pl-9 pr-10 py-2.5 text-base sm:text-sm text-[#241F1A] placeholder:text-[#6B6054]/70 focus:border-[#3F5B3C]"
            />
            {search.trim().length > 0 && (
              <button
                type="button"
                onClick={() => setSearch('')}
                aria-label="Clear inventory search"
                className="absolute right-2 top-1/2 -translate-y-1/2 flex h-7 w-7 items-center justify-center rounded-md text-[#6B6054] hover:bg-[#F3EDE2] hover:text-[#241F1A]"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
          {(search.trim().length > 0 || locationFilter !== 'All' || statusFilter !== 'all') && (
            <p className="text-xs text-[#6B6054] tabular-nums">
              Showing {filtered.length} of {inventoryItems.length} items
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex flex-wrap items-center gap-1 rounded-lg bg-[#F3EDE2] p-1">
            {(['All', ...STORAGE_LOCATIONS] as const).map((loc) => (
              <button
                key={loc}
                type="button"
                onClick={() => setLocationFilter(loc)}
                className={`rounded-md px-2.5 py-1 text-xs font-semibold transition-colors whitespace-nowrap ${
                  locationFilter === loc
                    ? 'bg-[#FFFDF9] text-[#241F1A] shadow-xs'
                    : 'text-[#6B6054] hover:text-[#241F1A]'
                }`}
              >
                {loc}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-1 rounded-lg bg-[#F3EDE2] p-1">
            {(
              [
                { id: 'all', label: 'All Status' },
                { id: 'out', label: 'Out of Stock' },
                { id: 'low', label: 'Low Stock' },
                { id: 'ok', label: 'In Stock' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setStatusFilter(tab.id)}
                className={`rounded-md px-2.5 py-1 text-xs font-semibold transition-colors whitespace-nowrap ${
                  statusFilter === tab.id
                    ? 'bg-[#FFFDF9] text-[#241F1A] shadow-xs'
                    : 'text-[#6B6054] hover:text-[#241F1A]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Inventory Ledger Table */}
      <section className="rounded-xl border border-[#E5DDD0] bg-[#FFFDF9] overflow-hidden">
        {filtered.length === 0 ? (
          <div className="px-6 py-12 text-center">
            <Package className="mx-auto h-7 w-7 text-[#6B6054]/60" aria-hidden="true" />
            <h3 className="mt-3 text-base font-bold text-[#241F1A]">
              {inventoryItems.length === 0
                ? 'Your home inventory is empty'
                : 'No inventory items match these filters'}
            </h3>
            <p className="mt-1 text-xs text-[#6B6054] max-w-md mx-auto">
              {inventoryItems.length === 0
                ? 'Add pantry, fridge, freezer, and household supplies with minimum par levels to enable low-stock alerts.'
                : 'Reset the location or status filter to see all tracked items.'}
            </p>
            <div className="mt-4">
              {inventoryItems.length === 0 ? (
                <button
                  type="button"
                  onClick={onOpenAddInventoryModal}
                  className="rounded-lg bg-[#3F5B3C] px-4 py-2 text-xs font-bold text-[#FFFDF9] hover:bg-[#32492F]"
                >
                  Add First Inventory Item
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setSearch('');
                    setLocationFilter('All');
                    setStatusFilter('all');
                  }}
                  className="rounded-lg border border-[#D4C8B8] bg-[#FAF7F2] px-4 py-2 text-xs font-bold text-[#241F1A]"
                >
                  Reset Filters
                </button>
              )}
            </div>
          </div>
        ) : (
          <>
            {/* Mobile-Friendly Simple Stock List */}
            <div className="md:hidden divide-y divide-[#E5DDD0]">
              {filtered.map((item) => {
                const status = getStockStatus(item);
                const alreadyQueued = isOnActiveGroceryList(item);
                return (
                  <div key={item.id} className="p-3.5 space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-[#241F1A] leading-snug">{item.name}</p>
                        <p className="mt-0.5 text-xs text-[#6B6054]">
                          {item.location} · {item.category} · Min {item.minQty} {item.unit}
                        </p>
                      </div>
                      <span
                        className={`text-xs font-bold whitespace-nowrap shrink-0 ${
                          status === 'out'
                            ? 'text-[#B84A39]'
                            : status === 'low'
                            ? 'text-[#A96018]'
                            : 'text-[#3F5B3C]'
                        }`}
                      >
                        {status === 'out'
                          ? 'Out of Stock'
                          : status === 'low'
                          ? 'Low Stock'
                          : 'In Stock'}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="inline-flex items-center gap-1 rounded-lg border border-[#E5DDD0] bg-[#FAF7F2] p-0.5">
                        <button
                          type="button"
                          onClick={() => onStepInventoryQty(item.id, -1)}
                          disabled={item.currentQty <= 0}
                          aria-label={`Use 1 ${item.unit} of ${item.name}`}
                          className="flex h-9 w-9 items-center justify-center rounded text-[#241F1A] hover:bg-[#E5DDD0]/60 disabled:opacity-35"
                        >
                          <Minus className="h-4 w-4" />
                        </button>
                        <span className="min-w-[4.5rem] text-center text-xs font-bold tabular-nums text-[#241F1A]">
                          {item.currentQty} {item.unit}
                        </span>
                        <button
                          type="button"
                          onClick={() => onStepInventoryQty(item.id, 1)}
                          aria-label={`Add 1 ${item.unit} of ${item.name}`}
                          className="flex h-9 w-9 items-center justify-center rounded text-[#241F1A] hover:bg-[#E5DDD0]/60"
                        >
                          <Plus className="h-4 w-4" />
                        </button>
                      </div>

                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => onPushToGrocery(item)}
                          className={`inline-flex items-center gap-1.5 rounded-lg border px-3 min-h-[38px] text-xs font-bold whitespace-nowrap ${
                            alreadyQueued
                              ? 'border-[#3F5B3C]/35 bg-[#3F5B3C]/10 text-[#3F5B3C]'
                              : 'border-[#D4C8B8] bg-[#FFFDF9] text-[#241F1A]'
                          }`}
                        >
                          <ShoppingCart className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>{alreadyQueued ? 'On List' : 'Add to List'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onEditInventoryItem(item)}
                          aria-label={`Edit ${item.name}`}
                          className="flex h-10 w-10 items-center justify-center rounded-lg text-[#6B6054] hover:bg-[#F3EDE2]"
                        >
                          <Pencil className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteInventoryItem(item.id)}
                          aria-label={`Delete ${item.name}`}
                          className="flex h-10 w-10 items-center justify-center rounded-lg text-[#6B6054] hover:text-[#B84A39]"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Desktop Inventory Ledger Table */}
            <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#E5DDD0] bg-[#FAF7F2] text-xs font-bold text-[#6B6054]">
                  <th className="py-3 pl-4 pr-3">Item &amp; Storage</th>
                  <th className="py-3 px-3">Stock Status</th>
                  <th className="py-3 px-3 text-right">Current Stock</th>
                  <th className="py-3 px-3 text-right hidden sm:table-cell">Min Par</th>
                  <th className="py-3 px-3 hidden lg:table-cell">Restock Cycle</th>
                  <th className="py-3 pl-2 pr-4 text-right">Grocery Sync</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E5DDD0] text-sm">
                {filtered.map((item) => {
                  const status = getStockStatus(item);
                  const alreadyQueued = isOnActiveGroceryList(item);

                  return (
                    <tr key={item.id} className="hover:bg-[#FAF7F2]/80 transition-colors">
                      {/* Name + unboxed location/category metadata */}
                      <td className="py-3 pl-4 pr-3 align-middle">
                        <p className="font-bold text-[#241F1A] leading-snug">{item.name}</p>
                        <p className="mt-0.5 text-xs text-[#6B6054]">
                          {item.location} · {item.category}
                        </p>
                      </td>

                      {/* Explicit Text + Icon Status (Zero Hue-Only) */}
                      <td className="py-3 px-3 align-middle whitespace-nowrap text-xs">
                        {status === 'out' ? (
                          <span className="inline-flex items-center gap-1.5 font-bold text-[#B84A39]">
                            <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                            <span>Out of Stock</span>
                          </span>
                        ) : status === 'low' ? (
                          <span className="inline-flex items-center gap-1.5 font-bold text-[#A96018]">
                            <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                            <span>Low Stock</span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1.5 font-semibold text-[#3F5B3C]">
                            <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                            <span>In Stock</span>
                          </span>
                        )}
                      </td>

                      {/* Current Stock Stepper */}
                      <td className="py-3 px-3 align-middle text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5 rounded-lg border border-[#E5DDD0] bg-[#FAF7F2] px-1 py-0.5">
                          <button
                            type="button"
                            onClick={() => onStepInventoryQty(item.id, -1)}
                            disabled={item.currentQty <= 0}
                            aria-label={`Use 1 ${item.unit} of ${item.name}`}
                            className="flex h-7 w-7 items-center justify-center rounded text-[#6B6054] hover:bg-[#E5DDD0]/60 hover:text-[#241F1A] disabled:opacity-35"
                          >
                            <Minus className="h-3.5 w-3.5" />
                          </button>
                          <span className="min-w-[4.5rem] text-center text-xs font-bold tabular-nums text-[#241F1A]">
                            {item.currentQty} {item.unit}
                          </span>
                          <button
                            type="button"
                            onClick={() => onStepInventoryQty(item.id, 1)}
                            aria-label={`Add 1 ${item.unit} of ${item.name}`}
                            className="flex h-7 w-7 items-center justify-center rounded text-[#6B6054] hover:bg-[#E5DDD0]/60 hover:text-[#241F1A]"
                          >
                            <Plus className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </td>

                      {/* Target Min Par */}
                      <td className="py-3 px-3 align-middle text-right hidden sm:table-cell text-xs tabular-nums text-[#6B6054] whitespace-nowrap">
                        {item.minQty} {item.unit}
                      </td>

                      {/* Restock Cycle */}
                      <td className="py-3 px-3 align-middle hidden lg:table-cell">
                        <select
                          aria-label={`Restock cycle for ${item.name}`}
                          value={item.restockCycle}
                          onChange={(e) =>
                            onChangeRestockCycle(item.id, e.target.value as CycleType)
                          }
                          className="rounded-md border border-[#E5DDD0] bg-[#FAF7F2] px-2 py-1 text-xs font-semibold text-[#241F1A] focus:border-[#3F5B3C]"
                        >
                          <option value="weekly">Weekly</option>
                          <option value="monthly">Monthly</option>
                        </select>
                      </td>

                      {/* Grocery Sync + Edit/Delete */}
                      <td className="py-3 pl-2 pr-4 align-middle text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => onPushToGrocery(item)}
                            className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-bold transition-colors whitespace-nowrap ${
                              alreadyQueued
                                ? 'border-[#3F5B3C]/35 bg-[#3F5B3C]/10 text-[#3F5B3C] hover:bg-[#3F5B3C]/15'
                                : 'border-[#D4C8B8] bg-[#FFFDF9] text-[#241F1A] hover:border-[#3F5B3C] hover:text-[#3F5B3C]'
                            }`}
                          >
                            <ShoppingCart className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                            <span>{alreadyQueued ? 'On List' : 'Add to List'}</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => onEditInventoryItem(item)}
                            aria-label={`Edit ${item.name}`}
                            className="rounded-md p-2 text-[#6B6054] hover:bg-[#F3EDE2] hover:text-[#241F1A]"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>

                          <button
                            type="button"
                            onClick={() => onDeleteInventoryItem(item.id)}
                            aria-label={`Delete ${item.name}`}
                            className="rounded-md p-2 text-[#6B6054] hover:bg-[#B84A39]/10 hover:text-[#B84A39]"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          </>
        )}
      </section>
    </div>
  );
}
