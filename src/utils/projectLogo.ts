import { apiFetch } from '../lib/api.ts';

const ALLOWED_LOGO_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp']);
const MAX_ORIGINAL_BYTES = 2 * 1024 * 1024;
const MAX_DIMENSION = 256;

export function getProjectInitials(name?: string | null): string {
  const words = (name || '').trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return 'PR';
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return `${words[0][0]}${words[1][0]}`.toUpperCase();
}

function loadImageFromFile(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('Failed to decode the selected image file.'));
    };
    img.src = objectUrl;
  });
}

function canvasToBlob(canvas: HTMLCanvasElement, mimeType: string, quality?: number): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), mimeType, quality);
  });
}

async function resizeAndCompressLogo(file: File): Promise<{ blob: Blob; filename: string }> {
  const img = await loadImageFromFile(file);
  const scale = Math.min(1, MAX_DIMENSION / Math.max(img.width || 1, img.height || 1));
  const targetWidth = Math.max(1, Math.round((img.width || MAX_DIMENSION) * scale));
  const targetHeight = Math.max(1, Math.round((img.height || MAX_DIMENSION) * scale));

  const canvas = document.createElement('canvas');
  canvas.width = targetWidth;
  canvas.height = targetHeight;

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Browser canvas is unavailable for image processing.');
  }
  ctx.clearRect(0, 0, targetWidth, targetHeight);
  ctx.drawImage(img, 0, 0, targetWidth, targetHeight);

  const webpBlob = await canvasToBlob(canvas, 'image/webp', 0.85);
  if (webpBlob && webpBlob.type === 'image/webp') {
    return { blob: webpBlob, filename: 'project-logo.webp' };
  }

  const pngBlob = await canvasToBlob(canvas, 'image/png');
  if (!pngBlob) {
    throw new Error('Failed to encode compressed project logo.');
  }
  return { blob: pngBlob, filename: 'project-logo.png' };
}

export async function uploadProjectLogo(file: File): Promise<string> {
  if (!ALLOWED_LOGO_TYPES.has(file.type)) {
    throw new Error('Only PNG, JPEG, and WebP images are allowed. SVG files are not permitted.');
  }
  if (file.size > MAX_ORIGINAL_BYTES) {
    throw new Error('Logo image must be 2 MB or smaller.');
  }

  const { blob, filename } = await resizeAndCompressLogo(file);
  const formData = new FormData();
  formData.append('logo', blob, filename);

  const res = await apiFetch('/api/projects/logo', {
    method: 'POST',
    body: formData,
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || 'Failed to upload project logo.');
  }
  if (!data.logoUrl) {
    throw new Error('Server did not return a logo URL.');
  }
  return data.logoUrl;
}
