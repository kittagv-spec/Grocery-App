import { useState } from 'react';
import { CheckCircle2, X } from 'lucide-react';
import { CycleType, GroceryItem, getCurrentPeriodLabel } from '../types/ledger';

interface CompleteCycleModalProps {
  open: boolean;
  cycle: CycleType;
  cycleItems: GroceryItem[];
  onClose: () => void;
  onConfirm: (options: {
    cycle: CycleType;
    restockToInventory: boolean;
    keepStaplesForNextCycle: boolean;
  }) => void;
}

export function CompleteCycleModal({
  open,
  cycle,
  cycleItems,
  onClose,
  onConfirm,
}: CompleteCycleModalProps) {
  const [restockToInventory, setRestockToInventory] = useState(true);
  const [keepStaplesForNextCycle, setKeepStaplesForNextCycle] = useState(true);

  if (!open) return null;

  const verifiedCount = cycleItems.filter((i) => i.checked).length;
  const remainingCount = cycleItems.length - verifiedCount;
  const periodLabel = getCurrentPeriodLabel(cycle);

  return (
    <div
      className="no-print fixed inset-0 z-50 flex items-center justify-center bg-[#241F1A]/45 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="complete-cycle-title"
    >
      <div className="w-full max-w-md rounded-xl border border-[#D4C8B8] bg-[#FFFDF9] shadow-xl overflow-hidden">
        <div className="flex items-center justify-between border-b border-[#E5DDD0] bg-[#FAF7F2] px-5 py-4">
          <h2 id="complete-cycle-title" className="text-base font-bold text-[#241F1A] flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 text-[#3F5B3C]" aria-hidden="true" />
            <span>Complete {cycle === 'weekly' ? 'Weekly' : 'Monthly'} Verification</span>
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="rounded-md p-1.5 text-[#6B6054] hover:bg-[#E5DDD0]/60 hover:text-[#241F1A]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-5 space-y-4 text-xs sm:text-sm">
          <p className="text-[#6B6054]">
            Archive <span className="font-bold text-[#241F1A]">{periodLabel}</span> into your
            Verification History log:
          </p>

          <div className="grid grid-cols-2 gap-3 rounded-lg border border-[#E5DDD0] bg-[#FAF7F2] p-3.5 text-xs">
            <div>
              <p className="text-[#6B6054]">Verified items</p>
              <p className="mt-0.5 text-lg font-bold tabular-nums text-[#3F5B3C]">
                {verifiedCount}
              </p>
            </div>
            <div>
              <p className="text-[#6B6054]">Still remaining</p>
              <p className="mt-0.5 text-lg font-bold tabular-nums text-[#A96018]">
                {remainingCount}
              </p>
            </div>
          </div>

          <div className="space-y-3 pt-1">
            <label className="flex items-start gap-2.5 cursor-pointer text-xs text-[#241F1A]">
              <input
                type="checkbox"
                checked={restockToInventory}
                onChange={(e) => setRestockToInventory(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded border-[#D4C8B8] accent-[#3F5B3C]"
              />
              <span>
                <span className="font-bold block">Restock verified items to Home Inventory</span>
                <span className="text-[#6B6054]">
                  Adds verified quantities to matching pantry/fridge records, and starts tracking any
                  item that is not in Home Inventory yet.
                </span>
              </span>
            </label>

            <label className="flex items-start gap-2.5 cursor-pointer text-xs text-[#241F1A]">
              <input
                type="checkbox"
                checked={keepStaplesForNextCycle}
                onChange={(e) => setKeepStaplesForNextCycle(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded border-[#D4C8B8] accent-[#3F5B3C]"
              />
              <span>
                <span className="font-bold block">Reset recurring staples for next cycle</span>
                <span className="text-[#6B6054]">
                  Unchecks recurring staples so they are ready next {cycle === 'weekly' ? 'week' : 'month'}, while clearing checked one-off items.
                </span>
              </span>
            </label>
          </div>

          <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-[#E5DDD0]">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-[#D4C8B8] bg-[#FAF7F2] px-4 py-2 text-xs font-bold text-[#241F1A] hover:bg-[#F3EDE2]"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => {
                onConfirm({ cycle, restockToInventory, keepStaplesForNextCycle });
                onClose();
              }}
              className="rounded-lg bg-[#3F5B3C] px-4 py-2 text-xs font-bold text-[#FFFDF9] hover:bg-[#32492F]"
            >
              Log Verification
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
