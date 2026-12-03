import { FormEvent, useMemo, useState } from 'react';
import {
  Check,
  Plus,
  Minus,
  Search,
  RefreshCw,
  CheckCircle2,
  CalendarOff,
  Pencil,
  Trash2,
  FileDown,
  AlertTriangle,
  Sparkles,
  Wand2,
  Loader2,
} from 'lucide-react';
import { aiCategorizeItem } from '../utils/aiClient';
import {
  CachedItemMemory,
  COMMON_UNITS,
  CycleType,
  DeferReason,
  GROCERY_CATEGORIES,
  GroceryCategory,
  MIN_GROCERY_QTY,
  GroceryItem,
  InventoryItem,
  getCurrentPeriodLabel,
  getDeferLabel,
  getStockStatus,
  normalizeItemKey,
} from '../types/ledger';

interface GroceryChecklistViewProps {
  groceryItems: GroceryItem[];
  inventoryItems: InventoryItem[];
  itemMemory: CachedItemMemory[];
  activeCycle: CycleType;
  onChangeCycle: (cycle: CycleType) => void;
  onQuickAdd: (input: {
    name: string;
    category: GroceryCategory;
    cycle: CycleType;
    quantity: number;
    unit: string;
    isStaple: boolean;
  }) => void;
  onToggleChecked: (id: string) => void;
  onStepQuantity: (id: string, delta: number) => void;
  onSetDeferred: (id: string, reason: DeferReason | null) => void;
  onEditItem: (item: GroceryItem) => void;
  onDeleteItem: (id: string) => void;
  onPullLowStock: (cycle: CycleType) => void;
  onOpenCompleteModal: () => void;
  onOpenAddModal: () => void;
  onJumpToExport: () => void;
  onNotify: (
    title: string,
    detail?: string,
    tone?: 'olive' | 'ochre' | 'terracotta' | 'neutral'
  ) => void;
}

export function GroceryChecklistView({
  groceryItems,
  inventoryItems,
  itemMemory,
  activeCycle,
  onChangeCycle,
  onQuickAdd,
  onToggleChecked,
  onStepQuantity,
  onSetDeferred,
  onEditItem,
  onDeleteItem,
  onPullLowStock,
  onOpenCompleteModal,
  onOpenAddModal,
  onJumpToExport,
  onNotify,
}: GroceryChecklistViewProps) {
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<GroceryCategory | 'All'>('All');
  const [showOnlyRemaining, setShowOnlyRemaining] = useState(false);

  // Quick-add form state
  const [quickName, setQuickName] = useState('');
  const [quickQty, setQuickQty] = useState('1');
  const [quickUnit, setQuickUnit] = useState('pcs');
  const [quickCategory, setQuickCategory] = useState<GroceryCategory>('Produce');
  const [quickStaple, setQuickStaple] = useState(true);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [categorizingQuick, setCategorizingQuick] = useState(false);
  const [autoCategorizeOnAdd, setAutoCategorizeOnAdd] = useState(false);

  // Items set aside (seasonal, festival, or simply not needed) stay saved but leave the buy list.
  const activeItems = useMemo(
    () => groceryItems.filter((item) => item.cycle === activeCycle && !item.deferred),
    [groceryItems, activeCycle]
  );
  const deferredItems = useMemo(
    () => groceryItems.filter((item) => item.cycle === activeCycle && item.deferred),
    [groceryItems, activeCycle]
  );

  const stats = useMemo(() => {
    const total = activeItems.length;
    const verified = activeItems.filter((i) => i.checked).length;
    const remaining = total - verified;
    const staples = activeItems.filter((i) => i.isStaple).length;
    const lowStockForCycle = inventoryItems.filter(
      (inv) => inv.restockCycle === activeCycle && getStockStatus(inv) !== 'ok'
    ).length;
    const percent = total > 0 ? Math.round((verified / total) * 100) : 0;
    return { total, verified, remaining, staples, lowStockForCycle, percent };
  }, [activeItems, inventoryItems, activeCycle]);

  const filteredItems = useMemo(() => {
    const query = search.trim().toLowerCase();
    return activeItems
      .filter((item) => {
        if (categoryFilter !== 'All' && item.category !== categoryFilter) return false;
        if (showOnlyRemaining && item.checked) return false;
        if (query) {
          const inName = item.name.toLowerCase().includes(query);
          const inNotes = item.notes?.toLowerCase().includes(query) ?? false;
          const inCat = item.category.toLowerCase().includes(query);
          if (!inName && !inNotes && !inCat) return false;
        }
        return true;
      })
      .sort((a, b) => {
        if (a.checked !== b.checked) return a.checked ? 1 : -1;
        return a.category.localeCompare(b.category) || a.name.localeCompare(b.name);
      });
  }, [activeItems, categoryFilter, showOnlyRemaining, search]);

  const emptyTitle =
    activeItems.length > 0
      ? 'No items match your current filter'
      : deferredItems.length > 0
      ? 'Nothing to buy in this cycle'
      : `No items in your ${activeCycle} grocery list yet`;
  const emptyDetail =
    activeItems.length > 0
      ? 'Try clearing the search query or selecting All categories.'
      : deferredItems.length > 0
      ? 'Everything here is set aside for now. Bring an item back from the list below when you need it.'
      : 'Add items using the quick-add row above, or pull low-stock items directly from your Home Inventory.';
  const showEmptyActions = activeItems.length === 0 && deferredItems.length === 0;

  const memorySuggestions = useMemo(() => {
    const q = quickName.trim().toLowerCase();
    if (!q) return [];
    return itemMemory
      .filter((m) => m.name.toLowerCase().includes(q))
      .sort((a, b) => b.timesUsed - a.timesUsed)
      .slice(0, 5);
  }, [itemMemory, quickName]);

  const findLinkedInventory = (item: GroceryItem): InventoryItem | undefined => {
    if (item.linkedInventoryId) {
      const byId = inventoryItems.find((i) => i.id === item.linkedInventoryId);
      if (byId) return byId;
    }
    const key = normalizeItemKey(item.name);
    return inventoryItems.find((i) => normalizeItemKey(i.name) === key);
  };

  const handleAiCategorizeQuick = async () => {
    const trimmed = quickName.trim();
    if (!trimmed) return;
    setCategorizingQuick(true);
    try {
      const res = await aiCategorizeItem(trimmed);
      setQuickName(res.cleanName || trimmed);
      setQuickCategory(res.category);
      setQuickUnit(res.unit || 'pcs');
      onNotify(
        `Categorized as ${res.category}`,
        `Suggested unit: ${res.unit} · ${res.location} · ${res.cycle}`,
        'olive'
      );
    } catch (err: unknown) {
      onNotify(
        'Auto-categorization failed',
        err instanceof Error ? err.message : 'Please try again.',
        'terracotta'
      );
    } finally {
      setCategorizingQuick(false);
    }
  };

  const handleQuickSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = quickName.trim();
    if (!trimmed) return;
    const parsedQty = Math.max(MIN_GROCERY_QTY, Number(quickQty) || MIN_GROCERY_QTY);

    let finalName = trimmed;
    let finalCategory = quickCategory;
    let finalUnit = quickUnit;

    if (autoCategorizeOnAdd) {
      setCategorizingQuick(true);
      try {
        const res = await aiCategorizeItem(trimmed);
        finalName = res.cleanName || trimmed;
        finalCategory = res.category;
        finalUnit = res.unit || quickUnit;
      } catch (err: unknown) {
        onNotify(
          'AI categorization skipped',
          err instanceof Error ? err.message : 'Added using selected category.',
          'ochre'
        );
      } finally {
        setCategorizingQuick(false);
      }
    }

    onQuickAdd({
      name: finalName,
      category: finalCategory,
      cycle: activeCycle,
      quantity: parsedQty,
      unit: finalUnit,
      isStaple: quickStaple,
    });
    setQuickName('');
    setQuickQty('1');
    setShowSuggestions(false);
  };

  const applyMemorySuggestion = (mem: CachedItemMemory) => {
    setQuickName(mem.name);
    setQuickCategory(mem.category);
    setQuickUnit(mem.unit);
    setQuickQty(String(Math.max(MIN_GROCERY_QTY, mem.defaultMinQty)));
    setShowSuggestions(false);
  };

  return (
    <div className="space-y-6">
      {/* Cycle Header & Primary Progress Surface */}
      <section className="ledger-header-surface rounded-xl border border-[#E5DDD0] p-5 sm:p-6">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-3">
              {/* Segmented Cycle Switcher */}
              <div
                className="inline-flex rounded-lg border border-[#D4C8B8] bg-[#FAF7F2] p-1"
                role="tablist"
                aria-label="Verification cadence"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeCycle === 'weekly'}
                  onClick={() => onChangeCycle('weekly')}
                  className={`rounded-md px-3.5 py-1.5 text-xs font-bold transition-colors whitespace-nowrap ${
                    activeCycle === 'weekly'
                      ? 'bg-[#3F5B3C] text-[#FFFDF9]'
                      : 'text-[#6B6054] hover:text-[#241F1A]'
                  }`}
                >
                  Weekly List
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeCycle === 'monthly'}
                  onClick={() => onChangeCycle('monthly')}
                  className={`rounded-md px-3.5 py-1.5 text-xs font-bold transition-colors whitespace-nowrap ${
                    activeCycle === 'monthly'
                      ? 'bg-[#3F5B3C] text-[#FFFDF9]'
                      : 'text-[#6B6054] hover:text-[#241F1A]'
                  }`}
                >
                  Monthly List
                </button>
              </div>

              <span className="text-xs font-semibold text-[#6B6054]">
                {getCurrentPeriodLabel(activeCycle)}
              </span>
            </div>

            <h2 className="mt-3 text-xl sm:text-2xl font-bold text-[#241F1A]">
              {activeCycle === 'weekly'
                ? 'Weekly Grocery Verification'
                : 'Monthly Bulk & Pantry Verification'}
            </h2>
            <p className="mt-1 text-xs sm:text-sm text-[#6B6054]">
              Check off each item as you verify your kitchen or finish shopping. Verified items can
              automatically restock your Home Inventory.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onPullLowStock(activeCycle)}
              className="inline-flex items-center gap-2 rounded-lg border border-[#D4C8B8] bg-[#FFFDF9] px-3.5 min-h-[42px] text-xs sm:text-sm font-bold text-[#241F1A] hover:border-[#3F5B3C] hover:text-[#3F5B3C] transition-colors whitespace-nowrap"
            >
              <RefreshCw className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Pull Low Stock ({stats.lowStockForCycle})</span>
            </button>

            <button
              type="button"
              onClick={onJumpToExport}
              className="inline-flex items-center gap-2 rounded-lg border border-[#D4C8B8] bg-[#FFFDF9] px-3.5 min-h-[42px] text-xs sm:text-sm font-bold text-[#241F1A] hover:border-[#3F5B3C] hover:text-[#3F5B3C] transition-colors whitespace-nowrap"
            >
              <FileDown className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Export / Keep</span>
            </button>

            <button
              type="button"
              onClick={onOpenCompleteModal}
              disabled={stats.total === 0}
              className="inline-flex items-center gap-2 rounded-lg bg-[#3F5B3C] px-4 min-h-[42px] text-xs sm:text-sm font-bold text-[#FFFDF9] hover:bg-[#32492F] disabled:opacity-45 transition-colors whitespace-nowrap"
            >
              <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Complete Verification</span>
            </button>
          </div>
        </div>

        {/* Crisp Flat Verification Progress Bar + Unboxed Metrics Strip */}
        <div className="mt-5 pt-4 border-t border-[#E5DDD0]">
          <div className="flex items-center justify-between text-xs mb-2">
            <span className="font-semibold text-[#241F1A]">Verification completion</span>
            <span className="tabular-nums font-bold text-[#3F5B3C]">
              {stats.verified} of {stats.total} verified ({stats.percent}%)
            </span>
          </div>
          <div className="h-2 w-full overflow-hidden rounded-full bg-[#E5DDD0]">
            <div
              className="h-full rounded-full bg-[#3F5B3C] transition-transform duration-200 origin-left"
              style={{ transform: `scaleX(${stats.percent / 100})` }}
            />
          </div>

          <div className="mt-4 grid grid-cols-2 sm:grid-cols-4 gap-4 text-xs">
            <div>
              <p className="text-[#6B6054]">Remaining to Buy</p>
              <p className="mt-0.5 text-lg font-bold tabular-nums text-[#241F1A]">
                {stats.remaining}
              </p>
            </div>
            <div>
              <p className="text-[#6B6054]">Verified Checked</p>
              <p className="mt-0.5 text-lg font-bold tabular-nums text-[#3F5B3C]">
                {stats.verified}
              </p>
            </div>
            <div>
              <p className="text-[#6B6054]">Recurring Staples</p>
              <p className="mt-0.5 text-lg font-bold tabular-nums text-[#241F1A]">
                {stats.staples}
              </p>
            </div>
            <div>
              <p className="text-[#6B6054]">Low in Inventory</p>
              <p
                className={`mt-0.5 text-lg font-bold tabular-nums ${
                  stats.lowStockForCycle > 0 ? 'text-[#B84A39]' : 'text-[#3F5B3C]'
                }`}
              >
                {stats.lowStockForCycle}
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Inline Quick-Add Bar with Permanent Cache Autocomplete & AI Categorization */}
      <section className="rounded-xl border border-[#E5DDD0] bg-[#FFFDF9] p-4 space-y-3">
        <form onSubmit={handleQuickSubmit} className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
          <div className="md:col-span-4 relative">
            <div className="flex items-center justify-between mb-1">
              <label htmlFor="quick-grocery-name" className="text-xs font-bold text-[#241F1A]">
                Quick add item
              </label>
              <button
                type="button"
                disabled={categorizingQuick || !quickName.trim()}
                onClick={handleAiCategorizeQuick}
                className="inline-flex items-center gap-1 text-[11px] font-bold text-[#3F5B3C] hover:underline disabled:opacity-40"
              >
                {categorizingQuick ? (
                  <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
                ) : (
                  <Wand2 className="h-3 w-3" aria-hidden="true" />
                )}
                <span>{categorizingQuick ? 'Categorizing...' : 'AI Categorize'}</span>
              </button>
            </div>
            <input
              id="quick-grocery-name"
              type="text"
              value={quickName}
              onFocus={() => setShowSuggestions(true)}
              onBlur={() => setTimeout(() => setShowSuggestions(false), 160)}
              onChange={(e) => {
                setQuickName(e.target.value);
                setShowSuggestions(true);
              }}
              placeholder="e.g., Greek Yogurt, Olive Oil, Apples..."
              className="w-full rounded-lg border border-[#D4C8B8] bg-[#FAF7F2] px-3 py-2.5 text-base sm:text-sm text-[#241F1A] placeholder:text-[#6B6054]/70 focus:border-[#3F5B3C] focus:bg-[#FFFDF9]"
            />
            {showSuggestions && memorySuggestions.length > 0 && (
              <div className="absolute left-0 right-0 top-full z-20 mt-1 rounded-lg border border-[#D4C8B8] bg-[#FFFDF9] shadow-md overflow-hidden">
                <div className="px-3 py-2 text-xs font-bold text-[#6B6054] bg-[#F3EDE2] border-b border-[#E5DDD0]">
                  Remembered in Permanent Cache
                </div>
                {memorySuggestions.map((mem) => (
                  <button
                    key={mem.key}
                    type="button"
                    onMouseDown={() => applyMemorySuggestion(mem)}
                    className="w-full flex items-center justify-between px-3 py-2.5 text-left text-xs sm:text-sm hover:bg-[#FAF7F2] border-b last:border-b-0 border-[#E5DDD0]"
                  >
                    <span className="font-bold text-[#241F1A]">{mem.name}</span>
                    <span className="text-[#6B6054]">
                      {mem.category} · {mem.unit}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="grid grid-cols-2 gap-2 md:col-span-2">
            <div>
              <label htmlFor="quick-qty" className="block text-xs font-bold text-[#241F1A] mb-1">
                Qty
              </label>
              <input
                id="quick-qty"
                type="number"
                min={MIN_GROCERY_QTY}
                step="0.5"
                value={quickQty}
                onChange={(e) => setQuickQty(e.target.value)}
                className="w-full rounded-lg border border-[#D4C8B8] bg-[#FAF7F2] px-2.5 py-2.5 text-base sm:text-sm tabular-nums text-[#241F1A] focus:border-[#3F5B3C] focus:bg-[#FFFDF9]"
              />
            </div>
            <div>
              <label htmlFor="quick-unit" className="block text-xs font-bold text-[#241F1A] mb-1">
                Unit
              </label>
              <select
                id="quick-unit"
                value={quickUnit}
                onChange={(e) => setQuickUnit(e.target.value)}
                className="w-full rounded-lg border border-[#D4C8B8] bg-[#FAF7F2] px-2 py-2.5 text-base sm:text-sm text-[#241F1A] focus:border-[#3F5B3C] focus:bg-[#FFFDF9]"
              >
                {COMMON_UNITS.map((u) => (
                  <option key={u} value={u}>
                    {u}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="md:col-span-3">
            <label htmlFor="quick-cat" className="block text-xs font-bold text-[#241F1A] mb-1">
              Category
            </label>
            <select
              id="quick-cat"
              value={quickCategory}
              onChange={(e) => setQuickCategory(e.target.value as GroceryCategory)}
              className="w-full rounded-lg border border-[#D4C8B8] bg-[#FAF7F2] px-2.5 py-2.5 text-base sm:text-sm text-[#241F1A] focus:border-[#3F5B3C] focus:bg-[#FFFDF9]"
            >
              {GROCERY_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-3 flex items-center justify-between gap-2">
            <label className="inline-flex items-center gap-2 min-h-[42px] text-xs sm:text-sm text-[#241F1A] select-none cursor-pointer">
              <input
                type="checkbox"
                checked={quickStaple}
                onChange={(e) => setQuickStaple(e.target.checked)}
                className="h-4 w-4 rounded border-[#D4C8B8] accent-[#3F5B3C]"
              />
              <span>Staple</span>
            </label>

            <button
              type="submit"
              disabled={categorizingQuick}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#3F5B3C] px-4 min-h-[44px] text-xs sm:text-sm font-bold text-[#FFFDF9] hover:bg-[#32492F] disabled:opacity-50 transition-colors whitespace-nowrap"
            >
              <Plus className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{categorizingQuick ? 'Adding...' : 'Add Item'}</span>
            </button>
          </div>
        </form>

        <div className="flex items-center justify-between pt-2 border-t border-[#E5DDD0] text-xs">
          <label className="inline-flex items-center gap-2 text-[#6B6054] cursor-pointer select-none">
            <input
              type="checkbox"
              checked={autoCategorizeOnAdd}
              onChange={(e) => setAutoCategorizeOnAdd(e.target.checked)}
              className="h-3.5 w-3.5 rounded border-[#D4C8B8] accent-[#3F5B3C]"
            />
            <span>Auto-categorize with AI automatically when clicking Add Item</span>
          </label>
        </div>
      </section>

      {/* Search & Filter Controls */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative flex-1 max-w-md">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#6B6054]"
            aria-hidden="true"
          />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter items by name, category, or note..."
            className="w-full rounded-lg border border-[#E5DDD0] bg-[#FFFDF9] pl-9 pr-3 py-2 text-xs sm:text-sm text-[#241F1A] placeholder:text-[#6B6054]/70 focus:border-[#3F5B3C]"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <label className="inline-flex items-center gap-2 text-xs font-semibold text-[#6B6054] cursor-pointer pr-2">
            <input
              type="checkbox"
              checked={showOnlyRemaining}
              onChange={(e) => setShowOnlyRemaining(e.target.checked)}
              className="h-4 w-4 rounded border-[#D4C8B8] accent-[#3F5B3C]"
            />
            <span>Hide verified</span>
          </label>

          <div className="flex flex-wrap items-center gap-1 rounded-lg bg-[#F3EDE2] p-1">
            {(['All', ...GROCERY_CATEGORIES] as const).map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategoryFilter(cat)}
                className={`rounded-md px-2.5 py-1 text-xs font-semibold transition-colors whitespace-nowrap ${
                  categoryFilter === cat
                    ? 'bg-[#FFFDF9] text-[#241F1A] shadow-xs'
                    : 'text-[#6B6054] hover:text-[#241F1A]'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* High-Density Grocery Ledger Table */}
      <section className="rounded-xl border border-[#E5DDD0] bg-[#FFFDF9] overflow-hidden">
        {filteredItems.length === 0 ? (
          <div className="px-6 py-12 text-center">
            <Sparkles className="mx-auto h-7 w-7 text-[#6B6054]/60" aria-hidden="true" />
            <h3 className="mt-3 text-base font-bold text-[#241F1A]">{emptyTitle}</h3>
            <p className="mt-1 text-xs text-[#6B6054] max-w-md mx-auto">{emptyDetail}</p>
            <div className="mt-4 flex flex-wrap justify-center gap-2.5">
              {showEmptyActions ? (
                <>
                  <button
                    type="button"
                    onClick={onOpenAddModal}
                    className="rounded-lg bg-[#3F5B3C] px-4 py-2 text-xs font-bold text-[#FFFDF9] hover:bg-[#32492F]"
                  >
                    Add First Grocery Item
                  </button>
                  <button
                    type="button"
                    onClick={() => onPullLowStock(activeCycle)}
                    className="rounded-lg border border-[#D4C8B8] bg-[#FAF7F2] px-4 py-2 text-xs font-bold text-[#241F1A] hover:border-[#3F5B3C]"
                  >
                    Pull Low-Stock from Inventory
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setSearch('');
                    setCategoryFilter('All');
                    setShowOnlyRemaining(false);
                  }}
                  className="rounded-lg border border-[#D4C8B8] bg-[#FAF7F2] px-4 py-2 text-xs font-bold text-[#241F1A] hover:border-[#3F5B3C]"
                >
                  Clear Filters
                </button>
              )}
            </div>
          </div>
        ) : (
          <>
            {/* Mobile-Friendly Simple List (zero horizontal scroll, big touch targets) */}
            <div className="md:hidden divide-y divide-[#E5DDD0]">
              {filteredItems.map((item) => {
                const inv = findLinkedInventory(item);
                const invStatus = inv ? getStockStatus(inv) : null;
                return (
                  <div
                    key={item.id}
                    className={`p-3.5 space-y-2.5 ${item.checked ? 'bg-[#FAF7F2]/60' : ''}`}
                  >
                    <div className="flex items-start gap-3">
                      <button
                        type="button"
                        onClick={() => onToggleChecked(item.id)}
                        aria-label={
                          item.checked ? `Mark ${item.name} as unverified` : `Verify ${item.name}`
                        }
                        aria-pressed={item.checked}
                        className="flex h-11 w-11 -m-2 items-center justify-center shrink-0"
                      >
                        <span
                          className={`flex h-7 w-7 items-center justify-center rounded-md border transition-colors ${
                            item.checked
                              ? 'border-[#3F5B3C] bg-[#3F5B3C] text-[#FFFDF9]'
                              : 'border-[#D4C8B8] bg-[#FFFDF9]'
                          }`}
                        >
                          {item.checked && <Check className="h-4 w-4" strokeWidth={2.6} />}
                        </span>
                      </button>

                      <div className="min-w-0 flex-1">
                        <p
                          className={`text-sm font-bold leading-snug ${
                            item.checked ? 'line-through text-[#6B6054]' : 'text-[#241F1A]'
                          }`}
                        >
                          {item.name}
                        </p>
                        <p className="mt-0.5 text-xs text-[#6B6054]">
                          {item.category}
                          {item.isStaple ? ' · Staple' : ''}
                          {item.notes ? ` · ${item.notes}` : ''}
                        </p>
                        {inv && (
                          <p
                            className={`mt-1 text-xs ${
                              invStatus === 'out'
                                ? 'text-[#B84A39] font-bold'
                                : invStatus === 'low'
                                ? 'text-[#A96018] font-bold'
                                : 'text-[#6B6054]'
                            }`}
                          >
                            Home stock: {inv.currentQty}/{inv.minQty} {inv.unit} ({inv.location})
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center justify-between pl-10">
                      <div className="inline-flex items-center gap-1 rounded-lg border border-[#E5DDD0] bg-[#FAF7F2] p-0.5">
                        <button
                          type="button"
                          onClick={() => onStepQuantity(item.id, -1)}
                          aria-label={`Decrease quantity of ${item.name}`}
                          className="flex h-9 w-9 items-center justify-center rounded text-[#241F1A] hover:bg-[#E5DDD0]/60"
                        >
                          <Minus className="h-4 w-4" />
                        </button>
                        <span className="min-w-[4.5rem] text-center text-xs font-bold tabular-nums text-[#241F1A]">
                          {item.quantity} {item.unit}
                        </span>
                        <button
                          type="button"
                          onClick={() => onStepQuantity(item.id, 1)}
                          aria-label={`Increase quantity of ${item.name}`}
                          className="flex h-9 w-9 items-center justify-center rounded text-[#241F1A] hover:bg-[#E5DDD0]/60"
                        >
                          <Plus className="h-4 w-4" />
                        </button>
                      </div>

                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => onSetDeferred(item.id, 'not-needed')}
                          aria-label={`Set aside ${item.name}`}
                          title="Set aside (not needed now)"
                          className="flex h-10 w-10 items-center justify-center rounded-lg text-[#6B6054] hover:bg-[#F3EDE2] hover:text-[#241F1A]"
                        >
                          <CalendarOff className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onEditItem(item)}
                          aria-label={`Edit ${item.name}`}
                          className="flex h-10 w-10 items-center justify-center rounded-lg text-[#6B6054] hover:bg-[#F3EDE2] hover:text-[#241F1A]"
                        >
                          <Pencil className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteItem(item.id)}
                          aria-label={`Delete ${item.name}`}
                          className="flex h-10 w-10 items-center justify-center rounded-lg text-[#6B6054] hover:bg-[#B84A39]/10 hover:text-[#B84A39]"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Desktop Ledger Table */}
            <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#E5DDD0] bg-[#FAF7F2] text-xs font-bold text-[#6B6054]">
                  <th className="py-3 pl-4 pr-2 w-12">Verify</th>
                  <th className="py-3 px-3">Item &amp; Details</th>
                  <th className="py-3 px-3 hidden md:table-cell">Home Stock</th>
                  <th className="py-3 px-3 text-right">Quantity</th>
                  <th className="py-3 pl-2 pr-4 text-right w-24">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E5DDD0] text-sm">
                {filteredItems.map((item) => {
                  const inv = findLinkedInventory(item);
                  const invStatus = inv ? getStockStatus(inv) : null;

                  return (
                    <tr
                      key={item.id}
                      className={`transition-colors hover:bg-[#FAF7F2]/80 ${
                        item.checked ? 'bg-[#FAF7F2]/50' : ''
                      }`}
                    >
                      {/* Check / Verify Toggle */}
                      <td className="py-3 pl-4 pr-2 align-middle">
                        <button
                          type="button"
                          onClick={() => onToggleChecked(item.id)}
                          aria-label={
                            item.checked
                              ? `Mark ${item.name} as unverified`
                              : `Verify ${item.name}`
                          }
                          aria-pressed={item.checked}
                          className={`flex h-6 w-6 items-center justify-center rounded border transition-colors ${
                            item.checked
                              ? 'border-[#3F5B3C] bg-[#3F5B3C] text-[#FFFDF9]'
                              : 'border-[#D4C8B8] bg-[#FFFDF9] hover:border-[#3F5B3C]'
                          }`}
                        >
                          {item.checked && <Check className="h-4 w-4" strokeWidth={2.6} />}
                        </button>
                      </td>

                      {/* Name + Unboxed Metadata */}
                      <td className="py-3 px-3 align-middle">
                        <div className="flex flex-col">
                          <span
                            className={`font-bold leading-snug ${
                              item.checked ? 'line-through text-[#6B6054]' : 'text-[#241F1A]'
                            }`}
                          >
                            {item.name}
                          </span>
                          <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[#6B6054]">
                            <span>{item.category}</span>
                            {item.isStaple && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span>Recurring staple</span>
                              </>
                            )}
                            {item.notes && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="truncate max-w-xs">{item.notes}</span>
                              </>
                            )}
                          </div>
                          {/* Mobile inline home stock line */}
                          {inv && (
                            <div className="mt-1 md:hidden text-xs">
                              <span
                                className={
                                  invStatus === 'out'
                                    ? 'text-[#B84A39] font-semibold'
                                    : invStatus === 'low'
                                    ? 'text-[#A96018] font-semibold'
                                    : 'text-[#6B6054]'
                                }
                              >
                                In {inv.location}: {inv.currentQty}/{inv.minQty} {inv.unit}
                                {invStatus === 'out'
                                  ? ' · Out of stock'
                                  : invStatus === 'low'
                                  ? ' · Low'
                                  : ''}
                              </span>
                            </div>
                          )}
                        </div>
                      </td>

                      {/* Linked Home Inventory Column (Desktop) */}
                      <td className="py-3 px-3 align-middle hidden md:table-cell text-xs">
                        {inv ? (
                          <div className="flex items-center gap-1.5">
                            {(invStatus === 'out' || invStatus === 'low') && (
                              <AlertTriangle
                                className={`h-3.5 w-3.5 shrink-0 ${
                                  invStatus === 'out' ? 'text-[#B84A39]' : 'text-[#A96018]'
                                }`}
                                aria-hidden="true"
                              />
                            )}
                            <span
                              className={`tabular-nums ${
                                invStatus === 'out'
                                  ? 'font-bold text-[#B84A39]'
                                  : invStatus === 'low'
                                  ? 'font-bold text-[#A96018]'
                                  : 'text-[#6B6054]'
                              }`}
                            >
                              {inv.currentQty} / {inv.minQty} {inv.unit} · {inv.location}
                              {invStatus === 'out'
                                ? ' (Out)'
                                : invStatus === 'low'
                                ? ' (Low)'
                                : ''}
                            </span>
                          </div>
                        ) : (
                          <span className="text-[#6B6054]/70">Not in inventory</span>
                        )}
                      </td>

                      {/* Quantity Stepper */}
                      <td className="py-3 px-3 align-middle text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5 rounded-lg border border-[#E5DDD0] bg-[#FAF7F2] px-1 py-0.5">
                          <button
                            type="button"
                            onClick={() => onStepQuantity(item.id, -1)}
                            aria-label={`Decrease quantity of ${item.name}`}
                            className="flex h-7 w-7 items-center justify-center rounded text-[#6B6054] hover:bg-[#E5DDD0]/60 hover:text-[#241F1A]"
                          >
                            <Minus className="h-3.5 w-3.5" />
                          </button>
                          <span className="min-w-[4.5rem] text-center text-xs font-bold tabular-nums text-[#241F1A]">
                            {item.quantity} {item.unit}
                          </span>
                          <button
                            type="button"
                            onClick={() => onStepQuantity(item.id, 1)}
                            aria-label={`Increase quantity of ${item.name}`}
                            className="flex h-7 w-7 items-center justify-center rounded text-[#6B6054] hover:bg-[#E5DDD0]/60 hover:text-[#241F1A]"
                          >
                            <Plus className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </td>

                      {/* Edit & Delete Actions */}
                      <td className="py-3 pl-2 pr-4 align-middle text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => onSetDeferred(item.id, 'not-needed')}
                            aria-label={`Set aside ${item.name}`}
                            title="Set aside (not needed now)"
                            className="rounded-md p-2 text-[#6B6054] hover:bg-[#F3EDE2] hover:text-[#241F1A] transition-colors"
                          >
                            <CalendarOff className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onEditItem(item)}
                            aria-label={`Edit ${item.name}`}
                            className="rounded-md p-2 text-[#6B6054] hover:bg-[#F3EDE2] hover:text-[#241F1A] transition-colors"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteItem(item.id)}
                            aria-label={`Delete ${item.name}`}
                            className="rounded-md p-2 text-[#6B6054] hover:bg-[#B84A39]/10 hover:text-[#B84A39] transition-colors"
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

      {deferredItems.length > 0 && (
        <section className="rounded-xl border border-[#E5DDD0] bg-[#FAF7F2] overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E5DDD0] px-4 py-3">
            <h3 className="flex items-center gap-2 text-sm font-bold text-[#241F1A]">
              <CalendarOff className="h-4 w-4 text-[#6B6054]" aria-hidden="true" />
              Set aside for now
              <span className="rounded-full bg-[#E5DDD0] px-2 py-0.5 text-[11px] font-bold text-[#6B6054]">
                {deferredItems.length}
              </span>
            </h3>
            <p className="text-[11px] text-[#6B6054]">
              Kept in your ledger, skipped by verification, counts and purchase exports.
            </p>
          </div>
          <ul className="divide-y divide-[#E5DDD0]">
            {deferredItems.map((item) => (
              <li key={item.id} className="flex flex-wrap items-center gap-x-2 gap-y-1 px-4 py-2.5">
                <span className="min-w-0 flex-1 truncate text-sm font-bold text-[#241F1A]">
                  {item.name}
                </span>
                <span className="rounded-full border border-[#D4C8B8] bg-[#FFFDF9] px-2 py-0.5 text-[11px] font-semibold text-[#6B6054]">
                  {item.deferred ? getDeferLabel(item.deferred) : ''}
                </span>
                <span className="text-xs tabular-nums text-[#6B6054]">
                  {item.quantity} {item.unit}
                </span>
                <button
                  type="button"
                  onClick={() => onSetDeferred(item.id, null)}
                  className="rounded-lg border border-[#3F5B3C]/35 bg-[#3F5B3C]/10 px-2.5 py-1 text-[11px] font-bold text-[#3F5B3C] hover:bg-[#3F5B3C]/15"
                >
                  Bring back
                </button>
                <button
                  type="button"
                  onClick={() => onEditItem(item)}
                  aria-label={`Edit ${item.name}`}
                  className="rounded-md p-1.5 text-[#6B6054] hover:bg-[#E5DDD0]/60 hover:text-[#241F1A]"
                >
                  <Pencil className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => onDeleteItem(item.id)}
                  aria-label={`Delete ${item.name}`}
                  className="rounded-md p-1.5 text-[#6B6054] hover:bg-[#B84A39]/10 hover:text-[#B84A39]"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
