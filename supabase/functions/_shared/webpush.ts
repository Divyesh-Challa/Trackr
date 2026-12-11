// Web Push sending with WebCrypto only: payload encryption (RFC 8291, aes128gcm) and VAPID (RFC 8292).
// Keys are base64url, as `web-push generate-vapid-keys` prints them: the public key is the 65-byte
// uncompressed point (the browser's applicationServerKey) and the private key the 32-byte scalar.

export interface PushSubscription {
  endpoint: string;
  p256dh: string;
  auth: string;
}

export interface VapidKeys {
  publicKey: string;
  privateKey: string;
  subject: string; // a mailto: or https: URL the push service can contact
}

const enc = new TextEncoder();
type Bytes = Uint8Array<ArrayBuffer>;

export function b64urlDecode(s: string): Bytes {
  const b64 = s.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - (s.length % 4)) % 4);
  return Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
}

export function b64urlEncode(bytes: Bytes): string {
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function concat(...parts: Bytes[]): Bytes {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let i = 0;
  for (const p of parts) {
    out.set(p, i);
    i += p.length;
  }
  return out;
}

/** A P-256 key from base64url public point and (optionally) private scalar. */
function importP256(publicKey: Bytes, privateKey: Bytes | null, alg: "ECDH" | "ECDSA", usages: KeyUsage[]) {
  if (publicKey.length !== 65 || publicKey[0] !== 4) throw new Error("expected a 65-byte uncompressed P-256 public key");
  const jwk: JsonWebKey = {
    kty: "EC",
    crv: "P-256",
    x: b64urlEncode(publicKey.slice(1, 33)),
    y: b64urlEncode(publicKey.slice(33, 65)),
    ext: true,
  };
  if (privateKey) {
    if (privateKey.length !== 32) throw new Error("expected a 32-byte P-256 private key");
    jwk.d = b64urlEncode(privateKey);
  }
  return crypto.subtle.importKey("jwk", jwk, { name: alg, namedCurve: "P-256" }, false, usages);
}

async function hkdf(salt: Bytes, ikm: Bytes, info: Bytes, bytes: number): Promise<Bytes> {
  const key = await crypto.subtle.importKey("raw", ikm, "HKDF", false, ["deriveBits"]);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt, info }, key, bytes * 8));
}

/** Test hook: a fixed sender key pair and salt instead of fresh random ones. */
export interface EncryptFixture {
  asPublic: Bytes;
  asPrivate: Bytes;
  salt: Bytes;
}

/** The aes128gcm body for one subscription: one record, so payloads must stay under ~3.9 KB. */
export async function encryptPayload(plaintext: Bytes, sub: PushSubscription, fixture?: EncryptFixture): Promise<Bytes> {
  const uaPublic = b64urlDecode(sub.p256dh);
  const authSecret = b64urlDecode(sub.auth);
  let asPublic: Bytes;
  let asPrivateKey: CryptoKey;
  if (fixture) {
    asPublic = fixture.asPublic;
    asPrivateKey = await importP256(fixture.asPublic, fixture.asPrivate, "ECDH", ["deriveBits"]);
  } else {
    const pair = (await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"])) as CryptoKeyPair;
    asPublic = new Uint8Array(await crypto.subtle.exportKey("raw", pair.publicKey));
    asPrivateKey = pair.privateKey;
  }
  const salt = fixture?.salt ?? crypto.getRandomValues(new Uint8Array(16));

  const uaKey = await importP256(uaPublic, null, "ECDH", []);
  const ecdhSecret = new Uint8Array(await crypto.subtle.deriveBits({ name: "ECDH", public: uaKey }, asPrivateKey, 256));
  const ikm = await hkdf(authSecret, ecdhSecret, concat(enc.encode("WebPush: info\0"), uaPublic, asPublic), 32);
  const cek = await hkdf(salt, ikm, enc.encode("Content-Encoding: aes128gcm\0"), 16);
  const nonce = await hkdf(salt, ikm, enc.encode("Content-Encoding: nonce\0"), 12);

  const aes = await crypto.subtle.importKey("raw", cek, "AES-GCM", false, ["encrypt"]);
  // 0x02 marks the last (and only) record.
  const cipher = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv: nonce }, aes, concat(plaintext, new Uint8Array([2]))));

  const rs = 4096;
  const header = concat(salt, new Uint8Array([rs >>> 24, (rs >>> 16) & 255, (rs >>> 8) & 255, rs & 255, asPublic.length]), asPublic);
  return concat(header, cipher);
}

/** `Authorization: vapid t=<jwt>, k=<public key>` for the endpoint's push service, valid 12 hours. */
export async function vapidAuthorization(endpoint: string, keys: VapidKeys, now = Date.now()): Promise<string> {
  const publicKey = b64urlDecode(keys.publicKey);
  const signer = await importP256(publicKey, b64urlDecode(keys.privateKey), "ECDSA", ["sign"]);
  const header = b64urlEncode(enc.encode(JSON.stringify({ typ: "JWT", alg: "ES256" })));
  const claims = b64urlEncode(enc.encode(JSON.stringify({
    aud: new URL(endpoint).origin,
    exp: Math.floor(now / 1000) + 12 * 3600,
    sub: keys.subject,
  })));
  // WebCrypto's ECDSA signature is already the JWS form (r || s, 64 bytes).
  const sig = new Uint8Array(await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, signer, enc.encode(`${header}.${claims}`)));
  return `vapid t=${header}.${claims}.${b64urlEncode(sig)}, k=${keys.publicKey}`;
}

/** Sends one notification. Returns the push service's HTTP status (201 on success; 404/410 = gone). */
export async function sendPush(sub: PushSubscription, payload: unknown, keys: VapidKeys, ttlSeconds = 3600): Promise<number> {
  const body = await encryptPayload(enc.encode(JSON.stringify(payload)), sub);
  const res = await fetch(sub.endpoint, {
    method: "POST",
    headers: {
      Authorization: await vapidAuthorization(sub.endpoint, keys),
      "Content-Encoding": "aes128gcm",
      "Content-Type": "application/octet-stream",
      TTL: String(ttlSeconds),
      Urgency: "high",
    },
    body,
  });
  await res.body?.cancel();
  return res.status;
}
