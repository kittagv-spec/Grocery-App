import { ChangeEvent, useMemo, useRef, useState } from 'react';
import {
  Sparkles,
  Camera,
  Wand2,
  ChefHat,
  TrendingUp,
  BookOpen,
  Plus,
  Check,
  Loader2,
  AlertTriangle,
  CheckCircle2,
  Tags,
  Upload,
} from 'lucide-react';
import {
  CycleType,
  GroceryCategory,
  GroceryItem,
  InventoryItem,
  MIN_GROCERY_QTY,
  StorageLocation,
  VerificationLog,
} from '../types/ledger';
import {
  BatchCategorizeSuggestion,
  MealIdea,
  ParsedGroceryItem,
  RecipeDiffResult,
  RestockRecommendation,
  ScannedPhotoItem,
  aiCategorizeBatch,
  aiGetRestockInsights,
  aiParseNaturalList,
  aiRecipeDiff,
  aiScanPhoto,
  aiSuggestMeals,
} from '../utils/aiClient';

type AiTab = 'smart_add' | 'scanner' | 'categorize' | 'meals' | 'restock_recipe';

interface AiAssistantViewProps {
  groceryItems: GroceryItem[];
  inventoryItems: InventoryItem[];
  verificationLogs: VerificationLog[];
  activeCycle: CycleType;
  onAddGroceryItem: (input: {
    name: string;
    category: GroceryCategory;
    cycle: CycleType;
    quantity: number;
    unit: string;
    isStaple: boolean;
    notes?: string;
  }) => void;
  onApplyBatchCategorization: (
    target: 'grocery' | 'inventory',
    suggestions: BatchCategorizeSuggestion[]
  ) => void;
  onApplyReceiptItems: (items: ScannedPhotoItem[]) => void;
  onApplyPantryItems: (items: ScannedPhotoItem[]) => void;
  onNotify: (
    title: string,
    detail?: string,
    tone?: 'olive' | 'ochre' | 'terracotta' | 'neutral'
  ) => void;
}

export function AiAssistantView({
  groceryItems,
  inventoryItems,
  verificationLogs,
  activeCycle,
  onAddGroceryItem,
  onApplyBatchCategorization,
  onApplyReceiptItems,
  onApplyPantryItems,
  onNotify,
}: AiAssistantViewProps) {
  const [activeTab, setActiveTab] = useState<AiTab>('smart_add');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // 1. Smart Natural-Language Add state
  const [rawNote, setRawNote] = useState('');
  const [parsingNote, setParsingNote] = useState(false);
  const [parsedItems, setParsedItems] = useState<Array<ParsedGroceryItem & { selected: boolean }>>(
    []
  );

  // 2. Photo Scanner state
  const [scanMode, setScanMode] = useState<'receipt' | 'pantry'>('receipt');
  const [scanningPhoto, setScanningPhoto] = useState(false);
  const [photoPreviewUrl, setPhotoPreviewUrl] = useState<string | null>(null);
  const [scanSummary, setScanSummary] = useState<string | null>(null);
  const [scannedItems, setScannedItems] = useState<
    Array<ScannedPhotoItem & { selected: boolean }>
  >([]);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const galleryInputRef = useRef<HTMLInputElement | null>(null);

  // 3. Batch Auto-Categorize state
  const [catTarget, setCatTarget] = useState<'grocery' | 'inventory'>('grocery');
  const [categorizingBatch, setCategorizingBatch] = useState(false);
  const [catSuggestions, setCatSuggestions] = useState<BatchCategorizeSuggestion[]>([]);

  // 4. Meal Ideas state
  const [mealPref, setMealPref] = useState('');
  const [loadingMeals, setLoadingMeals] = useState(false);
  const [meals, setMeals] = useState<MealIdea[]>([]);

  // 5. Restock & Recipe Diff state
  const [loadingRestock, setLoadingRestock] = useState(false);
  const [restockHeadline, setRestockHeadline] = useState<string | null>(null);
  const [restockRecs, setRestockRecs] = useState<RestockRecommendation[]>([]);

  const [recipeInput, setRecipeInput] = useState('');
  const [loadingRecipe, setLoadingRecipe] = useState(false);
  const [recipeDiff, setRecipeDiff] = useState<RecipeDiffResult | null>(null);

  const inStockCount = useMemo(
    () => inventoryItems.filter((i) => i.currentQty > 0).length,
    [inventoryItems]
  );

  // Handlers
  const handleParseNote = async () => {
    if (!rawNote.trim()) return;
    setErrorMsg(null);
    setParsingNote(true);
    try {
      const res = await aiParseNaturalList(rawNote, activeCycle);
      setParsedItems(res.items.map((it) => ({ ...it, selected: true })));
      if (res.items.length === 0) {
        onNotify('No items detected', 'Try listing items like "2 L milk, 1 bunch spinach".', 'ochre');
      }
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to parse grocery note.');
    } finally {
      setParsingNote(false);
    }
  };

  const handleAddParsedItems = () => {
    const selected = parsedItems.filter((i) => i.selected);
    if (selected.length === 0) return;
    for (const item of selected) {
      onAddGroceryItem({
        name: item.name,
        category: item.category,
        cycle: item.cycle,
        quantity: Math.max(MIN_GROCERY_QTY, item.quantity),
        unit: item.unit || 'pcs',
        isStaple: item.isStaple,
        notes: item.notes,
      });
    }
    setParsedItems([]);
    setRawNote('');
    onNotify(
      `Added ${selected.length} categorized items`,
      'Saved to your checklist and permanent item cache.',
      'olive'
    );
  };

  const handlePhotoSelected = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';

    setErrorMsg(null);
    setScanSummary(null);
    setScannedItems([]);

    const reader = new FileReader();
    reader.onload = async () => {
      if (typeof reader.result !== 'string') return;
      const dataUrl = reader.result;
      setPhotoPreviewUrl(dataUrl);
      const commaIdx = dataUrl.indexOf(',');
      const base64 = commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : dataUrl;
      const mimeType = file.type || 'image/jpeg';

      setScanningPhoto(true);
      try {
        const res = await aiScanPhoto(base64, mimeType, scanMode);
        setScanSummary(res.summary);
        setScannedItems(res.items.map((it) => ({ ...it, selected: true })));
      } catch (err: unknown) {
        setErrorMsg(err instanceof Error ? err.message : 'Could not scan photo.');
      } finally {
        setScanningPhoto(false);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleApplyScannedPhoto = () => {
    const selected = scannedItems.filter((i) => i.selected);
    if (selected.length === 0) return;
    if (scanMode === 'receipt') {
      onApplyReceiptItems(selected);
    } else {
      onApplyPantryItems(selected);
    }
    setScannedItems([]);
    setScanSummary(null);
  };

  const handleRunBatchCategorize = async () => {
    setErrorMsg(null);
    setCategorizingBatch(true);
    setCatSuggestions([]);
    try {
      const source =
        catTarget === 'grocery'
          ? groceryItems.map((g) => ({ id: g.id, name: g.name, currentCategory: g.category }))
          : inventoryItems.map((i) => ({ id: i.id, name: i.name, currentCategory: i.category }));

      if (source.length === 0) {
        onNotify('No items to categorize', `Your ${catTarget} list is currently empty.`, 'neutral');
        return;
      }

      const res = await aiCategorizeBatch(source);
      setCatSuggestions(res.suggestions);
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to run batch categorization.');
    } finally {
      setCategorizingBatch(false);
    }
  };

  const handleGenerateMeals = async () => {
    setErrorMsg(null);
    setLoadingMeals(true);
    try {
      const res = await aiSuggestMeals(inventoryItems, mealPref);
      setMeals(res.meals);
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to generate meal ideas.');
    } finally {
      setLoadingMeals(false);
    }
  };

  const handleFetchRestock = async () => {
    setErrorMsg(null);
    setLoadingRestock(true);
    try {
      const res = await aiGetRestockInsights(inventoryItems, groceryItems, verificationLogs);
      setRestockHeadline(res.headline);
      setRestockRecs(res.recommendations);
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to load restock predictions.');
    } finally {
      setLoadingRestock(false);
    }
  };

  const handleAnalyzeRecipe = async () => {
    if (!recipeInput.trim()) return;
    setErrorMsg(null);
    setLoadingRecipe(true);
    try {
      const res = await aiRecipeDiff(recipeInput, inventoryItems);
      setRecipeDiff(res);
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to compare recipe with inventory.');
    } finally {
      setLoadingRecipe(false);
    }
  };

  const diffPreviewRows = useMemo(() => {
    return catSuggestions.map((s) => {
      if (catTarget === 'grocery') {
        const cur = groceryItems.find((g) => g.id === s.id);
        const changed = cur ? cur.category !== s.category || cur.cycle !== s.cycle : false;
        return {
          ...s,
          currentCategory: cur?.category ?? '—',
          currentExtra: cur ? cur.cycle : '—',
          proposedExtra: s.cycle,
          changed,
        };
      }
      const cur = inventoryItems.find((i) => i.id === s.id);
      const changed = cur
        ? cur.category !== s.category ||
          cur.location !== s.location ||
          cur.restockCycle !== s.cycle
        : false;
      return {
        ...s,
        currentCategory: cur?.category ?? '—',
        currentExtra: cur ? `${cur.location} · ${cur.restockCycle}` : '—',
        proposedExtra: `${s.location} · ${s.cycle}`,
        changed,
      };
    });
  }, [catSuggestions, catTarget, groceryItems, inventoryItems]);

  const changedCount = diffPreviewRows.filter((r) => r.changed).length;

  return (
    <div className="space-y-6">
      {/* Header & Segmented AI Tool Tabs */}
      <section className="ledger-header-surface rounded-xl border border-[#E5DDD0] p-5 sm:p-6">
        <div className="flex flex-col gap-3">
          <div>
            <h2 className="text-xl sm:text-2xl font-bold text-[#241F1A] flex items-center gap-2">
              <Sparkles className="h-5 w-5 text-[#3F5B3C] shrink-0" aria-hidden="true" />
              <span>AI Kitchen Tools &amp; Item Categorization</span>
            </h2>
            <p className="mt-1 text-xs sm:text-sm text-[#6B6054]">
              Parse casual grocery notes, scan receipts or fridge shelves, auto-categorize your
              lists, plan meals from your Home Inventory, or import missing recipe ingredients.
            </p>
          </div>

          <div
            className="mt-2 flex flex-wrap gap-1.5"
            role="tablist"
            aria-label="AI kitchen tools"
          >
            {(
              [
                { id: 'smart_add', label: 'Smart Add', icon: Wand2 },
                { id: 'scanner', label: 'Scan Photo', icon: Camera },
                { id: 'categorize', label: 'Auto-Sort', icon: Tags },
                { id: 'meals', label: 'Meals', icon: ChefHat },
                { id: 'restock_recipe', label: 'Restock & Recipe', icon: TrendingUp },
              ] as const
            ).map((tab) => {
              const Icon = tab.icon;
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => {
                    setActiveTab(tab.id);
                    setErrorMsg(null);
                  }}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-3 min-h-[40px] text-xs sm:text-sm font-bold transition-colors whitespace-nowrap ${
                    active
                      ? 'border-[#3F5B3C] bg-[#3F5B3C] text-[#FFFDF9]'
                      : 'border-[#D4C8B8] bg-[#FFFDF9] text-[#241F1A] hover:border-[#3F5B3C]'
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* Error Banner */}
      {errorMsg && (
        <div
          className="rounded-xl border border-[#B84A39]/40 bg-[#B84A39]/10 px-4 py-3 text-xs font-semibold text-[#B84A39] flex items-start gap-2.5"
          role="alert"
        >
          <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* TAB 1: Smart Natural-Language List Parser */}
      {activeTab === 'smart_add' && (
        <section className="rounded-xl border border-[#E5DDD0] bg-[#FFFDF9] p-5 sm:p-6 space-y-4">
          <div>
            <h3 className="text-base font-bold text-[#241F1A]">
              Smart Natural-Language Grocery Entry
            </h3>
            <p className="mt-1 text-xs text-[#6B6054]">
              Type or voice-dictate items in plain English. AI splits quantities, units, store
              categories, and Weekly vs Monthly cycles automatically.
            </p>
          </div>

          <textarea
            rows={3}
            value={rawNote}
            onChange={(e) => setRawNote(e.target.value)}
            placeholder="Example: 2 liters milk, 1 dozen farm eggs, a bunch of spinach, and 5 kg basmati rice for next month"
            className="w-full rounded-lg border border-[#D4C8B8] bg-[#FAF7F2] px-3.5 py-2.5 text-base sm:text-sm text-[#241F1A] placeholder:text-[#6B6054]/70 focus:border-[#3F5B3C] focus:bg-[#FFFDF9]"
          />

          <div className="flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              onClick={() =>
                setRawNote(
                  '2 liters milk, 1 dozen eggs, 2 bunches spinach, 1 pack sourdough bread for this week, and 5 kg basmati rice, 1 bottle olive oil, 1 bottle laundry detergent for monthly stock'
                )
              }
              className="text-xs font-semibold text-[#3F5B3C] hover:underline"
            >
              Try example note
            </button>

            <button
              type="button"
              onClick={handleParseNote}
              disabled={parsingNote || !rawNote.trim()}
              className="inline-flex items-center gap-2 rounded-lg bg-[#3F5B3C] px-4 py-2 text-xs font-bold text-[#FFFDF9] hover:bg-[#32492F] disabled:opacity-45 whitespace-nowrap"
            >
              {parsingNote ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <Wand2 className="h-4 w-4" aria-hidden="true" />
              )}
              <span>{parsingNote ? 'Parsing & Categorizing...' : 'Parse & Categorize Items'}</span>
            </button>
          </div>

          {parsedItems.length > 0 && (
            <div className="pt-4 border-t border-[#E5DDD0] space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h4 className="text-sm font-bold text-[#241F1A]">
                  Detected Items ({parsedItems.filter((i) => i.selected).length} selected)
                </h4>
                <button
                  type="button"
                  onClick={handleAddParsedItems}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#3F5B3C] px-4 py-2 text-xs font-bold text-[#FFFDF9] hover:bg-[#32492F]"
                >
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  <span>Add Selected to Checklist</span>
                </button>
              </div>

              <div className="divide-y divide-[#E5DDD0] rounded-lg border border-[#E5DDD0] overflow-hidden">
                {parsedItems.map((item, idx) => (
                  <label
                    key={`${item.name}-${idx}`}
                    className="flex items-center justify-between gap-3 px-4 py-3 bg-[#FAF7F2]/60 hover:bg-[#FAF7F2] cursor-pointer text-xs sm:text-sm"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <input
                        type="checkbox"
                        checked={item.selected}
                        onChange={() =>
                          setParsedItems((prev) =>
                            prev.map((p, i) => (i === idx ? { ...p, selected: !p.selected } : p))
                          )
                        }
                        className="h-4 w-4 rounded border-[#D4C8B8] accent-[#3F5B3C]"
                      />
                      <div className="min-w-0">
                        <p className="font-bold text-[#241F1A] truncate">{item.name}</p>
                        <p className="text-xs text-[#6B6054]">
                          {item.category} · {item.cycle === 'weekly' ? 'Weekly' : 'Monthly'} ·{' '}
                          {item.location}
                          {item.notes ? ` · ${item.notes}` : ''}
                        </p>
                      </div>
                    </div>
                    <span className="font-bold tabular-nums text-[#241F1A] whitespace-nowrap">
                      {item.quantity} {item.unit}
                    </span>
                  </label>
                ))}
              </div>
            </div>
          )}
        </section>
      )}

      {/* TAB 2: Receipt & Pantry Photo Scanner */}
      {activeTab === 'scanner' && (
        <section className="rounded-xl border border-[#E5DDD0] bg-[#FFFDF9] p-5 sm:p-6 space-y-5">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h3 className="text-base font-bold text-[#241F1A]">
                Receipt &amp; Pantry Shelf Photo Scanner
              </h3>
              <p className="mt-1 text-xs text-[#6B6054]">
                Take a photo on Android or upload an image. Receipt mode checks off bought items
                and restocks your inventory; Pantry mode detects visible items on your shelves.
              </p>
            </div>

            <div className="inline-flex rounded-lg border border-[#D4C8B8] bg-[#FAF7F2] p-1 self-start sm:self-auto">
              <button
                type="button"
                onClick={() => {
                  setScanMode('receipt');
                  setScannedItems([]);
                  setScanSummary(null);
                }}
                className={`rounded-md px-3 py-1.5 text-xs font-bold whitespace-nowrap ${
                  scanMode === 'receipt'
                    ? 'bg-[#3F5B3C] text-[#FFFDF9]'
                    : 'text-[#6B6054] hover:text-[#241F1A]'
                }`}
              >
                Grocery Receipt
              </button>
              <button
                type="button"
                onClick={() => {
                  setScanMode('pantry');
                  setScannedItems([]);
                  setScanSummary(null);
                }}
                className={`rounded-md px-3 py-1.5 text-xs font-bold whitespace-nowrap ${
                  scanMode === 'pantry'
                    ? 'bg-[#3F5B3C] text-[#FFFDF9]'
                    : 'text-[#6B6054] hover:text-[#241F1A]'
                }`}
              >
                Fridge / Pantry Shelf
              </button>
            </div>
          </div>

          <div className="rounded-xl border border-dashed border-[#D4C8B8] bg-[#FAF7F2] p-6 text-center space-y-3">
            {photoPreviewUrl && (
              <img
                src={photoPreviewUrl}
                alt="Uploaded grocery photo preview"
                className="mx-auto max-h-56 rounded-lg border border-[#E5DDD0] object-contain"
              />
            )}

            <div className="flex flex-wrap justify-center gap-2.5">
              <button
                type="button"
                disabled={scanningPhoto}
                onClick={() => cameraInputRef.current?.click()}
                className="inline-flex items-center gap-2 rounded-lg bg-[#3F5B3C] px-4 py-2.5 text-xs font-bold text-[#FFFDF9] hover:bg-[#32492F] disabled:opacity-45"
              >
                {scanningPhoto ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Camera className="h-4 w-4" aria-hidden="true" />
                )}
                <span>
                  {scanningPhoto
                    ? 'Scanning Photo...'
                    : scanMode === 'receipt'
                    ? 'Take Receipt Photo'
                    : 'Take Pantry Photo'}
                </span>
              </button>

              <button
                type="button"
                disabled={scanningPhoto}
                onClick={() => galleryInputRef.current?.click()}
                className="inline-flex items-center gap-2 rounded-lg border border-[#D4C8B8] bg-[#FFFDF9] px-4 py-2.5 text-xs font-bold text-[#241F1A] hover:border-[#3F5B3C] hover:text-[#3F5B3C] disabled:opacity-45"
              >
                <Upload className="h-4 w-4" aria-hidden="true" />
                <span>Choose from Gallery</span>
              </button>
            </div>

            {/* Two separate inputs: the capture input opens the camera directly, while a plain
                image input opens the photo picker so existing gallery photos are reachable. */}
            <input
              ref={cameraInputRef}
              type="file"
              accept="image/*"
              capture="environment"
              onChange={handlePhotoSelected}
              className="hidden"
            />
            <input
              ref={galleryInputRef}
              type="file"
              accept="image/*"
              onChange={handlePhotoSelected}
              className="hidden"
            />
            <p className="text-[11px] text-[#6B6054]">
              Take a new photo, or pick a receipt or shelf photo already saved on this phone. JPG,
              PNG, and WebP are supported.
            </p>
          </div>

          {scanSummary && (
            <p className="text-xs font-semibold text-[#3F5B3C] bg-[#3F5B3C]/10 rounded-lg px-3.5 py-2.5">
              {scanSummary}
            </p>
          )}

          {scannedItems.length > 0 && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h4 className="text-sm font-bold text-[#241F1A]">
                  Detected Items ({scannedItems.filter((i) => i.selected).length} selected)
                </h4>
                <button
                  type="button"
                  onClick={handleApplyScannedPhoto}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#3F5B3C] px-4 py-2 text-xs font-bold text-[#FFFDF9] hover:bg-[#32492F]"
                >
                  <Check className="h-4 w-4" aria-hidden="true" />
                  <span>
                    {scanMode === 'receipt'
                      ? 'Verify Groceries & Restock Inventory'
                      : 'Update Home Inventory Stock'}
                  </span>
                </button>
              </div>

              <div className="divide-y divide-[#E5DDD0] rounded-lg border border-[#E5DDD0] overflow-hidden">
                {scannedItems.map((item, idx) => (
                  <label
                    key={`${item.name}-${idx}`}
                    className="flex items-center justify-between gap-3 px-4 py-3 bg-[#FAF7F2]/60 hover:bg-[#FAF7F2] cursor-pointer text-xs sm:text-sm"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <input
                        type="checkbox"
                        checked={item.selected}
                        onChange={() =>
                          setScannedItems((prev) =>
                            prev.map((p, i) => (i === idx ? { ...p, selected: !p.selected } : p))
                          )
                        }
                        className="h-4 w-4 rounded border-[#D4C8B8] accent-[#3F5B3C]"
                      />
                      <div className="min-w-0">
                        <p className="font-bold text-[#241F1A] truncate">{item.name}</p>
                        <p className="text-xs text-[#6B6054]">
                          {item.category} · {item.location} · {item.cycle}
                          {item.looksLow ? ' · Looks low' : ''}
                        </p>
                      </div>
                    </div>
                    <span className="font-bold tabular-nums text-[#241F1A] whitespace-nowrap">
                      {item.quantity} {item.unit}
                    </span>
                  </label>
                ))}
              </div>
            </div>
          )}
        </section>
      )}

      {/* TAB 3: Bulk Auto-Categorization */}
      {activeTab === 'categorize' && (
        <section className="rounded-xl border border-[#E5DDD0] bg-[#FFFDF9] p-5 sm:p-6 space-y-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h3 className="text-base font-bold text-[#241F1A]">
                Auto-Categorize Existing Lists
              </h3>
              <p className="mt-1 text-xs text-[#6B6054]">
                Review your current Grocery Checklist or Home Inventory and automatically fix
                aisle categories, storage locations, and weekly/monthly cycles.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <div className="inline-flex rounded-lg border border-[#D4C8B8] bg-[#FAF7F2] p-1">
                <button
                  type="button"
                  onClick={() => {
                    setCatTarget('grocery');
                    setCatSuggestions([]);
                  }}
                  className={`rounded-md px-3 py-1.5 text-xs font-bold whitespace-nowrap ${
                    catTarget === 'grocery'
                      ? 'bg-[#3F5B3C] text-[#FFFDF9]'
                      : 'text-[#6B6054] hover:text-[#241F1A]'
                  }`}
                >
                  Grocery List ({groceryItems.length})
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setCatTarget('inventory');
                    setCatSuggestions([]);
                  }}
                  className={`rounded-md px-3 py-1.5 text-xs font-bold whitespace-nowrap ${
                    catTarget === 'inventory'
                      ? 'bg-[#3F5B3C] text-[#FFFDF9]'
                      : 'text-[#6B6054] hover:text-[#241F1A]'
                  }`}
                >
                  Home Inventory ({inventoryItems.length})
                </button>
              </div>

              <button
                type="button"
                disabled={categorizingBatch}
                onClick={handleRunBatchCategorize}
                className="inline-flex items-center gap-2 rounded-lg bg-[#3F5B3C] px-4 py-2 text-xs font-bold text-[#FFFDF9] hover:bg-[#32492F] disabled:opacity-45 whitespace-nowrap"
              >
                {categorizingBatch ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Tags className="h-4 w-4" aria-hidden="true" />
                )}
                <span>{categorizingBatch ? 'Analyzing Items...' : 'Analyze Categories'}</span>
              </button>
            </div>
          </div>

          {diffPreviewRows.length > 0 && (
            <div className="pt-3 border-t border-[#E5DDD0] space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-bold text-[#241F1A]">
                  {changedCount > 0
                    ? `${changedCount} suggested update${changedCount === 1 ? '' : 's'} found`
                    : 'All items are already neatly categorized!'}
                </p>
                {changedCount > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      onApplyBatchCategorization(catTarget, catSuggestions);
                      setCatSuggestions([]);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#3F5B3C] px-4 py-2 text-xs font-bold text-[#FFFDF9] hover:bg-[#32492F]"
                  >
                    <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                    <span>Apply All Suggested Categories</span>
                  </button>
                )}
              </div>

              <div className="overflow-x-auto rounded-lg border border-[#E5DDD0]">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-[#E5DDD0] bg-[#FAF7F2] font-bold text-[#6B6054]">
                      <th className="py-2.5 px-3">Item</th>
                      <th className="py-2.5 px-3">Current</th>
                      <th className="py-2.5 px-3">AI Suggested</th>
                      <th className="py-2.5 px-3 text-right">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E5DDD0]">
                    {diffPreviewRows.map((row) => (
                      <tr key={row.id} className={row.changed ? 'bg-[#FAF7F2]' : ''}>
                        <td className="py-2.5 px-3 font-bold text-[#241F1A]">{row.name}</td>
                        <td className="py-2.5 px-3 text-[#6B6054]">
                          {row.currentCategory} · {row.currentExtra}
                        </td>
                        <td className="py-2.5 px-3 font-semibold text-[#241F1A]">
                          {row.category} · {row.proposedExtra}
                        </td>
                        <td className="py-2.5 px-3 text-right font-bold">
                          {row.changed ? (
                            <span className="text-[#A96018]">Update</span>
                          ) : (
                            <span className="text-[#3F5B3C]">Matched</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </section>
      )}

      {/* TAB 4: Cook-With-What-You-Have Meal Ideas */}
      {activeTab === 'meals' && (
        <section className="rounded-xl border border-[#E5DDD0] bg-[#FFFDF9] p-5 sm:p-6 space-y-5">
          <div>
            <h3 className="text-base font-bold text-[#241F1A]">
              Cook With Your Current Home Inventory
            </h3>
            <p className="mt-1 text-xs text-[#6B6054]">
              You currently have <span className="font-bold text-[#241F1A]">{inStockCount}</span>{' '}
              in-stock items in your Home Inventory. Generate practical meals and send any missing
              ingredients directly to your Weekly list.
            </p>
          </div>

          <div className="flex flex-col sm:flex-row gap-2.5">
            <input
              type="text"
              value={mealPref}
              onChange={(e) => setMealPref(e.target.value)}
              placeholder="Optional preference: e.g., quick 20-minute dinner, vegetarian, high-protein breakfast..."
              className="flex-1 rounded-lg border border-[#D4C8B8] bg-[#FAF7F2] px-3.5 py-2 text-sm text-[#241F1A] focus:border-[#3F5B3C] focus:bg-[#FFFDF9]"
            />
            <button
              type="button"
              disabled={loadingMeals || inStockCount === 0}
              onClick={handleGenerateMeals}
              className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#3F5B3C] px-4 py-2 text-xs font-bold text-[#FFFDF9] hover:bg-[#32492F] disabled:opacity-45 whitespace-nowrap"
            >
              {loadingMeals ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <ChefHat className="h-4 w-4" aria-hidden="true" />
              )}
              <span>{loadingMeals ? 'Finding Meal Ideas...' : 'Suggest Meals'}</span>
            </button>
          </div>

          {meals.length > 0 && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2">
              {meals.map((meal, idx) => (
                <div
                  key={`${meal.title}-${idx}`}
                  className="rounded-xl border border-[#E5DDD0] bg-[#FAF7F2] p-4 flex flex-col justify-between gap-3"
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <h4 className="text-sm font-bold text-[#241F1A]">{meal.title}</h4>
                      <span className="text-xs font-bold tabular-nums text-[#6B6054] whitespace-nowrap">
                        {meal.prepMinutes} min
                      </span>
                    </div>
                    <p className="mt-1.5 text-xs text-[#6B6054] leading-relaxed">{meal.summary}</p>

                    <div className="mt-3 space-y-1.5 text-xs">
                      <p className="text-[#3F5B3C]">
                        <span className="font-bold">In your kitchen:</span>{' '}
                        {meal.usesFromInventory.join(', ')}
                      </p>
                      {meal.missingIngredients.length > 0 ? (
                        <p className="text-[#A96018]">
                          <span className="font-bold">Missing:</span>{' '}
                          {meal.missingIngredients
                            .map((m) => `${m.name} (${m.quantity} ${m.unit})`)
                            .join(', ')}
                        </p>
                      ) : (
                        <p className="font-bold text-[#3F5B3C]">
                          Ready to cook — all ingredients in stock!
                        </p>
                      )}
                    </div>
                  </div>

                  {meal.missingIngredients.length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        for (const m of meal.missingIngredients) {
                          onAddGroceryItem({
                            name: m.name,
                            category: m.category,
                            cycle: 'weekly',
                            quantity: Math.max(MIN_GROCERY_QTY, m.quantity),
                            unit: m.unit || 'pcs',
                            isStaple: false,
                            notes: `For ${meal.title}`,
                          });
                        }
                      }}
                      className="self-start inline-flex items-center gap-1.5 rounded-lg border border-[#D4C8B8] bg-[#FFFDF9] px-3 py-1.5 text-xs font-bold text-[#241F1A] hover:border-[#3F5B3C] hover:text-[#3F5B3C]"
                    >
                      <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Add Missing to Weekly List</span>
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* TAB 5: Smart Restock Predictions + Recipe-to-Grocery Diff */}
      {activeTab === 'restock_recipe' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {/* Smart Restock Predictor */}
          <section className="rounded-xl border border-[#E5DDD0] bg-[#FFFDF9] p-5 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-base font-bold text-[#241F1A] flex items-center gap-2">
                  <TrendingUp className="h-4 w-4 text-[#3F5B3C]" aria-hidden="true" />
                  <span>Smart Restock Predictions</span>
                </h3>
                <p className="mt-1 text-xs text-[#6B6054]">
                  Reviews your Verification History and Home Inventory to spot items you may forget
                  before running out.
                </p>
              </div>
              <button
                type="button"
                disabled={loadingRestock}
                onClick={handleFetchRestock}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#3F5B3C] px-3.5 py-2 text-xs font-bold text-[#FFFDF9] hover:bg-[#32492F] disabled:opacity-45 whitespace-nowrap shrink-0"
              >
                {loadingRestock ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                <span>{loadingRestock ? 'Analyzing...' : 'Predict Restocks'}</span>
              </button>
            </div>

            {restockHeadline && (
              <p className="text-xs font-semibold text-[#3F5B3C] bg-[#3F5B3C]/10 rounded-lg px-3 py-2">
                {restockHeadline}
              </p>
            )}

            {restockRecs.length > 0 && (
              <div className="divide-y divide-[#E5DDD0] rounded-lg border border-[#E5DDD0] overflow-hidden">
                {restockRecs.map((rec, idx) => (
                  <div
                    key={`${rec.name}-${idx}`}
                    className="flex items-center justify-between gap-3 px-3.5 py-3 bg-[#FAF7F2]/60 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="font-bold text-[#241F1A]">
                        {rec.name} ·{' '}
                        <span className="tabular-nums">
                          {rec.quantity} {rec.unit}
                        </span>
                      </p>
                      <p className="text-[#6B6054] mt-0.5">
                        {rec.category} · {rec.cycle} — {rec.reason}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        onAddGroceryItem({
                          name: rec.name,
                          category: rec.category,
                          cycle: rec.cycle,
                          quantity: Math.max(MIN_GROCERY_QTY, rec.quantity),
                          unit: rec.unit || 'pcs',
                          isStaple: true,
                          notes: rec.reason,
                        });
                        setRestockRecs((prev) => prev.filter((_, i) => i !== idx));
                      }}
                      className="rounded-md border border-[#D4C8B8] bg-[#FFFDF9] px-2.5 py-1.5 font-bold text-[#241F1A] hover:border-[#3F5B3C] hover:text-[#3F5B3C] whitespace-nowrap shrink-0"
                    >
                      Add
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Recipe-to-Grocery Diff */}
          <section className="rounded-xl border border-[#E5DDD0] bg-[#FFFDF9] p-5 space-y-4">
            <div>
              <h3 className="text-base font-bold text-[#241F1A] flex items-center gap-2">
                <BookOpen className="h-4 w-4 text-[#3F5B3C]" aria-hidden="true" />
                <span>Recipe-to-Grocery Diff</span>
              </h3>
              <p className="mt-1 text-xs text-[#6B6054]">
                Paste any recipe or ingredient list. AI checks what you already have at home and
                lists only the missing items to buy.
              </p>
            </div>

            <textarea
              rows={4}
              value={recipeInput}
              onChange={(e) => setRecipeInput(e.target.value)}
              placeholder="Paste recipe ingredients here (e.g., Spinach Chicken Curry: 500g chicken breast, 2 bunches spinach, 3 roma tomatoes, 1 can coconut milk, 1 pack garlic, garam masala)..."
              className="w-full rounded-lg border border-[#D4C8B8] bg-[#FAF7F2] px-3 py-2 text-xs sm:text-sm text-[#241F1A] focus:border-[#3F5B3C] focus:bg-[#FFFDF9]"
            />

            <button
              type="button"
              disabled={loadingRecipe || !recipeInput.trim()}
              onClick={handleAnalyzeRecipe}
              className="inline-flex items-center gap-2 rounded-lg bg-[#3F5B3C] px-4 py-2 text-xs font-bold text-[#FFFDF9] hover:bg-[#32492F] disabled:opacity-45"
            >
              {loadingRecipe ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <BookOpen className="h-4 w-4" aria-hidden="true" />
              )}
              <span>{loadingRecipe ? 'Checking Home Inventory...' : 'Find Missing Ingredients'}</span>
            </button>

            {recipeDiff && (
              <div className="pt-3 border-t border-[#E5DDD0] space-y-3 text-xs">
                <h4 className="text-sm font-bold text-[#241F1A]">{recipeDiff.recipeTitle}</h4>

                {recipeDiff.alreadyInStock.length > 0 && (
                  <p className="text-[#3F5B3C]">
                    <span className="font-bold">Already in Home Inventory:</span>{' '}
                    {recipeDiff.alreadyInStock.join(', ')}
                  </p>
                )}

                {recipeDiff.missingToBuy.length === 0 ? (
                  <p className="font-bold text-[#3F5B3C]">
                    You already have every ingredient in stock!
                  </p>
                ) : (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-[#A96018]">
                        Missing to Buy ({recipeDiff.missingToBuy.length})
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          for (const item of recipeDiff.missingToBuy) {
                            onAddGroceryItem({
                              name: item.name,
                              category: item.category,
                              cycle: 'weekly',
                              quantity: Math.max(MIN_GROCERY_QTY, item.quantity),
                              unit: item.unit || 'pcs',
                              isStaple: false,
                              notes: item.notes || `For ${recipeDiff.recipeTitle}`,
                            });
                          }
                          setRecipeDiff(null);
                          setRecipeInput('');
                        }}
                        className="inline-flex items-center gap-1 rounded-lg bg-[#3F5B3C] px-3 py-1.5 font-bold text-[#FFFDF9] hover:bg-[#32492F]"
                      >
                        <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Add All Missing to Weekly List</span>
                      </button>
                    </div>
                    <div className="divide-y divide-[#E5DDD0] rounded-lg border border-[#E5DDD0]">
                      {recipeDiff.missingToBuy.map((item, idx) => (
                        <div
                          key={`${item.name}-${idx}`}
                          className="flex items-center justify-between px-3 py-2 bg-[#FAF7F2]/60"
                        >
                          <div>
                            <span className="font-bold text-[#241F1A]">{item.name}</span>
                            <span className="text-[#6B6054]"> · {item.category}</span>
                          </div>
                          <span className="font-bold tabular-nums text-[#241F1A]">
                            {item.quantity} {item.unit}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
