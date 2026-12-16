export function toPersianDigits(input: string | number): string {
  const persianDigits = ['۰', '۱', '۲', '۳', '۴', '۵', '۶', '۷', '۸', '۹'];
  return String(input).replace(/\d/g, (d) => persianDigits[Number(d)]);
}

export function formatNumberFa(num: number): string {
  if (!Number.isFinite(num)) return '۰';
  return toPersianDigits(new Intl.NumberFormat('en-US').format(Math.round(num)));
}

export function formatToman(amount: number): string {
  if (!amount || amount <= 0) return 'توافقی';
  if (amount >= 1_000_000_000) {
    const billions = amount / 1_000_000_000;
    const formatted = Number.isInteger(billions)
      ? formatNumberFa(billions)
      : toPersianDigits(billions.toFixed(1).replace(/\.0$/, ''));
    return `${formatted} میلیارد تومان`;
  }
  if (amount >= 1_000_000) {
    const millions = amount / 1_000_000;
    const formatted = Number.isInteger(millions)
      ? formatNumberFa(millions)
      : toPersianDigits(millions.toFixed(1).replace(/\.0$/, ''));
    return `${formatted} میلیون تومان`;
  }
  return `${formatNumberFa(amount)} تومان`;
}

export function formatDateFa(iso: string): string {
  try {
    const d = new Date(iso);
    return new Intl.DateTimeFormat('fa-IR', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    }).format(d);
  } catch {
    return iso;
  }
}

export async function apiFetch<T>(
  url: string,
  options: RequestInit = {},
  token?: string | null,
): Promise<T> {
  const headers = new Headers(options.headers);
  if (!headers.has('Content-Type') && options.body) {
    headers.set('Content-Type', 'application/json');
  }
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }
  const response = await fetch(url, {
    ...options,
    headers,
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(typeof data.error === 'string' ? data.error : 'خطا در ارتباط با سرور');
  }
  return data as T;
}
