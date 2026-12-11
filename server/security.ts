import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const FALLBACK_JWT_SECRET = crypto.randomBytes(32).toString('hex');

function getJwtSecret(): string {
  const envSecret = process.env.JWT_SECRET?.trim();
  return envSecret && envSecret.length >= 16 ? envSecret : FALLBACK_JWT_SECRET;
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  if (!salt || !keyHex) return false;
  const keyBuf = Buffer.from(keyHex, 'hex');
  const derivedBuf = crypto.scryptSync(password, salt, 64);
  if (keyBuf.length !== derivedBuf.length) return false;
  return crypto.timingSafeEqual(keyBuf, derivedBuf);
}

export interface JwtPayload {
  sub: number;
  email: string;
  role: 'ADMIN' | 'INSPECTOR' | 'CITIZEN';
  name: string;
  iat: number;
  exp: number;
}

function base64UrlEncode(input: Buffer | string): string {
  return Buffer.from(input)
    .toString('base64')
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replaceAll('=', '');
}

function base64UrlDecode(input: string): Buffer {
  const padded = input.replaceAll('-', '+').replaceAll('_', '/') + '==='.slice((input.length + 3) % 4);
  return Buffer.from(padded, 'base64');
}

export function signJwt(
  payload: Omit<JwtPayload, 'iat' | 'exp'>,
  expiresInSeconds = 60 * 60 * 24
): string {
  const now = Math.floor(Date.now() / 1000);
  const fullPayload: JwtPayload = {
    ...payload,
    iat: now,
    exp: now + expiresInSeconds,
  };
  const headerPart = base64UrlEncode(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const payloadPart = base64UrlEncode(JSON.stringify(fullPayload));
  const data = `${headerPart}.${payloadPart}`;
  const sig = crypto.createHmac('sha256', getJwtSecret()).update(data).digest();
  return `${data}.${base64UrlEncode(sig)}`;
}

export function verifyJwt(token: string): JwtPayload | null {
  const segments = token.split('.');
  if (segments.length !== 3) return null;
  const [headerPart, payloadPart, sigPart] = segments;
  if (!headerPart || !payloadPart || !sigPart) return null;

  const data = `${headerPart}.${payloadPart}`;
  const expectedSig = crypto.createHmac('sha256', getJwtSecret()).update(data).digest();
  let providedSig: Buffer;
  try {
    providedSig = base64UrlDecode(sigPart);
  } catch {
    return null;
  }
  if (providedSig.length !== expectedSig.length) return null;
  if (!crypto.timingSafeEqual(providedSig, expectedSig)) return null;

  try {
    const parsed = JSON.parse(base64UrlDecode(payloadPart).toString('utf8')) as JwtPayload;
    const now = Math.floor(Date.now() / 1000);
    if (!parsed.exp || parsed.exp < now) return null;
    if (!parsed.sub || !parsed.role) return null;
    return parsed;
  } catch {
    return null;
  }
}

export const UPLOADS_DIR = path.resolve(process.cwd(), 'data', 'uploads');

export function ensureUploadsDir(): void {
  if (!fs.existsSync(UPLOADS_DIR)) {
    fs.mkdirSync(UPLOADS_DIR, { recursive: true });
  }
}

export function saveBase64Image(
  dataUrl: string,
  prefix = 'road'
): { imageUrl: string; sha256: string; mimeType: string; buffer: Buffer } {
  ensureUploadsDir();
  const match = /^data:(image\/(?:jpeg|jpg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl.trim());
  if (!match) {
    throw new Error('Invalid image format. Only JPEG, PNG, and WebP base64 data URLs are allowed.');
  }
  const mimeType = match[1] === 'image/jpg' ? 'image/jpeg' : match[1];
  const ext = mimeType === 'image/png' ? 'png' : mimeType === 'image/webp' ? 'webp' : 'jpg';
  const buffer = Buffer.from(match[2], 'base64');

  if (buffer.byteLength === 0 || buffer.byteLength > 8 * 1024 * 1024) {
    throw new Error('Image size must be between 1 byte and 8 MB.');
  }

  const sha256 = crypto.createHash('sha256').update(buffer).digest('hex');
  const safePrefix = prefix.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 20) || 'road';
  const filename = `${safePrefix}_${Date.now()}_${crypto.randomBytes(6).toString('hex')}.${ext}`;
  const resolved = path.resolve(UPLOADS_DIR, filename);

  if (!resolved.startsWith(UPLOADS_DIR + path.sep)) {
    throw new Error('Invalid upload path.');
  }

  fs.writeFileSync(resolved, buffer);
  return {
    imageUrl: `/uploads/${filename}`,
    sha256,
    mimeType,
    buffer,
  };
}

export function computeImageSha256FromUrl(imageUrl: string): string | null {
  if (imageUrl.startsWith('/uploads/')) {
    const filename = path.basename(imageUrl);
    const resolved = path.resolve(UPLOADS_DIR, filename);
    if (resolved.startsWith(UPLOADS_DIR + path.sep) && fs.existsSync(resolved)) {
      const buf = fs.readFileSync(resolved);
      return crypto.createHash('sha256').update(buf).digest('hex');
    }
  }
  if (imageUrl.startsWith('/src/assets/images/')) {
    const assetsDir = path.resolve(process.cwd(), 'src', 'assets', 'images');
    const filename = path.basename(imageUrl);
    const resolved = path.resolve(assetsDir, filename);
    if (resolved.startsWith(assetsDir + path.sep) && fs.existsSync(resolved)) {
      const buf = fs.readFileSync(resolved);
      return crypto.createHash('sha256').update(buf).digest('hex');
    }
  }
  return null;
}
