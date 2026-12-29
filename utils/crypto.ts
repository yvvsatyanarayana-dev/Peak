import * as Crypto from 'expo-crypto';

/**
 * Cryptographic primitives for Peak (100% offline, cross-platform via expo-crypto).
 * - PIN hashing: v3 salted + 1,000-round stretched SHA-256 (backward-compatible with v2/v1).
 * - Backups: v3 Encrypt-then-MAC (256-round KDF + SHA-256 CTR + independent MAC tag).
 * - Constant-time equality checks to prevent timing side-channels.
 */

const PIN_V3_ROUNDS = 1000;
const PIN_V2_ROUNDS = 64;
const BACKUP_V3_KDF_ROUNDS = 256;
const BACKUP_V2_KDF_ROUNDS = 32;

function bytesToHex(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i++) {
    out += bytes[i].toString(16).padStart(2, '0');
  }
  return out;
}

export async function hashPin(pin: string): Promise<string> {
  const saltBytes = await Crypto.getRandomBytesAsync(16);
  const saltHex = bytesToHex(saltBytes);
  let acc = `peak_pin_v3:${saltHex}:${pin.trim()}`;
  for (let i = 0; i < PIN_V3_ROUNDS; i++) {
    acc = await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, acc);
  }
  return `v3:${saltHex}:${acc}`;
}

export function constantTimeEquals(a: string, b: string): boolean {
  const maxLen = Math.max(a.length, b.length);
  let diff = a.length ^ b.length;
  for (let i = 0; i < maxLen; i++) {
    diff |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  }
  return diff === 0;
}

export async function verifyPin(pin: string, expectedHash: string | null): Promise<boolean> {
  if (!expectedHash || !pin) return false;
  const clean = pin.trim();
  if (expectedHash.startsWith('v3:')) {
    const parts = expectedHash.split(':');
    if (parts.length !== 3) return false;
    const [, saltHex, target] = parts;
    let acc = `peak_pin_v3:${saltHex}:${clean}`;
    for (let i = 0; i < PIN_V3_ROUNDS; i++) {
      acc = await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, acc);
    }
    return constantTimeEquals(acc, target);
  }
  if (expectedHash.startsWith('v2:')) {
    const parts = expectedHash.split(':');
    if (parts.length !== 3) return false;
    const [, saltHex, target] = parts;
    let acc = `peak_pin_v2:${saltHex}:${clean}`;
    for (let i = 0; i < PIN_V2_ROUNDS; i++) {
      acc = await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, acc);
    }
    return constantTimeEquals(acc, target);
  }
  const legacy = await Crypto.digestStringAsync(
    Crypto.CryptoDigestAlgorithm.SHA256,
    `peak_v1:${clean}`
  );
  return constantTimeEquals(legacy, expectedHash);
}

export async function generateQrSecret(): Promise<string> {
  const bytes = await Crypto.getRandomBytesAsync(16);
  return `PEAK-KEY-${bytesToHex(bytes).toUpperCase()}`;
}

export async function computeChecksum(content: string): Promise<string> {
  return Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, content);
}

function base64EncodeBytes(bytes: Uint8Array): string {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  let result = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const a = bytes[i];
    const b = i + 1 < bytes.length ? bytes[i + 1] : 0;
    const c = i + 2 < bytes.length ? bytes[i + 2] : 0;
    const triple = (a << 16) | (b << 8) | c;
    result += chars[(triple >> 18) & 63];
    result += chars[(triple >> 12) & 63];
    result += i + 1 < bytes.length ? chars[(triple >> 6) & 63] : '=';
    result += i + 2 < bytes.length ? chars[triple & 63] : '=';
  }
  return result;
}

function base64DecodeBytes(input: string): Uint8Array {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  const clean = input.replace(/[^A-Za-z0-9+/=]/g, '');
  const out: number[] = [];
  for (let i = 0; i < clean.length; i += 4) {
    const a = chars.indexOf(clean[i]);
    const b = chars.indexOf(clean[i + 1]);
    const c = clean[i + 2] === '=' ? -1 : chars.indexOf(clean[i + 2]);
    const d = clean[i + 3] === '=' ? -1 : chars.indexOf(clean[i + 3]);
    const triple = (a << 18) | (b << 12) | ((c < 0 ? 0 : c) << 6) | (d < 0 ? 0 : d);
    out.push((triple >> 16) & 255);
    if (c >= 0) out.push((triple >> 8) & 255);
    if (d >= 0) out.push(triple & 255);
  }
  return new Uint8Array(out);
}

function utf8ToBytes(str: string): Uint8Array {
  if (typeof TextEncoder !== 'undefined') return new TextEncoder().encode(str);
  const encoded = unescape(encodeURIComponent(str));
  const arr = new Uint8Array(encoded.length);
  for (let i = 0; i < encoded.length; i++) arr[i] = encoded.charCodeAt(i);
  return arr;
}

function bytesToUtf8(bytes: Uint8Array): string {
  if (typeof TextDecoder !== 'undefined') return new TextDecoder().decode(bytes);
  let str = '';
  for (let i = 0; i < bytes.length; i++) str += String.fromCharCode(bytes[i]);
  return decodeURIComponent(escape(str));
}

async function deriveBackupKeys(
  passphrase: string,
  saltHex: string,
  rounds: number,
  prefix: string
): Promise<{ encKey: string; macKey: string }> {
  let acc = `${prefix}:${saltHex}:${passphrase}`;
  for (let i = 0; i < rounds; i++) {
    acc = await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, acc);
  }
  const encKey = await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, `${acc}:enc`);
  const macKey = await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, `${acc}:mac`);
  return { encKey, macKey };
}

async function applyCtrKeystream(input: Uint8Array, masterKeyHex: string): Promise<Uint8Array> {
  const out = new Uint8Array(input.length);
  const blockCount = Math.ceil(input.length / 32);
  const BATCH = 32;
  for (let base = 0; base < blockCount; base += BATCH) {
    const end = Math.min(blockCount, base + BATCH);
    const promises: Promise<string>[] = [];
    for (let b = base; b < end; b++) {
      promises.push(
        Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, `${masterKeyHex}:blk:${b}`)
      );
    }
    const hashes = await Promise.all(promises);
    for (let offset = 0; offset < hashes.length; offset++) {
      const b = base + offset;
      const blockHex = hashes[offset];
      const start = b * 32;
      const len = Math.min(32, input.length - start);
      for (let i = 0; i < len; i++) {
        const kByte = parseInt(blockHex.slice(i * 2, i * 2 + 2), 16);
        out[start + i] = input[start + i] ^ kByte;
      }
    }
  }
  return out;
}

async function computeMacTag(macKey: string, saltHex: string, cipherB64: string): Promise<string> {
  const inner = await Crypto.digestStringAsync(
    Crypto.CryptoDigestAlgorithm.SHA256,
    `${macKey}:inner:${saltHex}:${cipherB64}`
  );
  return Crypto.digestStringAsync(
    Crypto.CryptoDigestAlgorithm.SHA256,
    `${macKey}:outer:${inner}`
  );
}

/** v3 Encrypt-then-MAC format: "v3:<saltHex>:<macHex>:<base64Cipher>" */
export async function encryptBackupString(plainJson: string, passphrase: string): Promise<string> {
  const saltBytes = await Crypto.getRandomBytesAsync(16);
  const saltHex = bytesToHex(saltBytes);
  const { encKey, macKey } = await deriveBackupKeys(
    passphrase,
    saltHex,
    BACKUP_V3_KDF_ROUNDS,
    'peak_backup_v3'
  );
  const plainBytes = utf8ToBytes(plainJson);
  const cipher = await applyCtrKeystream(plainBytes, encKey);
  const cipherB64 = base64EncodeBytes(cipher);
  const macHex = await computeMacTag(macKey, saltHex, cipherB64);
  return `v3:${saltHex}:${macHex}:${cipherB64}`;
}

export async function decryptBackupString(encodedCipher: string, passphrase: string): Promise<string> {
  if (encodedCipher.startsWith('v3:')) {
    const parts = encodedCipher.split(':');
    if (parts.length !== 4) throw new Error('Corrupted encrypted backup header.');
    const [, saltHex, expectedMac, b64] = parts;
    const { encKey, macKey } = await deriveBackupKeys(
      passphrase,
      saltHex,
      BACKUP_V3_KDF_ROUNDS,
      'peak_backup_v3'
    );
    const actualMac = await computeMacTag(macKey, saltHex, b64);
    if (!constantTimeEquals(actualMac, expectedMac)) {
      throw new Error('Wrong passphrase or tampered backup file.');
    }
    const cipher = base64DecodeBytes(b64);
    const plain = await applyCtrKeystream(cipher, encKey);
    return bytesToUtf8(plain);
  }
  if (encodedCipher.startsWith('v2:')) {
    const parts = encodedCipher.split(':');
    if (parts.length !== 3) throw new Error('Corrupted encrypted backup header.');
    const [, saltHex, b64] = parts;
    let acc = `peak_backup_v2:${saltHex}:${passphrase}`;
    for (let i = 0; i < BACKUP_V2_KDF_ROUNDS; i++) {
      acc = await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, acc);
    }
    const cipher = base64DecodeBytes(b64);
    const plain = await applyCtrKeystream(cipher, acc);
    return bytesToUtf8(plain);
  }
  // Legacy v1 fallback
  const keyHex = await Crypto.digestStringAsync(
    Crypto.CryptoDigestAlgorithm.SHA256,
    `peak_backup_key:${passphrase}`
  );
  const keyBytes = new Uint8Array(32);
  for (let i = 0; i < 32; i++) {
    keyBytes[i] = parseInt(keyHex.slice(i * 2, i * 2 + 2), 16);
  }
  const cipher = base64DecodeBytes(encodedCipher);
  const plain = new Uint8Array(cipher.length);
  for (let i = 0; i < cipher.length; i++) {
    plain[i] = cipher[i] ^ keyBytes[i % keyBytes.length] ^ (i & 0xff);
  }
  return bytesToUtf8(plain);
}
