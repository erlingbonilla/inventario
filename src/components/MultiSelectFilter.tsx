import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown, Search, X } from 'lucide-react';

export interface MultiSelectOption {
  value: string;
  label: string;
}

interface MultiSelectFilterProps {
  options: MultiSelectOption[];
  selected: string[];
  onChange: (next: string[]) => void;
  placeholder?: string;
  ariaLabel: string;
  widthClass?: string;
  searchable?: boolean;
}

export function MultiSelectFilter({
  options,
  selected,
  onChange,
  placeholder = 'Todas',
  ariaLabel,
  widthClass = 'w-full',
  searchable = true,
}: MultiSelectFilterProps) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [coords, setCoords] = useState<{ top: number; left: number; width: number }>({
    top: 0,
    left: 0,
    width: 220,
  });

  const triggerRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);

  const updatePosition = () => {
    const el = triggerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const popWidth = Math.max(210, Math.min(280, rect.width + 80));
    const maxLeft = Math.max(8, window.innerWidth - popWidth - 12);
    const left = Math.min(Math.max(8, rect.left), maxLeft);
    const spaceBelow = window.innerHeight - rect.bottom;
    const estimatedHeight = 290;
    const top =
      spaceBelow < estimatedHeight && rect.top > estimatedHeight
        ? Math.max(8, rect.top - estimatedHeight - 4)
        : rect.bottom + 4;
    setCoords({ top, left, width: popWidth });
  };

  useEffect(() => {
    if (!open) return;
    updatePosition();

    const handleDocClick = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        triggerRef.current?.contains(target) ||
        popoverRef.current?.contains(target)
      ) {
        return;
      }
      setOpen(false);
    };

    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };

    const handleScrollOrResize = (e: Event) => {
      if (popoverRef.current?.contains(e.target as Node)) return;
      updatePosition();
    };

    document.addEventListener('mousedown', handleDocClick);
    document.addEventListener('keydown', handleKey);
    window.addEventListener('resize', handleScrollOrResize);
    window.addEventListener('scroll', handleScrollOrResize, true);
    return () => {
      document.removeEventListener('mousedown', handleDocClick);
      document.removeEventListener('keydown', handleKey);
      window.removeEventListener('resize', handleScrollOrResize);
      window.removeEventListener('scroll', handleScrollOrResize, true);
    };
  }, [open]);

  const filteredOptions = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return options;
    return options.filter(
      (o) =>
        o.label.toLowerCase().includes(q) || o.value.toLowerCase().includes(q)
    );
  }, [options, search]);

  const selectedSet = useMemo(() => new Set(selected), [selected]);

  const toggleValue = (val: string) => {
    if (selectedSet.has(val)) {
      onChange(selected.filter((x) => x !== val));
    } else {
      onChange([...selected, val]);
    }
  };

  const buttonLabel = useMemo(() => {
    if (selected.length === 0) return placeholder;
    if (selected.length === 1) {
      const found = options.find((o) => o.value === selected[0]);
      return found ? found.label : selected[0];
    }
    return `${selected.length} selec.`;
  }, [selected, options, placeholder]);

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        onClick={() => {
          setSearch('');
          setOpen((prev) => !prev);
        }}
        aria-label={ariaLabel}
        aria-expanded={open}
        className={`flex h-7 ${widthClass} items-center justify-between gap-1 rounded border px-1.5 text-left text-[11px] font-normal transition-colors focus:border-sky-600 focus:outline-none ${
          selected.length > 0
            ? 'border-sky-600 bg-sky-50 text-sky-900 font-medium'
            : 'border-slate-200 bg-white text-slate-800 hover:border-slate-300'
        }`}
        title={
          selected.length > 0
            ? selected.join(', ')
            : `Filtrar ${ariaLabel} (selección múltiple)`
        }
      >
        <span className="truncate">{buttonLabel}</span>
        <ChevronDown className="h-3 w-3 shrink-0 text-slate-400" />
      </button>

      {open &&
        createPortal(
          <div
            ref={popoverRef}
            style={{
              position: 'fixed',
              top: coords.top,
              left: coords.left,
              width: coords.width,
            }}
            className="z-50 overflow-hidden rounded-lg border border-slate-200 bg-white shadow-xl"
          >
            {searchable && options.length > 6 && (
              <div className="border-b border-slate-100 p-2">
                <div className="relative">
                  <Search className="pointer-events-none absolute top-1/2 left-2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Buscar..."
                    autoFocus
                    className="h-7 w-full rounded border border-slate-200 bg-slate-50 pr-2 pl-7 text-xs text-slate-900 placeholder:text-slate-400 focus:border-sky-600 focus:bg-white focus:outline-none"
                  />
                </div>
              </div>
            )}

            <div className="flex items-center justify-between border-b border-slate-100 bg-slate-50/70 px-2.5 py-1.5 text-[11px]">
              <button
                type="button"
                onClick={() => onChange(options.map((o) => o.value))}
                className="font-medium text-sky-700 hover:underline"
              >
                Todos ({options.length})
              </button>
              {selected.length > 0 && (
                <button
                  type="button"
                  onClick={() => onChange([])}
                  className="inline-flex items-center gap-0.5 font-medium text-slate-600 hover:text-slate-900"
                >
                  <X className="h-3 w-3" />
                  Limpiar
                </button>
              )}
            </div>

            <div className="max-h-52 overflow-y-auto py-1">
              {filteredOptions.length === 0 ? (
                <p className="px-3 py-3 text-center text-xs text-slate-400">
                  Sin coincidencias
                </p>
              ) : (
                filteredOptions.map((opt) => {
                  const checked = selectedSet.has(opt.value);
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => toggleValue(opt.value)}
                      className={`flex w-full items-center gap-2 px-2.5 py-1.5 text-left text-xs transition-colors hover:bg-slate-50 ${
                        checked ? 'bg-sky-50/60 text-slate-900 font-medium' : 'text-slate-700'
                      }`}
                    >
                      <span
                        className={`flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded border ${
                          checked
                            ? 'border-sky-700 bg-sky-700 text-white'
                            : 'border-slate-300 bg-white'
                        }`}
                      >
                        {checked && <Check className="h-2.5 w-2.5" strokeWidth={3} />}
                      </span>
                      <span className="truncate">{opt.label}</span>
                    </button>
                  );
                })
              )}
            </div>
          </div>,
          document.body
        )}
    </>
  );
}
