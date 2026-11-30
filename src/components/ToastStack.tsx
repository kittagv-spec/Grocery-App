import { CheckCircle2, AlertTriangle, Info, X } from 'lucide-react';
import { ToastMessage } from '../types/ledger';

interface ToastStackProps {
  toasts: ToastMessage[];
  onDismiss: (id: string) => void;
}

export function ToastStack({ toasts, onDismiss }: ToastStackProps) {
  if (toasts.length === 0) return null;

  return (
    <div
      className="no-print fixed bottom-4 right-4 z-50 flex flex-col gap-2 max-w-sm w-[calc(100vw-2rem)]"
      role="status"
      aria-live="polite"
    >
      {toasts.map((toast) => {
        const iconColor =
          toast.tone === 'olive'
            ? 'text-[#3F5B3C]'
            : toast.tone === 'ochre'
            ? 'text-[#A96018]'
            : toast.tone === 'terracotta'
            ? 'text-[#B84A39]'
            : 'text-[#6B6054]';

        return (
          <div
            key={toast.id}
            className="flex items-start gap-3 rounded-lg border border-[#D4C8B8] bg-[#FFFDF9] px-4 py-3 shadow-sm transition-transform duration-150"
          >
            <div className={`mt-0.5 shrink-0 ${iconColor}`}>
              {toast.tone === 'olive' ? (
                <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
              ) : toast.tone === 'ochre' || toast.tone === 'terracotta' ? (
                <AlertTriangle className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Info className="h-4 w-4" aria-hidden="true" />
              )}
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-xs font-bold text-[#241F1A] leading-snug">{toast.title}</p>
              {toast.detail && (
                <p className="mt-0.5 text-xs text-[#6B6054] leading-snug">{toast.detail}</p>
              )}
            </div>
            <button
              type="button"
              onClick={() => onDismiss(toast.id)}
              aria-label="Dismiss notification"
              className="shrink-0 rounded p-1 text-[#6B6054] hover:bg-[#F3EDE2] hover:text-[#241F1A] transition-colors"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
