import {
  AppSettings,
  CachedItemMemory,
  GroceryItem,
  InventoryItem,
  VerificationLog,
  normalizeItemKey,
} from '../types/ledger';
import { SEED_GROCERY_ITEMS } from './seedGroceryList';

export { SEED_GROCERY_ITEMS };

const nowIso = new Date().toISOString();

/** Bump when the bundled starter list changes so saved ledgers pick it up once. */
export const SEED_VERSION = 2;

export const INITIAL_SETTINGS: AppSettings = {
  autoSyncLowStock: true,
  confirmOnExit: true,
  activeCycle: 'weekly',
  preferredFolderPath: 'Documents/Grocery',
  lastFolderSyncAt: null,
};

export const SEED_INVENTORY_ITEMS: InventoryItem[] = [
  {
    id: 'inv-sona-masuri-rice',
    name: 'Sona Masuri rice',
    category: 'Pantry & Grains',
    location: 'Pantry',
    currentQty: 3,
    minQty: 5,
    unit: 'kg',
    restockCycle: 'monthly',
    lastVerifiedAt: nowIso,
  },
  {
    id: 'inv-toor-dal',
    name: 'Toor dal',
    category: 'Pantry & Grains',
    location: 'Pantry',
    currentQty: 1,
    minQty: 2,
    unit: 'kg',
    restockCycle: 'monthly',
    lastVerifiedAt: nowIso,
  },
  {
    id: 'inv-groundnut-oil',
    name: 'Groundnut oil',
    category: 'Pantry & Grains',
    location: 'Pantry',
    currentQty: 1,
    minQty: 1,
    unit: 'L',
    restockCycle: 'monthly',
    lastVerifiedAt: nowIso,
  },
  {
    id: 'inv-coconut-oil',
    name: 'Coconut oil',
    category: 'Pantry & Grains',
    location: 'Pantry',
    currentQty: 0.5,
    minQty: 1,
    unit: 'L',
    restockCycle: 'monthly',
    lastVerifiedAt: nowIso,
  },
  {
    id: 'inv-mustard-seeds',
    name: 'Mustard seeds',
    category: 'Pantry & Grains',
    location: 'Pantry',
    currentQty: 0,
    minQty: 100,
    unit: 'g',
    restockCycle: 'monthly',
    lastVerifiedAt: nowIso,
  },
  {
    id: 'inv-turmeric-powder',
    name: 'Turmeric powder',
    category: 'Pantry & Grains',
    location: 'Pantry',
    currentQty: 100,
    minQty: 100,
    unit: 'g',
    restockCycle: 'monthly',
    lastVerifiedAt: nowIso,
  },
  {
    id: 'inv-sambar-powder',
    name: 'Sambar powder',
    category: 'Pantry & Grains',
    location: 'Pantry',
    currentQty: 100,
    minQty: 250,
    unit: 'g',
    restockCycle: 'monthly',
    lastVerifiedAt: nowIso,
  },
  {
    id: 'inv-ghee',
    name: 'Ghee',
    category: 'Pantry & Grains',
    location: 'Pantry',
    currentQty: 1,
    minQty: 1,
    unit: 'jar',
    restockCycle: 'monthly',
    lastVerifiedAt: nowIso,
  },
  {
    id: 'inv-idli-podi',
    name: 'Idli podi',
    category: 'Pantry & Grains',
    location: 'Pantry',
    currentQty: 1,
    minQty: 1,
    unit: 'jar',
    restockCycle: 'monthly',
    lastVerifiedAt: nowIso,
  },
  {
    id: 'inv-filter-coffee',
    name: 'Filter coffee powder',
    category: 'Beverages',
    location: 'Pantry',
    currentQty: 250,
    minQty: 250,
    unit: 'g',
    restockCycle: 'monthly',
    lastVerifiedAt: nowIso,
  },
  {
    id: 'inv-onion',
    name: 'Onion',
    category: 'Produce',
    location: 'Pantry',
    currentQty: 2,
    minQty: 2,
    unit: 'kg',
    restockCycle: 'weekly',
    lastVerifiedAt: nowIso,
  },
  {
    id: 'inv-tomato',
    name: 'Tomato',
    category: 'Produce',
    location: 'Fridge',
    currentQty: 1,
    minQty: 2,
    unit: 'kg',
    restockCycle: 'weekly',
    lastVerifiedAt: nowIso,
  },
  {
    id: 'inv-curry-leaves',
    name: 'Curry leaves',
    category: 'Produce',
    location: 'Fridge',
    currentQty: 1,
    minQty: 1,
    unit: 'bunch',
    restockCycle: 'weekly',
    lastVerifiedAt: nowIso,
  },
  {
    id: 'inv-coriander-leaves',
    name: 'Coriander leaves',
    category: 'Produce',
    location: 'Fridge',
    currentQty: 0,
    minQty: 1,
    unit: 'bunch',
    restockCycle: 'weekly',
    lastVerifiedAt: nowIso,
  },
  {
    id: 'inv-fresh-milk',
    name: 'Milk',
    category: 'Dairy & Eggs',
    location: 'Fridge',
    currentQty: 1,
    minQty: 2,
    unit: 'L',
    restockCycle: 'weekly',
    lastVerifiedAt: nowIso,
  },
  {
    id: 'inv-curd',
    name: 'Curd',
    category: 'Dairy & Eggs',
    location: 'Fridge',
    currentQty: 1,
    minQty: 1,
    unit: 'L',
    restockCycle: 'weekly',
    lastVerifiedAt: nowIso,
  },
];

export const SEED_VERIFICATION_LOGS: VerificationLog[] = [
  {
    id: 'log-weekly-prev',
    cycle: 'weekly',
    periodLabel: 'Week of Nov 23, 2026',
    completedAt: '2026-11-28T16:40:00.000Z',
    totalItems: 5,
    verifiedCount: 5,
    restockedToInventoryCount: 4,
    itemsSnapshot: [
      { name: 'Sona Masuri rice', category: 'Pantry & Grains', quantity: 2, unit: 'kg', verified: true },
      { name: 'Toor dal', category: 'Pantry & Grains', quantity: 1, unit: 'kg', verified: true },
      { name: 'Tomato', category: 'Produce', quantity: 2, unit: 'kg', verified: true },
      { name: 'Curry leaves', category: 'Produce', quantity: 1, unit: 'bunch', verified: true },
      { name: 'Curd', category: 'Dairy & Eggs', quantity: 1, unit: 'L', verified: true },
    ],
  },
  {
    id: 'log-monthly-prev',
    cycle: 'monthly',
    periodLabel: 'October 2026',
    completedAt: '2026-10-31T11:15:00.000Z',
    totalItems: 4,
    verifiedCount: 3,
    restockedToInventoryCount: 3,
    itemsSnapshot: [
      { name: 'Groundnut oil', category: 'Pantry & Grains', quantity: 1, unit: 'L', verified: true },
      { name: 'Turmeric powder', category: 'Pantry & Grains', quantity: 100, unit: 'g', verified: true },
      { name: 'Coconut oil', category: 'Pantry & Grains', quantity: 1, unit: 'L', verified: true },
      { name: 'Mango pickle', category: 'Pantry & Grains', quantity: 1, unit: 'jar', verified: false },
    ],
  },
];

export function buildSeedItemMemory(): CachedItemMemory[] {
  const map = new Map<string, CachedItemMemory>();

  for (const inv of SEED_INVENTORY_ITEMS) {
    const key = normalizeItemKey(inv.name);
    map.set(key, {
      key,
      name: inv.name,
      category: inv.category,
      unit: inv.unit,
      defaultCycle: inv.restockCycle,
      defaultLocation: inv.location,
      defaultMinQty: inv.minQty,
      timesUsed: 3,
      lastUsedAt: nowIso,
    });
  }

  for (const groc of SEED_GROCERY_ITEMS) {
    const key = normalizeItemKey(groc.name);
    if (!map.has(key)) {
      map.set(key, {
        key,
        name: groc.name,
        category: groc.category,
        unit: groc.unit,
        defaultCycle: groc.cycle,
        defaultLocation: groc.category === 'Produce' || groc.category === 'Dairy & Eggs' ? 'Fridge' : groc.category === 'Household' ? 'Household' : 'Pantry',
        defaultMinQty: Math.max(1, groc.quantity),
        timesUsed: 2,
        lastUsedAt: nowIso,
      });
    }
  }

  return Array.from(map.values());
}

/**
 * Starter rows from the previous Western sample list. These ids were fixed in the bundle and
 * are never generated for user items, so matching them only removes bundled sample entries.
 */
const LEGACY_SEED_GROCERY_IDS = new Set(
  Array.from({ length: 10 }, (_, index) => `groc-${index + 1}`)
);
const LEGACY_SEED_INVENTORY_IDS = new Set([
  'inv-milk',
  'inv-eggs',
  'inv-spinach',
  'inv-tomatoes',
  'inv-chicken',
  'inv-rice',
  'inv-olive-oil',
  'inv-coffee',
  'inv-oats',
  'inv-dish-soap',
  'inv-paper-towels',
]);

export interface SeedUpdateSummary {
  addedGrocery: number;
  addedInventory: number;
  removedGrocery: number;
  removedInventory: number;
}

/**
 * Moves an older saved ledger onto the current starter list once: bundled sample rows are
 * dropped and every starter item the user does not already have is appended. Items the user
 * added, edited or checked themselves are left exactly as they are.
 */
export function applySeedUpdate(
  groceryItems: GroceryItem[],
  inventoryItems: InventoryItem[]
): {
  groceryItems: GroceryItem[];
  inventoryItems: InventoryItem[];
  summary: SeedUpdateSummary;
} {
  const keptGrocery = groceryItems.filter((item) => !LEGACY_SEED_GROCERY_IDS.has(item.id));
  const keptInventory = inventoryItems.filter((item) => !LEGACY_SEED_INVENTORY_IDS.has(item.id));

  const groceryKeys = new Set(keptGrocery.map((item) => normalizeItemKey(item.name)));
  const inventoryKeys = new Set(keptInventory.map((item) => normalizeItemKey(item.name)));

  const addedGrocery = SEED_GROCERY_ITEMS.filter((item) => {
    const key = normalizeItemKey(item.name);
    if (groceryKeys.has(key)) return false;
    groceryKeys.add(key);
    return true;
  });

  const addedInventory = SEED_INVENTORY_ITEMS.filter((item) => {
    const key = normalizeItemKey(item.name);
    if (inventoryKeys.has(key)) return false;
    inventoryKeys.add(key);
    return true;
  });

  return {
    groceryItems: [...keptGrocery, ...addedGrocery],
    inventoryItems: [...keptInventory, ...addedInventory],
    summary: {
      addedGrocery: addedGrocery.length,
      addedInventory: addedInventory.length,
      removedGrocery: groceryItems.length - keptGrocery.length,
      removedInventory: inventoryItems.length - keptInventory.length,
    },
  };
}
