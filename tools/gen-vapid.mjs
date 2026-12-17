// Generates a VAPID key pair for web push. Run:  node tools/gen-vapid.mjs
// Put the two values into Cloudflare Pages -> Settings -> Variables and secrets:
//   VAPID_PUBLIC_KEY  (text)    VAPID_PRIVATE_KEY (secret)
const b64u = buf => Buffer.from(buf).toString('base64url');
const {publicKey, privateKey} = await crypto.subtle.generateKey({name: 'ECDSA', namedCurve: 'P-256'}, true, ['sign']);
const pub = new Uint8Array(await crypto.subtle.exportKey('raw', publicKey));
const jwk = await crypto.subtle.exportKey('jwk', privateKey);
console.log('VAPID_PUBLIC_KEY=' + b64u(pub));
console.log('VAPID_PRIVATE_KEY=' + jwk.d);
console.log('\nKeep the private key secret. Do not commit it.');
