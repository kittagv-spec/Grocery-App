import { useCallback, useEffect, useRef, useState } from 'react';
import {
  INITIAL_SETTINGS,
  SEED_GROCERY_ITEMS,
  SEED_INVENTORY_ITEMS,
  SEED_VERIFICATION_LOGS,
  SEED_VERSION,
  SeedUpdateSummary,
  applySeedUpdate,
  buildSeedItemMemory,
} from '../data/seedData';
import {
  AppSettings,
  CachedItemMemory,
  CycleType,
  DeferReason,
  GroceryCategory,
  GroceryItem,
  InventoryItem,
  LedgerSnapshot,
  MIN_GROCERY_QTY,
  StorageLocation,
  ToastMessage,
  VerificationLog,
  getCurrentPeriodLabel,
  getStockStatus,
  normalizeItemKey,
} from '../types/ledger';
import {
  FileSystemDirectoryHandleLike,
  ensureDirectoryPermission,
  linkDocumentsGroceryFolder,
  loadSavedDirectoryHandle,
  loadSnapshotFromIndexedDb,
  readCacheFromGroceryFolder,
  requestPersistentBrowserStorage,
  saveDirectoryHandle,
  saveSnapshotToIndexedDb,
  writeFilesToGroceryFolder,
} from '../utils/permanentCache';
import {
  buildPurchaseText,
  buildXlsxBlob,
  parseBackupSnapshotJson,
} from '../utils/exportHelpers';

const STORAGE_KEY = 'larder_ledger_state_v1';

interface StoredPayload {
  groceryItems: GroceryItem[];
  inventoryItems: InventoryItem[];
  verificationLogs: VerificationLog[];
  itemMemory: CachedItemMemory[];
  settings: AppSettings;
}

interface InitialPayload extends StoredPayload {
  /** Set when an older saved ledger was moved onto the current starter list. */
  seedUpdate: SeedUpdateSummary | null;
}

function makeId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

function readInitialPayload(): InitialPayload {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<StoredPayload> & { seedVersion?: number };
      if (Array.isArray(parsed.groceryItems) && Array.isArray(parsed.inventoryItems)) {
        const stored: StoredPayload = {
          groceryItems: parsed.groceryItems,
          inventoryItems: parsed.inventoryItems,
          verificationLogs: Array.isArray(parsed.verificationLogs) ? parsed.verificationLogs : [],
          itemMemory: Array.isArray(parsed.itemMemory)
            ? parsed.itemMemory
            : buildSeedItemMemory(),
          settings: {
            ...INITIAL_SETTINGS,
            ...(parsed.settings ?? {}),
          },
        };
        if (parsed.seedVersion === SEED_VERSION) {
          return { ...stored, seedUpdate: null };
        }
        const { groceryItems, inventoryItems, summary } = applySeedUpdate(
          stored.groceryItems,
          stored.inventoryItems
        );
        return { ...stored, groceryItems, inventoryItems, seedUpdate: summary };
      }
    }
  } catch {
    // Fallback to starter seed
  }
  return {
    groceryItems: SEED_GROCERY_ITEMS,
    inventoryItems: SEED_INVENTORY_ITEMS,
    verificationLogs: SEED_VERIFICATION_LOGS,
    itemMemory: buildSeedItemMemory(),
    settings: INITIAL_SETTINGS,
    seedUpdate: null,
  };
}

function defaultLocationForCategory(category: GroceryCategory): StorageLocation {
  if (category === 'Produce' || category === 'Dairy & Eggs') return 'Fridge';
  if (category === 'Proteins') return 'Freezer';
  if (category === 'Household') return 'Household';
  return 'Pantry';
}

export function useLedgerStore() {
  const initial = useRef<InitialPayload | null>(null);
  if (!initial.current) {
    initial.current = readInitialPayload();
  }

  const [groceryItems, setGroceryItems] = useState<GroceryItem[]>(initial.current.groceryItems);
  const [inventoryItems, setInventoryItems] = useState<InventoryItem[]>(
    initial.current.inventoryItems
  );
  const [verificationLogs, setVerificationLogs] = useState<VerificationLog[]>(
    initial.current.verificationLogs
  );
  const [itemMemory, setItemMemory] = useState<CachedItemMemory[]>(initial.current.itemMemory);
  const [settings, setSettings] = useState<AppSettings>(initial.current.settings);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [isBrowserPersisted, setIsBrowserPersisted] = useState<boolean>(false);
  const [linkedFolderHandle, setLinkedFolderHandle] =
    useState<FileSystemDirectoryHandleLike | null>(null);
  const [linkedFolderName, setLinkedFolderName] = useState<string | null>(null);

  const pushToast = useCallback(
    (title: string, detail?: string, tone: ToastMessage['tone'] = 'olive') => {
      const id = makeId('toast');
      setToasts((prev) => [...prev.slice(-3), { id, title, detail, tone }]);
      window.setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 4200);
    },
    []
  );

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  // Say once that an existing saved ledger picked up the new starter list.
  useEffect(() => {
    const payload = initial.current;
    const summary = payload?.seedUpdate;
    if (!payload || !summary) return;
    payload.seedUpdate = null;
    const added = summary.addedGrocery + summary.addedInventory;
    const removed = summary.removedGrocery + summary.removedInventory;
    if (added === 0 && removed === 0) return;
    pushToast(
      'Starter list updated',
      `Replaced ${removed} old sample entries with ${added} South Indian items. Your own items were kept.`,
      'olive'
    );
  }, [pushToast]);

  // Request persistent storage & check for saved Documents/Grocery folder handle on mount
  useEffect(() => {
    let active = true;
    (async () => {
      const persisted = await requestPersistentBrowserStorage();
      if (active) setIsBrowserPersisted(persisted);

      // If localStorage was cleared, recover from IndexedDB permanent cache
      if (!localStorage.getItem(STORAGE_KEY)) {
        const recovered = await loadSnapshotFromIndexedDb();
        if (recovered && active) {
          const migrated =
            recovered.seedVersion === SEED_VERSION
              ? { groceryItems: recovered.groceryItems, inventoryItems: recovered.inventoryItems }
              : applySeedUpdate(recovered.groceryItems, recovered.inventoryItems);
          setGroceryItems(migrated.groceryItems);
          setInventoryItems(migrated.inventoryItems);
          setVerificationLogs(recovered.verificationLogs);
          setItemMemory(recovered.itemMemory);
          setSettings({ ...INITIAL_SETTINGS, ...recovered.settings });
        }
      }

      const savedHandle = await loadSavedDirectoryHandle();
      if (savedHandle && active) {
        setLinkedFolderHandle(savedHandle);
        setLinkedFolderName(savedHandle.name);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  // Persist to localStorage AND IndexedDB permanent cache on every change
  useEffect(() => {
    const snapshot: LedgerSnapshot = {
      version: 1,
      seedVersion: SEED_VERSION,
      exportedAt: new Date().toISOString(),
      groceryItems,
      inventoryItems,
      verificationLogs,
      itemMemory,
      settings,
    };
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(snapshot));
    } catch {
      // Storage quota fallback handled by IndexedDB
    }
    void saveSnapshotToIndexedDb(snapshot);
  }, [groceryItems, inventoryItems, verificationLogs, itemMemory, settings]);

  const rememberItemInCache = useCallback(
    (entry: {
      name: string;
      category: GroceryCategory;
      unit: string;
      cycle: CycleType;
      location?: StorageLocation;
      minQty?: number;
    }) => {
      const key = normalizeItemKey(entry.name);
      if (!key) return;
      const now = new Date().toISOString();
      setItemMemory((prev) => {
        const existing = prev.find((m) => m.key === key);
        if (existing) {
          return prev.map((m) =>
            m.key === key
              ? {
                  ...m,
                  name: entry.name.trim(),
                  category: entry.category,
                  unit: entry.unit.trim() || m.unit,
                  defaultCycle: entry.cycle,
                  defaultLocation: entry.location ?? m.defaultLocation,
                  defaultMinQty: entry.minQty ?? m.defaultMinQty,
                  timesUsed: m.timesUsed + 1,
                  lastUsedAt: now,
                }
              : m
          );
        }
        return [
          {
            key,
            name: entry.name.trim(),
            category: entry.category,
            unit: entry.unit.trim() || 'pcs',
            defaultCycle: entry.cycle,
            defaultLocation: entry.location ?? defaultLocationForCategory(entry.category),
            defaultMinQty: entry.minQty ?? 1,
            timesUsed: 1,
            lastUsedAt: now,
          },
          ...prev,
        ];
      });
    },
    []
  );

  const removeItemMemory = useCallback(
    (key: string) => {
      setItemMemory((prev) => prev.filter((m) => m.key !== key));
      pushToast('Removed from item cache', undefined, 'neutral');
    },
    [pushToast]
  );

  const updateSettings = useCallback((patch: Partial<AppSettings>) => {
    setSettings((prev) => ({ ...prev, ...patch }));
  }, []);

  // Grocery CRUD
  const addGroceryItem = useCallback(
    (input: {
      name: string;
      category: GroceryCategory;
      cycle: CycleType;
      quantity: number;
      unit: string;
      isStaple: boolean;
      notes?: string;
      deferred?: DeferReason;
    }) => {
      const trimmed = input.name.trim();
      if (!trimmed) return;
      const key = normalizeItemKey(trimmed);
      const matchedInv = inventoryItems.find((i) => normalizeItemKey(i.name) === key);
      const now = new Date().toISOString();

      const newItem: GroceryItem = {
        id: makeId('groc'),
        name: trimmed,
        category: input.category,
        cycle: input.cycle,
        quantity: Math.max(MIN_GROCERY_QTY, input.quantity),
        unit: input.unit.trim() || 'pcs',
        checked: false,
        isStaple: input.isStaple,
        deferred: input.deferred,
        linkedInventoryId: matchedInv?.id,
        notes: input.notes?.trim() || undefined,
        updatedAt: now,
      };

      setGroceryItems((prev) => [newItem, ...prev]);
      rememberItemInCache({
        name: trimmed,
        category: input.category,
        unit: newItem.unit,
        cycle: input.cycle,
        location: matchedInv?.location,
        minQty: matchedInv?.minQty ?? newItem.quantity,
      });
      pushToast(
        `Added ${trimmed}`,
        `${newItem.quantity} ${newItem.unit} added to ${input.cycle} list and cached.`
      );
    },
    [inventoryItems, pushToast, rememberItemInCache]
  );

  const updateGroceryItem = useCallback(
    (
      id: string,
      patch: Partial<Omit<GroceryItem, 'id' | 'updatedAt'>>
    ) => {
      const now = new Date().toISOString();
      setGroceryItems((prev) =>
        prev.map((item) => {
          if (item.id !== id) return item;
          const updated = { ...item, ...patch, updatedAt: now };
          if (patch.name || patch.category || patch.unit || patch.cycle) {
            rememberItemInCache({
              name: updated.name,
              category: updated.category,
              unit: updated.unit,
              cycle: updated.cycle,
            });
          }
          return updated;
        })
      );
    },
    [rememberItemInCache]
  );

  const toggleGroceryChecked = useCallback((id: string) => {
    setGroceryItems((prev) =>
      prev.map((item) =>
        item.id === id
          ? { ...item, checked: !item.checked, updatedAt: new Date().toISOString() }
          : item
      )
    );
  }, []);

  const stepGroceryQuantity = useCallback((id: string, delta: number) => {
    setGroceryItems((prev) =>
      prev.map((item) =>
        item.id === id
          ? {
              ...item,
              quantity: Math.max(MIN_GROCERY_QTY, Number((item.quantity + delta).toFixed(2))),
              updatedAt: new Date().toISOString(),
            }
          : item
      )
    );
  }, []);

  const setGroceryDeferred = useCallback(
    (id: string, reason: DeferReason | null) => {
      const target = groceryItems.find((item) => item.id === id);
      if (!target) return;
      setGroceryItems((prev) =>
        prev.map((item) =>
          item.id === id
            ? {
                ...item,
                deferred: reason ?? undefined,
                checked: reason ? false : item.checked,
                updatedAt: new Date().toISOString(),
              }
            : item
        )
      );
      pushToast(
        reason ? `Set aside ${target.name}` : `${target.name} is back in the list`,
        reason
          ? 'Kept in your ledger, but skipped by verification, counts and purchase exports.'
          : `Restored to your ${target.cycle} grocery list.`,
        reason ? 'neutral' : 'olive'
      );
    },
    [groceryItems, pushToast]
  );

  const deleteGroceryItem = useCallback(
    (id: string) => {
      const target = groceryItems.find((i) => i.id === id);
      setGroceryItems((prev) => prev.filter((i) => i.id !== id));
      if (target) {
        pushToast(`Removed ${target.name}`, 'Item remains saved in your permanent cache.', 'neutral');
      }
    },
    [groceryItems, pushToast]
  );

  // Sync a single inventory item to grocery list
  const pushInventoryItemToGrocery = useCallback(
    (invItem: InventoryItem, silent = false) => {
      const needed = Math.max(1, invItem.minQty - invItem.currentQty);
      const now = new Date().toISOString();
      let actionType: 'updated' | 'added' = 'added';

      setGroceryItems((prev) => {
        const existingIndex = prev.findIndex(
          (g) =>
            (g.linkedInventoryId === invItem.id ||
              normalizeItemKey(g.name) === normalizeItemKey(invItem.name)) &&
            g.cycle === invItem.restockCycle
        );
        if (existingIndex >= 0) {
          actionType = 'updated';
          return prev.map((g, idx) =>
            idx === existingIndex
              ? {
                  ...g,
                  quantity: Math.max(g.quantity, needed),
                  checked: false,
                  deferred: undefined,
                  linkedInventoryId: invItem.id,
                  updatedAt: now,
                }
              : g
          );
        }
        return [
          {
            id: makeId('groc'),
            name: invItem.name,
            category: invItem.category,
            cycle: invItem.restockCycle,
            quantity: needed,
            unit: invItem.unit,
            checked: false,
            isStaple: true,
            linkedInventoryId: invItem.id,
            updatedAt: now,
          },
          ...prev,
        ];
      });

      if (!silent) {
        pushToast(
          actionType === 'added'
            ? `Queued ${invItem.name} on ${invItem.restockCycle} list`
            : `Updated ${invItem.name} on ${invItem.restockCycle} list`,
          `Shortfall: ${needed} ${invItem.unit}`,
          'ochre'
        );
      }
    },
    [pushToast]
  );

  // Pull all low-stock items for a cycle (or all cycles)
  const pullLowStockToGrocery = useCallback(
    (targetCycle?: CycleType) => {
      const lowItems = inventoryItems.filter((inv) => {
        const status = getStockStatus(inv);
        if (status === 'ok') return false;
        if (targetCycle && inv.restockCycle !== targetCycle) return false;
        return true;
      });

      if (lowItems.length === 0) {
        pushToast(
          'No low-stock items to pull',
          targetCycle
            ? `All ${targetCycle} inventory items are at or above par.`
            : 'All inventory items are well stocked.',
          'neutral'
        );
        return;
      }

      const now = new Date().toISOString();
      let addedCount = 0;
      let updatedCount = 0;

      setGroceryItems((prev) => {
        const next = [...prev];
        for (const inv of lowItems) {
          const shortfall = Math.max(1, inv.minQty - inv.currentQty);
          const idx = next.findIndex(
            (g) =>
              (g.linkedInventoryId === inv.id ||
                normalizeItemKey(g.name) === normalizeItemKey(inv.name)) &&
              g.cycle === inv.restockCycle
          );
          if (idx >= 0) {
            const existing = next[idx];
            if (existing.checked || existing.deferred || existing.quantity < shortfall) {
              next[idx] = {
                ...existing,
                checked: false,
                deferred: undefined,
                quantity: Math.max(existing.quantity, shortfall),
                linkedInventoryId: inv.id,
                updatedAt: now,
              };
              updatedCount += 1;
            }
          } else {
            next.unshift({
              id: makeId('groc'),
              name: inv.name,
              category: inv.category,
              cycle: inv.restockCycle,
              quantity: shortfall,
              unit: inv.unit,
              checked: false,
              isStaple: true,
              linkedInventoryId: inv.id,
              updatedAt: now,
            });
            addedCount += 1;
          }
        }
        return next;
      });

      if (addedCount === 0 && updatedCount === 0) {
        pushToast('Already up to date', 'All low-stock items are already on your checklist.', 'neutral');
      } else {
        pushToast(
          'Synced low-stock items',
          `${addedCount} added, ${updatedCount} refreshed on grocery list.`,
          'olive'
        );
      }
    },
    [inventoryItems, pushToast]
  );

  // Inventory CRUD
  const addInventoryItem = useCallback(
    (input: {
      name: string;
      category: GroceryCategory;
      location: StorageLocation;
      currentQty: number;
      minQty: number;
      unit: string;
      restockCycle: CycleType;
    }) => {
      const trimmed = input.name.trim();
      if (!trimmed) return;
      const now = new Date().toISOString();
      const newInv: InventoryItem = {
        id: makeId('inv'),
        name: trimmed,
        category: input.category,
        location: input.location,
        currentQty: Math.max(0, input.currentQty),
        minQty: Math.max(MIN_GROCERY_QTY, input.minQty),
        unit: input.unit.trim() || 'pcs',
        restockCycle: input.restockCycle,
        lastVerifiedAt: now,
      };
      setInventoryItems((prev) => [newInv, ...prev]);
      rememberItemInCache({
        name: trimmed,
        category: input.category,
        unit: newInv.unit,
        cycle: input.restockCycle,
        location: input.location,
        minQty: newInv.minQty,
      });

      if (settings.autoSyncLowStock && newInv.currentQty < newInv.minQty) {
        pushInventoryItemToGrocery(newInv, true);
        pushToast(
          `Added ${trimmed} & queued restock`,
          `Below par (${newInv.currentQty}/${newInv.minQty}) — auto-added to ${newInv.restockCycle} list.`,
          'ochre'
        );
      } else {
        pushToast(`Added ${trimmed} to inventory`, `Stored in ${newInv.location} and cached.`);
      }
    },
    [pushInventoryItemToGrocery, pushToast, rememberItemInCache, settings.autoSyncLowStock]
  );

  const updateInventoryItem = useCallback(
    (id: string, patch: Partial<Omit<InventoryItem, 'id'>>) => {
      const now = new Date().toISOString();
      setInventoryItems((prev) =>
        prev.map((item) => {
          if (item.id !== id) return item;
          const updated = { ...item, ...patch, lastVerifiedAt: now };
          rememberItemInCache({
            name: updated.name,
            category: updated.category,
            unit: updated.unit,
            cycle: updated.restockCycle,
            location: updated.location,
            minQty: updated.minQty,
          });
          return updated;
        })
      );
    },
    [rememberItemInCache]
  );

  const stepInventoryQty = useCallback(
    (id: string, delta: number) => {
      const target = inventoryItems.find((i) => i.id === id);
      if (!target) return;
      const nextQty = Math.max(0, Number((target.currentQty + delta).toFixed(2)));
      const updated: InventoryItem = {
        ...target,
        currentQty: nextQty,
        lastVerifiedAt: new Date().toISOString(),
      };
      setInventoryItems((prev) => prev.map((item) => (item.id === id ? updated : item)));

      if (settings.autoSyncLowStock && delta < 0 && nextQty < updated.minQty) {
        pushInventoryItemToGrocery(updated, true);
        pushToast(
          `${updated.name} is ${nextQty === 0 ? 'out of stock' : 'running low'}`,
          `Auto-synced shortage to your ${updated.restockCycle} grocery list.`,
          nextQty === 0 ? 'terracotta' : 'ochre'
        );
      }
    },
    [inventoryItems, pushInventoryItemToGrocery, pushToast, settings.autoSyncLowStock]
  );

  const deleteInventoryItem = useCallback(
    (id: string) => {
      const target = inventoryItems.find((i) => i.id === id);
      setInventoryItems((prev) => prev.filter((i) => i.id !== id));
      if (target) {
        pushToast(`Removed ${target.name} from inventory`, undefined, 'neutral');
      }
    },
    [inventoryItems, pushToast]
  );

  // Create tracking rows for list items that Home Inventory does not know about yet.
  const addUntrackedListItems = useCallback(
    (cycle: CycleType) => {
      const tracked = new Set(inventoryItems.map((inv) => normalizeItemKey(inv.name)));
      const missing = groceryItems.filter(
        (g) => g.cycle === cycle && !g.deferred && !tracked.has(normalizeItemKey(g.name))
      );
      if (missing.length === 0) {
        pushToast('Every item on that list is already tracked', undefined, 'neutral');
        return;
      }
      const now = new Date().toISOString();
      const rows = missing.map<InventoryItem>((g) => ({
        id: makeId('inv'),
        name: g.name,
        category: g.category,
        location: defaultLocationForCategory(g.category),
        currentQty: 0,
        minQty: g.quantity,
        unit: g.unit,
        restockCycle: g.cycle,
        lastVerifiedAt: now,
      }));
      setInventoryItems((prev) => [...prev, ...rows]);
      pushToast(
        `Added ${rows.length} ${cycle} list items to Home Inventory`,
        'Stock starts at 0 — set quantities as you check your shelves.',
        'olive'
      );
    },
    [groceryItems, inventoryItems, pushToast]
  );

  // Complete Weekly or Monthly Verification Cycle
  const completeVerificationCycle = useCallback(
    (options: {
      cycle: CycleType;
      restockToInventory: boolean;
      keepStaplesForNextCycle: boolean;
    }) => {
      const cycleItems = groceryItems.filter((g) => g.cycle === options.cycle && !g.deferred);
      if (cycleItems.length === 0) return;

      const verifiedItems = cycleItems.filter((g) => g.checked);
      const now = new Date().toISOString();

      if (options.restockToInventory && verifiedItems.length > 0) {
        setInventoryItems((prevInv) => {
          const nextInv = [...prevInv];
          for (const g of verifiedItems) {
            const idx = nextInv.findIndex(
              (inv) =>
                inv.id === g.linkedInventoryId ||
                normalizeItemKey(inv.name) === normalizeItemKey(g.name)
            );
            if (idx >= 0) {
              nextInv[idx] = {
                ...nextInv[idx],
                currentQty: Number((nextInv[idx].currentQty + g.quantity).toFixed(2)),
                lastVerifiedAt: now,
              };
            } else {
              // First verification of an untracked item starts its Home Inventory record.
              nextInv.push({
                id: makeId('inv'),
                name: g.name,
                category: g.category,
                location: defaultLocationForCategory(g.category),
                currentQty: g.quantity,
                minQty: g.quantity,
                unit: g.unit,
                restockCycle: g.cycle,
                lastVerifiedAt: now,
              });
            }
          }
          return nextInv;
        });
      }

      const log: VerificationLog = {
        id: makeId('log'),
        cycle: options.cycle,
        periodLabel: getCurrentPeriodLabel(options.cycle),
        completedAt: now,
        totalItems: cycleItems.length,
        verifiedCount: verifiedItems.length,
        restockedToInventoryCount: options.restockToInventory ? verifiedItems.length : 0,
        itemsSnapshot: cycleItems.map((g) => ({
          name: g.name,
          category: g.category,
          quantity: g.quantity,
          unit: g.unit,
          verified: g.checked,
        })),
      };

      setVerificationLogs((prev) => [log, ...prev]);

      // Reset checked items: keep unchecked items; reset recurring staples if chosen; clear checked one-offs
      setGroceryItems((prev) =>
        prev.flatMap((g) => {
          if (g.cycle !== options.cycle) return [g];
          if (!g.checked) return [g];
          if (options.keepStaplesForNextCycle && g.isStaple) {
            return [{ ...g, checked: false, updatedAt: now }];
          }
          return [];
        })
      );

      pushToast(
        `${options.cycle === 'weekly' ? 'Weekly' : 'Monthly'} verification logged`,
        `${verifiedItems.length} of ${cycleItems.length} items verified${
          options.restockToInventory ? ' and synced to Home Inventory' : ''
        }.`,
        'olive'
      );
    },
    [groceryItems, inventoryItems, pushToast]
  );

  // Reuse items from Verification History
  const reuseHistoryLog = useCallback(
    (log: VerificationLog, onlyUnverified = false) => {
      const source = onlyUnverified
        ? log.itemsSnapshot.filter((i) => !i.verified)
        : log.itemsSnapshot;

      if (source.length === 0) {
        pushToast('Nothing to re-add', 'All items in this audit were already verified.', 'neutral');
        return;
      }

      const now = new Date().toISOString();
      let added = 0;

      setGroceryItems((prev) => {
        const next = [...prev];
        for (const snap of source) {
          const exists = next.some(
            (g) =>
              g.cycle === log.cycle &&
              normalizeItemKey(g.name) === normalizeItemKey(snap.name)
          );
          if (!exists) {
            const matchedInv = inventoryItems.find(
              (inv) => normalizeItemKey(inv.name) === normalizeItemKey(snap.name)
            );
            next.unshift({
              id: makeId('groc'),
              name: snap.name,
              category: snap.category,
              cycle: log.cycle,
              quantity: snap.quantity,
              unit: snap.unit,
              checked: false,
              isStaple: true,
              linkedInventoryId: matchedInv?.id,
              updatedAt: now,
            });
            added += 1;
          }
        }
        return next;
      });

      pushToast(
        added > 0 ? `Re-queued ${added} items` : 'Items already on list',
        `Target: ${log.cycle === 'weekly' ? 'Weekly' : 'Monthly'} checklist.`,
        'olive'
      );
    },
    [inventoryItems, pushToast]
  );

  // Build full snapshot for backup or Documents/Grocery folder sync
  const buildCurrentSnapshot = useCallback((): LedgerSnapshot => {
    return {
      version: 1,
      exportedAt: new Date().toISOString(),
      groceryItems,
      inventoryItems,
      verificationLogs,
      itemMemory,
      settings,
    };
  }, [groceryItems, inventoryItems, verificationLogs, itemMemory, settings]);

  // Link Documents/Grocery folder (File System Access API)
  const connectDocumentsGroceryFolder = useCallback(async () => {
    try {
      const { groceryDir, displayPath } = await linkDocumentsGroceryFolder();
      setLinkedFolderHandle(groceryDir);
      setLinkedFolderName(displayPath);

      const now = new Date().toISOString();
      const snapshot = buildCurrentSnapshot();
      snapshot.settings.preferredFolderPath = displayPath;
      snapshot.settings.lastFolderSyncAt = now;

      const weeklyTxt = buildPurchaseText(groceryItems, inventoryItems, {
        scope: 'remaining',
        cycleFilter: 'weekly',
      });
      const monthlyTxt = buildPurchaseText(groceryItems, inventoryItems, {
        scope: 'remaining',
        cycleFilter: 'monthly',
      });
      const xlsxBlob = buildXlsxBlob(groceryItems, inventoryItems, {
        scope: 'remaining',
        cycleFilter: 'both',
      });

      await writeFilesToGroceryFolder(groceryDir, [
        {
          filename: 'grocery-permanent-cache.json',
          content: JSON.stringify(snapshot, null, 2),
        },
        {
          filename: 'purchase-list-weekly.txt',
          content: weeklyTxt,
        },
        {
          filename: 'purchase-list-monthly.txt',
          content: monthlyTxt,
        },
        {
          filename: 'grocery-purchase-and-inventory.xlsx',
          content: xlsxBlob,
        },
      ]);

      setSettings((prev) => ({
        ...prev,
        preferredFolderPath: displayPath,
        lastFolderSyncAt: now,
      }));
      pushToast(
        `Linked ${displayPath}`,
        'Saved permanent cache (.json) plus .txt and .xlsx lists inside Grocery folder.',
        'olive'
      );
    } catch (err: unknown) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      pushToast(
        'Could not link folder directly',
        err instanceof Error ? err.message : 'Use Save Cache File or Share to Android Documents instead.',
        'ochre'
      );
    }
  }, [buildCurrentSnapshot, groceryItems, inventoryItems, pushToast]);

  const syncNowToLinkedFolder = useCallback(async () => {
    if (!linkedFolderHandle) {
      await connectDocumentsGroceryFolder();
      return;
    }
    try {
      const permitted = await ensureDirectoryPermission(linkedFolderHandle, true);
      if (!permitted) {
        pushToast('Folder permission required', 'Please re-link your Documents/Grocery folder.', 'ochre');
        return;
      }
      const now = new Date().toISOString();
      const snapshot = buildCurrentSnapshot();
      snapshot.settings.lastFolderSyncAt = now;

      const weeklyTxt = buildPurchaseText(groceryItems, inventoryItems, {
        scope: 'remaining',
        cycleFilter: 'weekly',
      });
      const monthlyTxt = buildPurchaseText(groceryItems, inventoryItems, {
        scope: 'remaining',
        cycleFilter: 'monthly',
      });
      const xlsxBlob = buildXlsxBlob(groceryItems, inventoryItems, {
        scope: 'remaining',
        cycleFilter: 'both',
      });

      await writeFilesToGroceryFolder(linkedFolderHandle, [
        {
          filename: 'grocery-permanent-cache.json',
          content: JSON.stringify(snapshot, null, 2),
        },
        {
          filename: 'purchase-list-weekly.txt',
          content: weeklyTxt,
        },
        {
          filename: 'purchase-list-monthly.txt',
          content: monthlyTxt,
        },
        {
          filename: 'grocery-purchase-and-inventory.xlsx',
          content: xlsxBlob,
        },
      ]);

      setSettings((prev) => ({ ...prev, lastFolderSyncAt: now }));
      pushToast(
        'Synced to Grocery folder',
        'Updated grocery-permanent-cache.json, .txt lists, and .xlsx workbook.',
        'olive'
      );
    } catch (err: unknown) {
      pushToast(
        'Folder sync failed',
        err instanceof Error ? err.message : 'Please try linking the folder again.',
        'terracotta'
      );
    }
  }, [
    buildCurrentSnapshot,
    connectDocumentsGroceryFolder,
    groceryItems,
    inventoryItems,
    linkedFolderHandle,
    pushToast,
  ]);

  const restoreFromLinkedFolder = useCallback(async () => {
    if (!linkedFolderHandle) return;
    try {
      const raw = await readCacheFromGroceryFolder(linkedFolderHandle);
      if (!raw) {
        pushToast('No cache file found in folder', 'Sync once to create grocery-permanent-cache.json.', 'ochre');
        return;
      }
      const snap = parseBackupSnapshotJson(raw);
      setGroceryItems(snap.groceryItems);
      setInventoryItems(snap.inventoryItems);
      setVerificationLogs(snap.verificationLogs);
      setItemMemory(snap.itemMemory);
      setSettings(snap.settings);
      pushToast('Restored from Grocery folder', 'Loaded your permanent cache successfully.', 'olive');
    } catch (err: unknown) {
      pushToast(
        'Could not read folder cache',
        err instanceof Error ? err.message : 'Invalid cache file format.',
        'terracotta'
      );
    }
  }, [linkedFolderHandle, pushToast]);

  const disconnectLinkedFolder = useCallback(async () => {
    setLinkedFolderHandle(null);
    setLinkedFolderName(null);
    await saveDirectoryHandle(null);
    pushToast('Unlinked folder', 'Browser permanent cache remains active.', 'neutral');
  }, [pushToast]);

  const importBackupJson = useCallback(
    (rawJson: string) => {
      try {
        const snap = parseBackupSnapshotJson(rawJson);
        setGroceryItems(snap.groceryItems);
        setInventoryItems(snap.inventoryItems);
        setVerificationLogs(snap.verificationLogs);
        setItemMemory(snap.itemMemory);
        setSettings(snap.settings);
        pushToast(
          'Cache restored',
          `Loaded ${snap.groceryItems.length} groceries, ${snap.inventoryItems.length} inventory items, and ${snap.itemMemory.length} remembered items.`,
          'olive'
        );
        return true;
      } catch (err: unknown) {
        pushToast(
          'Import failed',
          err instanceof Error ? err.message : 'Could not parse JSON cache file.',
          'terracotta'
        );
        return false;
      }
    },
    [pushToast]
  );

  const clearAllListsKeepCache = useCallback(() => {
    setGroceryItems([]);
    setInventoryItems([]);
    setVerificationLogs([]);
    pushToast(
      'Started with a clean ledger',
      'Your Permanent Item Memory Cache was preserved for quick autocomplete.',
      'neutral'
    );
  }, [pushToast]);

  const applyBatchCategorization = useCallback(
    (
      target: 'grocery' | 'inventory',
      suggestions: Array<{
        id: string;
        name: string;
        category: GroceryCategory;
        location: StorageLocation;
        cycle: CycleType;
      }>
    ) => {
      const map = new Map(suggestions.map((s) => [s.id, s]));
      const now = new Date().toISOString();
      let updatedCount = 0;

      if (target === 'grocery') {
        setGroceryItems((prev) =>
          prev.map((g) => {
            const sug = map.get(g.id);
            if (!sug) return g;
            if (g.category === sug.category && g.cycle === sug.cycle) return g;
            updatedCount += 1;
            rememberItemInCache({
              name: g.name,
              category: sug.category,
              unit: g.unit,
              cycle: sug.cycle,
              location: sug.location,
            });
            return { ...g, category: sug.category, cycle: sug.cycle, updatedAt: now };
          })
        );
      } else {
        setInventoryItems((prev) =>
          prev.map((inv) => {
            const sug = map.get(inv.id);
            if (!sug) return inv;
            if (
              inv.category === sug.category &&
              inv.location === sug.location &&
              inv.restockCycle === sug.cycle
            ) {
              return inv;
            }
            updatedCount += 1;
            rememberItemInCache({
              name: inv.name,
              category: sug.category,
              unit: inv.unit,
              cycle: sug.cycle,
              location: sug.location,
              minQty: inv.minQty,
            });
            return {
              ...inv,
              category: sug.category,
              location: sug.location,
              restockCycle: sug.cycle,
              lastVerifiedAt: now,
            };
          })
        );
      }

      pushToast(
        'Applied AI item categorization',
        `Updated ${updatedCount} ${target === 'grocery' ? 'grocery' : 'inventory'} items and refreshed cache.`,
        'olive'
      );
    },
    [pushToast, rememberItemInCache]
  );

  const applyReceiptScanItems = useCallback(
    (
      items: Array<{
        name: string;
        category: GroceryCategory;
        location: StorageLocation;
        quantity: number;
        unit: string;
        cycle: CycleType;
      }>
    ) => {
      const now = new Date().toISOString();
      let verifiedMatches = 0;

      setGroceryItems((prev) =>
        prev.map((g) => {
          const matched = items.find(
            (s) =>
              normalizeItemKey(s.name) === normalizeItemKey(g.name) ||
              normalizeItemKey(s.name).includes(normalizeItemKey(g.name)) ||
              normalizeItemKey(g.name).includes(normalizeItemKey(s.name))
          );
          if (!matched || g.checked) return g;
          verifiedMatches += 1;
          return { ...g, checked: true, updatedAt: now };
        })
      );

      setInventoryItems((prev) => {
        const next = [...prev];
        for (const scanned of items) {
          const qty = Math.max(1, Number(scanned.quantity) || 1);
          const key = normalizeItemKey(scanned.name);
          const idx = next.findIndex((i) => normalizeItemKey(i.name) === key);
          if (idx >= 0) {
            next[idx] = {
              ...next[idx],
              currentQty: Number((next[idx].currentQty + qty).toFixed(2)),
              lastVerifiedAt: now,
            };
          } else {
            next.unshift({
              id: makeId('inv'),
              name: scanned.name.trim(),
              category: scanned.category,
              location: scanned.location,
              currentQty: qty,
              minQty: Math.max(1, Math.ceil(qty / 2)),
              unit: scanned.unit || 'pcs',
              restockCycle: scanned.cycle,
              lastVerifiedAt: now,
            });
          }
          rememberItemInCache({
            name: scanned.name,
            category: scanned.category,
            unit: scanned.unit || 'pcs',
            cycle: scanned.cycle,
            location: scanned.location,
            minQty: Math.max(1, qty),
          });
        }
        return next;
      });

      pushToast(
        'Receipt applied to ledger',
        `Restocked ${items.length} items into Home Inventory${
          verifiedMatches > 0 ? ` and verified ${verifiedMatches} grocery items` : ''
        }.`,
        'olive'
      );
    },
    [pushToast, rememberItemInCache]
  );

  const applyPantryScanItems = useCallback(
    (
      items: Array<{
        name: string;
        category: GroceryCategory;
        location: StorageLocation;
        quantity: number;
        unit: string;
        cycle: CycleType;
        looksLow?: boolean;
      }>
    ) => {
      const now = new Date().toISOString();
      setInventoryItems((prev) => {
        const next = [...prev];
        for (const scanned of items) {
          const qty = Math.max(0, Number(scanned.quantity) || 1);
          const key = normalizeItemKey(scanned.name);
          const idx = next.findIndex((i) => normalizeItemKey(i.name) === key);
          if (idx >= 0) {
            next[idx] = {
              ...next[idx],
              currentQty: qty,
              category: scanned.category,
              location: scanned.location,
              lastVerifiedAt: now,
            };
          } else {
            next.unshift({
              id: makeId('inv'),
              name: scanned.name.trim(),
              category: scanned.category,
              location: scanned.location,
              currentQty: qty,
              minQty: scanned.looksLow ? Math.max(2, qty + 1) : Math.max(1, qty),
              unit: scanned.unit || 'pcs',
              restockCycle: scanned.cycle,
              lastVerifiedAt: now,
            });
          }
          rememberItemInCache({
            name: scanned.name,
            category: scanned.category,
            unit: scanned.unit || 'pcs',
            cycle: scanned.cycle,
            location: scanned.location,
          });
        }
        return next;
      });

      pushToast(
        'Pantry scan updated inventory',
        `Recorded ${items.length} visible items in Home Inventory and permanent cache.`,
        'olive'
      );
    },
    [pushToast, rememberItemInCache]
  );

  const resetToSampleData = useCallback(() => {
    setGroceryItems(SEED_GROCERY_ITEMS);
    setInventoryItems(SEED_INVENTORY_ITEMS);
    setVerificationLogs(SEED_VERIFICATION_LOGS);
    setItemMemory(buildSeedItemMemory());
    pushToast('Restored sample kitchen ledger', 'Loaded starter weekly, monthly, and pantry items.', 'olive');
  }, [pushToast]);

  return {
    groceryItems,
    inventoryItems,
    verificationLogs,
    itemMemory,
    settings,
    toasts,
    isBrowserPersisted,
    linkedFolderHandle,
    linkedFolderName,
    pushToast,
    dismissToast,
    updateSettings,
    addGroceryItem,
    updateGroceryItem,
    toggleGroceryChecked,
    stepGroceryQuantity,
    setGroceryDeferred,
    deleteGroceryItem,
    pushInventoryItemToGrocery,
    pullLowStockToGrocery,
    addInventoryItem,
    addUntrackedListItems,
    updateInventoryItem,
    stepInventoryQty,
    deleteInventoryItem,
    completeVerificationCycle,
    reuseHistoryLog,
    removeItemMemory,
    buildCurrentSnapshot,
    connectDocumentsGroceryFolder,
    syncNowToLinkedFolder,
    restoreFromLinkedFolder,
    disconnectLinkedFolder,
    importBackupJson,
    clearAllListsKeepCache,
    resetToSampleData,
    applyBatchCategorization,
    applyReceiptScanItems,
    applyPantryScanItems,
  };
}
