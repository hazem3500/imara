// Data carried in the part of a link after '#', which browsers never send to a server.
//   #d=j.<base64url JSON>   plain, opens in every browser
//   #d=z.<base64url deflate> smaller, needs CompressionStream (Safari 16.4+, Chrome 80+)

function toB64url(bytes) {
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromB64url(s) {
  const b = s.replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(b + '==='.slice((b.length + 3) % 4));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function pipe(bytes, stream) {
  const res = new Response(new Blob([bytes]).stream().pipeThrough(stream));
  return new Uint8Array(await res.arrayBuffer());
}

export const canCompress = () => typeof CompressionStream === 'function' && typeof DecompressionStream === 'function';

/** payload -> 'd=…' (without '#'). */
export async function encodePayload(payload, { compress = canCompress() } = {}) {
  const bytes = new TextEncoder().encode(JSON.stringify(payload));
  if (compress && canCompress()) {
    try { return 'd=z.' + toB64url(await pipe(bytes, new CompressionStream('deflate-raw'))); } catch { /* fall through */ }
  }
  return 'd=j.' + toB64url(bytes);
}

/** Finds 'd=…' in a hash or full link and returns the payload, or null. Throws when it is damaged. */
export async function decodePayload(hashOrUrl) {
  const m = String(hashOrUrl || '').match(/[#&]?d=([jz])\.([A-Za-z0-9_-]+)/);
  if (!m) return null;
  let bytes = fromB64url(m[2]);
  if (m[1] === 'z') {
    if (!canCompress()) throw new Error('old-browser');
    bytes = await pipe(bytes, new DecompressionStream('deflate-raw'));
  }
  return JSON.parse(new TextDecoder().decode(bytes));
}
