// NTF-10: generates a VAPID key pair for web push (ES256 / P-256), printed as the three server.env lines the server reads.
//
//   node infra/scripts/generate-vapid-keys.mjs                      # a new pair
//   node infra/scripts/generate-vapid-keys.mjs https://yoursport.vn # the same, with that value as VAPID_SUBJECT
//
// Run it once per environment and keep the PRIVATE key secret (server.env on the box, never the repo, never a chat). Changing the
// pair later invalidates every browser subscription made with the old public key: browsers must subscribe again (CLIENT-PWA-2
// does that when the public key it gets differs from the one a subscription was made with). The public key is not secret: the
// server hands it to browsers (GET /api/notifications/push/public-key).
//
// Both keys are base64url without padding: the public key is the 65-byte uncompressed point, the private key the 32-byte scalar,
// the form the browser's applicationServerKey and the server's web-push library take.
import { generateKeyPairSync } from 'node:crypto';

const subject = process.argv[2] ?? 'https://yoursport.vn';
if (!/^(https:\/\/|mailto:)/.test(subject)) {
  console.error('the subject must be an https:// URL or a mailto: address, got: ' + subject);
  process.exit(2);
}

const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
const privateJwk = privateKey.export({ format: 'jwk' });
const publicJwk = publicKey.export({ format: 'jwk' });

const b64u = (value) => Buffer.from(value, 'base64url');
const publicBytes = Buffer.concat([Buffer.from([0x04]), b64u(publicJwk.x), b64u(publicJwk.y)]);
const privateBytes = b64u(privateJwk.d);
if (publicBytes.length !== 65 || privateBytes.length !== 32) {
  console.error(`unexpected key sizes (${publicBytes.length}, ${privateBytes.length})`);
  process.exit(1);
}

console.log(`VAPID_PUBLIC_KEY=${publicBytes.toString('base64url')}`);
console.log(`VAPID_PRIVATE_KEY=${privateBytes.toString('base64url')}`);
console.log(`VAPID_SUBJECT=${subject}`);
