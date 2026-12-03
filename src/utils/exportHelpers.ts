import * as XLSX from 'xlsx';
import {
  ExportCycleFilter,
  ExportScope,
  GROCERY_CATEGORIES,
  GroceryItem,
  InventoryItem,
  LedgerSnapshot,
  VerificationLog,
  getCurrentPeriodLabel,
  getStockStatus,
} from '../types/ledger';

export interface ExportFilterOptions {
  scope: ExportScope;
  cycleFilter: ExportCycleFilter;
}

export function getFilteredGroceryForExport(
  groceryItems: GroceryItem[],
  options: ExportFilterOptions
): GroceryItem[] {
  return groceryItems.filter((item) => {
    if (item.deferred) {
      return false;
    }
    if (options.cycleFilter !== 'both' && item.cycle !== options.cycleFilter) {
      return false;
    }
    if (options.scope === 'remaining' && item.checked) {
      return false;
    }
    return true;
  });
}

function getDateStamp(): string {
  const now = new Date();
  const yyyy = now.getFullYear();
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const dd = String(now.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

export function getExportFilename(
  options: ExportFilterOptions,
  ext: 'txt' | 'xlsx' | 'csv' | 'json'
): string {
  const stamp = getDateStamp();
  if (ext === 'json') {
    return `grocery-permanent-cache-${stamp}.json`;
  }
  if (options.scope === 'inventory') {
    return `Grocery-Inventory-${stamp}.${ext}`;
  }
  const cycleSlug =
    options.cycleFilter === 'both' ? 'All' : options.cycleFilter === 'weekly' ? 'Weekly' : 'Monthly';
  const scopeSlug = options.scope === 'remaining' ? 'Purchase-List' : 'Full-Checklist';
  return `Grocery-${cycleSlug}-${scopeSlug}-${stamp}.${ext}`;
}

export function buildPurchaseText(
  groceryItems: GroceryItem[],
  inventoryItems: InventoryItem[],
  options: ExportFilterOptions
): string {
  const dateLabel = new Date().toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });

  if (options.scope === 'inventory') {
    const lines: string[] = [
      'GROCERY APP — HOME INVENTORY LIST',
      `Generated: ${dateLabel}`,
      '==========================================',
      '',
    ];

    const locations = ['Fridge', 'Pantry', 'Freezer', 'Household'] as const;
    for (const loc of locations) {
      const items = inventoryItems.filter((item) => item.location === loc);
      if (items.length === 0) continue;
      lines.push(`${loc.toUpperCase()} (${items.length})`);
      for (const item of items) {
        const status = getStockStatus(item);
        const flag =
          status === 'out' ? ' [OUT OF STOCK]' : status === 'low' ? ' [LOW STOCK]' : '';
        lines.push(
          `- ${item.name}: ${item.currentQty} / min ${item.minQty} ${item.unit} (${item.restockCycle})${flag}`
        );
      }
      lines.push('');
    }
    if (inventoryItems.length === 0) {
      lines.push('No inventory items recorded.');
    }
    return lines.join('\n').trim() + '\n';
  }

  const filtered = getFilteredGroceryForExport(groceryItems, options);
  const titleCycle =
    options.cycleFilter === 'both'
      ? 'Weekly & Monthly'
      : options.cycleFilter === 'weekly'
      ? `Weekly (${getCurrentPeriodLabel('weekly')})`
      : `Monthly (${getCurrentPeriodLabel('monthly')})`;
  const titleScope =
    options.scope === 'remaining' ? 'PURCHASE LIST (TO BUY)' : 'FULL GROCERY CHECKLIST';

  const lines: string[] = [
    `GROCERY APP — ${titleScope}`,
    `Cycle: ${titleCycle}`,
    `Date: ${dateLabel}`,
    '==========================================',
    '',
  ];

  if (filtered.length === 0) {
    lines.push('All items are already verified. Nothing left to purchase.');
    return lines.join('\n') + '\n';
  }

  for (const category of GROCERY_CATEGORIES) {
    const catItems = filtered.filter((i) => i.category === category);
    if (catItems.length === 0) continue;
    lines.push(`${category.toUpperCase()}`);
    for (const item of catItems) {
      const box = item.checked ? '[x]' : '[ ]';
      const noteText = item.notes ? ` — ${item.notes}` : '';
      const cycleTag = options.cycleFilter === 'both' ? ` (${item.cycle})` : '';
      lines.push(`${box} ${item.name} — ${item.quantity} ${item.unit}${cycleTag}${noteText}`);
    }
    lines.push('');
  }

  lines.push(`Total items: ${filtered.length}`);
  return lines.join('\n').trim() + '\n';
}

/**
 * Formats a clean line-by-line list designed specifically for Google Keep:
 * when pasted into a Keep checklist or shared via Android Share Sheet,
 * each line becomes a clean, scannable shopping item.
 */
export function buildKeepChecklistText(
  groceryItems: GroceryItem[],
  inventoryItems: InventoryItem[],
  options: ExportFilterOptions
): { title: string; body: string; itemCount: number } {
  const dateShort = new Date().toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
  });

  if (options.scope === 'inventory') {
    const lines = inventoryItems.map((item) => {
      const status = getStockStatus(item);
      const tag = status === 'out' ? ' (OUT)' : status === 'low' ? ' (LOW)' : '';
      return `${item.name} — ${item.currentQty}/${item.minQty} ${item.unit} [${item.location}]${tag}`;
    });
    return {
      title: `Home Inventory (${dateShort})`,
      body: lines.join('\n'),
      itemCount: lines.length,
    };
  }

  const filtered = getFilteredGroceryForExport(groceryItems, options);
  const cycleWord =
    options.cycleFilter === 'both'
      ? 'Grocery'
      : options.cycleFilter === 'weekly'
      ? 'Weekly Grocery'
      : 'Monthly Grocery';

  const lines = filtered.map((item) => {
    const note = item.notes ? ` (${item.notes})` : '';
    return `${item.name} — ${item.quantity} ${item.unit}${note}`;
  });

  return {
    title: `${cycleWord} Purchase List (${dateShort})`,
    body: lines.join('\n'),
    itemCount: lines.length,
  };
}

export function buildXlsxBlob(
  groceryItems: GroceryItem[],
  inventoryItems: InventoryItem[],
  options: ExportFilterOptions
): Blob {
  const wb = XLSX.utils.book_new();

  if (options.scope !== 'inventory') {
    const filtered = getFilteredGroceryForExport(groceryItems, options);
    const rows = filtered.map((item) => ({
      Item: item.name,
      Category: item.category,
      Quantity: item.quantity,
      Unit: item.unit,
      Cycle: item.cycle === 'weekly' ? 'Weekly' : 'Monthly',
      Status: item.checked ? 'Verified' : 'To Buy',
      Staple: item.isStaple ? 'Yes' : 'No',
      Notes: item.notes ?? '',
    }));

    const ws = XLSX.utils.json_to_sheet(
      rows.length > 0
        ? rows
        : [
            {
              Item: 'No items remaining',
              Category: '',
              Quantity: '',
              Unit: '',
              Cycle: '',
              Status: '',
              Staple: '',
              Notes: '',
            },
          ]
    );
    ws['!cols'] = [
      { wch: 26 },
      { wch: 18 },
      { wch: 10 },
      { wch: 10 },
      { wch: 10 },
      { wch: 12 },
      { wch: 8 },
      { wch: 28 },
    ];
    XLSX.utils.book_append_sheet(wb, ws, 'Purchase List');
  }

  const invRows = inventoryItems.map((item) => {
    const status = getStockStatus(item);
    return {
      Item: item.name,
      Location: item.location,
      Category: item.category,
      'Current Stock': item.currentQty,
      'Minimum Par': item.minQty,
      Unit: item.unit,
      'Restock Cycle': item.restockCycle === 'weekly' ? 'Weekly' : 'Monthly',
      Status: status === 'out' ? 'Out of Stock' : status === 'low' ? 'Low Stock' : 'In Stock',
    };
  });

  const invSheet = XLSX.utils.json_to_sheet(
    invRows.length > 0
      ? invRows
      : [
          {
            Item: 'No inventory items',
            Location: '',
            Category: '',
            'Current Stock': '',
            'Minimum Par': '',
            Unit: '',
            'Restock Cycle': '',
            Status: '',
          },
        ]
  );
  invSheet['!cols'] = [
    { wch: 26 },
    { wch: 14 },
    { wch: 18 },
    { wch: 14 },
    { wch: 14 },
    { wch: 10 },
    { wch: 14 },
    { wch: 14 },
  ];
  XLSX.utils.book_append_sheet(wb, invSheet, 'Home Inventory');

  const out = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
  return new Blob([out], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
}

export function buildHistoryLogText(log: VerificationLog): string {
  const dateStr = new Date(log.completedAt).toLocaleString('en-US', {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
  const lines = [
    `GROCERY APP — VERIFICATION RECEIPT`,
    `Cycle: ${log.cycle === 'weekly' ? 'Weekly' : 'Monthly'} (${log.periodLabel})`,
    `Completed: ${dateStr}`,
    `Verified: ${log.verifiedCount} / ${log.totalItems} items`,
    `Restocked to Inventory: ${log.restockedToInventoryCount} items`,
    '==========================================',
    '',
  ];
  for (const item of log.itemsSnapshot) {
    lines.push(`${item.verified ? '[x]' : '[ ]'} ${item.name} — ${item.quantity} ${item.unit} (${item.category})`);
  }
  return lines.join('\n') + '\n';
}

export async function saveBlobToDevice(
  blob: Blob,
  filename: string,
  mimeType: string,
  ext: string,
  preferPicker = true
): Promise<'picker' | 'download' | 'cancelled'> {
  if (preferPicker && typeof window !== 'undefined' && typeof window.showSaveFilePicker === 'function') {
    try {
      const handle = await window.showSaveFilePicker({
        suggestedName: filename,
        startIn: 'documents',
        types: [
          {
            description: `${ext.toUpperCase()} File`,
            accept: { [mimeType]: [`.${ext}`] },
          },
        ],
      });
      const writable = await handle.createWritable();
      await writable.write(blob);
      await writable.close();
      return 'picker';
    } catch (err: unknown) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        return 'cancelled';
      }
      // Fall back to anchor download if picker is blocked (e.g., iframe sandbox)
    }
  }

  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  setTimeout(() => URL.revokeObjectURL(url), 1500);
  return 'download';
}

export async function shareToGoogleKeepOrCopy(
  groceryItems: GroceryItem[],
  inventoryItems: InventoryItem[],
  options: ExportFilterOptions
): Promise<{ mode: 'shared' | 'copied' | 'empty' | 'cancelled'; itemCount: number }> {
  const { title, body, itemCount } = buildKeepChecklistText(groceryItems, inventoryItems, options);
  if (itemCount === 0) {
    return { mode: 'empty', itemCount: 0 };
  }

  if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    try {
      await navigator.share({
        title,
        text: `${title}\n\n${body}`,
      });
      return { mode: 'shared', itemCount };
    } catch (err: unknown) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        return { mode: 'cancelled', itemCount };
      }
      // Fall back to clipboard copy
    }
  }

  await copyTextToClipboard(body);
  return { mode: 'copied', itemCount };
}

export async function shareFileToAndroidOrDownload(
  blob: Blob,
  filename: string,
  mimeType: string,
  ext: string,
  title: string
): Promise<'shared' | 'picker' | 'download' | 'cancelled'> {
  if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    try {
      const file = new File([blob], filename, { type: mimeType });
      const canShareFiles =
        typeof navigator.canShare === 'function' ? navigator.canShare({ files: [file] }) : false;
      if (canShareFiles) {
        await navigator.share({
          title,
          text: 'Saved from Grocery App (save into Documents/Grocery)',
          files: [file],
        });
        return 'shared';
      }
    } catch (err: unknown) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        return 'cancelled';
      }
      // Fallback to device download/picker
    }
  }
  return await saveBlobToDevice(blob, filename, mimeType, ext, true);
}

export async function copyTextToClipboard(text: string): Promise<void> {
  if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
    await navigator.clipboard.writeText(text);
    return;
  }
  const textarea = document.createElement('textarea');
  textarea.value = text;
  textarea.style.position = 'fixed';
  textarea.style.opacity = '0';
  document.body.appendChild(textarea);
  textarea.focus();
  textarea.select();
  document.execCommand('copy');
  document.body.removeChild(textarea);
}

export function parseBackupSnapshotJson(raw: string): LedgerSnapshot {
  const parsed: unknown = JSON.parse(raw);
  if (!parsed || typeof parsed !== 'object') {
    throw new Error('Backup file is not a valid JSON object.');
  }
  const candidate = parsed as Partial<LedgerSnapshot>;
  if (!Array.isArray(candidate.groceryItems) || !Array.isArray(candidate.inventoryItems)) {
    throw new Error('Backup file is missing grocery or inventory lists.');
  }
  return {
    version: typeof candidate.version === 'number' ? candidate.version : 1,
    exportedAt:
      typeof candidate.exportedAt === 'string' ? candidate.exportedAt : new Date().toISOString(),
    groceryItems: candidate.groceryItems,
    inventoryItems: candidate.inventoryItems,
    verificationLogs: Array.isArray(candidate.verificationLogs) ? candidate.verificationLogs : [],
    itemMemory: Array.isArray(candidate.itemMemory) ? candidate.itemMemory : [],
    settings: {
      autoSyncLowStock: candidate.settings?.autoSyncLowStock ?? true,
      confirmOnExit: candidate.settings?.confirmOnExit ?? true,
      activeCycle: candidate.settings?.activeCycle === 'monthly' ? 'monthly' : 'weekly',
      preferredFolderPath: candidate.settings?.preferredFolderPath ?? 'Documents/Grocery',
      lastFolderSyncAt: candidate.settings?.lastFolderSyncAt ?? null,
    },
  };
}
