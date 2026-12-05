import React, { useState, useRef, useEffect, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { ChevronDown, Check } from 'lucide-react';

export interface SoftSelectOption {
  value: string;
  label: string;
}

interface SoftSelectProps {
  id?: string;
  value: string;
  onChange: (value: string) => void;
  options: SoftSelectOption[];
  placeholder?: string;
  className?: string;
  disabled?: boolean;
  'aria-label'?: string;
}

export const SoftSelect: React.FC<SoftSelectProps> = ({
  id,
  value,
  onChange,
  options,
  placeholder = 'Select...',
  className = '',
  disabled = false,
  'aria-label': ariaLabel,
}) => {
  const [open, setOpen] = useState(false);
  const [menuPos, setMenuPos] = useState<{ top: number; left: number; minWidth: number; alignRight: boolean }>({
    top: 0,
    left: 0,
    minWidth: 160,
    alignRight: false,
  });
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  const updatePosition = useCallback(() => {
    const btn = buttonRef.current;
    if (!btn) return;
    const rect = btn.getBoundingClientRect();
    const alignRight = rect.left > window.innerWidth * 0.65;
    setMenuPos({
      top: rect.bottom + 6,
      left: alignRight ? rect.right : rect.left,
      minWidth: Math.max(rect.width, 150),
      alignRight,
    });
  }, []);

  useEffect(() => {
    if (!open) return;
    updatePosition();

    const handlePointerDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        buttonRef.current &&
        !buttonRef.current.contains(target) &&
        menuRef.current &&
        !menuRef.current.contains(target)
      ) {
        setOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    const handleScrollOrResize = () => updatePosition();

    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    window.addEventListener('scroll', handleScrollOrResize, true);
    window.addEventListener('resize', handleScrollOrResize);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('scroll', handleScrollOrResize, true);
      window.removeEventListener('resize', handleScrollOrResize);
    };
  }, [open, updatePosition]);

  const selected = options.find((o) => o.value === value);

  return (
    <div className={`relative inline-block ${className}`}>
      <button
        ref={buttonRef}
        id={id}
        type="button"
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={ariaLabel}
        onClick={() => {
          if (!disabled) setOpen((v) => !v);
        }}
        className={`w-full flex items-center justify-between gap-2.5 px-3.5 py-2 rounded-xl bg-surface-subtle border text-xs font-semibold text-ink transition-all ${
          disabled
            ? 'border-line opacity-60 cursor-not-allowed'
            : open
            ? 'border-brand ring-2 ring-[#A8245B]/25 bg-surface-hover cursor-pointer'
            : 'border-line hover:border-[#A8245B]/45 hover:bg-surface-hover cursor-pointer'
        }`}
      >
        <span className="truncate">{selected?.label ?? placeholder}</span>
        <ChevronDown
          className={`w-3.5 h-3.5 text-muted shrink-0 transition-transform duration-150 ${
            open ? 'rotate-180 text-accent' : ''
          }`}
        />
      </button>

      {open &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={menuRef}
            role="listbox"
            style={{
              position: 'fixed',
              top: menuPos.top,
              left: menuPos.alignRight ? undefined : menuPos.left,
              right: menuPos.alignRight ? window.innerWidth - menuPos.left : undefined,
              minWidth: menuPos.minWidth,
            }}
            className="z-[9999] w-max max-w-[min(360px,calc(100vw-2rem))] crest-surface rounded-xl p-1.5 shadow-2xl border border-line max-h-64 overflow-y-auto animate-in fade-in zoom-in-95 duration-100"
          >
            {options.map((opt) => {
              const isSelected = opt.value === value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  role="option"
                  aria-selected={isSelected}
                  onClick={() => {
                    onChange(opt.value);
                    setOpen(false);
                  }}
                  className={`w-full flex items-center justify-between gap-3 px-3 py-2 rounded-lg text-xs font-medium text-left transition-colors cursor-pointer ${
                    isSelected
                      ? 'bg-accent-soft text-ink font-semibold'
                      : 'text-muted hover:text-ink hover:bg-surface-hover'
                  }`}
                >
                  <span className="truncate">{opt.label}</span>
                  {isSelected && <Check className="w-3.5 h-3.5 text-accent shrink-0" />}
                </button>
              );
            })}
          </div>,
          document.body
        )}
    </div>
  );
};
