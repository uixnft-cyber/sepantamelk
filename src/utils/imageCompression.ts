export interface CompressedImageResult {
  dataUrl: string;
  originalBytes: number;
  compressedBytes: number;
}

const MAX_TARGET_BYTES = 900 * 1024; // Strictly under 1 MB (900 KB target)

function estimateDataUrlBytes(dataUrl: string): number {
  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx === -1) return 0;
  const b64 = dataUrl.slice(commaIdx + 1);
  return Math.ceil((b64.length * 3) / 4);
}

function loadImageElement(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error(`خطا در خواندن تصویر ${file.name}`));
    };
    img.src = objectUrl;
  });
}

export async function compressImageUnder1MB(file: File): Promise<CompressedImageResult> {
  if (!file.type.startsWith('image/')) {
    throw new Error(`فایل ${file.name} یک تصویر معتبر نیست.`);
  }

  const img = await loadImageElement(file);
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('مرورگر از فشرده‌سازی تصویر پشتیبانی نمی‌کند.');
  }

  let maxDim = 1600;
  const mimeCandidates = ['image/jpeg'];
  const qualitySteps = [0.82, 0.7, 0.58, 0.46, 0.36];

  for (let dimPass = 0; dimPass < 3; dimPass++) {
    const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
    const targetW = Math.max(1, Math.round(img.width * scale));
    const targetH = Math.max(1, Math.round(img.height * scale));
    canvas.width = targetW;
    canvas.height = targetH;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, targetW, targetH);
    ctx.drawImage(img, 0, 0, targetW, targetH);

    for (const mime of mimeCandidates) {
      for (const quality of qualitySteps) {
        const dataUrl = canvas.toDataURL(mime, quality);
        if (!dataUrl.startsWith(`data:${mime}`)) {
          continue;
        }
        const bytes = estimateDataUrlBytes(dataUrl);
        if (bytes > 0 && bytes <= MAX_TARGET_BYTES) {
          return {
            dataUrl,
            originalBytes: file.size,
            compressedBytes: bytes,
          };
        }
      }
    }

    maxDim = Math.round(maxDim * 0.72);
  }

  throw new Error(`حجم تصویر ${file.name} پس از فشرده‌سازی همچنان بیشتر از ۱ مگابایت است.`);
}

export function formatFileSizeKB(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  return `${Math.round(bytes / 1024)} KB`;
}
