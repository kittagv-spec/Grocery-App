export type CycleType = 'weekly' | 'monthly';

export type GroceryCategory =
  | 'Produce'
  | 'Dairy & Eggs'
  | 'Pantry & Grains'
  | 'Proteins'
  | 'Beverages'
  | 'Household';

export type StorageLocation = 'Pantry' | 'Fridge' | 'Freezer' | 'Household';

export type StockStatus = 'out' | 'low' | 'ok';

/** Why a grocery item is parked outside the current buying cycle. */
export type DeferReason = 'not-needed' | 'seasonal';

/** Smallest quantity the app accepts for a grocery or par amount, so 0.5 kg / 0.5 L work. */
export const MIN_GROCERY_QTY = 0.5;

export const DEFER_REASONS: { value: DeferReason; label: string; short: string }[] = [
  { value: 'not-needed', label: 'Not needed this cycle', short: 'Not needed now' },
  { value: 'seasonal', label: 'Seasonal / festival only', short: 'Seasonal' },
];

export function getDeferLabel(reason: DeferReason): string {
  return DEFER_REASONS.find((option) => option.value === reason)?.short ?? 'Not needed now';
}

export type ActiveView = 'checklist' | 'inventory' | 'ai' | 'history' | 'export';

export type ExportScope = 'remaining' | 'full_checklist' | 'inventory';

export type ExportCycleFilter = 'weekly' | 'monthly' | 'both';

export const GROCERY_CATEGORIES: GroceryCategory[] = [
  'Produce',
  'Dairy & Eggs',
  'Pantry & Grains',
  'Proteins',
  'Beverages',
  'Household',
];

export const STORAGE_LOCATIONS: StorageLocation[] = [
  'Pantry',
  'Fridge',
  'Freezer',
  'Household',
];

export const COMMON_UNITS: string[] = [
  'pcs',
  'kg',
  'g',
  'L',
  'ml',
  'pack',
  'box',
  'bottle',
  'bag',
  'bunch',
  'dozen',
  'can',
  'jar',
  'roll',
];

export interface GroceryItem {
  id: string;
  name: string;
  category: GroceryCategory;
  cycle: CycleType;
  quantity: number;
  unit: string;
  checked: boolean;
  isStaple: boolean;
  /** Set aside: kept in the ledger but skipped by verification, counts and exports. */
  deferred?: DeferReason;
  linkedInventoryId?: string;
  notes?: string;
  updatedAt: string;
}

export interface InventoryItem {
  id: string;
  name: string;
  category: GroceryCategory;
  location: StorageLocation;
  currentQty: number;
  minQty: number;
  unit: string;
  restockCycle: CycleType;
  lastVerifiedAt: string;
}

export interface VerificationItemSnapshot {
  name: string;
  category: GroceryCategory;
  quantity: number;
  unit: string;
  verified: boolean;
}

export interface VerificationLog {
  id: string;
  cycle: CycleType;
  periodLabel: string;
  completedAt: string;
  totalItems: number;
  verifiedCount: number;
  restockedToInventoryCount: number;
  itemsSnapshot: VerificationItemSnapshot[];
}

export interface CachedItemMemory {
  key: string; // normalized lowercase name
  name: string;
  category: GroceryCategory;
  unit: string;
  defaultCycle: CycleType;
  defaultLocation: StorageLocation;
  defaultMinQty: number;
  timesUsed: number;
  lastUsedAt: string;
}

export interface AppSettings {
  autoSyncLowStock: boolean;
  confirmOnExit: boolean;
  activeCycle: CycleType;
  preferredFolderPath: string;
  lastFolderSyncAt: string | null;
}

export interface LedgerSnapshot {
  version: number;
  /** Version of the bundled starter list this snapshot was saved with. */
  seedVersion?: number;
  exportedAt: string;
  groceryItems: GroceryItem[];
  inventoryItems: InventoryItem[];
  verificationLogs: VerificationLog[];
  itemMemory: CachedItemMemory[];
  settings: AppSettings;
}

export interface ToastMessage {
  id: string;
  title: string;
  detail?: string;
  tone: 'olive' | 'ochre' | 'terracotta' | 'neutral';
}

export function getStockStatus(item: Pick<InventoryItem, 'currentQty' | 'minQty'>): StockStatus {
  if (item.currentQty <= 0) return 'out';
  if (item.currentQty < item.minQty) return 'low';
  return 'ok';
}

export function normalizeItemKey(name: string): string {
  return name.trim().toLowerCase().replace(/\s+/g, ' ');
}

export function getCurrentPeriodLabel(cycle: CycleType, date = new Date()): string {
  if (cycle === 'monthly') {
    return date.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
  }
  const start = new Date(date);
  const day = start.getDay();
  const diffToMonday = day === 0 ? -6 : 1 - day;
  start.setDate(start.getDate() + diffToMonday);
  return `Week of ${start.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  })}`;
}
