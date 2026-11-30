import { useMemo, useState } from 'react';
import { History, RotateCcw, FileText, CheckCircle2, Circle } from 'lucide-react';
import { CycleType, VerificationLog } from '../types/ledger';
import { buildHistoryLogText, saveBlobToDevice } from '../utils/exportHelpers';

interface HistoryViewProps {
  logs: VerificationLog[];
  onReuseLog: (log: VerificationLog, onlyUnverified: boolean) => void;
  onNotify: (title: string, detail?: string) => void;
}

export function HistoryView({ logs, onReuseLog, onNotify }: HistoryViewProps) {
  const [cycleFilter, setCycleFilter] = useState<'all' | CycleType>('all');
  const [selectedLogId, setSelectedLogId] = useState<string | null>(logs[0]?.id ?? null);

  const filteredLogs = useMemo(() => {
    return logs.filter((l) => cycleFilter === 'all' || l.cycle === cycleFilter);
  }, [logs, cycleFilter]);

  const activeLog = useMemo(() => {
    if (filteredLogs.length === 0) return null;
    return filteredLogs.find((l) => l.id === selectedLogId) ?? filteredLogs[0];
  }, [filteredLogs, selectedLogId]);

  const handleExportReceiptTxt = async (log: VerificationLog) => {
    const content = buildHistoryLogText(log);
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const slug = log.periodLabel.replace(/[^a-zA-Z0-9]+/g, '-');
    const result = await saveBlobToDevice(
      blob,
      `Grocery-Verification-${slug}.txt`,
      'text/plain',
      'txt',
      true
    );
    if (result !== 'cancelled') {
      onNotify('Saved verification receipt (.txt)', `${log.periodLabel} exported cleanly.`);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header + Cycle Filter */}
      <section className="ledger-header-surface rounded-xl border border-[#E5DDD0] p-5 sm:p-6 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-xl sm:text-2xl font-bold text-[#241F1A]">
            Verification History Log
          </h2>
          <p className="mt-1 text-xs sm:text-sm text-[#6B6054]">
            Review past weekly and monthly audits, re-queue previous items, or save a `.txt`
            verification receipt.
          </p>
        </div>

        <div className="inline-flex rounded-lg border border-[#D4C8B8] bg-[#FAF7F2] p-1 self-start sm:self-auto">
          {(
            [
              { id: 'all', label: 'All Cycles' },
              { id: 'weekly', label: 'Weekly' },
              { id: 'monthly', label: 'Monthly' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setCycleFilter(tab.id)}
              className={`rounded-md px-3 py-1.5 text-xs font-bold transition-colors whitespace-nowrap ${
                cycleFilter === tab.id
                  ? 'bg-[#3F5B3C] text-[#FFFDF9]'
                  : 'text-[#6B6054] hover:text-[#241F1A]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </section>

      {filteredLogs.length === 0 ? (
        <section className="rounded-xl border border-[#E5DDD0] bg-[#FFFDF9] px-6 py-12 text-center">
          <History className="mx-auto h-7 w-7 text-[#6B6054]/60" aria-hidden="true" />
          <h3 className="mt-3 text-base font-bold text-[#241F1A]">No verification logs yet</h3>
          <p className="mt-1 text-xs text-[#6B6054] max-w-md mx-auto">
            Finish a weekly or monthly checklist and click Complete Verification to record your
            first audit snapshot here.
          </p>
        </section>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Master List */}
          <div className="lg:col-span-5 rounded-xl border border-[#E5DDD0] bg-[#FFFDF9] divide-y divide-[#E5DDD0] overflow-hidden">
            {filteredLogs.map((log) => {
              const isSelected = activeLog?.id === log.id;
              const dateStr = new Date(log.completedAt).toLocaleDateString('en-US', {
                month: 'short',
                day: 'numeric',
                year: 'numeric',
              });
              return (
                <button
                  key={log.id}
                  type="button"
                  onClick={() => setSelectedLogId(log.id)}
                  className={`w-full text-left px-4 py-4 transition-colors ${
                    isSelected ? 'bg-[#F3EDE2]' : 'hover:bg-[#FAF7F2]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-bold text-[#241F1A]">{log.periodLabel}</span>
                    <span className="text-xs font-bold tabular-nums text-[#3F5B3C]">
                      {log.verifiedCount}/{log.totalItems} verified
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-[#6B6054]">
                    {log.cycle === 'weekly' ? 'Weekly audit' : 'Monthly audit'} · Completed{' '}
                    {dateStr} · {log.restockedToInventoryCount} restocked
                  </p>
                </button>
              );
            })}
          </div>

          {/* Detail Audit Sheet */}
          {activeLog && (
            <div className="lg:col-span-7 rounded-xl border border-[#E5DDD0] bg-[#FFFDF9] overflow-hidden">
              <div className="p-5 border-b border-[#E5DDD0] bg-[#FAF7F2]">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                  <div>
                    <p className="text-xs font-semibold text-[#6B6054]">
                      {activeLog.cycle === 'weekly' ? 'Weekly Verification' : 'Monthly Verification'}{' '}
                      ·{' '}
                      {new Date(activeLog.completedAt).toLocaleString('en-US', {
                        dateStyle: 'medium',
                        timeStyle: 'short',
                      })}
                    </p>
                    <h3 className="mt-1 text-lg font-bold text-[#241F1A]">
                      {activeLog.periodLabel}
                    </h3>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => onReuseLog(activeLog, false)}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[#3F5B3C] px-3 py-1.5 text-xs font-bold text-[#FFFDF9] hover:bg-[#32492F] whitespace-nowrap"
                    >
                      <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Reuse All</span>
                    </button>
                    {activeLog.verifiedCount < activeLog.totalItems && (
                      <button
                        type="button"
                        onClick={() => onReuseLog(activeLog, true)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-[#D4C8B8] bg-[#FFFDF9] px-3 py-1.5 text-xs font-bold text-[#241F1A] hover:border-[#3F5B3C] whitespace-nowrap"
                      >
                        <span>Reuse Unchecked</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => handleExportReceiptTxt(activeLog)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[#D4C8B8] bg-[#FFFDF9] px-3 py-1.5 text-xs font-bold text-[#241F1A] hover:border-[#3F5B3C] whitespace-nowrap"
                    >
                      <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Save .txt</span>
                    </button>
                  </div>
                </div>
              </div>

              <div className="divide-y divide-[#E5DDD0]">
                {activeLog.itemsSnapshot.map((item, idx) => (
                  <div
                    key={`${item.name}-${idx}`}
                    className="flex items-center justify-between gap-3 px-5 py-3 text-sm"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      {item.verified ? (
                        <CheckCircle2
                          className="h-4 w-4 shrink-0 text-[#3F5B3C]"
                          aria-hidden="true"
                        />
                      ) : (
                        <Circle className="h-4 w-4 shrink-0 text-[#A96018]" aria-hidden="true" />
                      )}
                      <div className="min-w-0">
                        <p className="font-semibold text-[#241F1A] truncate">{item.name}</p>
                        <p className="text-xs text-[#6B6054]">
                          {item.category} · {item.verified ? 'Verified' : 'Skipped'}
                        </p>
                      </div>
                    </div>
                    <span className="text-xs font-bold tabular-nums text-[#241F1A] whitespace-nowrap">
                      {item.quantity} {item.unit}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
