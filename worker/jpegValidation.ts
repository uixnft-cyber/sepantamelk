import { decode } from 'jpeg-js';
export const JPEG_BYTE_LIMIT = 1_000_000;
export function validateJpegBuffer(bytes: Uint8Array): boolean {
  if (bytes.length < 4 || bytes.length >= JPEG_BYTE_LIMIT || bytes[0] !== 255 || bytes[1] !== 216 || bytes[2] !== 255 || bytes.at(-2) !== 255 || bytes.at(-1) !== 217) return false;
  try {
    const { width, height } = decode(bytes, {useTArray:true, tolerantDecoding:false, maxResolutionInMP:12, maxMemoryUsageInMB:96});
    return Number.isInteger(width) && Number.isInteger(height) && width > 0 && height > 0 && width <= 10000 && height <= 10000 && width * height <= 12000000;
  } catch { return false; }
}
