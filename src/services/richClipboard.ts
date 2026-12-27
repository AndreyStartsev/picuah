function loadImageFromBlob(blob: Blob): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = (err) => {
      URL.revokeObjectURL(url);
      reject(err);
    };
    img.src = url;
  });
}

export async function blobToPngBlob(blob: Blob): Promise<Blob> {
  if (blob.type === 'image/png') return blob;
  const img = await loadImageFromBlob(blob);
  const w = img.naturalWidth || 1280;
  const h = img.naturalHeight || 960;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D unavailable');
  ctx.drawImage(img, 0, 0, w, h);
  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((out) => {
      if (out) resolve(out);
      else reject(new Error('PNG conversion failed'));
    }, 'image/png');
  });
}

export async function photoBlobToClipboardEmbed(
  blob: Blob,
  displayWidthPx = 360
): Promise<{ dataUrl: string; width: number; height: number }> {
  const img = await loadImageFromBlob(blob);
  const natW = img.naturalWidth || 800;
  const natH = img.naturalHeight || 600;
  const maxEncodeW = 1280;
  const scale = natW > maxEncodeW ? maxEncodeW / natW : 1;
  const encW = Math.max(1, Math.round(natW * scale));
  const encH = Math.max(1, Math.round(natH * scale));

  const canvas = document.createElement('canvas');
  canvas.width = encW;
  canvas.height = encH;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D unavailable');
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, encW, encH);
  ctx.drawImage(img, 0, 0, encW, encH);

  const dataUrl = canvas.toDataURL('image/jpeg', 0.88);
  const dispW = Math.min(displayWidthPx, encW);
  const dispH = Math.max(1, Math.round((encH / encW) * dispW));
  return { dataUrl, width: dispW, height: dispH };
}

export function legacyRichHtmlCopy(html: string): boolean {
  const previousFocus = document.activeElement as HTMLElement | null;
  const host = document.createElement('div');
  host.setAttribute('contenteditable', 'true');
  host.style.cssText = 'position:fixed;left:-9999px;top:0;opacity:0;pointer-events:none;';
  host.innerHTML = html;
  document.body.appendChild(host);

  const selection = window.getSelection();
  const savedRanges: Range[] = [];
  if (selection) {
    for (let i = 0; i < selection.rangeCount; i++) {
      savedRanges.push(selection.getRangeAt(i).cloneRange());
    }
    selection.removeAllRanges();
    const range = document.createRange();
    range.selectNodeContents(host);
    selection.addRange(range);
  }

  try {
    return document.execCommand('copy');
  } finally {
    if (selection) {
      selection.removeAllRanges();
      for (const r of savedRanges) selection.addRange(r);
    }
    host.remove();
    previousFocus?.focus({ preventScroll: true });
  }
}

export async function copyImageBlobToClipboard(blob: Blob): Promise<boolean> {
  if (
    typeof navigator !== 'undefined' &&
    navigator.clipboard &&
    'write' in navigator.clipboard &&
    typeof ClipboardItem !== 'undefined'
  ) {
    try {
      const pngPromise = blobToPngBlob(blob);
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': pngPromise })]);
      return true;
    } catch {
      try {
        const pngBlob = await blobToPngBlob(blob);
        await navigator.clipboard.write([new ClipboardItem({ 'image/png': pngBlob })]);
        return true;
      } catch {
        // Fall through to rich DOM copy fallback
      }
    }
  }

  try {
    const embed = await photoBlobToClipboardEmbed(blob, 440);
    return legacyRichHtmlCopy(
      `<img src="${embed.dataUrl}" width="${embed.width}" height="${embed.height}" />`
    );
  } catch {
    return false;
  }
}

export async function copyRichHtmlAndTextToClipboard(
  htmlPromiseOrString: string | Promise<string>,
  plainText: string
): Promise<boolean> {
  if (
    typeof navigator !== 'undefined' &&
    navigator.clipboard &&
    'write' in navigator.clipboard &&
    typeof ClipboardItem !== 'undefined'
  ) {
    try {
      const htmlBlobPromise = Promise.resolve(htmlPromiseOrString).then(
        (h) => new Blob([h], { type: 'text/html' })
      );
      const textBlob = new Blob([plainText], { type: 'text/plain' });
      await navigator.clipboard.write([
        new ClipboardItem({
          'text/html': htmlBlobPromise,
          'text/plain': textBlob
        })
      ]);
      return true;
    } catch {
      try {
        const resolvedHtml = await htmlPromiseOrString;
        await navigator.clipboard.write([
          new ClipboardItem({
            'text/html': new Blob([resolvedHtml], { type: 'text/html' }),
            'text/plain': new Blob([plainText], { type: 'text/plain' })
          })
        ]);
        return true;
      } catch {
        // Fall through to rich DOM selection copy
      }
    }
  }

  try {
    const resolvedHtml = await htmlPromiseOrString;
    if (legacyRichHtmlCopy(resolvedHtml)) return true;
  } catch {
    // Fall through to plain text
  }

  if (typeof navigator !== 'undefined' && navigator.clipboard && 'writeText' in navigator.clipboard) {
    try {
      await navigator.clipboard.writeText(plainText);
      return true;
    } catch {
      return false;
    }
  }
  return false;
}
