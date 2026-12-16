export interface Coordinates {
  lat: number;
  lng: number;
}

export function isValidCoordinatePair(lat?: number | null, lng?: number | null): boolean {
  if (typeof lat !== 'number' || typeof lng !== 'number') return false;
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return false;
  return lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180;
}

export function sanitizeSafeMapUrl(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return '';
  } catch {
    return '';
  }
}

export function parseGoogleMapsInput(input: string): Coordinates | null {
  const trimmed = input.trim();
  if (!trimmed) return null;

  // 1. Direct "lat, lng" pair
  const directMatch = /^\s*(-?\d{1,2}(?:\.\d+)?)\s*[,،\s]\s*(-?\d{1,3}(?:\.\d+)?)\s*$/.exec(
    trimmed,
  );
  if (directMatch) {
    const lat = Number(directMatch[1]);
    const lng = Number(directMatch[2]);
    if (isValidCoordinatePair(lat, lng)) return { lat, lng };
  }

  // 2. Google Maps !3d<lat>!4d<lng> pattern
  const dataPinMatch = /!3d(-?\d{1,2}(?:\.\d+)?)!4d(-?\d{1,3}(?:\.\d+)?)/.exec(trimmed);
  if (dataPinMatch) {
    const lat = Number(dataPinMatch[1]);
    const lng = Number(dataPinMatch[2]);
    if (isValidCoordinatePair(lat, lng)) return { lat, lng };
  }

  // 3. Google Maps /@<lat>,<lng> pattern
  const atMatch = /@(-?\d{1,2}(?:\.\d+)?),(-?\d{1,3}(?:\.\d+)?)/.exec(trimmed);
  if (atMatch) {
    const lat = Number(atMatch[1]);
    const lng = Number(atMatch[2]);
    if (isValidCoordinatePair(lat, lng)) return { lat, lng };
  }

  // 4. Query parameter q=, ll=, query=, center=
  try {
    const url = new URL(trimmed);
    for (const param of ['q', 'query', 'll', 'center']) {
      const val = url.searchParams.get(param);
      if (val) {
        const paramMatch = /(-?\d{1,2}(?:\.\d+)?)\s*,\s*(-?\d{1,3}(?:\.\d+)?)/.exec(val);
        if (paramMatch) {
          const lat = Number(paramMatch[1]);
          const lng = Number(paramMatch[2]);
          if (isValidCoordinatePair(lat, lng)) return { lat, lng };
        }
      }
    }
  } catch {
    // Not a full URL; fall through
  }

  return null;
}

export function buildGoogleMapsExternalUrl(
  lat?: number,
  lng?: number,
  mapUrl?: string,
): string {
  const safeProvided = mapUrl ? sanitizeSafeMapUrl(mapUrl) : '';
  if (safeProvided) return safeProvided;
  if (isValidCoordinatePair(lat, lng)) {
    return `https://www.google.com/maps/search/?api=1&query=${lat},${lng}`;
  }
  return '';
}
