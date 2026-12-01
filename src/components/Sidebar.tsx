import { useCircuitStore } from '../store/useCircuitStore';

const PHASE_0_GROUPS = [
  { label: 'LOGIC GATES', hint: 'Phase 2' },
  { label: 'INPUTS & CLOCKS', hint: 'Phase 2' },
  { label: '74XX TTL ICS', hint: 'Phase 3' },
  { label: 'DISPLAYS & BUS', hint: 'Phase 3' },
  { label: 'SAVED VAULT', hint: 'Phase 2' },
];

export function Sidebar() {
  const leftDrawerOpen = useCircuitStore((s) => s.leftDrawerOpen);

  if (!leftDrawerOpen) {
    return null;
  }

  return (
    <aside
      aria-label="Component Drawer"
      className="w-60 border-r border-outline bg-surface-container flex flex-col shrink-0 select-none"
    >
      <div className="px-3 py-2.5 border-b border-outline flex items-center justify-between">
        <span className="font-mono text-mono-sm text-accent uppercase tracking-wider">
          COMPONENTS
        </span>
        <span className="font-mono text-mono-sm text-on-surface-variant">DRAWER</span>
      </div>

      <div className="p-2.5 border-b border-outline">
        <input
          type="text"
          readOnly
          placeholder="Search gates & 74xx ICs..."
          aria-label="Search components (activates in Phase 1)"
          className="w-full px-2.5 py-1.5 bg-surface border border-outline rounded-sm font-mono text-mono-sm text-on-surface placeholder:text-on-surface-variant focus:outline-none focus:border-primary"
        />
      </div>

      <div className="flex-1 overflow-y-auto divide-y divide-outline">
        {PHASE_0_GROUPS.map((group) => (
          <div
            key={group.label}
            className="px-3 py-2.5 flex items-center justify-between hover:bg-surface-elevated transition-colors"
          >
            <span className="font-mono text-mono-sm text-on-surface">{group.label}</span>
            <span className="font-mono text-mono-sm text-on-surface-variant">{group.hint}</span>
          </div>
        ))}
      </div>

      <div className="px-3 py-2 border-t border-outline font-mono text-mono-sm text-on-surface-variant">
        Canvas &amp; placement unlock in Phase 1.
      </div>
    </aside>
  );
}
