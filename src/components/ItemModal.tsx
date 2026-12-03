import { FormEvent, useEffect, useMemo, useState } from 'react';
import { X, Wand2, Loader2 } from 'lucide-react';
import { aiCategorizeItem } from '../utils/aiClient';
import {
  COMMON_UNITS,
  CachedItemMemory,
  CycleType,
  DEFER_REASONS,
  DeferReason,
  GROCERY_CATEGORIES,
  GroceryCategory,
  GroceryItem,
  InventoryItem,
  MIN_GROCERY_QTY,
  STORAGE_LOCATIONS,
  StorageLocation,
} from '../types/ledger';

export type ItemModalMode =
  | { kind: 'add_grocery'; defaultCycle: CycleType }
  | { kind: 'edit_grocery'; item: GroceryItem }
  | { kind: 'add_inventory'; defaultCycle: CycleType }
  | { kind: 'edit_inventory'; item: InventoryItem };

interface ItemModalProps {
  mode: ItemModalMode | null;
  itemMemory: CachedItemMemory[];
  onClose: () => void;
  onSaveGrocery: (
    data: {
      name: string;
      category: GroceryCategory;
      cycle: CycleType;
      quantity: number;
      unit: string;
      isStaple: boolean;
      notes?: string;
      deferred?: DeferReason;
    },
    editingId?: string
  ) => void;
  onSaveInventory: (
    data: {
      name: string;
      category: GroceryCategory;
      location: StorageLocation;
      currentQty: number;
      minQty: number;
      unit: string;
      restockCycle: CycleType;
    },
    editingId?: string
  ) => void;
}

export function ItemModal({
  mode,
  itemMemory,
  onClose,
  onSaveGrocery,
  onSaveInventory,
}: ItemModalProps) {
  const [name, setName] = useState('');
  const [category, setCategory] = useState<GroceryCategory>('Produce');
  const [cycle, setCycle] = useState<CycleType>('weekly');
  const [quantity, setQuantity] = useState('1');
  const [minQty, setMinQty] = useState('1');
  const [unit, setUnit] = useState('pcs');
  const [isStaple, setIsStaple] = useState(true);
  const [location, setLocation] = useState<StorageLocation>('Pantry');
  const [notes, setNotes] = useState('');
  const [deferred, setDeferred] = useState<DeferReason | 'none'>('none');
  const [error, setError] = useState('');
  const [categorizing, setCategorizing] = useState(false);
  const [aiHint, setAiHint] = useState<string | null>(null);

  useEffect(() => {
    if (!mode) return;
    setError('');
    setAiHint(null);
    if (mode.kind === 'add_grocery') {
      setName('');
      setCategory('Produce');
      setCycle(mode.defaultCycle);
      setQuantity('1');
      setUnit('pcs');
      setIsStaple(true);
      setNotes('');
      setDeferred('none');
    } else if (mode.kind === 'edit_grocery') {
      setName(mode.item.name);
      setCategory(mode.item.category);
      setCycle(mode.item.cycle);
      setQuantity(String(mode.item.quantity));
      setUnit(mode.item.unit);
      setIsStaple(mode.item.isStaple);
      setDeferred(mode.item.deferred ?? 'none');
      setNotes(mode.item.notes ?? '');
    } else if (mode.kind === 'add_inventory') {
      setName('');
      setCategory('Pantry & Grains');
      setLocation('Pantry');
      setCycle(mode.defaultCycle);
      setQuantity('1');
      setMinQty('2');
      setUnit('pcs');
    } else if (mode.kind === 'edit_inventory') {
      setName(mode.item.name);
      setCategory(mode.item.category);
      setLocation(mode.item.location);
      setCycle(mode.item.restockCycle);
      setQuantity(String(mode.item.currentQty));
      setMinQty(String(mode.item.minQty));
      setUnit(mode.item.unit);
    }
  }, [mode]);

  useEffect(() => {
    if (!mode) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [mode, onClose]);

  const isAdding = mode?.kind === 'add_grocery' || mode?.kind === 'add_inventory';
  const suggestions = useMemo(() => {
    if (!isAdding) return [];
    const q = name.trim().toLowerCase();
    if (!q) return [];
    return itemMemory
      .filter((m) => m.name.toLowerCase().includes(q) && m.name.toLowerCase() !== q)
      .slice(0, 4);
  }, [isAdding, itemMemory, name]);

  if (!mode) return null;

  const isGrocery = mode.kind === 'add_grocery' || mode.kind === 'edit_grocery';

  const handleAutoCategorize = async () => {
    const trimmed = name.trim();
    if (!trimmed) {
      setError('Enter an item name first to auto-categorize.');
      return;
    }
    setError('');
    setAiHint(null);
    setCategorizing(true);
    try {
      const res = await aiCategorizeItem(trimmed);
      setName(res.cleanName || trimmed);
      setCategory(res.category);
      setLocation(res.location);
      setUnit(res.unit || 'pcs');
      setCycle(res.cycle);
      if (!isGrocery && res.suggestedMinQty >= 1) {
        setMinQty(String(res.suggestedMinQty));
      }
      setAiHint(
        `AI set: ${res.category} · ${res.location} · ${res.unit} · ${res.cycle === 'weekly' ? 'Weekly' : 'Monthly'}`
      );
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Auto-categorization failed.');
    } finally {
      setCategorizing(false);
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) {
      setError('Please enter an item name.');
      return;
    }

    if (isGrocery) {
      const qtyNum = Number(quantity);
      if (Number.isNaN(qtyNum) || qtyNum < MIN_GROCERY_QTY) {
        setError('Quantity must be at least 0.5.');
        return;
      }
      onSaveGrocery(
        {
          name: trimmed,
          category,
          cycle,
          quantity: qtyNum,
          unit: unit.trim() || 'pcs',
          isStaple,
          notes: notes.trim() || undefined,
          deferred: deferred === 'none' ? undefined : deferred,
        },
        mode.kind === 'edit_grocery' ? mode.item.id : undefined
      );
      onClose();
      return;
    }

    const currNum = Number(quantity);
    const parNum = Number(minQty);
    if (Number.isNaN(currNum) || currNum < 0) {
      setError('Current stock cannot be negative.');
      return;
    }
    if (Number.isNaN(parNum) || parNum < MIN_GROCERY_QTY) {
      setError('Minimum par level must be at least 0.5.');
      return;
    }

    onSaveInventory(
      {
        name: trimmed,
        category,
        location,
        currentQty: currNum,
        minQty: parNum,
        unit: unit.trim() || 'pcs',
        restockCycle: cycle,
      },
      mode.kind === 'edit_inventory' ? mode.item.id : undefined
    );
    onClose();
  };

  const title =
    mode.kind === 'add_grocery'
      ? 'Add Grocery Item'
      : mode.kind === 'edit_grocery'
      ? 'Edit Grocery Item'
      : mode.kind === 'add_inventory'
      ? 'Add Home Inventory Item'
      : 'Edit Inventory Item';

  return (
    <div
      className="no-print fixed inset-0 z-50 flex items-center justify-center bg-[#241F1A]/45 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="item-modal-title"
    >
      <div className="w-full max-w-lg rounded-xl border border-[#D4C8B8] bg-[#FFFDF9] shadow-xl overflow-hidden">
        <div className="flex items-center justify-between border-b border-[#E5DDD0] bg-[#FAF7F2] px-5 py-4">
          <h2 id="item-modal-title" className="text-base font-bold text-[#241F1A]">
            {title}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="rounded-md p-1.5 text-[#6B6054] hover:bg-[#E5DDD0]/60 hover:text-[#241F1A]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          {error && (
            <p className="rounded-lg border border-[#B84A39]/30 bg-[#B84A39]/10 px-3 py-2 text-xs font-bold text-[#B84A39]">
              {error}
            </p>
          )}

          <div>
            <div className="flex items-center justify-between mb-1">
              <label htmlFor="modal-item-name" className="text-xs font-bold text-[#241F1A]">
                Item Name
              </label>
              <button
                type="button"
                disabled={categorizing || !name.trim()}
                onClick={handleAutoCategorize}
                className="inline-flex items-center gap-1 rounded-md border border-[#3F5B3C]/35 bg-[#3F5B3C]/10 px-2 py-0.5 text-[11px] font-bold text-[#3F5B3C] hover:bg-[#3F5B3C]/15 disabled:opacity-45"
              >
                {categorizing ? (
                  <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
                ) : (
                  <Wand2 className="h-3 w-3" aria-hidden="true" />
                )}
                <span>{categorizing ? 'Categorizing...' : 'Auto-Categorize with AI'}</span>
              </button>
            </div>
            <input
              id="modal-item-name"
              type="text"
              autoFocus
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g., Sona Masuri Rice, Toor Dal, Coconut Oil"
              className="w-full rounded-lg border border-[#D4C8B8] bg-[#FAF7F2] px-3 py-2 text-sm text-[#241F1A] focus:border-[#3F5B3C] focus:bg-[#FFFDF9]"
            />
            {aiHint && (
              <p className="mt-1 text-[11px] font-semibold text-[#3F5B3C]">{aiHint}</p>
            )}
            {suggestions.length > 0 && (
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {suggestions.map((mem) => (
                  <button
                    key={mem.key}
                    type="button"
                    onClick={() => {
                      setName(mem.name);
                      setCategory(mem.category);
                      setUnit(mem.unit);
                      setCycle(mem.defaultCycle);
                      setLocation(mem.defaultLocation);
                      setMinQty(String(mem.defaultMinQty));
                    }}
                    className="rounded-md border border-[#D4C8B8] bg-[#F3EDE2] px-2 py-1 text-[11px] font-semibold text-[#241F1A] hover:border-[#3F5B3C]"
                  >
                    Use cached: {mem.name} ({mem.unit})
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="modal-category" className="block text-xs font-bold text-[#241F1A] mb-1">
                Category
              </label>
              <select
                id="modal-category"
                value={category}
                onChange={(e) => setCategory(e.target.value as GroceryCategory)}
                className="w-full rounded-lg border border-[#D4C8B8] bg-[#FAF7F2] px-3 py-2 text-sm text-[#241F1A] focus:border-[#3F5B3C]"
              >
                {GROCERY_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="modal-cycle" className="block text-xs font-bold text-[#241F1A] mb-1">
                {isGrocery ? 'Verification Cycle' : 'Restock Cycle'}
              </label>
              <select
                id="modal-cycle"
                value={cycle}
                onChange={(e) => setCycle(e.target.value as CycleType)}
                className="w-full rounded-lg border border-[#D4C8B8] bg-[#FAF7F2] px-3 py-2 text-sm text-[#241F1A] focus:border-[#3F5B3C]"
              >
                <option value="weekly">Weekly</option>
                <option value="monthly">Monthly</option>
              </select>
            </div>
          </div>

          {!isGrocery && (
            <div>
              <label htmlFor="modal-location" className="block text-xs font-bold text-[#241F1A] mb-1">
                Storage Location
              </label>
              <select
                id="modal-location"
                value={location}
                onChange={(e) => setLocation(e.target.value as StorageLocation)}
                className="w-full rounded-lg border border-[#D4C8B8] bg-[#FAF7F2] px-3 py-2 text-sm text-[#241F1A] focus:border-[#3F5B3C]"
              >
                {STORAGE_LOCATIONS.map((loc) => (
                  <option key={loc} value={loc}>
                    {loc}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className={`grid gap-3 ${isGrocery ? 'grid-cols-2' : 'grid-cols-3'}`}>
            <div>
              <label htmlFor="modal-qty" className="block text-xs font-bold text-[#241F1A] mb-1">
                {isGrocery ? 'Quantity Needed' : 'Current Stock'}
              </label>
              <input
                id="modal-qty"
                type="number"
                min={isGrocery ? '0.5' : '0'}
                step="0.5"
                value={quantity}
                onChange={(e) => setQuantity(e.target.value)}
                className="w-full rounded-lg border border-[#D4C8B8] bg-[#FAF7F2] px-3 py-2 text-sm tabular-nums text-[#241F1A] focus:border-[#3F5B3C]"
              />
            </div>

            {!isGrocery && (
              <div>
                <label htmlFor="modal-min-qty" className="block text-xs font-bold text-[#241F1A] mb-1">
                  Minimum Par
                </label>
                <input
                  id="modal-min-qty"
                  type="number"
                  min="0.5"
                  step="0.5"
                  value={minQty}
                  onChange={(e) => setMinQty(e.target.value)}
                  className="w-full rounded-lg border border-[#D4C8B8] bg-[#FAF7F2] px-3 py-2 text-sm tabular-nums text-[#241F1A] focus:border-[#3F5B3C]"
                />
              </div>
            )}

            <div>
              <label htmlFor="modal-unit" className="block text-xs font-bold text-[#241F1A] mb-1">
                Unit
              </label>
              <select
                id="modal-unit"
                value={unit}
                onChange={(e) => setUnit(e.target.value)}
                className="w-full rounded-lg border border-[#D4C8B8] bg-[#FAF7F2] px-3 py-2 text-sm text-[#241F1A] focus:border-[#3F5B3C]"
              >
                {!COMMON_UNITS.includes(unit) && <option value={unit}>{unit}</option>}
                {COMMON_UNITS.map((u) => (
                  <option key={u} value={u}>
                    {u}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {isGrocery && (
            <>
              <div>
                <label htmlFor="modal-deferred" className="block text-xs font-bold text-[#241F1A] mb-1">
                  Availability
                </label>
                <select
                  id="modal-deferred"
                  value={deferred}
                  onChange={(e) => setDeferred(e.target.value as DeferReason | 'none')}
                  className="w-full rounded-lg border border-[#D4C8B8] bg-[#FAF7F2] px-3 py-2 text-sm text-[#241F1A] focus:border-[#3F5B3C]"
                >
                  <option value="none">In this buying cycle</option>
                  {DEFER_REASONS.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
                <p className="mt-1 text-[11px] text-[#6B6054]">
                  Set-aside items stay saved but are skipped by verification, counts and purchase
                  exports until you bring them back.
                </p>
              </div>

              <div>
                <label htmlFor="modal-notes" className="block text-xs font-bold text-[#241F1A] mb-1">
                  Notes (optional)
                </label>
                <input
                  id="modal-notes"
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Preferred brand, organic, size..."
                  className="w-full rounded-lg border border-[#D4C8B8] bg-[#FAF7F2] px-3 py-2 text-sm text-[#241F1A] focus:border-[#3F5B3C]"
                />
              </div>

              <label className="inline-flex items-center gap-2 text-xs font-semibold text-[#241F1A] cursor-pointer">
                <input
                  type="checkbox"
                  checked={isStaple}
                  onChange={(e) => setIsStaple(e.target.checked)}
                  className="h-4 w-4 rounded border-[#D4C8B8] accent-[#3F5B3C]"
                />
                <span>Keep as recurring staple for future verification cycles</span>
              </label>
            </>
          )}

          <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-[#E5DDD0]">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-[#D4C8B8] bg-[#FAF7F2] px-4 py-2 text-xs font-bold text-[#241F1A] hover:bg-[#F3EDE2]"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="rounded-lg bg-[#3F5B3C] px-4 py-2 text-xs font-bold text-[#FFFDF9] hover:bg-[#32492F]"
            >
              {isAdding ? 'Add & Cache Item' : 'Save Changes'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
