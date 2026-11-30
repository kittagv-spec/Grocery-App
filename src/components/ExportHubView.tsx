import { ChangeEvent, useMemo, useRef, useState } from 'react';
import {
  FileText,
  FileSpreadsheet,
  Share2,
  FolderSync,
  Printer,
  Copy,
  ExternalLink,
  Upload,
  Download,
  HardDrive,
  Plus,
  Trash2,
  ShieldCheck,
  RotateCcw,
} from 'lucide-react';
import {
  AppSettings,
  CachedItemMemory,
  CycleType,
  ExportCycleFilter,
  ExportScope,
  GroceryCategory,
  GroceryItem,
  InventoryItem,
  LedgerSnapshot,
} from '../types/ledger';
import {
  buildKeepChecklistText,
  buildPurchaseText,
  buildXlsxBlob,
  copyTextToClipboard,
  getExportFilename,
  saveBlobToDevice,
  shareFileToAndroidOrDownload,
  shareToGoogleKeepOrCopy,
} from '../utils/exportHelpers';
import { supportsDirectoryPicker } from '../utils/permanentCache';

interface ExportHubViewProps {
  groceryItems: GroceryItem[];
  inventoryItems: InventoryItem[];
  itemMemory: CachedItemMemory[];
  settings: AppSettings;
  isBrowserPersisted: boolean;
  linkedFolderName: string | null;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
  onBuildSnapshot: () => LedgerSnapshot;
  onConnectFolder: () => Promise<void>;
  onSyncFolderNow: () => Promise<void>;
  onRestoreFromFolder: () => Promise<void>;
  onDisconnectFolder: () => Promise<void>;
  onImportBackupJson: (raw: string) => boolean;
  onQuickAddFromCache: (mem: CachedItemMemory) => void;
  onRemoveCacheItem: (key: string) => void;
  onClearListsKeepCache: () => void;
  onResetSampleData: () => void;
  onNotify: (title: string, detail?: string, tone?: 'olive' | 'ochre' | 'terracotta' | 'neutral') => void;
}

export function ExportHubView({
  groceryItems,
  inventoryItems,
  itemMemory,
  settings,
  isBrowserPersisted,
  linkedFolderName,
  onUpdateSettings,
  onBuildSnapshot,
  onConnectFolder,
  onSyncFolderNow,
  onRestoreFromFolder,
  onDisconnectFolder,
  onImportBackupJson,
  onQuickAddFromCache,
  onRemoveCacheItem,
  onClearListsKeepCache,
  onResetSampleData,
  onNotify,
}: ExportHubViewProps) {
  const [scope, setScope] = useState<ExportScope>('remaining');
  const [cycleFilter, setCycleFilter] = useState<ExportCycleFilter>(settings.activeCycle);
  const [cacheSearch, setCacheSearch] = useState('');
  const [keepCopiedRecently, setKeepCopiedRecently] = useState(false);
  const [confirmClearStep, setConfirmClearStep] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const hasDirPicker = supportsDirectoryPicker();

  const previewText = useMemo(
    () => buildPurchaseText(groceryItems, inventoryItems, { scope, cycleFilter }),
    [groceryItems, inventoryItems, scope, cycleFilter]
  );

  const keepPreview = useMemo(
    () => buildKeepChecklistText(groceryItems, inventoryItems, { scope, cycleFilter }),
    [groceryItems, inventoryItems, scope, cycleFilter]
  );

  const filteredCache = useMemo(() => {
    const q = cacheSearch.trim().toLowerCase();
    return [...itemMemory]
      .filter((m) => !q || m.name.toLowerCase().includes(q) || m.category.toLowerCase().includes(q))
      .sort((a, b) => b.timesUsed - a.timesUsed || a.name.localeCompare(b.name));
  }, [itemMemory, cacheSearch]);

  const handleExportTxt = async () => {
    const filename = getExportFilename({ scope, cycleFilter }, 'txt');
    const blob = new Blob([previewText], { type: 'text/plain;charset=utf-8' });
    const mode = await saveBlobToDevice(blob, filename, 'text/plain', 'txt', true);
    if (mode === 'picker') {
      onNotify('Saved .txt to your chosen folder', filename, 'olive');
    } else if (mode === 'download') {
      onNotify(
        'Downloaded .txt purchase list',
        `Saved ${filename} — move or save into Documents/Grocery on Android.`,
        'olive'
      );
    }
  };

  const handleExportXlsx = async () => {
    const filename = getExportFilename({ scope, cycleFilter }, 'xlsx');
    const blob = buildXlsxBlob(groceryItems, inventoryItems, { scope, cycleFilter });
    const mode = await saveBlobToDevice(
      blob,
      filename,
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'xlsx',
      true
    );
    if (mode === 'picker') {
      onNotify('Saved .xlsx Excel workbook', filename, 'olive');
    } else if (mode === 'download') {
      onNotify(
        'Downloaded .xlsx Excel workbook',
        `${filename} includes Purchase List and Home Inventory sheets.`,
        'olive'
      );
    }
  };

  const handleShareFileAndroid = async (format: 'txt' | 'xlsx') => {
    const filename = getExportFilename({ scope, cycleFilter }, format);
    const isTxt = format === 'txt';
    const blob = isTxt
      ? new Blob([previewText], { type: 'text/plain;charset=utf-8' })
      : buildXlsxBlob(groceryItems, inventoryItems, { scope, cycleFilter });
    const mime = isTxt
      ? 'text/plain'
      : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

    const result = await shareFileToAndroidOrDownload(
      blob,
      filename,
      mime,
      format,
      'Larder Ledger Purchase List'
    );

    if (result === 'shared') {
      onNotify('Opened Android Share Sheet', `Save ${filename} into Documents/Grocery or any app.`, 'olive');
    } else if (result === 'picker') {
      onNotify(`Saved .${format} file`, filename, 'olive');
    } else if (result === 'download') {
      onNotify(
        `Downloaded ${filename}`,
        'File sharing is available on mobile browsers; saved directly to device downloads.',
        'neutral'
      );
    }
  };

  const handleSendToKeep = async () => {
    const result = await shareToGoogleKeepOrCopy(groceryItems, inventoryItems, {
      scope,
      cycleFilter,
    });
    if (result.mode === 'empty') {
      onNotify('List is empty', 'Add or uncheck at least one item before sending to Keep.', 'ochre');
      return;
    }
    if (result.mode === 'shared') {
      onNotify(
        'Shared to device apps',
        'Choose Google Keep in the Android Share Sheet to save this checklist.',
        'olive'
      );
    } else if (result.mode === 'copied') {
      setKeepCopiedRecently(true);
      onNotify(
        'Copied Keep-ready checklist',
        'Click "Open Google Keep" below and paste into a new Keep list.',
        'olive'
      );
    }
  };

  const handleCopyKeepOnly = async () => {
    if (keepPreview.itemCount === 0) {
      onNotify('Nothing to copy', 'Current selection has 0 items.', 'ochre');
      return;
    }
    await copyTextToClipboard(`${keepPreview.title}\n${keepPreview.body}`);
    setKeepCopiedRecently(true);
    onNotify(
      'Copied checklist for Google Keep',
      `${keepPreview.itemCount} lines copied — paste into a Google Keep note or list.`,
      'olive'
    );
  };

  const handleSaveCacheJson = async (useShare: boolean) => {
    const snapshot = onBuildSnapshot();
    const jsonText = JSON.stringify(snapshot, null, 2);
    const filename = 'grocery-permanent-cache.json';
    const blob = new Blob([jsonText], { type: 'application/json;charset=utf-8' });

    if (useShare) {
      const res = await shareFileToAndroidOrDownload(
        blob,
        filename,
        'application/json',
        'json',
        'Grocery Permanent Cache Backup'
      );
      if (res !== 'cancelled') {
        onNotify(
          'Cache file ready for Documents/Grocery',
          'Store grocery-permanent-cache.json inside your Documents/Grocery folder.',
          'olive'
        );
      }
      return;
    }

    const res = await saveBlobToDevice(blob, filename, 'application/json', 'json', true);
    if (res !== 'cancelled') {
      onNotify(
        'Saved permanent cache (.json)',
        'Keep grocery-permanent-cache.json in Documents/Grocery for anytime restore.',
        'olive'
      );
    }
  };

  const handleFileImport = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        onImportBackupJson(reader.result);
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handlePrint = () => {
    window.print();
  };

  return (
    <div className="space-y-6">
      {/* Header & Export Scope Selector */}
      <section className="no-print ledger-header-surface rounded-xl border border-[#E5DDD0] p-5 sm:p-6">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <h2 className="text-xl sm:text-2xl font-bold text-[#241F1A]">
              Export Purchase List, Google Keep &amp; Documents/Grocery Cache
            </h2>
            <p className="mt-1 text-xs sm:text-sm text-[#6B6054]">
              Export ready-to-buy checklists in `.txt` or `.xlsx`, send them straight to Google
              Keep, or sync your permanent item cache with your `Documents/Grocery` folder.
            </p>
          </div>

          <button
            type="button"
            onClick={handlePrint}
            className="inline-flex items-center gap-2 rounded-lg bg-[#3F5B3C] px-4 py-2 text-xs font-bold text-[#FFFDF9] hover:bg-[#32492F] self-start lg:self-auto whitespace-nowrap"
          >
            <Printer className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Print Sheet</span>
          </button>
        </div>

        {/* Scope & Cycle Filter Controls */}
        <div className="mt-5 pt-4 border-t border-[#E5DDD0] flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-bold text-[#6B6054]">Include:</span>
            <div className="inline-flex flex-wrap rounded-lg border border-[#D4C8B8] bg-[#FAF7F2] p-1">
              {(
                [
                  { id: 'remaining', label: 'Items to Buy Only' },
                  { id: 'full_checklist', label: 'Full Checklist' },
                  { id: 'inventory', label: 'Home Inventory' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setScope(opt.id)}
                  className={`rounded-md px-3 py-1.5 text-xs font-bold transition-colors whitespace-nowrap ${
                    scope === opt.id
                      ? 'bg-[#3F5B3C] text-[#FFFDF9]'
                      : 'text-[#6B6054] hover:text-[#241F1A]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {scope !== 'inventory' && (
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-bold text-[#6B6054]">Cycle:</span>
              <div className="inline-flex rounded-lg border border-[#D4C8B8] bg-[#FAF7F2] p-1">
                {(
                  [
                    { id: 'weekly', label: 'Weekly' },
                    { id: 'monthly', label: 'Monthly' },
                    { id: 'both', label: 'Both' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setCycleFilter(opt.id)}
                    className={`rounded-md px-3 py-1.5 text-xs font-bold transition-colors whitespace-nowrap ${
                      cycleFilter === opt.id
                        ? 'bg-[#3F5B3C] text-[#FFFDF9]'
                        : 'text-[#6B6054] hover:text-[#241F1A]'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </section>

      {/* Two-Column Action Grid: Purchase Export + Google Keep */}
      <div className="no-print grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Panel 1: .txt and .xlsx Export & Android Save */}
        <section className="rounded-xl border border-[#E5DDD0] bg-[#FFFDF9] p-5 flex flex-col justify-between gap-4">
          <div>
            <h3 className="text-base font-bold text-[#241F1A]">
              Purchase List Files (.txt &amp; .xlsx)
            </h3>
            <p className="mt-1 text-xs text-[#6B6054] leading-relaxed">
              Save clean purchase lists to your phone or computer. Where your browser supports
              folder selection, the save dialog opens in your Documents folder so you can save
              directly inside <span className="font-bold text-[#241F1A]">Documents/Grocery</span>.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={handleExportTxt}
              className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#3F5B3C] px-4 py-2.5 text-xs font-bold text-[#FFFDF9] hover:bg-[#32492F] transition-colors whitespace-nowrap"
            >
              <FileText className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Export .txt File</span>
            </button>

            <button
              type="button"
              onClick={handleExportXlsx}
              className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#3F5B3C] px-4 py-2.5 text-xs font-bold text-[#FFFDF9] hover:bg-[#32492F] transition-colors whitespace-nowrap"
            >
              <FileSpreadsheet className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Export .xlsx Excel</span>
            </button>

            <button
              type="button"
              onClick={() => handleShareFileAndroid('txt')}
              className="inline-flex items-center justify-center gap-2 rounded-lg border border-[#D4C8B8] bg-[#FAF7F2] px-3.5 py-2.5 text-xs font-bold text-[#241F1A] hover:border-[#3F5B3C] transition-colors whitespace-nowrap"
            >
              <Share2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>Android Share .txt</span>
            </button>

            <button
              type="button"
              onClick={() => handleShareFileAndroid('xlsx')}
              className="inline-flex items-center justify-center gap-2 rounded-lg border border-[#D4C8B8] bg-[#FAF7F2] px-3.5 py-2.5 text-xs font-bold text-[#241F1A] hover:border-[#3F5B3C] transition-colors whitespace-nowrap"
            >
              <Share2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>Android Share .xlsx</span>
            </button>
          </div>
        </section>

        {/* Panel 2: Store on Google Keep App */}
        <section className="rounded-xl border border-[#E5DDD0] bg-[#FFFDF9] p-5 flex flex-col justify-between gap-4">
          <div>
            <h3 className="text-base font-bold text-[#241F1A]">Store on Google Keep App</h3>
            <p className="mt-1 text-xs text-[#6B6054] leading-relaxed">
              On Android mobile, tap <span className="font-bold text-[#241F1A]">Send to Google Keep</span>{' '}
              to open the Android Share Sheet and pick <span className="font-bold text-[#241F1A]">Keep Notes</span>.
              On desktop, copy the Keep-formatted list and paste directly into a Google Keep
              checklist (each line turns into a checkbox).
            </p>
          </div>

          <div className="space-y-2.5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={handleSendToKeep}
                className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#A96018] px-4 py-2.5 text-xs font-bold text-[#FFFDF9] hover:bg-[#8E4F12] transition-colors whitespace-nowrap"
              >
                <Share2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>Send to Google Keep</span>
              </button>

              <button
                type="button"
                onClick={handleCopyKeepOnly}
                className="inline-flex items-center justify-center gap-2 rounded-lg border border-[#D4C8B8] bg-[#FAF7F2] px-3.5 py-2.5 text-xs font-bold text-[#241F1A] hover:border-[#A96018] transition-colors whitespace-nowrap"
              >
                <Copy className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>Copy Keep Checklist</span>
              </button>
            </div>

            <div className="flex items-center justify-between pt-1 text-xs">
              <span className="text-[#6B6054] tabular-nums">
                {keepCopiedRecently
                  ? 'Checklist copied — ready to paste in Keep.'
                  : `${keepPreview.itemCount} items formatted for Keep`}
              </span>
              <a
                href="https://keep.google.com/"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 font-bold text-[#3F5B3C] hover:underline whitespace-nowrap"
              >
                <span>Open Google Keep</span>
                <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
              </a>
            </div>
          </div>
        </section>
      </div>

      {/* Documents/Grocery Folder Memory & Permanent Item Cache Section */}
      <section className="no-print rounded-xl border border-[#E5DDD0] bg-[#FFFDF9] p-5 sm:p-6 space-y-5">
        <div className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
          <div>
            <h3 className="text-base font-bold text-[#241F1A] flex items-center gap-2">
              <HardDrive className="h-4 w-4 text-[#3F5B3C]" aria-hidden="true" />
              <span>Documents/Grocery Folder Sync &amp; Permanent Item Cache</span>
            </h3>
            <p className="mt-1 text-xs text-[#6B6054] max-w-2xl leading-relaxed">
              Your items, inventory, and history are permanently cached in browser IndexedDB
              {isBrowserPersisted ? ' (persistent storage granted)' : ''}. You can also link or save
              a <span className="font-bold text-[#241F1A]">Documents/Grocery</span> folder cache
              file (<span className="font-bold text-[#241F1A]">grocery-permanent-cache.json</span>)
              so your memory stays safely stored inside your Android Documents folder.
            </p>
            {settings.lastFolderSyncAt && (
              <p className="mt-1 text-xs font-semibold text-[#3F5B3C]">
                Last folder sync ({linkedFolderName ?? settings.preferredFolderPath}):{' '}
                {new Date(settings.lastFolderSyncAt).toLocaleString('en-US', {
                  dateStyle: 'medium',
                  timeStyle: 'short',
                })}
              </p>
            )}
          </div>

          <div className="flex flex-wrap gap-2 shrink-0">
            {hasDirPicker && (
              <>
                <button
                  type="button"
                  onClick={linkedFolderName ? onSyncFolderNow : onConnectFolder}
                  className="inline-flex items-center gap-2 rounded-lg bg-[#3F5B3C] px-3.5 py-2 text-xs font-bold text-[#FFFDF9] hover:bg-[#32492F] whitespace-nowrap"
                >
                  <FolderSync className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>
                    {linkedFolderName
                      ? 'Sync Documents/Grocery Now'
                      : 'Link Documents/Grocery Folder'}
                  </span>
                </button>
                {linkedFolderName && (
                  <>
                    <button
                      type="button"
                      onClick={onRestoreFromFolder}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[#D4C8B8] bg-[#FAF7F2] px-3 py-2 text-xs font-bold text-[#241F1A] hover:border-[#3F5B3C] whitespace-nowrap"
                    >
                      <span>Load Folder Cache</span>
                    </button>
                    <button
                      type="button"
                      onClick={onDisconnectFolder}
                      className="rounded-lg border border-[#E5DDD0] px-3 py-2 text-xs font-semibold text-[#6B6054] hover:text-[#B84A39] whitespace-nowrap"
                    >
                      Unlink
                    </button>
                  </>
                )}
              </>
            )}

            <button
              type="button"
              onClick={() => handleSaveCacheJson(false)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#D4C8B8] bg-[#FAF7F2] px-3.5 py-2 text-xs font-bold text-[#241F1A] hover:border-[#3F5B3C] whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>Save Cache (.json)</span>
            </button>

            <button
              type="button"
              onClick={() => handleSaveCacheJson(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#D4C8B8] bg-[#FAF7F2] px-3.5 py-2 text-xs font-bold text-[#241F1A] hover:border-[#3F5B3C] whitespace-nowrap"
            >
              <Share2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>Share Cache to Android</span>
            </button>

            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#D4C8B8] bg-[#FAF7F2] px-3.5 py-2 text-xs font-bold text-[#241F1A] hover:border-[#3F5B3C] whitespace-nowrap"
            >
              <Upload className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>Restore Cache (.json)</span>
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept=".json,application/json"
              onChange={handleFileImport}
              className="hidden"
            />
          </div>
        </div>

        {/* Permanent Remembered Items Catalog */}
        <div className="pt-4 border-t border-[#E5DDD0]">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between mb-3">
            <div>
              <h4 className="text-sm font-bold text-[#241F1A]">
                Permanent Item Memory Catalog ({itemMemory.length} remembered items)
              </h4>
              <p className="text-xs text-[#6B6054]">
                Every item you enter is remembered here so you can re-add it in one click or get
                instant autocomplete.
              </p>
            </div>
            <input
              type="search"
              value={cacheSearch}
              onChange={(e) => setCacheSearch(e.target.value)}
              placeholder="Search remembered items..."
              className="rounded-lg border border-[#D4C8B8] bg-[#FAF7F2] px-3 py-1.5 text-xs text-[#241F1A] focus:border-[#3F5B3C] w-full sm:w-64"
            />
          </div>

          {filteredCache.length === 0 ? (
            <p className="text-xs text-[#6B6054] py-4">No cached items match your search.</p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 max-h-64 overflow-y-auto pr-1">
              {filteredCache.map((mem) => (
                <div
                  key={mem.key}
                  className="flex items-center justify-between gap-2 rounded-lg border border-[#E5DDD0] bg-[#FAF7F2] px-3 py-2 text-xs"
                >
                  <div className="min-w-0">
                    <p className="font-bold text-[#241F1A] truncate">{mem.name}</p>
                    <p className="text-[11px] text-[#6B6054] truncate">
                      {mem.category} · {mem.unit} · {mem.defaultCycle}
                    </p>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => onQuickAddFromCache(mem)}
                      title={`Add ${mem.name} to ${mem.defaultCycle} list`}
                      className="rounded p-1.5 text-[#3F5B3C] hover:bg-[#3F5B3C]/10"
                      aria-label={`Add ${mem.name} from cache`}
                    >
                      <Plus className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onRemoveCacheItem(mem.key)}
                      title={`Remove ${mem.name} from cache`}
                      className="rounded p-1.5 text-[#6B6054] hover:text-[#B84A39]"
                      aria-label={`Remove ${mem.name} from cache`}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* Exit Guard & Data Preferences */}
      <section className="no-print rounded-xl border border-[#E5DDD0] bg-[#FFFDF9] p-5 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-2">
          <h3 className="text-sm font-bold text-[#241F1A] flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-[#3F5B3C]" aria-hidden="true" />
            <span>Exit Confirmation &amp; Ledger Controls</span>
          </h3>
          <label className="inline-flex items-center gap-2.5 text-xs text-[#241F1A] cursor-pointer">
            <input
              type="checkbox"
              checked={settings.confirmOnExit}
              onChange={(e) => onUpdateSettings({ confirmOnExit: e.target.checked })}
              className="h-4 w-4 rounded border-[#D4C8B8] accent-[#3F5B3C]"
            />
            <span>Ask for confirmation before leaving or closing the app</span>
          </label>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {!confirmClearStep ? (
            <button
              type="button"
              onClick={() => setConfirmClearStep(true)}
              className="rounded-lg border border-[#D4C8B8] bg-[#FAF7F2] px-3.5 py-2 text-xs font-bold text-[#241F1A] hover:border-[#B84A39] hover:text-[#B84A39] whitespace-nowrap"
            >
              Clear Lists (Keep Cache)
            </button>
          ) : (
            <div className="inline-flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  onClearListsKeepCache();
                  setConfirmClearStep(false);
                }}
                className="rounded-lg bg-[#B84A39] px-3.5 py-2 text-xs font-bold text-[#FFFDF9] whitespace-nowrap"
              >
                Confirm Clear Lists
              </button>
              <button
                type="button"
                onClick={() => setConfirmClearStep(false)}
                className="rounded-lg border border-[#D4C8B8] px-3 py-2 text-xs font-semibold text-[#6B6054] whitespace-nowrap"
              >
                Cancel
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={onResetSampleData}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#D4C8B8] bg-[#FAF7F2] px-3.5 py-2 text-xs font-bold text-[#241F1A] hover:border-[#3F5B3C] whitespace-nowrap"
          >
            <RotateCcw className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>Load Starter Sample</span>
          </button>
        </div>
      </section>

      {/* Live Printable & Plain-Text Preview */}
      <section className="print-surface rounded-xl border border-[#E5DDD0] bg-[#FFFDF9] p-5 sm:p-6">
        <div className="no-print flex items-center justify-between gap-2 pb-3 mb-4 border-b border-[#E5DDD0]">
          <h3 className="text-sm font-bold text-[#241F1A]">
            Live Preview (.txt &amp; Print Sheet)
          </h3>
          <span className="text-xs text-[#6B6054]">
            {getExportFilename({ scope, cycleFilter }, 'txt')}
          </span>
        </div>

        <pre className="whitespace-pre-wrap break-words text-xs sm:text-sm leading-relaxed text-[#241F1A] font-sans">
          {previewText}
        </pre>
      </section>
    </div>
  );
}
