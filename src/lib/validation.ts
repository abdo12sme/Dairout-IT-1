export const BOOTSTRAPPED_ADMIN_EMAIL = 'abdo12smeet@gmail.com';

// Verbatim patterns & bounds synchronized with firebase-blueprint.json & firestore.rules
export const BLUEPRINT_PATTERNS = {
  ID: /^[a-zA-Z0-9_-]+$/,
  CODE: /^[A-Z0-9_-]+$/,
};

export const BLUEPRINT_LIMITS = {
  SITE_CODE: 16,
  SITE_ID: 64,
  NAME: 150,
  SHORT_LABEL: 120,
  ASSET_CODE: 64,
  TICKET_NUMBER: 64,
  SPECS: 600,
  NOTES: 1000,
  PROBLEM_DESC: 1500,
  IMAGE_DATA_URL: 150000,
  DOC_DATA_URL: 250000,
  EXTERNAL_URL: 500,
};

export function clampString(value: string | undefined | null, maxLen: number): string {
  if (!value) return '';
  return value.trim().slice(0, maxLen);
}

export function sanitizeCode(raw: string, maxLen = 64): string {
  return raw
    .toUpperCase()
    .replace(/[^A-Z0-9_-]/g, '-')
    .replace(/-+/g, '-')
    .slice(0, maxLen);
}

export function generateDocId(prefix: string): string {
  const cleanPrefix = prefix.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 16) || 'rec';
  const ts = Date.now().toString(36);
  const rand = Math.random().toString(36).slice(2, 8);
  return `${cleanPrefix}_${ts}_${rand}`;
}

export function generateAssetCode(siteCode: string, category: string, existingCount: number): string {
  const catMap: Record<string, string> = {
    desktop: 'PC',
    laptop: 'LAP',
    printer: 'PRT',
    copier: 'COP',
    fax: 'FAX',
    network: 'NET',
    fingerprint: 'BIO',
    dvr_nvr: 'NVR',
    camera: 'CAM',
    ups: 'UPS',
    other: 'OTH',
  };
  const prefix = sanitizeCode(siteCode || 'HC', 6);
  const catCode = catMap[category] || 'DEV';
  const seq = String(existingCount + 1).padStart(4, '0');
  return `${prefix}-${catCode}-${seq}`;
}

export function generateTicketNumber(siteCode: string, existingCount: number): string {
  const prefix = sanitizeCode(siteCode || 'HC', 6);
  const ym = new Date().toISOString().slice(2, 7).replace('-', '');
  const seq = String(existingCount + 1).padStart(4, '0');
  return `TKT-${prefix}-${ym}-${seq}`;
}

export function isSafeExternalUrl(url: string): boolean {
  if (!url.trim()) return true;
  try {
    const parsed = new URL(url.trim());
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function isSafeDataUrl(dataUrl: string): boolean {
  if (!dataUrl) return true;
  return (
    dataUrl.startsWith('data:image/jpeg;base64,') ||
    dataUrl.startsWith('data:image/png;base64,') ||
    dataUrl.startsWith('data:image/webp;base64,') ||
    dataUrl.startsWith('data:application/pdf;base64,')
  );
}

export async function compressImageFile(file: File, maxBytes = 120000): Promise<string> {
  if (!file.type.startsWith('image/')) {
    if (file.type === 'application/pdf') {
      return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => {
          const res = String(reader.result || '');
          if (res.length > maxBytes) {
            reject(new Error('حجم ملف PDF يتجاوز الحد المسموح للحفظ المباشر (200 كيلوبايت). يرجى ضغط الملف أو استخدام رابط خارجي آمن.'));
            return;
          }
          resolve(res);
        };
        reader.onerror = () => reject(new Error('تعذر قراءة الملف.'));
        reader.readAsDataURL(file);
      });
    }
    throw new Error('نوع الملف غير مدعوم. يرجى اختيار صورة (JPG/PNG/WebP) أو PDF.');
  }

  return new Promise((resolve, reject) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      URL.revokeObjectURL(url);
      const maxDim = 640;
      let { width, height } = img;
      if (width > maxDim || height > maxDim) {
        if (width >= height) {
          height = Math.round((height * maxDim) / width);
          width = maxDim;
        } else {
          width = Math.round((width * maxDim) / height);
          height = maxDim;
        }
      }
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        reject(new Error('تعذر معالجة الصورة.'));
        return;
      }
      ctx.drawImage(img, 0, 0, width, height);
      let quality = 0.72;
      let dataUrl = canvas.toDataURL('image/jpeg', quality);
      while (dataUrl.length > maxBytes && quality > 0.3) {
        quality -= 0.12;
        dataUrl = canvas.toDataURL('image/jpeg', quality);
      }
      if (dataUrl.length > maxBytes) {
        reject(new Error('حجم الصورة كبير جداً حتى بعد الضغط.'));
        return;
      }
      resolve(dataUrl);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('تعذر تحميل الصورة المختارة.'));
    };
    img.src = url;
  });
}

export function todayIsoDate(): string {
  return new Date().toISOString().slice(0, 10);
}

export function formatArabicDate(dateStr?: string | Date | null): string {
  if (!dateStr) return '—';
  const d = typeof dateStr === 'string' ? new Date(dateStr) : dateStr;
  if (Number.isNaN(d.getTime())) return String(dateStr);
  return d.toLocaleDateString('ar-EG', { year: 'numeric', month: 'short', day: 'numeric' });
}

export function formatTimestamp(ts?: { toDate?: () => Date } | null): string {
  if (!ts || typeof ts.toDate !== 'function') return '—';
  return ts.toDate().toLocaleString('ar-EG', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}
