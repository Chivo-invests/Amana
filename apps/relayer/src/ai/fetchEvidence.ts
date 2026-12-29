/**
 * Read the pages behind deliverable links so the model can judge their text.
 *
 * Links are user-supplied, so this is an SSRF surface: only http(s) on default
 * ports, every hop must resolve to a public address (checked at connect time),
 * and time and size are capped. No credentials or cookies are ever sent.
 */
import http from 'node:http';
import https from 'node:https';
import dns from 'node:dns';
import { BlockList, isIP, type LookupFunction } from 'node:net';

const MAX_LINKS = 5;
const MAX_BYTES = 300_000;
const MAX_CHARS = 6_000;
const MAX_REDIRECTS = 3;
const TIMEOUT_MS = 8_000;

const blocked = new BlockList();
for (const [net, bits] of [
  ['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16],
  ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.0.2.0', 24], ['192.88.99.0', 24],
  ['192.168.0.0', 16], ['198.18.0.0', 15], ['198.51.100.0', 24], ['203.0.113.0', 24],
  ['224.0.0.0', 4], ['240.0.0.0', 4],
] as const) blocked.addSubnet(net, bits, 'ipv4');

// IPv6: allow only global unicast, minus tunnelling and documentation ranges.
const globalV6 = new BlockList();
globalV6.addSubnet('2000::', 3, 'ipv6');
blocked.addSubnet('2001::', 32, 'ipv6');
blocked.addSubnet('2001:db8::', 32, 'ipv6');
blocked.addSubnet('2002::', 16, 'ipv6');

export function isPublicAddress(ip: string): boolean {
  const family = isIP(ip);
  if (family === 4) return !blocked.check(ip, 'ipv4');
  if (family === 6) return globalV6.check(ip, 'ipv6') && !blocked.check(ip, 'ipv6');
  return false;
}

const publicLookup: LookupFunction = (hostname, options, callback) => {
  dns.lookup(hostname, { all: true }, (err, addresses) => {
    if (err) return callback(err, '', 4);
    if (!addresses.length || !addresses.every((a) => isPublicAddress(a.address))) {
      return callback(new Error('address_not_public'), '', 4);
    }
    if (options.all) return (callback as (e: null, a: dns.LookupAddress[]) => void)(null, addresses);
    callback(null, addresses[0].address, addresses[0].family);
  });
};

export function checkUrl(raw: string): URL {
  const url = new URL(raw);
  if (url.protocol !== 'https:' && url.protocol !== 'http:') throw new Error('scheme_not_allowed');
  if (url.username || url.password) throw new Error('credentials_not_allowed');
  if (url.port) throw new Error('port_not_allowed');
  const host = url.hostname.replace(/^\[|\]$/g, '');
  // Literal IPs skip the DNS lookup, so check them here.
  if (isIP(host) && !isPublicAddress(host)) throw new Error('address_not_public');
  return url;
}

type Page = { status: number; location?: string; type: string; body: string };

function request(url: URL, accept: string, signal: AbortSignal): Promise<Page> {
  return new Promise((resolve, reject) => {
    const lib = url.protocol === 'https:' ? https : http;
    const req = lib.get(
      url,
      {
        lookup: publicLookup,
        signal,
        agent: false,
        headers: { accept, 'accept-encoding': 'identity', 'user-agent': 'amana-evidence-reader' },
      },
      (res) => {
        const status = res.statusCode ?? 0;
        const type = String(res.headers['content-type'] ?? '').toLowerCase();
        const chunks: Buffer[] = [];
        let size = 0;
        const done = () =>
          resolve({
            status,
            type,
            location: res.headers.location,
            body: Buffer.concat(chunks).subarray(0, MAX_BYTES).toString('utf8'),
          });
        if (status !== 200 || !/^(text\/|application\/(json|xhtml|vnd\.github))/.test(type)) {
          res.destroy();
          return done();
        }
        res.on('data', (c: Buffer) => {
          chunks.push(c);
          size += c.length;
          if (size >= MAX_BYTES) {
            done();
            res.destroy();
          }
        });
        res.on('end', done);
        res.on('error', reject);
      }
    );
    req.on('error', reject);
  });
}

export function htmlToText(html: string): string {
  const entities: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'", nbsp: ' ' };
  return html
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<(script|style|noscript|svg|template)\b[\s\S]*?<\/\1\s*>/gi, ' ')
    .replace(/<\/(p|div|li|h[1-6]|tr|section|article)>|<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&(amp|lt|gt|quot|#39|nbsp);/g, (_, e: string) => entities[e])
    .replace(/[ \t]+/g, ' ')
    .replace(/\s*\n\s*/g, '\n')
    .trim();
}

/** GitHub pages are mostly chrome; the public API returns the actual work. */
export function githubApiUrl(url: URL): { url: string; accept: string } | null {
  if (url.hostname !== 'github.com') return null;
  const [owner, repo, kind, ref] = url.pathname.split('/').filter(Boolean);
  if (!owner || !repo) return null;
  const base = `https://api.github.com/repos/${owner}/${repo.replace(/\.git$/, '')}`;
  if (kind === 'blob' && ref) {
    const path = url.pathname.split('/').slice(4).join('/');
    return { url: `https://raw.githubusercontent.com/${owner}/${repo}/${path}`, accept: 'text/plain' };
  }
  if (!kind) return { url: `${base}/readme`, accept: 'application/vnd.github.raw+json' };
  if (kind === 'pull' && ref) return { url: `${base}/pulls/${ref}`, accept: 'application/vnd.github.diff' };
  if (kind === 'commit' && ref) return { url: `${base}/commits/${ref}`, accept: 'application/vnd.github.diff' };
  return null;
}

export type Evidence = { url: string; ok: boolean; text?: string; error?: string };

async function readOne(raw: string): Promise<Evidence> {
  const signal = AbortSignal.timeout(TIMEOUT_MS);
  try {
    let url = checkUrl(raw);
    const api = githubApiUrl(url);
    let accept = 'text/html,text/plain,application/json';
    if (api) {
      url = new URL(api.url);
      accept = api.accept;
    }
    for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
      const page = await request(url, accept, signal);
      if (page.status >= 300 && page.status < 400 && page.location) {
        url = checkUrl(new URL(page.location, url).href);
        continue;
      }
      if (page.status !== 200) return { url: raw, ok: false, error: `http_${page.status}` };
      const text = (page.type.includes('html') ? htmlToText(page.body) : page.body.trim()).slice(0, MAX_CHARS);
      // Sign-in walls and script-only apps leave next to nothing behind.
      if (text.length < 80) return { url: raw, ok: false, error: 'no_readable_text' };
      return { url: raw, ok: true, text };
    }
    return { url: raw, ok: false, error: 'too_many_redirects' };
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    return { url: raw, ok: false, error: signal.aborted ? 'timeout' : msg.slice(0, 80) };
  }
}

export function fetchEvidence(urls: string[]): Promise<Evidence[]> {
  return Promise.all(urls.slice(0, MAX_LINKS).map(readOne));
}
