import { CalendarClock, Gauge, Terminal } from 'lucide-react';

export type MobileNavSection = 'quotas' | 'schedule' | 'debug';

interface MobileBottomNavProps {
  activeSection: MobileNavSection;
  warningCount: number;
  debugErrorCount: number;
  onSelect: (section: MobileNavSection) => void;
}

export function MobileBottomNav({
  activeSection,
  warningCount,
  debugErrorCount,
  onSelect,
}: MobileBottomNavProps) {
  const items: {
    key: MobileNavSection;
    label: string;
    icon: typeof Gauge;
    badge?: number;
    badgeTone?: 'amber' | 'red';
  }[] = [
    {
      key: 'quotas',
      label: 'Kontingente',
      icon: Gauge,
      badge: warningCount > 0 ? warningCount : undefined,
      badgeTone: 'amber',
    },
    {
      key: 'schedule',
      label: 'Reset-Plan',
      icon: CalendarClock,
    },
    {
      key: 'debug',
      label: 'Debugging',
      icon: Terminal,
      badge: debugErrorCount > 0 ? debugErrorCount : undefined,
      badgeTone: 'red',
    },
  ];

  return (
    <nav
      aria-label="Smartphone-Navigation"
      data-testid="mobile-bottom-nav"
      className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 backdrop-blur-md border-t border-slate-200 pb-safe"
    >
      <div className="grid grid-cols-3 h-14">
        {items.map((item) => {
          const Icon = item.icon;
          const active = activeSection === item.key;
          return (
            <button
              key={item.key}
              type="button"
              onClick={() => onSelect(item.key)}
              aria-current={active ? 'page' : undefined}
              className={`relative flex flex-col items-center justify-center min-h-[44px] px-2 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-blue-700 ${
                active ? 'text-slate-950 font-semibold' : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              <span className="relative inline-flex items-center justify-center">
                <Icon className="w-5 h-5" aria-hidden="true" />
                {item.badge !== undefined && (
                  <span
                    className={`absolute -top-1.5 -right-3 min-w-[16px] h-4 px-1 rounded-full text-[10px] font-mono font-bold leading-4 text-center text-white ${
                      item.badgeTone === 'red' ? 'bg-red-700' : 'bg-amber-600'
                    }`}
                  >
                    {item.badge > 9 ? '9+' : item.badge}
                  </span>
                )}
              </span>
              <span className="text-[11px] leading-none tracking-tight mt-1 whitespace-nowrap">
                {item.label}
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
