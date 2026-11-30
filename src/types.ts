export type VerificationCycle = 'weekly' | 'monthly';

export type GroceryCategory =
  | 'Produce'
  | 'Dairy & Eggs'
  | 'Pantry & Grains'
  | 'Proteins'
  | 'Beverages'
  | 'Household';

export type StorageLocation = 'Pantry' | 'Fridge' | 'Freezer' | 'Household';

export type ActiveView = 'checklist' | 'inventory' | 'history' | 'export';

export type StockStatus = 'out' | 'low' | 'in_stock';

export interface GroceryItem {
  id: string;
  name: string;
  category: GroceryCategory;
  cycle: VerificationCycle;
  quantity: number;
  unit: string;
  checked: boolean;
  isStaple: boolean;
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
  restockCycle: VerificationCycle;
  lastVerifiedAt: string;
  notes?: string;
}

export interface VerificationSnapshotItem {
  name: string;
  category: GroceryCategory;
  quantity: number;
  unit: string;
  verified: boolean;
  isStaple: boolean;
}

export interface VerificationLog {
  id: string;
  cycle: VerificationCycle;
  periodLabel: string;
  completedAt: string;
  totalItems: number;
  verifiedCount: number;
  restockedToInventoryCount: number;
  itemsSnapshot: VerificationSnapshotItem[];
}

export interface AppSettings {
  autoSyncLowStock: boolean;
  confirmOnExit: boolean;
  activeCycle: VerificationCycle;
}

export interface ToastMessage {
  id: string;
  message: string;
  tone: 'olive' | 'ochre' | 'terracotta' | 'neutral';
}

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
  'bottle',
  'box',
  'bag',
  'dozen',
  'bunch',
  'roll',
];

export function getStockStatus(item: Pick<InventoryItem, 'currentQty' | 'minQty'>): StockStatus {
  if (item.currentQty <= 0) return 'out';
  if (item.currentQty < item.minQty) return 'low';
  return 'in_stock';
}
