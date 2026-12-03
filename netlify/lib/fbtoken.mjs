import crypto from 'node:crypto';

/* Mints a Firebase custom token (RS256 JWT) with the user's access window in its claims.
   Uses the Firebase service account below (server side only, never served to visitors).
   You can override it with Netlify environment variables FB_CLIENT_EMAIL / FB_PRIVATE_KEY. */
const SA_EMAIL = "firebase-adminsdk-fbsvc@coplay-sync.iam.gserviceaccount.com";
const SA_KEY = "<REDACTED PRIVATE KEY>";
const b64u = (s) => Buffer.from(s).toString('base64url');

export function mintToken(uid, claims) {
  const email = process.env.FB_CLIENT_EMAIL || SA_EMAIL;
  const key = (process.env.FB_PRIVATE_KEY || SA_KEY).replace(/\\n/g, '\n');
  if (!email || !key) throw new Error('server not configured');
  const iat = Math.floor(Date.now() / 1000);
  const payload = {
    iss: email, sub: email,
    aud: 'https://identitytoolkit.googleapis.com/google.identity.identitytoolkit.v1.IdentityToolkit',
    iat, exp: iat + 3600, uid, claims
  };
  const data = b64u(JSON.stringify({ alg: 'RS256', typ: 'JWT' })) + '.' + b64u(JSON.stringify(payload));
  const sig = crypto.createSign('RSA-SHA256').update(data).sign(key, 'base64url');
  return data + '.' + sig;
}
