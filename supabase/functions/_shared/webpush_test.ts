import { assert, assertEquals } from "jsr:@std/assert@1";
import { b64urlDecode, b64urlEncode, encryptPayload, vapidAuthorization } from "./webpush.ts";

// RFC 8291, Appendix A. These keys are the RFC's published example values, not secrets.
Deno.test("encryptPayload matches the RFC 8291 example", async () => {
  const body = await encryptPayload(
    new TextEncoder().encode("When I grow up, I want to be a watermelon"),
    {
      endpoint: "https://push.example.net/push/JzLQ3raZJfFBR0aqvOMsLrt54w4rJUsV",
      p256dh: "BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4", // ggignore: public RFC 8291 test vector
      auth: "BTBZMqHH6r4Tts7J_aSIgg", // ggignore: public RFC 8291 test vector
    },
    {
      asPublic: b64urlDecode("BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8"), // ggignore: public RFC 8291 test vector
      asPrivate: b64urlDecode("yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw"), // ggignore: public RFC 8291 test vector
      salt: b64urlDecode("DGv6ra1nlYgDCS1FRnbzlw"), // ggignore: public RFC 8291 test vector
    },
  );
  assertEquals(
    b64urlEncode(body),
    "DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN",
  );
});

Deno.test("vapidAuthorization signs a JWT the public key verifies", async () => {
  const pair = (await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"])) as CryptoKeyPair;
  const publicKey = b64urlEncode(new Uint8Array(await crypto.subtle.exportKey("raw", pair.publicKey)));
  const privateKey = (await crypto.subtle.exportKey("jwk", pair.privateKey)).d!;
  const now = Date.UTC(2026, 11, 11);

  const auth = await vapidAuthorization("https://fcm.googleapis.com/fcm/send/abc", { publicKey, privateKey, subject: "https://trackr.example" }, now);
  const m = auth.match(/^vapid t=([\w-]+)\.([\w-]+)\.([\w-]+), k=([\w-]+)$/);
  assert(m, auth);
  assertEquals(m[4], publicKey);
  const claims = JSON.parse(new TextDecoder().decode(b64urlDecode(m[2])));
  assertEquals(claims, { aud: "https://fcm.googleapis.com", exp: now / 1000 + 12 * 3600, sub: "https://trackr.example" });
  const ok = await crypto.subtle.verify(
    { name: "ECDSA", hash: "SHA-256" },
    pair.publicKey,
    b64urlDecode(m[3]),
    new TextEncoder().encode(`${m[1]}.${m[2]}`),
  );
  assert(ok, "signature verifies");
});
