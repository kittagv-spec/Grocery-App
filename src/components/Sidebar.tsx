import {
  ClipboardCheck,
  Package,
  Sparkles,
  History,
  FileDown,
  LogOut,
  X,
  HardDrive,
} from 'lucide-react';
import { ActiveView, CycleType } from '../types/ledger';

interface SidebarProps {
  activeView: ActiveView;
  onSelectView: (view: ActiveView) => void;
  activeCycle: CycleType;
  verifiedCount: number;
  totalCycleCount: number;
  lowStockCount: number;
  cachedItemCount: number;
  linkedFolderName: string | null;
  onRequestExit: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

const NAV_ITEMS: Array<{
  id: ActiveView;
  label: string;
  icon: typeof ClipboardCheck;
}> = [
  { id: 'checklist', label: 'Grocery Checklist', icon: ClipboardCheck },
  { id: 'inventory', label: 'Home Inventory', icon: Package },
  { id: 'ai', label: 'AI Kitchen Tools', icon: Sparkles },
  { id: 'history', label: 'Verification History', icon: History },
  { id: 'export', label: 'Export & Folder Cache', icon: FileDown },
];

export function Sidebar({
  activeView,
  onSelectView,
  activeCycle,
  verifiedCount,
  totalCycleCount,
  lowStockCount,
  cachedItemCount,
  linkedFolderName,
  onRequestExit,
  mobileOpen,
  onCloseMobile,
}: SidebarProps) {
  const handleNav = (view: ActiveView) => {
    onSelectView(view);
    onCloseMobile();
  };

  const sidebarContent = (
    <div className="flex h-full flex-col bg-[#F3EDE2] border-r border-[#E5DDD0] text-[#241F1A]">
      {/* Brand Mark — Clean single-line identity with small botanical basket mark */}
      <div className="flex items-center justify-between px-5 py-5 border-b border-[#E5DDD0]">
        <button
          type="button"
          onClick={() => handleNav('checklist')}
          className="flex items-center gap-2.5 text-left whitespace-nowrap shrink-0"
        >
          <svg
            viewBox="0 0 28 28"
            className="h-7 w-7 shrink-0 text-[#3F5B3C]"
            fill="none"
            aria-hidden="true"
          >
            <rect
              x="2"
              y="3"
              width="24"
              height="22"
              rx="4"
              stroke="currentColor"
              strokeWidth="1.8"
              fill="#FFFDF9"
            />
            <path
              d="M7.5 10.5h13M7.5 15h8.5M7.5 19.5h6"
              stroke="currentColor"
              strokeWidth="1.7"
              strokeLinecap="round"
            />
            <path
              d="M18.5 17.2l1.8 1.8 3.2-3.6"
              stroke="#B84A39"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
          <span className="font-display text-lg font-bold tracking-tight text-[#241F1A]">
            Larder Ledger
          </span>
        </button>

        <button
          type="button"
          onClick={onCloseMobile}
          aria-label="Close navigation menu"
          className="lg:hidden rounded-md p-2 text-[#6B6054] hover:bg-[#E5DDD0]/60 hover:text-[#241F1A]"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      {/* Primary Navigation */}
      <nav className="flex-1 px-3 py-5 space-y-1" aria-label="Main navigation">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive = activeView === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => handleNav(item.id)}
              aria-current={isActive ? 'page' : undefined}
              className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-sm font-semibold transition-colors whitespace-nowrap shrink-0 ${
                isActive
                  ? 'bg-[#3F5B3C] text-[#FFFDF9]'
                  : 'text-[#241F1A] hover:bg-[#E8DFD1]'
              }`}
            >
              <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span className="truncate">{item.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Quiet Unboxed Summary & Permanent Cache Info */}
      <div className="px-5 py-4 border-t border-[#E5DDD0] space-y-3 text-xs">
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-[#6B6054]">
            <span>{activeCycle === 'weekly' ? 'Weekly progress' : 'Monthly progress'}</span>
            <span className="tabular-nums font-bold text-[#241F1A]">
              {verifiedCount} / {totalCycleCount}
            </span>
          </div>
          <div className="flex items-center justify-between text-[#6B6054]">
            <span>Low or out of stock</span>
            <span
              className={`tabular-nums font-bold ${
                lowStockCount > 0 ? 'text-[#B84A39]' : 'text-[#3F5B3C]'
              }`}
            >
              {lowStockCount} {lowStockCount === 1 ? 'item' : 'items'}
            </span>
          </div>
          <div className="flex items-center justify-between text-[#6B6054]">
            <span className="inline-flex items-center gap-1.5">
              <HardDrive className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>Cached items</span>
            </span>
            <span className="tabular-nums font-bold text-[#241F1A]">{cachedItemCount}</span>
          </div>
        </div>

        <p className="text-[11px] leading-relaxed text-[#6B6054] pt-2 border-t border-[#E5DDD0]">
          {linkedFolderName
            ? `Folder linked: ${linkedFolderName}`
            : 'Target folder: Documents/Grocery'}
        </p>

        <button
          type="button"
          onClick={() => {
            onCloseMobile();
            onRequestExit();
          }}
          className="w-full flex items-center justify-center gap-2 rounded-lg border border-[#D4C8B8] bg-[#FFFDF9] px-3 py-2 text-xs font-bold text-[#241F1A] hover:border-[#B84A39] hover:text-[#B84A39] transition-colors whitespace-nowrap"
        >
          <LogOut className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>Exit App</span>
        </button>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop Fixed Sidebar */}
      <aside className="no-print hidden lg:block lg:w-64 lg:shrink-0 lg:sticky lg:top-0 lg:h-screen">
        {sidebarContent}
      </aside>

      {/* Mobile Slide-Over Drawer */}
      {mobileOpen && (
        <div className="no-print fixed inset-0 z-40 lg:hidden flex">
          <div
            className="fixed inset-0 bg-[#241F1A]/40"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside className="relative z-10 w-72 max-w-[85vw] h-full shadow-xl">
            {sidebarContent}
          </aside>
        </div>
      )}
    </>
  );
}
