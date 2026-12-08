/** sha256 и «запечатывание» эталонов. Работает и в браузере, и в Node (Web Crypto). */
const encoder = new TextEncoder();
const decoder = new TextDecoder();

function subtle(): SubtleCrypto {
  const c = globalThis.crypto;
  if (!c?.subtle) throw new Error('Web Crypto недоступен (нужен https или localhost)');
  return c.subtle;
}

export async function sha256Hex(text: string): Promise<string> {
  const buf = await subtle().digest('SHA-256', encoder.encode(text));
  return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, '0')).join('');
}

async function keystream(salt: string, n: number): Promise<Uint8Array> {
  const out = new Uint8Array(n);
  let off = 0;
  for (let i = 0; off < n; i++) {
    const block = new Uint8Array(await subtle().digest('SHA-256', encoder.encode(`${salt}:${i}`)));
    out.set(block.subarray(0, Math.min(block.length, n - off)), off);
    off += block.length;
  }
  return out;
}

function toBase64(bytes: Uint8Array): string {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(s);
}

function fromBase64(b64: string): Uint8Array {
  const s = atob(b64);
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}

/**
 * XOR с потоком sha256(salt:i) + base64. Это защита от случайного подглядывания,
 * а не от взлома — эталон нужен приложению для проверки и кнопки «Показать эталон».
 */
export async function sealText(text: string, salt: string): Promise<string> {
  const raw = encoder.encode(text);
  const ks = await keystream(salt, raw.length);
  return toBase64(raw.map((b, i) => b ^ ks[i]));
}

export async function unsealText(sealed: string, salt: string): Promise<string> {
  const raw = fromBase64(sealed);
  const ks = await keystream(salt, raw.length);
  return decoder.decode(raw.map((b, i) => b ^ ks[i]));
}
