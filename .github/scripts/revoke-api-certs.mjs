// Revokes the development certificates that earlier iOS builds left behind.
//
// Each upload build runs on a fresh Mac with no signing key, so Xcode makes a
// new "Created via API" development certificate every time. Apple stops at
// about 10 and the next archive fails, so before each build this revokes the
// old ones; the build then makes the one it needs. Only certificates that are
// development certificates AND were made through the API are touched: ones
// made by hand in Xcode or the website, and every distribution certificate,
// are left alone.
//
// Needs ASC_KEY_ID, ASC_ISSUER_ID and ASC_KEY_P8 (the App Store Connect API
// key the build already signs with). With DRY_RUN=1 it only lists them.
import { createPrivateKey, sign } from 'node:crypto';

const API = 'https://api.appstoreconnect.apple.com';
const MADE_BY_API = /Created via API/i;
const TOKEN_SECONDS = 600;

const { ASC_KEY_ID, ASC_ISSUER_ID, ASC_KEY_P8, DRY_RUN } = process.env;
for (const [name, value] of Object.entries({ ASC_KEY_ID, ASC_ISSUER_ID, ASC_KEY_P8 })) {
  if (!value) {
    console.error(`The ${name} secret is not set.`);
    process.exit(1);
  }
}

function makeToken() {
  const part = (object) => Buffer.from(JSON.stringify(object)).toString('base64url');
  const now = Math.floor(Date.now() / 1000);
  const unsigned = `${part({ alg: 'ES256', kid: ASC_KEY_ID, typ: 'JWT' })}.${part({
    iss: ASC_ISSUER_ID, iat: now, exp: now + TOKEN_SECONDS, aud: 'appstoreconnect-v1',
  })}`;
  const signature = sign('sha256', Buffer.from(unsigned), {
    key: createPrivateKey(ASC_KEY_P8),
    dsaEncoding: 'ieee-p1363',
  });
  return `${unsigned}.${signature.toString('base64url')}`;
}

const headers = { Authorization: `Bearer ${makeToken()}` };

async function listCertificates() {
  const all = [];
  let url = `${API}/v1/certificates?limit=200`;
  while (url) {
    const response = await fetch(url, { headers });
    if (!response.ok) {
      throw new Error(`Listing certificates failed: ${response.status} ${await response.text()}`);
    }
    const page = await response.json();
    all.push(...page.data);
    url = page.links?.next ?? null;
  }
  return all;
}

const certificates = await listCertificates();
const stale = certificates.filter(({ attributes: a }) =>
  /DEVELOPMENT/.test(a.certificateType ?? '') && MADE_BY_API.test(`${a.displayName} ${a.name}`));

console.log(`${certificates.length} certificates in the account, ${stale.length} left by earlier builds.`);
for (const { id, attributes: a } of stale) {
  const label = `${a.name} (${a.certificateType}, expires ${a.expirationDate?.slice(0, 10)})`;
  if (DRY_RUN) {
    console.log(`Would revoke ${label}`);
    continue;
  }
  const response = await fetch(`${API}/v1/certificates/${id}`, { method: 'DELETE', headers });
  if (!response.ok) {
    throw new Error(`Revoking ${label} failed: ${response.status} ${await response.text()}`);
  }
  console.log(`Revoked ${label}`);
}
