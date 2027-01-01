/**
 * Client-side Image Compression for Encrypted Google Drive Vault
 * Converts static photos to WebP (max 1600px) + small thumbnail (max 360px)
 * so users save 70-90% of their 15 GB free Google Drive quota!
 * Gracefully falls back to original bytes for audio, GIFs, or unsupported browsers.
 */

export interface CompressedMediaResult {
  main: Uint8Array;
  mainMime: string;
  thumbnail: Uint8Array | null;
  thumbMime: string | null;
}

function loadImage(blob: Blob): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Could not decode image'));
    };
    img.src = url;
  });
}

function canvasToBlob(canvas: HTMLCanvasElement, mime: string, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob((b) => resolve(b), mime, quality);
  });
}

async function renderResized(
  img: HTMLImageElement,
  maxDim: number,
  quality: number
): Promise<{ bytes: Uint8Array; mime: string } | null> {
  const natW = img.naturalWidth || img.width;
  const natH = img.naturalHeight || img.height;
  if (!natW || !natH) return null;

  const scale = Math.min(1, maxDim / Math.max(natW, natH));
  const w = Math.max(1, Math.round(natW * scale));
  const h = Math.max(1, Math.round(natH * scale));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.drawImage(img, 0, 0, w, h);

  let blob = await canvasToBlob(canvas, 'image/webp', quality);
  let mime = 'image/webp';
  if (!blob || (blob.type && blob.type !== 'image/webp')) {
    blob = await canvasToBlob(canvas, 'image/jpeg', quality);
    mime = 'image/jpeg';
  }
  if (!blob) return null;
  return { bytes: new Uint8Array(await blob.arrayBuffer()), mime };
}

export async function prepareMediaForVault(blob: Blob, mimeType: string): Promise<CompressedMediaResult> {
  const origBytes = new Uint8Array(await blob.arrayBuffer());
  const mime = String(mimeType || blob.type || 'application/octet-stream').toLowerCase();

  // Keep voice notes & animated GIFs intact without re-encoding
  if (!mime.startsWith('image/') || mime === 'image/gif' || typeof document === 'undefined') {
    return { main: origBytes, mainMime: mime, thumbnail: null, thumbMime: null };
  }

  try {
    const img = await loadImage(blob);
    const [compressed, thumb] = await Promise.all([
      renderResized(img, 1600, 0.82),
      renderResized(img, 360, 0.72),
    ]);
    // Only keep compressed version if it actually saves space
    const useCompressed = compressed && compressed.bytes.length < origBytes.length;
    return {
      main: useCompressed ? compressed.bytes : origBytes,
      mainMime: useCompressed ? compressed.mime : mime,
      thumbnail: thumb ? thumb.bytes : null,
      thumbMime: thumb ? thumb.mime : null,
    };
  } catch {
    return { main: origBytes, mainMime: mime, thumbnail: null, thumbMime: null };
  }
}
