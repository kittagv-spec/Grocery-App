import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Menu,
  Plus,
  Printer,
  RotateCcw,
  CheckCircle2,
  ClipboardCheck,
  Package,
  Sparkles,
  History,
  FileDown,
} from 'lucide-react';
import {
  ActiveView,
  CachedItemMemory,
  MIN_GROCERY_QTY,
  getStockStatus,
} from './types/ledger';
import { useLedgerStore } from './hooks/useLedgerStore';
import { Sidebar } from './components/Sidebar';
import { GroceryChecklistView } from './components/GroceryChecklistView';
import { HomeInventoryView } from './components/HomeInventoryView';
import { HistoryView } from './components/HistoryView';
import { ExportHubView } from './components/ExportHubView';
import { AiAssistantView } from './components/AiAssistantView';
import { ItemModal, ItemModalMode } from './components/ItemModal';
import { CompleteCycleModal } from './components/CompleteCycleModal';
import { ExitConfirmModal } from './components/ExitConfirmModal';
import { ToastStack } from './components/ToastStack';
import {
  buildPurchaseText,
  getExportFilename,
  saveBlobToDevice,
} from './utils/exportHelpers';

const VIEW_LABELS: Record<ActiveView, string> = {
  checklist: 'Grocery Checklist',
  inventory: 'Home Inventory',
  ai: 'AI Kitchen Tools',
  history: 'Verification History',
  export: 'Export & Folder Cache',
};

export default function App() {
  const store = useLedgerStore();
  const [activeView, setActiveView] = useState<ActiveView>('checklist');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [modalMode, setModalMode] = useState<ItemModalMode | null>(null);
  const [completeModalOpen, setCompleteModalOpen] = useState(false);
  const [exitModalOpen, setExitModalOpen] = useState(false);
  const [sessionExited, setSessionExited] = useState(false);

  const allowImmediateExitRef = useRef(false);

  const activeCycleItems = useMemo(
    () => store.groceryItems.filter((g) => g.cycle === store.settings.activeCycle),
    [store.groceryItems, store.settings.activeCycle]
  );

  const verifiedCycleCount = useMemo(
    () => activeCycleItems.filter((g) => g.checked).length,
    [activeCycleItems]
  );

  const remainingToBuyTotal = useMemo(
    () => store.groceryItems.filter((g) => !g.checked).length,
    [store.groceryItems]
  );

  const lowStockCount = useMemo(
    () => store.inventoryItems.filter((inv) => getStockStatus(inv) !== 'ok').length,
    [store.inventoryItems]
  );

  // Layer 1 Exit Guard: browser tab close / reload confirmation
  useEffect(() => {
    if (!store.settings.confirmOnExit || sessionExited) return;

    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      if (allowImmediateExitRef.current) return;
      e.preventDefault();
      e.returnValue = '';
    };

    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [store.settings.confirmOnExit, sessionExited]);

  // Layer 2 Exit Guard: Android mobile back button / browser back history sentinel
  useEffect(() => {
    if (!store.settings.confirmOnExit || sessionExited) return;

    try {
      window.history.pushState({ larderGuard: true }, '', window.location.href);
    } catch {
      // Ignore restricted history environments
    }

    const handlePopState = () => {
      if (allowImmediateExitRef.current) return;
      setExitModalOpen(true);
      try {
        window.history.pushState({ larderGuard: true }, '', window.location.href);
      } catch {
        // Ignore
      }
    };

    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, [store.settings.confirmOnExit, sessionExited]);

  const handleRequestExit = useCallback(() => {
    if (!store.settings.confirmOnExit) {
      allowImmediateExitRef.current = true;
      setSessionExited(true);
      return;
    }
    setExitModalOpen(true);
  }, [store.settings.confirmOnExit]);

  const handleConfirmExit = useCallback(() => {
    allowImmediateExitRef.current = true;
    setExitModalOpen(false);
    setSessionExited(true);
  }, []);

  const handleReopenSession = useCallback(() => {
    allowImmediateExitRef.current = false;
    setSessionExited(false);
  }, []);

  const handleQuickExportTxtOnExit = useCallback(async () => {
    const options = {
      scope: 'remaining' as const,
      cycleFilter: store.settings.activeCycle,
    };
    const txt = buildPurchaseText(store.groceryItems, store.inventoryItems, options);
    const filename = getExportFilename(options, 'txt');
    const blob = new Blob([txt], { type: 'text/plain;charset=utf-8' });
    const result = await saveBlobToDevice(blob, filename, 'text/plain', 'txt', true);
    if (result !== 'cancelled') {
      store.pushToast('Exported .txt purchase list', filename, 'olive');
    }
  }, [store]);

  const handleAddFromCache = useCallback(
    (mem: CachedItemMemory) => {
      store.addGroceryItem({
        name: mem.name,
        category: mem.category,
        cycle: mem.defaultCycle,
        quantity: Math.max(MIN_GROCERY_QTY, mem.defaultMinQty),
        unit: mem.unit,
        isStaple: true,
      });
    },
    [store]
  );

  // Calm closed session state after user explicitly confirms exit
  if (sessionExited) {
    return (
      <div className="min-h-screen bg-[#FAF7F2] text-[#241F1A] flex items-center justify-center p-6">
        <div className="max-w-md w-full rounded-xl border border-[#E5DDD0] bg-[#FFFDF9] p-7 text-center space-y-4">
          <CheckCircle2 className="mx-auto h-9 w-9 text-[#3F5B3C]" aria-hidden="true" />
          <h1 className="text-xl font-bold text-[#241F1A]">Session Closed Safely</h1>
          <p className="text-sm text-[#6B6054] leading-relaxed">
            Your grocery lists, home inventory, verification logs, and permanent item cache are
            saved on this device. You can now safely close this tab or reopen your ledger anytime.
          </p>
          <div className="pt-2">
            <button
              type="button"
              onClick={handleReopenSession}
              className="inline-flex items-center gap-2 rounded-lg bg-[#3F5B3C] px-5 py-2.5 text-xs font-bold text-[#FFFDF9] hover:bg-[#32492F] transition-colors"
            >
              <RotateCcw className="h-4 w-4" aria-hidden="true" />
              <span>Reopen Grocery App</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  const primaryAction =
    activeView === 'inventory'
      ? {
          label: 'Add Inventory Item',
          icon: Plus,
          onClick: () =>
            setModalMode({ kind: 'add_inventory', defaultCycle: store.settings.activeCycle }),
        }
      : activeView === 'export'
      ? {
          label: 'Print Sheet',
          icon: Printer,
          onClick: () => window.print(),
        }
      : {
          label: 'Add Grocery Item',
          icon: Plus,
          onClick: () =>
            setModalMode({ kind: 'add_grocery', defaultCycle: store.settings.activeCycle }),
        };

  const PrimaryIcon = primaryAction.icon;

  return (
    <div className="min-h-screen bg-[#FAF7F2] text-[#241F1A] flex">
      {/* Sidebar Navigation */}
      <Sidebar
        activeView={activeView}
        onSelectView={setActiveView}
        activeCycle={store.settings.activeCycle}
        verifiedCount={verifiedCycleCount}
        totalCycleCount={activeCycleItems.length}
        lowStockCount={lowStockCount}
        cachedItemCount={store.itemMemory.length}
        linkedFolderName={store.linkedFolderName}
        onRequestExit={handleRequestExit}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
      />

      {/* Main Content Workspace */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Bar Contract: Breadcrumb on Left, Single Primary Action on Right */}
        <header className="no-print sticky top-0 z-30 flex items-center justify-between gap-3 border-b border-[#E5DDD0] bg-[#FAF7F2]/95 backdrop-blur-xs px-4 sm:px-6 lg:px-8 py-2.5 sm:py-3.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden flex h-10 w-10 items-center justify-center rounded-lg border border-[#D4C8B8] bg-[#FFFDF9] text-[#241F1A] hover:bg-[#F3EDE2] shrink-0"
            >
              <Menu className="h-5 w-5" />
            </button>

            <div className="flex items-center gap-2 text-sm min-w-0 whitespace-nowrap">
              <span className="font-bold text-[#6B6054] hidden sm:inline">Grocery App</span>
              <span className="text-[#D4C8B8] hidden sm:inline" aria-hidden="true">
                /
              </span>
              <h1 className="font-bold text-[#241F1A] truncate">{VIEW_LABELS[activeView]}</h1>
            </div>
          </div>

          <button
            type="button"
            onClick={primaryAction.onClick}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#3F5B3C] px-3.5 sm:px-4 min-h-[40px] text-xs sm:text-sm font-bold text-[#FFFDF9] hover:bg-[#32492F] transition-colors whitespace-nowrap shrink-0"
          >
            <PrimaryIcon className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{primaryAction.label}</span>
          </button>
        </header>

        {/* Active View Viewport */}
        <main className="flex-1 px-3.5 sm:px-6 lg:px-8 py-5 pb-24 lg:pb-8 max-w-6xl w-full mx-auto">
          {activeView === 'checklist' && (
            <GroceryChecklistView
              groceryItems={store.groceryItems}
              inventoryItems={store.inventoryItems}
              itemMemory={store.itemMemory}
              activeCycle={store.settings.activeCycle}
              onChangeCycle={(cycle) => store.updateSettings({ activeCycle: cycle })}
              onQuickAdd={(input) => store.addGroceryItem(input)}
              onToggleChecked={store.toggleGroceryChecked}
              onStepQuantity={store.stepGroceryQuantity}
              onSetDeferred={store.setGroceryDeferred}
              onEditItem={(item) => setModalMode({ kind: 'edit_grocery', item })}
              onDeleteItem={store.deleteGroceryItem}
              onPullLowStock={store.pullLowStockToGrocery}
              onOpenCompleteModal={() => setCompleteModalOpen(true)}
              onOpenAddModal={() =>
                setModalMode({ kind: 'add_grocery', defaultCycle: store.settings.activeCycle })
              }
              onJumpToExport={() => setActiveView('export')}
              onNotify={store.pushToast}
            />
          )}

          {activeView === 'ai' && (
            <AiAssistantView
              groceryItems={store.groceryItems}
              inventoryItems={store.inventoryItems}
              verificationLogs={store.verificationLogs}
              activeCycle={store.settings.activeCycle}
              onAddGroceryItem={store.addGroceryItem}
              onApplyBatchCategorization={store.applyBatchCategorization}
              onApplyReceiptItems={store.applyReceiptScanItems}
              onApplyPantryItems={store.applyPantryScanItems}
              onNotify={store.pushToast}
            />
          )}

          {activeView === 'inventory' && (
            <HomeInventoryView
              inventoryItems={store.inventoryItems}
              groceryItems={store.groceryItems}
              autoSyncLowStock={store.settings.autoSyncLowStock}
              onToggleAutoSync={(enabled) =>
                store.updateSettings({ autoSyncLowStock: enabled })
              }
              onStepInventoryQty={store.stepInventoryQty}
              onChangeRestockCycle={(id, cycle) =>
                store.updateInventoryItem(id, { restockCycle: cycle })
              }
              onPushToGrocery={(item) => store.pushInventoryItemToGrocery(item)}
              onSyncAllLowStock={() => store.pullLowStockToGrocery()}
              onOpenAddInventoryModal={() =>
                setModalMode({ kind: 'add_inventory', defaultCycle: store.settings.activeCycle })
              }
              onAddUntrackedListItems={() => store.addUntrackedListItems('monthly')}
              onEditInventoryItem={(item) => setModalMode({ kind: 'edit_inventory', item })}
              onDeleteInventoryItem={store.deleteInventoryItem}
            />
          )}

          {activeView === 'history' && (
            <HistoryView
              logs={store.verificationLogs}
              onReuseLog={store.reuseHistoryLog}
              onNotify={(title, detail) => store.pushToast(title, detail, 'olive')}
            />
          )}

          {activeView === 'export' && (
            <ExportHubView
              groceryItems={store.groceryItems}
              inventoryItems={store.inventoryItems}
              itemMemory={store.itemMemory}
              settings={store.settings}
              isBrowserPersisted={store.isBrowserPersisted}
              linkedFolderName={store.linkedFolderName}
              onUpdateSettings={store.updateSettings}
              onBuildSnapshot={store.buildCurrentSnapshot}
              onConnectFolder={store.connectDocumentsGroceryFolder}
              onSyncFolderNow={store.syncNowToLinkedFolder}
              onRestoreFromFolder={store.restoreFromLinkedFolder}
              onDisconnectFolder={store.disconnectLinkedFolder}
              onImportBackupJson={store.importBackupJson}
              onQuickAddFromCache={handleAddFromCache}
              onRemoveCacheItem={store.removeItemMemory}
              onClearListsKeepCache={store.clearAllListsKeepCache}
              onResetSampleData={store.resetToSampleData}
              onNotify={store.pushToast}
            />
          )}
        </main>
      </div>

      {/* Add / Edit Grocery & Inventory Modal */}
      <ItemModal
        mode={modalMode}
        itemMemory={store.itemMemory}
        onClose={() => setModalMode(null)}
        onSaveGrocery={(data, editingId) => {
          if (editingId) {
            store.updateGroceryItem(editingId, data);
            store.pushToast(`Updated ${data.name}`, undefined, 'olive');
          } else {
            store.addGroceryItem(data);
          }
        }}
        onSaveInventory={(data, editingId) => {
          if (editingId) {
            store.updateInventoryItem(editingId, data);
            store.pushToast(`Updated ${data.name}`, undefined, 'olive');
          } else {
            store.addInventoryItem(data);
          }
        }}
      />

      {/* Complete Verification Modal */}
      <CompleteCycleModal
        open={completeModalOpen}
        cycle={store.settings.activeCycle}
        cycleItems={activeCycleItems}
        onClose={() => setCompleteModalOpen(false)}
        onConfirm={store.completeVerificationCycle}
      />

      {/* Confirm Exit Modal */}
      <ExitConfirmModal
        open={exitModalOpen}
        remainingToBuyCount={remainingToBuyTotal}
        hasLinkedFolder={Boolean(store.linkedFolderHandle)}
        onStay={() => setExitModalOpen(false)}
        onQuickExportTxt={handleQuickExportTxtOnExit}
        onQuickSyncFolder={store.syncNowToLinkedFolder}
        onConfirmExit={handleConfirmExit}
      />

      {/* Mobile Bottom Tab Bar for effortless one-handed phone navigation */}
      <nav
        aria-label="Mobile navigation"
        className="no-print safe-bottom lg:hidden fixed bottom-0 inset-x-0 z-30 border-t border-[#E5DDD0] bg-[#FFFDF9]/98 backdrop-blur-xs"
      >
        <div className="grid grid-cols-5">
          {(
            [
              { id: 'checklist', label: 'List', icon: ClipboardCheck },
              { id: 'inventory', label: 'Stock', icon: Package },
              { id: 'ai', label: 'AI', icon: Sparkles },
              { id: 'history', label: 'History', icon: History },
              { id: 'export', label: 'Export', icon: FileDown },
            ] as const
          ).map((tab) => {
            const Icon = tab.icon;
            const active = activeView === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveView(tab.id)}
                aria-current={active ? 'page' : undefined}
                className={`flex flex-col items-center justify-center gap-1 min-h-[56px] px-1 text-[11px] font-bold transition-colors whitespace-nowrap ${
                  active
                    ? 'text-[#3F5B3C] bg-[#F3EDE2]/70'
                    : 'text-[#6B6054] hover:text-[#241F1A]'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Toast Feedback */}
      <ToastStack toasts={store.toasts} onDismiss={store.dismissToast} />
    </div>
  );
}
