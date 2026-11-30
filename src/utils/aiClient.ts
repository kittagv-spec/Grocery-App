import {
  CycleType,
  GroceryCategory,
  GroceryItem,
  InventoryItem,
  StorageLocation,
  VerificationLog,
} from '../types/ledger';

export interface CategorizeItemResult {
  cleanName: string;
  category: GroceryCategory;
  location: StorageLocation;
  unit: string;
  cycle: CycleType;
  suggestedMinQty: number;
  reason?: string;
}

export interface BatchCategorizeSuggestion {
  id: string;
  name: string;
  category: GroceryCategory;
  location: StorageLocation;
  cycle: CycleType;
}

export interface ParsedGroceryItem {
  name: string;
  category: GroceryCategory;
  location: StorageLocation;
  quantity: number;
  unit: string;
  cycle: CycleType;
  isStaple: boolean;
  notes?: string;
}

export interface ScannedPhotoItem {
  name: string;
  category: GroceryCategory;
  location: StorageLocation;
  quantity: number;
  unit: string;
  cycle: CycleType;
  looksLow?: boolean;
}

export interface MealIdea {
  title: string;
  prepMinutes: number;
  summary: string;
  usesFromInventory: string[];
  missingIngredients: Array<{
    name: string;
    quantity: number;
    unit: string;
    category: GroceryCategory;
  }>;
}

export interface RestockRecommendation {
  name: string;
  category: GroceryCategory;
  quantity: number;
  unit: string;
  cycle: CycleType;
  reason: string;
}

export interface RecipeDiffResult {
  recipeTitle: string;
  alreadyInStock: string[];
  missingToBuy: Array<{
    name: string;
    quantity: number;
    unit: string;
    category: GroceryCategory;
    notes?: string;
  }>;
}

const API_BASE = (import.meta.env.VITE_API_BASE_URL ?? '').replace(/\/+$/, '');

async function postJson<T>(url: string, body: unknown): Promise<T> {
  const targetUrl = API_BASE ? `${API_BASE}${url}` : url;
  const res = await fetch(targetUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const payload = await res.json().catch(() => ({}));
  if (!res.ok) {
    const errMsg =
      typeof payload?.error === 'string'
        ? payload.error
        : `Request failed with status ${res.status}`;
    throw new Error(errMsg);
  }
  return payload as T;
}

export function aiCategorizeItem(name: string): Promise<CategorizeItemResult> {
  return postJson<CategorizeItemResult>('/api/ai/categorize', { name });
}

export function aiCategorizeBatch(
  items: Array<{ id: string; name: string; currentCategory: string }>
): Promise<{ suggestions: BatchCategorizeSuggestion[] }> {
  return postJson<{ suggestions: BatchCategorizeSuggestion[] }>('/api/ai/categorize-batch', {
    items,
  });
}

export function aiParseNaturalList(
  text: string,
  defaultCycle: CycleType
): Promise<{ items: ParsedGroceryItem[] }> {
  return postJson<{ items: ParsedGroceryItem[] }>('/api/ai/parse-list', {
    text,
    defaultCycle,
  });
}

export function aiScanPhoto(
  imageBase64: string,
  mimeType: string,
  scanMode: 'receipt' | 'pantry'
): Promise<{ summary: string; items: ScannedPhotoItem[] }> {
  return postJson<{ summary: string; items: ScannedPhotoItem[] }>('/api/ai/scan-photo', {
    imageBase64,
    mimeType,
    scanMode,
  });
}

export function aiSuggestMeals(
  inventory: InventoryItem[],
  preference: string
): Promise<{ meals: MealIdea[] }> {
  const inStock = inventory
    .filter((i) => i.currentQty > 0)
    .map((i) => ({
      name: i.name,
      currentQty: i.currentQty,
      unit: i.unit,
      location: i.location,
      category: i.category,
    }));
  return postJson<{ meals: MealIdea[] }>('/api/ai/meal-ideas', {
    inventory: inStock,
    preference,
  });
}

export function aiGetRestockInsights(
  inventory: InventoryItem[],
  groceryItems: GroceryItem[],
  historyLogs: VerificationLog[]
): Promise<{ headline: string; recommendations: RestockRecommendation[] }> {
  return postJson<{ headline: string; recommendations: RestockRecommendation[] }>(
    '/api/ai/restock-insights',
    {
      inventory: inventory.map((i) => ({
        name: i.name,
        currentQty: i.currentQty,
        minQty: i.minQty,
        unit: i.unit,
        restockCycle: i.restockCycle,
      })),
      groceryItems: groceryItems.map((g) => ({
        name: g.name,
        cycle: g.cycle,
        checked: g.checked,
      })),
      historyLogs: historyLogs.slice(0, 6).map((l) => ({
        cycle: l.cycle,
        periodLabel: l.periodLabel,
        items: l.itemsSnapshot.map((s) => `${s.name} (${s.quantity} ${s.unit})`),
      })),
    }
  );
}

export function aiRecipeDiff(
  recipeText: string,
  inventory: InventoryItem[]
): Promise<RecipeDiffResult> {
  return postJson<RecipeDiffResult>('/api/ai/recipe-diff', {
    recipeText,
    inventory: inventory
      .filter((i) => i.currentQty > 0)
      .map((i) => ({ name: i.name, currentQty: i.currentQty, unit: i.unit })),
  });
}
