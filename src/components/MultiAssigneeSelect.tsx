import React, { useEffect, useRef, useState } from 'react';
import { ChevronDown, Check, X } from 'lucide-react';

export interface AssignableUserOption {
  id: string;
  name: string;
  role: string;
  roleDefinition?: { name?: string; rank?: number } | null;
  isOnLeave?: boolean;
}

interface MultiAssigneeSelectProps {
  users: AssignableUserOption[];
  selectedIds: string[];
  onChange: (nextIds: string[]) => void;
  disabled?: boolean;
}

export const MultiAssigneeSelect: React.FC<MultiAssigneeSelectProps> = ({
  users,
  selectedIds,
  onChange,
  disabled = false,
}) => {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const handleOutsideClick = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  const toggleUser = (userId: string) => {
    if (selectedIds.includes(userId)) {
      onChange(selectedIds.filter((id) => id !== userId));
    } else {
      onChange([...selectedIds, userId]);
    }
  };

  const selectedUsers = users.filter((u) => selectedIds.includes(u.id));
  const triggerLabel =
    selectedIds.length === 0
      ? 'Unassigned (Select assignees...)'
      : selectedUsers.length === 1
        ? selectedUsers[0].name
        : `${selectedIds.length} members selected`;

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        disabled={disabled}
        onClick={() => setOpen((prev) => !prev)}
        aria-haspopup="listbox"
        aria-expanded={open}
        className="w-full px-3 py-2.5 rounded-xl border border-[#DDD6C8] bg-white text-sm text-left flex items-center justify-between gap-2 min-h-[44px] cursor-pointer hover:border-[#C85A32] focus:outline-hidden focus:border-[#C85A32] disabled:opacity-60 disabled:cursor-not-allowed"
      >
        <span className={`truncate ${selectedIds.length === 0 ? 'text-[#70675D]' : 'text-[#231E1B] font-medium'}`}>
          {triggerLabel}
        </span>
        <ChevronDown className={`w-4 h-4 text-[#70675D] shrink-0 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>

      {open && (
        <div
          role="listbox"
          aria-multiselectable="true"
          className="absolute z-50 mt-1.5 w-full bg-white border border-[#EAE3D5] rounded-2xl shadow-lg overflow-hidden animate-in fade-in duration-150"
        >
          {selectedIds.length > 0 && (
            <div className="px-3 py-2 bg-[#FAF8F4] border-b border-[#EFECE4] flex items-center justify-between text-xs">
              <span className="font-semibold text-[#70675D]">{selectedIds.length} selected</span>
              <button
                type="button"
                onClick={() => onChange([])}
                className="text-[#C85A32] hover:text-[#993F1C] font-semibold flex items-center gap-1 cursor-pointer"
              >
                <X className="w-3 h-3" />
                Clear all
              </button>
            </div>
          )}

          <div className="max-h-56 overflow-y-auto divide-y divide-[#F5F1E8]">
            {users.length === 0 ? (
              <div className="px-3 py-4 text-xs text-[#8C8275] text-center italic">No assignable users available.</div>
            ) : (
              users.map((u) => {
                const isSelected = selectedIds.includes(u.id);
                const onLeave = Boolean(u.isOnLeave);
                const roleLabel = u.roleDefinition?.name || u.role || 'Staff';
                return (
                  <label
                    key={u.id}
                    className={`flex items-center justify-between gap-2 px-3 py-2.5 text-xs transition-colors ${
                      onLeave
                        ? 'opacity-50 cursor-not-allowed bg-[#FAF8F4]'
                        : 'hover:bg-[#FAF8F4] cursor-pointer'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <input
                        type="checkbox"
                        checked={isSelected}
                        disabled={onLeave}
                        onChange={() => !onLeave && toggleUser(u.id)}
                        className="sr-only"
                      />
                      <span
                        className={`w-4 h-4 rounded-md border flex items-center justify-center shrink-0 transition-colors ${
                          isSelected
                            ? 'bg-[#C85A32] border-[#C85A32] text-white'
                            : 'bg-white border-[#D5CCBC]'
                        }`}
                      >
                        {isSelected && <Check className="w-3 h-3 stroke-[3]" />}
                      </span>
                      <span className="font-medium text-[#231E1B] truncate">{u.name}</span>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {onLeave && (
                        <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded-full bg-[#FEE2E2] text-[#991B1B]">
                          On Leave
                        </span>
                      )}
                      <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-[#F5F1E8] text-[#554E44]">
                        {roleLabel}
                      </span>
                    </div>
                  </label>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
};
