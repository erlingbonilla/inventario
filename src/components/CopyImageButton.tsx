import { useEffect, useRef, useState, type RefObject } from 'react';
import { Camera, Check, Download, Loader2 } from 'lucide-react';
import { copyElementAsImage } from '../lib/copyCardAsImage';

interface CopyImageButtonProps {
  targetRef: RefObject<HTMLElement | null>;
  fileName: string;
  contextLabel?: string;
  label?: string;
  className?: string;
}

type ButtonState = 'idle' | 'working' | 'copied' | 'downloaded' | 'error';

export function CopyImageButton({
  targetRef,
  fileName,
  contextLabel,
  label = 'Copiar imagen',
  className = '',
}: CopyImageButtonProps) {
  const [state, setState] = useState<ButtonState>('idle');
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    };
  }, []);

  const handleClick = async () => {
    const el = targetRef.current;
    if (!el || state === 'working') return;
    setState('working');

    try {
      const result = await copyElementAsImage(el, { fileName, contextLabel });
      setState(result);
    } catch {
      setState('error');
    } finally {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
      timerRef.current = window.setTimeout(() => setState('idle'), 2400);
    }
  };

  const visual =
    state === 'copied'
      ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
      : state === 'downloaded'
      ? 'border-sky-200 bg-sky-50 text-sky-700'
      : state === 'error'
      ? 'border-red-200 bg-red-50 text-red-700'
      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 hover:text-slate-900';

  const text =
    state === 'working'
      ? 'Copiando...'
      : state === 'copied'
      ? 'Copiado'
      : state === 'downloaded'
      ? 'Descargada'
      : state === 'error'
      ? 'Error'
      : label;

  return (
    <button
      type="button"
      data-copy-hide="true"
      onClick={handleClick}
      disabled={state === 'working'}
      title={
        state === 'downloaded'
          ? 'Tu navegador bloqueó el portapapeles; se descargó el PNG listo para WhatsApp'
          : 'Copiar cuadro como imagen PNG para pegar en WhatsApp'
      }
      className={`inline-flex shrink-0 items-center gap-1.5 rounded-md border px-2.5 py-1 text-[11px] font-medium whitespace-nowrap transition-colors disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-sky-600 ${visual} ${className}`}
    >
      {state === 'working' ? (
        <Loader2 className="h-3.5 w-3.5 animate-spin" />
      ) : state === 'copied' ? (
        <Check className="h-3.5 w-3.5" />
      ) : state === 'downloaded' ? (
        <Download className="h-3.5 w-3.5" />
      ) : (
        <Camera className="h-3.5 w-3.5" />
      )}
      <span>{text}</span>
    </button>
  );
}
