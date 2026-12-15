// INFRA-34: live check of the media object storage (Cloudflare R2 in production, the dev MinIO of
// infra/docker-compose.dev.yml locally). It proves what the repo's tests cannot: that the real buckets, the token, the CORS
// rule, the public domain and its cache behave as the media module (MEDIA-1) will need. Pasted output is the evidence the
// production guide's section 19 asks for.
//
//   Production (R2), settings read from the environment, the names of server.env:
//     MEDIA_R2_ENDPOINT=https://<account id>.r2.cloudflarestorage.com MEDIA_R2_ACCESS_KEY_ID=... MEDIA_R2_SECRET_ACCESS_KEY=... \
//     MEDIA_PUBLIC_BUCKET=sc-media-public MEDIA_PRIVATE_BUCKET=sc-media-private MEDIA_PUBLIC_BASE_URL=https://cdn.yoursport.vn \
//       node infra/scripts/verify-media-storage.mjs
//   Dev (MinIO, `docker compose -f infra/docker-compose.dev.yml up -d` first):
//       node infra/scripts/verify-media-storage.mjs --dev
//
// Optional: APP_ORIGIN (the origin allowed to PUT; default https://yoursport.vn, http://localhost:5173 with --dev) and
// MEDIA_REGION (default `auto` for R2, `us-east-1` otherwise). No package is needed: requests are signed with SigV4 query
// strings (presigned URLs) using node:crypto. It writes two small test objects and deletes them at the end (also on failure).
// Exit code 1 if any check fails; a check that cannot apply says SKIP and says why. No secret is ever printed.
import crypto from 'node:crypto';

const dev = process.argv.includes('--dev');
const env = (name, devDefault) => process.env[name] ?? (dev ? devDefault : undefined);
const ENDPOINT = (env('MEDIA_R2_ENDPOINT', 'http://localhost:9000') ?? '').replace(/\/+$/, '');
const KEY_ID = env('MEDIA_R2_ACCESS_KEY_ID', 'minioadmin');
const SECRET = env('MEDIA_R2_SECRET_ACCESS_KEY', 'minioadmin');
const PUBLIC_BUCKET = env('MEDIA_PUBLIC_BUCKET', 'sc-media-public');
const PRIVATE_BUCKET = env('MEDIA_PRIVATE_BUCKET', 'sc-media-private');
const PUBLIC_BASE = (env('MEDIA_PUBLIC_BASE_URL', `${ENDPOINT}/${PUBLIC_BUCKET}`) ?? '').replace(/\/+$/, '');
const APP_ORIGIN = process.env.APP_ORIGIN ?? (dev ? 'http://localhost:5173' : 'https://yoursport.vn');
const OTHER_ORIGIN = 'https://not-allowed.example';
const IS_R2 = ENDPOINT.includes('r2.cloudflarestorage.com');
const REGION = process.env.MEDIA_REGION ?? (IS_R2 ? 'auto' : 'us-east-1');

const missing = ['MEDIA_R2_ENDPOINT', 'MEDIA_R2_ACCESS_KEY_ID', 'MEDIA_R2_SECRET_ACCESS_KEY', 'MEDIA_PUBLIC_BUCKET', 'MEDIA_PRIVATE_BUCKET', 'MEDIA_PUBLIC_BASE_URL']
  .filter((n) => !process.env[n] && !dev);
if (missing.length) {
  console.error(`Missing settings: ${missing.join(', ')} (or use --dev against the dev MinIO)`);
  process.exit(2);
}

let failures = 0;
const check = (name, ok, detail = '') => {
  if (!ok) failures += 1;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : `  -> ${detail}`}`);
};
/** The S3 error code and message of an XML error body, for the failure lines (no secret is ever in it). */
const xmlCode = (body) => {
  const code = /<Code>([^<]*)<\/Code>/.exec(body)?.[1];
  const message = /<Message>([^<]*)<\/Message>/.exec(body)?.[1];
  return code ? `${code}${message ? `: ${message}` : ''}` : '(no error body)';
};
const skip = (name, why) => console.log(`SKIP  ${name}  (${why})`);

// --- SigV4 presigned URL (query-string authentication, only the host header signed) -----------------------------------
const hmac = (key, data) => crypto.createHmac('sha256', key).update(data).digest();
const sha256 = (data) => crypto.createHash('sha256').update(data).digest('hex');
const rfc3986 = (s) => encodeURIComponent(s).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);

/**
 * A presigned URL for `method` on `/bucket/key` (path style), valid 5 minutes. `extra` are additional query parameters;
 * `signed` are extra headers that go into the signature (lower-case name to value), like the server's upload URLs sign
 * content-type and content-length (MEDIA-1).
 */
function presign(method, bucket, key = '', extra = {}, signed = {}) {
  const url = new URL(`${ENDPOINT}/${[bucket, ...key.split('/').filter(Boolean)].map(rfc3986).join('/')}`);
  const now = new Date();
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, '');
  const date = amzDate.slice(0, 8);
  const scope = `${date}/${REGION}/s3/aws4_request`;
  const query = {
    ...extra,
    'X-Amz-Algorithm': 'AWS4-HMAC-SHA256',
    'X-Amz-Credential': `${KEY_ID}/${scope}`,
    'X-Amz-Date': amzDate,
    'X-Amz-Expires': '300',
    'X-Amz-SignedHeaders': ['host', ...Object.keys(signed)].sort().join(';'),
  };
  const headerNames = ['host', ...Object.keys(signed)].sort();
  const headerValues = { host: url.host, ...signed };
  const canonicalQuery = Object.keys(query).sort().map((k) => `${rfc3986(k)}=${rfc3986(query[k])}`).join('&');
  const canonicalHeaders = headerNames.map((h) => `${h}:${String(headerValues[h]).trim()}\n`).join('');
  const canonical = [method, url.pathname, canonicalQuery, canonicalHeaders, headerNames.join(';'), 'UNSIGNED-PAYLOAD'].join('\n');
  const toSign = ['AWS4-HMAC-SHA256', amzDate, scope, sha256(canonical)].join('\n');
  const signingKey = hmac(hmac(hmac(hmac(`AWS4${SECRET}`, date), REGION), 's3'), 'aws4_request');
  const signature = crypto.createHmac('sha256', signingKey).update(toSign).digest('hex');
  return `${url.origin}${url.pathname}?${canonicalQuery}&X-Amz-Signature=${signature}`;
}

/**
 * A request signed with an Authorization header (SigV4, empty body), as an SDK sends it. R2 refuses a presigned (query-string) URL on a
 * bucket-level route ("Unsupported search param X-Amz-Algorithm": found by the first production run, 2026-12-16), so the checks of bucket
 * settings (creating a bucket, the lifecycle rules, listing buckets) use this and not `presign`, or their answer says nothing about the token.
 */
function headerSigned(method, bucket = '', query = {}) {
  const url = new URL(`${ENDPOINT}/${bucket ? rfc3986(bucket) : ''}`);
  const now = new Date();
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, '');
  const date = amzDate.slice(0, 8);
  const scope = `${date}/${REGION}/s3/aws4_request`;
  const payloadHash = sha256('');
  const headers = { host: url.host, 'x-amz-content-sha256': payloadHash, 'x-amz-date': amzDate };
  const names = Object.keys(headers).sort();
  const canonicalQuery = Object.keys(query).sort().map((k) => `${rfc3986(k)}=${rfc3986(query[k])}`).join('&');
  const canonical = [method, url.pathname, canonicalQuery, names.map((n) => `${n}:${headers[n]}\n`).join(''), names.join(';'), payloadHash].join('\n');
  const toSign = ['AWS4-HMAC-SHA256', amzDate, scope, sha256(canonical)].join('\n');
  const signingKey = hmac(hmac(hmac(hmac(`AWS4${SECRET}`, date), REGION), 's3'), 'aws4_request');
  const signature = crypto.createHmac('sha256', signingKey).update(toSign).digest('hex');
  const { host, ...sent } = headers;
  void host;
  return fetch(`${url.origin}${url.pathname}${canonicalQuery ? `?${canonicalQuery}` : ''}`, {
    method,
    redirect: 'manual',
    headers: { ...sent, Authorization: `AWS4-HMAC-SHA256 Credential=${KEY_ID}/${scope}, SignedHeaders=${names.join(';')}, Signature=${signature}` },
  });
}

const call = (method, url, options = {}) => fetch(url, { method, redirect: 'manual', ...options });
const preflight = (url, origin) =>
  call('OPTIONS', url, {
    headers: { Origin: origin, 'Access-Control-Request-Method': 'PUT', 'Access-Control-Request-Headers': 'content-type' },
  });

// A 1x1 PNG: a type Cloudflare caches by default (it caches by extension, a .txt would never show a HIT).
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');
const run = crypto.randomBytes(4).toString('hex');
const PRIVATE_KEY = `incoming/verify-${run}.png`;
const PUBLIC_KEY = `m/verify-${run}/probe.png`;
const created = [];

async function put(bucket, key, body, headers = {}) {
  const response = await call('PUT', presign('PUT', bucket, key), { body, headers: { 'Content-Type': 'image/png', ...headers } });
  if (response.ok) created.push([bucket, key]);
  return response;
}

try {
  console.log(`Target: ${ENDPOINT} (${IS_R2 ? 'Cloudflare R2' : 'S3-compatible, not R2'}), region ${REGION}, app origin ${APP_ORIGIN}`);

  // 1. The token reaches both buckets.
  for (const bucket of [PUBLIC_BUCKET, PRIVATE_BUCKET]) {
    const response = await call('HEAD', presign('HEAD', bucket));
    check(`the token reaches bucket ${bucket}`, response.status === 200, `HTTP ${response.status}`);
  }

  // 2. CORS: the app origin may PUT from a browser, another origin may not; the answer to a preflight needs no credentials.
  for (const bucket of [PUBLIC_BUCKET, PRIVATE_BUCKET]) {
    const target = presign('PUT', bucket, PRIVATE_KEY);
    const allowed = await preflight(target, APP_ORIGIN);
    const origin = allowed.headers.get('access-control-allow-origin');
    const methods = (allowed.headers.get('access-control-allow-methods') ?? '').toUpperCase();
    check(`CORS: ${bucket} lets ${APP_ORIGIN} PUT`, allowed.status < 300 && (origin === APP_ORIGIN || origin === '*') && methods.includes('PUT'),
      `HTTP ${allowed.status}, allow-origin=${origin}, allow-methods=${methods}`);
    const refused = await preflight(target, OTHER_ORIGIN);
    const other = refused.headers.get('access-control-allow-origin');
    check(`CORS: ${bucket} does not allow ${OTHER_ORIGIN}`, other !== OTHER_ORIGIN && other !== '*', `allow-origin=${other}`);
  }

  // 3. Private bucket: a presigned PUT works, an unsigned read is refused, a signed read returns the bytes.
  const putPrivate = await put(PRIVATE_BUCKET, PRIVATE_KEY, PNG);
  check('private bucket: presigned PUT', putPrivate.status === 200, `HTTP ${putPrivate.status}`);
  // 3b. The exact shape of the server's upload URL: content-type and content-length are part of the signature. Proven on MinIO by the
  // integration test; this is the check against R2 itself (MEDIA-1). A body of another length must not be accepted either.
  const signedKey = `incoming/verify-signed-${run}.png`;
  const signedHeaders = { 'content-length': String(PNG.length), 'content-type': 'image/png' };
  const signedPut = await call('PUT', presign('PUT', PRIVATE_BUCKET, signedKey, {}, signedHeaders), { body: PNG, headers: { 'Content-Type': 'image/png' } });
  if (signedPut.ok) created.push([PRIVATE_BUCKET, signedKey]);
  check('private bucket: presigned PUT with content-type and content-length signed (the server\'s upload URL)', signedPut.status === 200,
    `HTTP ${signedPut.status}`);
  const wrongKey = `incoming/verify-wrong-${run}.png`;
  // a server may answer 4xx or just drop the connection: both are a refusal
  let wrongStatus;
  try {
    const wrongPut = await call('PUT', presign('PUT', PRIVATE_BUCKET, wrongKey, {}, { ...signedHeaders, 'content-length': String(PNG.length + 10) }),
      { body: PNG, headers: { 'Content-Type': 'image/png' } });
    if (wrongPut.ok) created.push([PRIVATE_BUCKET, wrongKey]);
    wrongStatus = wrongPut.status;
  } catch (error) {
    wrongStatus = `connection dropped (${error.cause?.code ?? error.message})`;
  }
  check('private bucket: a body that does not match the signed content-length is refused', typeof wrongStatus === 'string' || wrongStatus >= 400,
    `HTTP ${wrongStatus}`);
  const head = await call('HEAD', presign('HEAD', PRIVATE_BUCKET, PRIVATE_KEY));
  check('private bucket: HEAD shows the uploaded size', head.status === 200 && Number(head.headers.get('content-length')) === PNG.length,
    `HTTP ${head.status}, content-length=${head.headers.get('content-length')}`);
  // Refused means: an error status and not the bytes. R2 answers an anonymous request on its S3 endpoint with 400 or 403 depending on the
  // request, so the status is not the test; the body is.
  const unsigned = await call('GET', `${ENDPOINT}/${PRIVATE_BUCKET}/${PRIVATE_KEY}`);
  const unsignedBody = Buffer.from(await unsigned.arrayBuffer());
  check('private bucket: an unsigned GET is refused', unsigned.status >= 400 && !unsignedBody.equals(PNG), `HTTP ${unsigned.status}${unsigned.status < 400 ? ' (bytes served)' : ` ${xmlCode(unsignedBody.toString())}`}`);
  const signed = await call('GET', presign('GET', PRIVATE_BUCKET, PRIVATE_KEY));
  const signedBody = Buffer.from(await signed.arrayBuffer());
  check('private bucket: a signed GET returns the same bytes', signed.status === 200 && signedBody.equals(PNG), `HTTP ${signed.status}, ${signedBody.length} bytes`);

  // 4. Public bucket: a PUT with a cache header, then an unsigned GET through the public base URL (cdn.yoursport.vn in production).
  const putPublic = await put(PUBLIC_BUCKET, PUBLIC_KEY, PNG, { 'Cache-Control': 'public, max-age=31536000, immutable' });
  check('public bucket: presigned PUT with a Cache-Control header', putPublic.status === 200, `HTTP ${putPublic.status}`);
  const publicUrl = `${PUBLIC_BASE}/${PUBLIC_KEY}`;
  const first = await call('GET', publicUrl);
  const firstBody = Buffer.from(await first.arrayBuffer());
  check(`public bucket: an unsigned GET of ${new URL(publicUrl).host} returns the bytes`, first.status === 200 && firstBody.equals(PNG), `HTTP ${first.status}, ${firstBody.length} bytes`);
  const viaCdn = new URL(publicUrl).host !== new URL(ENDPOINT).host;
  if (viaCdn) {
    const cc = first.headers.get('cache-control') ?? '';
    check('public domain keeps the Cache-Control of the object', cc.includes('immutable') || cc.includes('max-age=31536000'), `cache-control=${cc}`);
    let status = first.headers.get('cf-cache-status');
    for (let attempt = 0; attempt < 3 && status !== 'HIT'; attempt += 1) {
      await new Promise((r) => setTimeout(r, 1500));
      status = (await call('GET', publicUrl)).headers.get('cf-cache-status');
    }
    check('public domain: Cloudflare caches the object (cf-cache-status HIT)', status === 'HIT', `cf-cache-status=${status}`);
  } else {
    skip('public domain: cache header and HIT', 'the public base URL is the storage endpoint itself, no CDN in front');
  }

  // 5. Token scope: it must not be able to make buckets, and a listing may show only the two media buckets.
  if (IS_R2) {
    const probe = await headerSigned('PUT', `sc-media-scope-probe-${run}`);
    // A 400 may be a refusal or a malformed request, so the error code is printed and the bucket is looked for afterwards (HEAD answers 200 only if it exists).
    const probeCode = xmlCode(await probe.text());
    const probeHead = await headerSigned('HEAD', `sc-media-scope-probe-${run}`);
    check('token scope: creating another bucket is refused', (probe.status === 403 || probe.status === 401) && probeHead.status !== 200, `PUT HTTP ${probe.status} ${probeCode}, bucket HEAD ${probeHead.status}`);
    const list = await headerSigned('GET');
    if (list.status === 200) {
      const names = [...(await list.text()).matchAll(/<Name>([^<]+)<\/Name>/g)].map((m) => m[1]);
      check('token scope: a bucket listing shows only the media buckets', names.every((n) => n === PUBLIC_BUCKET || n === PRIVATE_BUCKET), `lists ${names.join(', ')}`);
    } else {
      check('token scope: listing all buckets is refused', list.status === 403 || list.status === 401, `HTTP ${list.status}`);
    }
  } else {
    skip('token scope', 'the dev MinIO user is a root user; this check means something only against R2');
  }

  // 6. The lifecycle rule on incoming/ (readable only with an admin token; an object-only token is the expected, safer case).
  for (const bucket of [PUBLIC_BUCKET, PRIVATE_BUCKET]) {
    const response = await headerSigned('GET', bucket, { lifecycle: '' });
    if (response.status === 200) {
      const xml = await response.text();
      check(`lifecycle: ${bucket} expires incoming/ after 1 day`, xml.includes('incoming/') && /<Days>1<\/Days>/.test(xml), 'no incoming/ rule of 1 day in the configuration');
    } else if (response.status === 403 || response.status === 401) {
      skip(`lifecycle: ${bucket}`, 'the token cannot read bucket settings (object-only, as intended): check the rule in the Cloudflare console');
    } else {
      check(`lifecycle: ${bucket} rule readable`, false, `HTTP ${response.status} ${xmlCode(await response.text())}`);
    }
  }
} catch (error) {
  failures += 1;
  console.log(`FAIL  unexpected error  -> ${error?.cause?.code ?? ''} ${error?.message ?? error}`);
} finally {
  for (const [bucket, key] of created) {
    try {
      await call('DELETE', presign('DELETE', bucket, key));
    } catch {
      console.log(`NOTE  could not delete ${bucket}/${key}; remove it by hand`);
    }
  }
}

console.log(failures === 0 ? '\nAll checks passed.' : `\n${failures} check(s) failed.`);
process.exit(failures === 0 ? 0 : 1);
