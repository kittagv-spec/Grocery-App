import { AlertTriangle, FileText, FolderSync, LogOut, X } from 'lucide-react';

interface ExitConfirmModalProps {
  open: boolean;
  remainingToBuyCount: number;
  hasLinkedFolder: boolean;
  onStay: () => void;
  onQuickExportTxt: () => Promise<void>;
  onQuickSyncFolder: () => Promise<void>;
  onConfirmExit: () => void;
}

export function ExitConfirmModal({
  open,
  remainingToBuyCount,
  hasLinkedFolder,
  onStay,
  onQuickExportTxt,
  onQuickSyncFolder,
  onConfirmExit,
}: ExitConfirmModalProps) {
  if (!open) return null;

  return (
    <div
      className="no-print fixed inset-0 z-50 flex items-center justify-center bg-[#241F1A]/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-exit-title"
    >
      <div className="w-full max-w-md rounded-xl border border-[#D4C8B8] bg-[#FFFDF9] shadow-xl overflow-hidden">
        <div className="flex items-center justify-between border-b border-[#E5DDD0] bg-[#FAF7F2] px-5 py-4">
          <h2 id="confirm-exit-title" className="text-base font-bold text-[#241F1A] flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 text-[#B84A39]" aria-hidden="true" />
            <span>Confirm Exit</span>
          </h2>
          <button
            type="button"
            onClick={onStay}
            aria-label="Stay in Larder Ledger"
            className="rounded-md p-1.5 text-[#6B6054] hover:bg-[#E5DDD0]/60 hover:text-[#241F1A]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <p className="text-sm text-[#241F1A] leading-relaxed">
            Are you sure you want to exit <span className="font-bold">Larder Ledger</span>?
          </p>
          <p className="text-xs text-[#6B6054] leading-relaxed">
            All groceries, home inventory, verification history, and your permanent item cache are
            already saved locally.
            {remainingToBuyCount > 0 && (
              <>
                {' '}
                You currently have{' '}
                <span className="font-bold tabular-nums text-[#241F1A]">
                  {remainingToBuyCount}
                </span>{' '}
                unchecked {remainingToBuyCount === 1 ? 'item' : 'items'} left to buy.
              </>
            )}
          </p>

          <div className="flex flex-wrap gap-2 pt-1">
            <button
              type="button"
              onClick={onQuickExportTxt}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#D4C8B8] bg-[#FAF7F2] px-3 py-2 text-xs font-bold text-[#241F1A] hover:border-[#3F5B3C] transition-colors"
            >
              <FileText className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Export .txt Before Exiting</span>
            </button>

            {hasLinkedFolder && (
              <button
                type="button"
                onClick={onQuickSyncFolder}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#D4C8B8] bg-[#FAF7F2] px-3 py-2 text-xs font-bold text-[#241F1A] hover:border-[#3F5B3C] transition-colors"
              >
                <FolderSync className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Sync Grocery Folder</span>
              </button>
            )}
          </div>

          <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-[#E5DDD0]">
            <button
              type="button"
              onClick={onStay}
              className="rounded-lg bg-[#3F5B3C] px-4 py-2 text-xs font-bold text-[#FFFDF9] hover:bg-[#32492F]"
            >
              Stay in App
            </button>
            <button
              type="button"
              onClick={onConfirmExit}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#B84A39] bg-[#FFFDF9] px-4 py-2 text-xs font-bold text-[#B84A39] hover:bg-[#B84A39] hover:text-[#FFFDF9] transition-colors"
            >
              <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Exit Now</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
