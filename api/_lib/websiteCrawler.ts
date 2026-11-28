import dns from 'dns/promises';
import net from 'net';

export interface CrawledPageSummary {
  url: string;
  title: string;
  textLength: number;
}

export interface WebsiteCrawlResult {
  normalizedUrl: string;
  finalUrl: string;
  hostname: string;
  siteTitle: string;
  pagesCrawled: number;
  pageSummaries: CrawledPageSummary[];
  combinedText: string;
}

export class WebsiteCrawlError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.name = 'WebsiteCrawlError';
    this.status = status;
  }
}

const MAX_PAGES = 5;
const MAX_REDIRECTS = 3;
const MAX_PAGE_BYTES = 350 * 1024; // 350 KB cap per fetched page
const PER_REQUEST_TIMEOUT_MS = 3500;
const TOTAL_CRAWL_BUDGET_MS = 8500;
const MAX_PER_PAGE_CHARS = 2800;
const MAX_COMBINED_CHARS = 12000;
const USER_AGENT = 'MirrorBotKnowledgeCrawler/1.0 (+https://mirrorbook.site)';

const BLOCKED_HOSTNAMES = new Set([
  'localhost',
  'localhost.localdomain',
  'ip6-localhost',
  'ip6-loopback',
  'metadata.google.internal',
  'metadata',
  'instance-data',
]);

const SKIP_EXTENSIONS_RE =
  /\.(?:png|jpe?g|gif|webp|svg|ico|bmp|avif|pdf|zip|rar|7z|tar|gz|mp4|mp3|wav|webm|mov|avi|css|js|mjs|map|json|xml|rss|atom|woff2?|ttf|eot|exe|dmg|apk)$/i;

const SKIP_PATH_RE =
  /\/(?:wp-admin|wp-login|wp-json|wp-includes|login|signin|sign-in|signup|sign-up|register|logout|cart|checkout|my-account|account|admin|dashboard|feed|search|author|tag|cdn-cgi)(?:\/|$)/i;

const PRIORITY_KEYWORDS: Array<{ re: RegExp; weight: number }> = [
  { re: /\b(?:pricing|price|prices|plans?|packages?|rates?|fees?|tariff)\b/i, weight: 10 },
  { re: /\b(?:services?|solutions?|offerings?|what-we-do)\b/i, weight: 9 },
  { re: /\b(?:products?|shop|store|catalog|catalogue|menu|collection|courses?)\b/i, weight: 9 },
  { re: /\b(?:about|about-us|who-we-are|company|story|team)\b/i, weight: 8 },
  { re: /\b(?:faq|faqs|questions|help|support|how-it-works)\b/i, weight: 8 },
  { re: /\b(?:contact|contact-us|location|locations|branches|hours|reach-us)\b/i, weight: 8 },
  { re: /\b(?:delivery|shipping|return|returns|refund|warranty|policy|policies|terms)\b/i, weight: 7 },
];

function ipv4ToInt(ip: string): number | null {
  const parts = ip.split('.');
  if (parts.length !== 4) return null;
  let value = 0;
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part)) return null;
    const num = Number(part);
    if (!Number.isInteger(num) || num < 0 || num > 255) return null;
    value = ((value << 8) | num) >>> 0;
  }
  return value;
}

function isBlockedIpv4(ip: string): boolean {
  const val = ipv4ToInt(ip);
  if (val === null) return true;
  const a = (val >>> 24) & 0xff;
  const b = (val >>> 16) & 0xff;
  const c = (val >>> 8) & 0xff;

  if (a === 0) return true; // 0.0.0.0/8
  if (a === 10) return true; // 10.0.0.0/8 private
  if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 CGNAT
  if (a === 127) return true; // 127.0.0.0/8 loopback
  if (a === 169 && b === 254) return true; // 169.254.0.0/16 link-local & cloud metadata
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12 private
  if (a === 192 && b === 0 && (c === 0 || c === 2)) return true; // 192.0.0.0/24, 192.0.2.0/24
  if (a === 192 && b === 168) return true; // 192.168.0.0/16 private
  if (a === 198 && (b === 18 || b === 19)) return true; // 198.18.0.0/15 benchmarking
  if (a === 198 && b === 51 && c === 100) return true; // TEST-NET-2
  if (a === 203 && b === 0 && c === 113) return true; // TEST-NET-3
  if (a >= 224) return true; // multicast & reserved (224.0.0.0/4, 240.0.0.0/4)
  return false;
}

function normalizeIpv6MappedIpv4(lower: string): string | null {
  const dottedMatch = lower.match(/^::ffff:(\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3})$/);
  if (dottedMatch) return dottedMatch[1];

  const hexMatch = lower.match(/^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/);
  if (hexMatch) {
    const hi = parseInt(hexMatch[1], 16);
    const lo = parseInt(hexMatch[2], 16);
    if (Number.isFinite(hi) && Number.isFinite(lo)) {
      return `${(hi >> 8) & 0xff}.${hi & 0xff}.${(lo >> 8) & 0xff}.${lo & 0xff}`;
    }
  }
  return null;
}

export function isBlockedIpAddress(ip: string): boolean {
  const clean = String(ip || '').trim().replace(/^\[|\]$/g, '').split('%')[0];
  const version = net.isIP(clean);
  if (version === 4) {
    return isBlockedIpv4(clean);
  }
  if (version === 6) {
    const lower = clean.toLowerCase();
    if (lower === '::' || lower === '::1') return true;
    const mappedV4 = normalizeIpv6MappedIpv4(lower);
    if (mappedV4) return isBlockedIpv4(mappedV4);

    // Extract first hextet when available
    const firstPart = lower.split(':')[0] || '0';
    const firstHextet = parseInt(firstPart, 16);
    if (!Number.isFinite(firstHextet)) return true;
    if ((firstHextet & 0xfe00) === 0xfc00) return true; // fc00::/7 ULA private
    if ((firstHextet & 0xffc0) === 0xfe80) return true; // fe80::/10 link-local
    if ((firstHextet & 0xff00) === 0xff00) return true; // ff00::/8 multicast
    if (lower.startsWith('64:ff9b:')) return true; // NAT64
    if (lower.startsWith('2001:db8:')) return true; // documentation
    if (lower.startsWith('::') && lower.includes('.')) {
      const embedded = lower.slice(lower.lastIndexOf(':') + 1);
      if (net.isIP(embedded) === 4) return isBlockedIpv4(embedded);
    }
    return false;
  }
  return true;
}

function normalizeHostForDomainCompare(hostname: string): string {
  return hostname.toLowerCase().replace(/\.+$/, '').replace(/^www\./, '');
}

export function isSameWebsiteDomain(hostA: string, hostB: string): boolean {
  const a = normalizeHostForDomainCompare(hostA);
  const b = normalizeHostForDomainCompare(hostB);
  return Boolean(a && b && a === b);
}

/**
 * Strictly validates URL syntax, protocol, port, and hostname before any network/DNS touch.
 */
export function validatePublicWebsiteUrl(rawInput: string): URL {
  const trimmed = String(rawInput || '').trim();
  if (!trimmed || trimmed.length > 300) {
    throw new WebsiteCrawlError('Please enter a valid website URL (max 300 characters).', 400);
  }
  if (/[\s\u0000-\u001F\u007F]/.test(trimmed)) {
    throw new WebsiteCrawlError('Website URL contains invalid whitespace or control characters.', 400);
  }

  let candidate = trimmed;
  if (!/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(candidate)) {
    // Reject non-http explicit schemes like javascript:, data:, file:, ftp:
    if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(candidate)) {
      throw new WebsiteCrawlError('Only public http:// and https:// website URLs are supported.', 400);
    }
    candidate = `https://${candidate}`;
  }

  let parsed: URL;
  try {
    parsed = new URL(candidate);
  } catch {
    throw new WebsiteCrawlError('Invalid website URL format. Example: https://yourbusiness.com', 400);
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new WebsiteCrawlError('Only public http:// and https:// website URLs are supported.', 400);
  }
  if (parsed.username || parsed.password) {
    throw new WebsiteCrawlError('Website URLs containing credentials are not allowed.', 400);
  }
  if (parsed.port && parsed.port !== '80' && parsed.port !== '443') {
    throw new WebsiteCrawlError('Only standard web ports (80 and 443) are allowed.', 400);
  }

  const host = parsed.hostname.toLowerCase().replace(/\.+$/, '');
  const unbracketed = host.replace(/^\[|\]$/g, '');
  if (!unbracketed) {
    throw new WebsiteCrawlError('Website URL must include a valid domain name.', 400);
  }

  if (
    BLOCKED_HOSTNAMES.has(unbracketed) ||
    unbracketed.endsWith('.localhost') ||
    unbracketed.endsWith('.local') ||
    unbracketed.endsWith('.internal') ||
    unbracketed.endsWith('.localdomain') ||
    unbracketed.endsWith('.home.arpa')
  ) {
    throw new WebsiteCrawlError('Private or local network addresses are not allowed.', 400);
  }

  // Block raw IP literals if private/internal — and disallow IP literals altogether for business websites
  if (net.isIP(unbracketed) !== 0 || /^0x[0-9a-f]+$/i.test(unbracketed) || /^\d+$/.test(unbracketed)) {
    throw new WebsiteCrawlError('Please enter a public domain name (direct IP addresses are blocked).', 400);
  }

  if (!unbracketed.includes('.')) {
    throw new WebsiteCrawlError('Please enter a complete public domain name (e.g. yourbusiness.com).', 400);
  }

  parsed.hash = '';
  return parsed;
}

async function assertHostnameResolvesPublicly(hostname: string): Promise<void> {
  const cleanHost = hostname.toLowerCase().replace(/\.+$/, '');
  let records: Array<{ address: string; family: number }>;
  try {
    records = await Promise.race([
      dns.lookup(cleanHost, { all: true, verbatim: true }),
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error('DNS_TIMEOUT')), 2500)
      ),
    ]);
  } catch (err: any) {
    if (err?.message === 'DNS_TIMEOUT') {
      throw new WebsiteCrawlError('Timed out resolving website domain name.', 504);
    }
    throw new WebsiteCrawlError('Could not resolve this website domain. Please check the URL.', 400);
  }

  if (!Array.isArray(records) || records.length === 0) {
    throw new WebsiteCrawlError('Website domain did not resolve to any public address.', 400);
  }

  for (const rec of records) {
    if (!rec?.address || isBlockedIpAddress(rec.address)) {
      throw new WebsiteCrawlError(
        'Blocked unsafe URL: domain resolves to a private, loopback, or restricted IP address.',
        400
      );
    }
  }
}

async function readResponseTextCapped(res: Response, maxBytes: number): Promise<string> {
  const contentLength = Number(res.headers.get('content-length') || '0');
  if (Number.isFinite(contentLength) && contentLength > maxBytes * 2) {
    // Still read safely up to maxBytes instead of rejecting large marketing pages,
    // since valuable above-the-fold & core copy lives in the first 350KB.
  }

  if (!res.body || typeof res.body.getReader !== 'function') {
    const text = await res.text();
    return text.slice(0, maxBytes);
  }

  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      const remaining = maxBytes - total;
      if (remaining <= 0) {
        await reader.cancel().catch(() => {});
        break;
      }
      if (value.byteLength > remaining) {
        chunks.push(value.subarray(0, remaining));
        total += remaining;
        await reader.cancel().catch(() => {});
        break;
      }
      chunks.push(value);
      total += value.byteLength;
    }
  } finally {
    try {
      reader.releaseLock();
    } catch {
      // Ignore
    }
  }

  return Buffer.concat(chunks.map((c) => Buffer.from(c.buffer, c.byteOffset, c.byteLength))).toString(
    'utf8'
  );
}

async function safeFetchPublicPage(
  initialUrl: URL,
  requiredDomainHost: string,
  deadlineMs: number
): Promise<{ finalUrl: URL; html: string; contentType: string }> {
  let currentUrl = initialUrl;

  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const remainingMs = deadlineMs - Date.now();
    if (remainingMs < 500) {
      throw new WebsiteCrawlError('Website import timed out while fetching pages.', 504);
    }

    if (!isSameWebsiteDomain(currentUrl.hostname, requiredDomainHost)) {
      throw new WebsiteCrawlError('Blocked cross-domain redirect outside the target website.', 400);
    }

    await assertHostnameResolvesPublicly(currentUrl.hostname);

    const controller = new AbortController();
    const timeoutMs = Math.min(PER_REQUEST_TIMEOUT_MS, remainingMs);
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    let res: Response;
    try {
      res = await fetch(currentUrl.toString(), {
        method: 'GET',
        redirect: 'manual',
        headers: {
          'User-Agent': USER_AGENT,
          Accept: 'text/html,application/xhtml+xml,text/plain;q=0.8,*/*;q=0.1',
          'Accept-Language': 'en-US,en;q=0.9,bn;q=0.8',
        },
        signal: controller.signal,
      });
    } catch (err: any) {
      clearTimeout(timer);
      if (err?.name === 'AbortError') {
        throw new WebsiteCrawlError('The website took too long to respond. Please try again.', 504);
      }
      throw new WebsiteCrawlError('Unable to reach this website right now. Please verify the URL.', 502);
    }
    clearTimeout(timer);

    // Handle 3xx redirects manually so every hop is SSRF-validated
    if (res.status >= 300 && res.status < 400) {
      const loc = res.headers.get('location');
      if (!loc) {
        throw new WebsiteCrawlError('Website returned an invalid redirect response.', 502);
      }
      if (hop === MAX_REDIRECTS) {
        throw new WebsiteCrawlError('Website has too many redirects.', 400);
      }
      let nextUrl: URL;
      try {
        nextUrl = validatePublicWebsiteUrl(new URL(loc, currentUrl).toString());
      } catch {
        throw new WebsiteCrawlError('Website redirected to an unsupported or unsafe URL.', 400);
      }
      currentUrl = nextUrl;
      continue;
    }

    if (!res.ok) {
      throw new WebsiteCrawlError(
        `Website returned HTTP ${res.status}. Make sure the page is publicly accessible.`,
        res.status === 404 ? 404 : 502
      );
    }

    const contentType = (res.headers.get('content-type') || '').toLowerCase();
    const isAllowedType =
      !contentType ||
      contentType.includes('text/html') ||
      contentType.includes('application/xhtml+xml') ||
      contentType.includes('text/plain');
    if (!isAllowedType) {
      throw new WebsiteCrawlError(
        'This URL does not point to a readable web page (HTML or text).',
        400
      );
    }

    const html = await readResponseTextCapped(res, MAX_PAGE_BYTES);
    return { finalUrl: currentUrl, html, contentType };
  }

  throw new WebsiteCrawlError('Website redirect limit exceeded.', 400);
}

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&ndash;|&mdash;/gi, ' - ')
    .replace(/&#(\d+);/g, (_, num) => {
      const code = Number(num);
      return Number.isFinite(code) && code >= 32 && code <= 0x10ffff
        ? String.fromCodePoint(code)
        : ' ';
    })
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => {
      const code = parseInt(hex, 16);
      return Number.isFinite(code) && code >= 32 && code <= 0x10ffff
        ? String.fromCodePoint(code)
        : ' ';
    });
}

function extractMetaContent(html: string, nameOrProp: string): string {
  const escaped = nameOrProp.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re1 = new RegExp(
    `<meta[^>]+(?:name|property)=["']${escaped}["'][^>]+content=["']([^"']{1,400})["'][^>]*>`,
    'i'
  );
  const re2 = new RegExp(
    `<meta[^>]+content=["']([^"']{1,400})["'][^>]+(?:name|property)=["']${escaped}["'][^>]*>`,
    'i'
  );
  const match = html.match(re1) || html.match(re2);
  return match ? decodeHtmlEntities(match[1]).replace(/\s+/g, ' ').trim() : '';
}

function extractSafeJsonLdSummary(html: string): string {
  const matches = html.matchAll(
    /<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi
  );
  const snippets: string[] = [];
  for (const m of matches) {
    if (snippets.length >= 3) break;
    const raw = (m[1] || '').trim();
    if (!raw || raw.length > 15000) continue;
    try {
      const parsed = JSON.parse(raw);
      const items = Array.isArray(parsed)
        ? parsed
        : Array.isArray(parsed?.['@graph'])
          ? parsed['@graph']
          : [parsed];
      for (const node of items.slice(0, 6)) {
        if (!node || typeof node !== 'object') continue;
        const typeStr = String(node['@type'] || '');
        if (!/Organization|LocalBusiness|Store|Product|Service|FAQPage|WebSite/i.test(typeStr)) {
          continue;
        }
        const parts: string[] = [];
        if (typeof node.name === 'string') parts.push(`Name: ${node.name}`);
        if (typeof node.description === 'string') parts.push(`Description: ${node.description}`);
        if (typeof node.telephone === 'string') parts.push(`Phone: ${node.telephone}`);
        if (typeof node.email === 'string') parts.push(`Email: ${node.email}`);
        if (typeof node.openingHours === 'string') parts.push(`Hours: ${node.openingHours}`);
        if (node.address && typeof node.address === 'object') {
          const addr = [
            node.address.streetAddress,
            node.address.addressLocality,
            node.address.addressRegion,
            node.address.addressCountry,
          ]
            .filter((v) => typeof v === 'string' && v.trim())
            .join(', ');
          if (addr) parts.push(`Address: ${addr}`);
        }
        if (node.offers && typeof node.offers === 'object' && node.offers.price !== undefined) {
          parts.push(
            `Price: ${node.offers.price} ${typeof node.offers.priceCurrency === 'string' ? node.offers.priceCurrency : ''}`.trim()
          );
        }
        if (parts.length > 0) {
          snippets.push(parts.join(' | ').slice(0, 400));
        }
      }
    } catch {
      // Ignore invalid JSON-LD blocks
    }
  }
  return snippets.join('\n').slice(0, 1000);
}

function extractReadablePageContent(html: string, contentType: string): {
  title: string;
  cleanedText: string;
} {
  if (contentType.includes('text/plain')) {
    const cleaned = html
      .replace(/\r\n/g, '\n')
      .replace(/[ \t]+/g, ' ')
      .replace(/\n{3,}/g, '\n\n')
      .trim()
      .slice(0, MAX_PER_PAGE_CHARS);
    return { title: '', cleanedText: cleaned };
  }

  const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const title = titleMatch
    ? decodeHtmlEntities(titleMatch[1]).replace(/\s+/g, ' ').trim().slice(0, 140)
    : '';

  const ogSiteName = extractMetaContent(html, 'og:site_name');
  const metaDesc =
    extractMetaContent(html, 'description') || extractMetaContent(html, 'og:description');
  const jsonLdSummary = extractSafeJsonLdSummary(html);

  let bodyHtml = html;
  const bodyMatch = html.match(/<body[^>]*>([\s\S]*?)<\/body>/i);
  if (bodyMatch) {
    bodyHtml = bodyMatch[1];
  }

  const stripped = bodyHtml
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<(script|style|noscript|svg|template|iframe|canvas|object|embed)\b[^>]*>[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<\/?(?:h[1-6]|p|div|section|article|main|aside|header|footer|li|ul|ol|tr|td|th|br|hr|dd|dt|blockquote)[^>]*>/gi, '\n')
    .replace(/<[^>]+>/g, ' ');

  const decoded = decodeHtmlEntities(stripped);
  const rawLines = decoded.split('\n');
  const seenLines = new Set<string>();
  const keptLines: string[] = [];

  for (const rawLine of rawLines) {
    const line = rawLine.replace(/\s+/g, ' ').trim();
    if (line.length < 2) continue;
    // Skip very common cookie/UI noise lines
    if (/^(?:accept all|reject all|cookie settings|skip to content|menu|close|search)$/i.test(line)) {
      continue;
    }
    const normKey = line.toLowerCase();
    if (seenLines.has(normKey)) continue;
    seenLines.add(normKey);
    keptLines.push(line);
    if (keptLines.join('\n').length >= MAX_PER_PAGE_CHARS) break;
  }

  const headerParts: string[] = [];
  if (ogSiteName) headerParts.push(`Site Name: ${ogSiteName}`);
  if (title) headerParts.push(`Page Title: ${title}`);
  if (metaDesc) headerParts.push(`Summary: ${metaDesc}`);
  if (jsonLdSummary) headerParts.push(`Structured Info:\n${jsonLdSummary}`);

  const combined = [...headerParts, keptLines.join('\n')].filter(Boolean).join('\n');
  return {
    title: title || ogSiteName,
    cleanedText: combined.slice(0, MAX_PER_PAGE_CHARS),
  };
}

function discoverPriorityInternalLinks(html: string, baseUrl: URL): URL[] {
  const candidates = new Map<string, { url: URL; score: number }>();
  const linkRe = /<a\b[^>]*href=["']([^"'#]+)["'][^>]*>([\s\S]*?)<\/a>/gi;

  let match: RegExpExecArray | null;
  let count = 0;
  while ((match = linkRe.exec(html)) !== null && count < 250) {
    count += 1;
    const rawHref = (match[1] || '').trim();
    if (!rawHref || /^(?:mailto:|tel:|javascript:|data:)/i.test(rawHref)) continue;

    let resolved: URL;
    try {
      resolved = new URL(rawHref, baseUrl);
    } catch {
      continue;
    }

    if (resolved.protocol !== 'http:' && resolved.protocol !== 'https:') continue;
    if (resolved.username || resolved.password) continue;
    if (resolved.port && resolved.port !== '80' && resolved.port !== '443') continue;
    if (!isSameWebsiteDomain(resolved.hostname, baseUrl.hostname)) continue;

    resolved.hash = '';
    const pathname = resolved.pathname.replace(/\/+$/, '') || '/';
    const basePath = baseUrl.pathname.replace(/\/+$/, '') || '/';
    if (pathname === basePath && !resolved.search) continue;
    if (SKIP_EXTENSIONS_RE.test(pathname) || SKIP_PATH_RE.test(pathname)) continue;
    if (resolved.search && resolved.search.length > 40) continue;

    const anchorText = decodeHtmlEntities((match[2] || '').replace(/<[^>]+>/g, ' '))
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 80);

    const matchTarget = `${pathname.replace(/[-_/]+/g, ' ')} ${anchorText}`;
    let score = 0;
    for (const kw of PRIORITY_KEYWORDS) {
      if (kw.re.test(matchTarget)) {
        score = Math.max(score, kw.weight);
      }
    }

    // Prefer shallow key business pages (/about, /pricing, /services, /contact) over deep blog posts
    const depth = pathname.split('/').filter(Boolean).length;
    if (score === 0) continue;
    if (depth === 1) score += 2;
    else if (depth > 3) score -= 3;
    if (resolved.search) score -= 2;

    const dedupKey = `${resolved.origin}${pathname}`.toLowerCase();
    const prev = candidates.get(dedupKey);
    if (!prev || score > prev.score) {
      candidates.set(dedupKey, { url: resolved, score });
    }
  }

  return Array.from(candidates.values())
    .sort((a, b) => b.score - a.score)
    .slice(0, MAX_PAGES - 1)
    .map((entry) => entry.url);
}

/**
 * Securely fetches the target website homepage + up to 4 prioritized same-domain internal pages
 * (About, Services, Products, Pricing, FAQ, Contact, Policies) with strict SSRF, size, and timeout guards.
 */
export async function crawlBusinessWebsite(rawUrl: string): Promise<WebsiteCrawlResult> {
  const startUrl = validatePublicWebsiteUrl(rawUrl);
  const deadlineMs = Date.now() + TOTAL_CRAWL_BUDGET_MS;

  const rootPage = await safeFetchPublicPage(startUrl, startUrl.hostname, deadlineMs);
  const rootExtracted = extractReadablePageContent(rootPage.html, rootPage.contentType);

  const pageSummaries: CrawledPageSummary[] = [];
  const sections: string[] = [];

  if (rootExtracted.cleanedText.length >= 20) {
    pageSummaries.push({
      url: rootPage.finalUrl.toString(),
      title: rootExtracted.title || rootPage.finalUrl.hostname,
      textLength: rootExtracted.cleanedText.length,
    });
    sections.push(
      `--- PAGE: ${rootPage.finalUrl.pathname || '/'} (${rootExtracted.title || 'Home'}) ---\n${rootExtracted.cleanedText}`
    );
  }

  const internalLinks = discoverPriorityInternalLinks(rootPage.html, rootPage.finalUrl);

  // Crawl internal pages in batches of 2 while respecting the total wall-clock budget
  for (let i = 0; i < internalLinks.length && pageSummaries.length < MAX_PAGES; i += 2) {
    if (deadlineMs - Date.now() < 1200) break;
    const batch = internalLinks.slice(i, i + 2);
    const results = await Promise.allSettled(
      batch.map((linkUrl) =>
        safeFetchPublicPage(linkUrl, rootPage.finalUrl.hostname, deadlineMs)
      )
    );
    for (const res of results) {
      if (res.status !== 'fulfilled') continue;
      if (pageSummaries.length >= MAX_PAGES) break;
      const extracted = extractReadablePageContent(res.value.html, res.value.contentType);
      if (extracted.cleanedText.length < 30) continue;
      pageSummaries.push({
        url: res.value.finalUrl.toString(),
        title: extracted.title || res.value.finalUrl.pathname,
        textLength: extracted.cleanedText.length,
      });
      sections.push(
        `--- PAGE: ${res.value.finalUrl.pathname || '/'} (${extracted.title || 'Page'}) ---\n${extracted.cleanedText}`
      );
    }
  }

  const combinedText = sections.join('\n\n').slice(0, MAX_COMBINED_CHARS).trim();
  if (combinedText.length < 30) {
    throw new WebsiteCrawlError(
      'Could not extract readable text from this website. It may require JavaScript rendering or block automated access—try pasting your business details manually below.',
      422
    );
  }

  return {
    normalizedUrl: startUrl.toString(),
    finalUrl: rootPage.finalUrl.toString(),
    hostname: rootPage.finalUrl.hostname,
    siteTitle: rootExtracted.title || rootPage.finalUrl.hostname,
    pagesCrawled: pageSummaries.length,
    pageSummaries,
    combinedText,
  };
}
