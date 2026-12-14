import { toBlob } from 'html-to-image';

export type CopyImageResult = 'copied' | 'downloaded';

function triggerDownload(blob: Blob, fileName: string): void {
  const safeName = fileName.endsWith('.png') ? fileName : `${fileName}.png`;
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = safeName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

function measureUnclippedWidth(original: HTMLElement): number {
  let maxNeeded = original.getBoundingClientRect().width;
  const scrollables = original.querySelectorAll<HTMLElement>(
    '.overflow-auto, .overflow-x-auto, [data-copy-expand="true"]'
  );
  for (const el of scrollables) {
    const extra = Math.max(0, el.scrollWidth - el.clientWidth);
    if (extra > 0) {
      maxNeeded = Math.max(maxNeeded, original.getBoundingClientRect().width + extra + 4);
    }
  }
  return Math.ceil(maxNeeded);
}

export async function copyElementAsImage(
  element: HTMLElement,
  opts: {
    fileName: string;
    contextLabel?: string;
  }
): Promise<CopyImageResult> {
  const targetWidth = Math.max(360, measureUnclippedWidth(element));

  // Offscreen host attached to document.body so Tailwind stylesheets and fonts apply identically
  const host = document.createElement('div');
  host.setAttribute('aria-hidden', 'true');
  host.style.position = 'fixed';
  host.style.left = '-100000px';
  host.style.top = '0';
  host.style.zIndex = '-1';
  host.style.pointerEvents = 'none';
  host.style.backgroundColor = '#ffffff';
  host.style.padding = '16px';
  host.style.width = `${targetWidth + 32}px`;
  host.style.boxSizing = 'border-box';

  const clone = element.cloneNode(true) as HTMLElement;
  clone.style.width = `${targetWidth}px`;
  clone.style.maxWidth = 'none';
  clone.style.height = 'auto';
  clone.style.maxHeight = 'none';
  clone.style.overflow = 'visible';
  clone.style.margin = '0';

  // Remove interactive controls tagged to stay hidden in screenshots
  const hiddenEls = clone.querySelectorAll<HTMLElement>('[data-copy-hide="true"]');
  for (const el of hiddenEls) {
    el.remove();
  }

  // Expand scrollable/clamped containers so no rows or columns are clipped
  const expandable = clone.querySelectorAll<HTMLElement>(
    '.overflow-auto, .overflow-x-auto, .overflow-y-auto, [data-copy-expand="true"]'
  );
  for (const el of expandable) {
    el.style.overflow = 'visible';
    el.style.maxHeight = 'none';
    el.style.height = 'auto';
  }

  // Disable sticky headers inside static capture
  const stickies = clone.querySelectorAll<HTMLElement>('.sticky');
  for (const el of stickies) {
    el.style.position = 'static';
  }

  host.appendChild(clone);

  if (opts.contextLabel) {
    const footer = document.createElement('div');
    footer.textContent = opts.contextLabel;
    footer.style.marginTop = '8px';
    footer.style.fontSize = '11px';
    footer.style.color = '#64748b';
    footer.style.fontFamily =
      'ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
    footer.style.textAlign = 'right';
    host.appendChild(footer);
  }

  document.body.appendChild(host);

  try {
    // Allow layout & web fonts to settle briefly
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));

    const blob = await toBlob(host, {
      pixelRatio: 2,
      backgroundColor: '#ffffff',
      cacheBust: true,
    });

    if (!blob) {
      throw new Error('No se pudo generar la imagen PNG');
    }

    // Try direct image clipboard write (for instant Ctrl+V into WhatsApp Web / Desktop)
    if (
      typeof navigator !== 'undefined' &&
      navigator.clipboard &&
      typeof navigator.clipboard.write === 'function' &&
      typeof ClipboardItem !== 'undefined'
    ) {
      try {
        await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
        return 'copied';
      } catch {
        // Fallback below if browser/iframe blocks clipboard image writes
      }
    }

    triggerDownload(blob, opts.fileName);
    return 'downloaded';
  } finally {
    host.remove();
  }
}
