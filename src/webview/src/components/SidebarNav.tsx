import React from 'react';
import {
  Bot,
  Cpu,
  History,
  MessageSquare,
  Settings,
  ShieldAlert,
  Sparkles,
} from 'lucide-react';
import type { SidebarTab } from '@shared/types/index';

interface SidebarNavProps {
  activeTab: SidebarTab;
  onSelect: (tab: SidebarTab) => void;
}

const NAV_ITEMS: Array<{
  id: SidebarTab;
  label: string;
  icon: React.FC<{ className?: string }>;
}> = [
  { id: 'chat', label: 'Chat', icon: MessageSquare },
  { id: 'assistant', label: 'Code Assistant', icon: Sparkles },
  { id: 'review', label: 'Code Review', icon: ShieldAlert },
  { id: 'agent', label: 'Agent Mode', icon: Bot },
  { id: 'providers', label: 'Model Providers', icon: Cpu },
  { id: 'history', label: 'History', icon: History },
  { id: 'settings', label: 'Settings', icon: Settings },
];

export const SidebarNav: React.FC<SidebarNavProps> = ({
  activeTab,
  onSelect,
}) => {
  return (
    <nav
      aria-label="CodeSphere AI navigation"
      className="flex flex-wrap gap-1 border-b border-cs-border bg-cs-surface px-2 py-1.5"
    >
      {NAV_ITEMS.map((item) => {
        const Icon = item.icon;
        const active = activeTab === item.id;
        return (
          <button
            key={item.id}
            type="button"
            onClick={() => onSelect(item.id)}
            title={item.label}
            aria-current={active ? 'page' : undefined}
            className={`inline-flex items-center gap-1 rounded px-2 py-1 text-[11.5px] font-medium transition-colors ${
              active
                ? 'bg-cs-accent text-cs-accentText shadow-sm'
                : 'text-cs-muted hover:bg-cs-surfaceAlt hover:text-cs-text'
            }`}
          >
            <Icon className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">{item.label}</span>
          </button>
        );
      })}
    </nav>
  );
};
