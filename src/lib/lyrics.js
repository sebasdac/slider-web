// ---------- Constants ----------
export const DEFAULT_TITLE = 'Song Lyrics';
export const JINA_READER_PREFIX = 'https://r.jina.ai/http/';
export const ALLO_PREFIX = 'https://api.allorigins.win/raw?url=';

// ---------- Generic helpers ----------
export function normalizeUrl(u) {
  const s = (u || '').trim();
  if (!s) return '';
  if (!/^https?:\/\//i.test(s)) return 'https://' + s;
  return s;
}

export async function fetchWithTimeout(url, ms = 20000) {
  const ctrl = new AbortController();
  const id = setTimeout(() => ctrl.abort(), ms);
  try {
    const resp = await fetch(url, { signal: ctrl.signal });
    return resp;
  } finally {
    clearTimeout(id);
  }
}

export function htmlToPlainText(html) {
  if (!html) return '';
  let t = html
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<style[\s\S]*?<\/style>/gi, '');
  t = t
    .replace(/<(br|BR)\s*\/?>/g, '\n')
    .replace(/<\/(p|div|h\d|li|blockquote|section|article|tr|main|header|footer)>/gi, '\n');
  t = t.replace(/<[^>]+>/g, '');
  t = t
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>');
  return t;
}

// ---------- Title helpers ----------
function cleanupPageTitle(s) {
  let t = (s || '').trim();
  t = t.replace(/\s*-\s*LETRAS\.COM\s*$/i, '');
  t = t.replace(/\s*\|\s*LETRAS\.COM\s*$/i, '');
  t = t.replace(/\s*-\s*Sovereign\s+Grace\s+Music\s*$/i, '');
  t = t.replace(/\s*\|\s*Sovereign\s+Grace\s+Music\s*$/i, '');
  return t;
}
export function titleFromHtml(html) {
  if (!html) return null;
  const m1 = html.match(/<title[^>]*>([\s\S]+?)<\/title>/i);
  if (m1 && m1[1]) return cleanupPageTitle(m1[1]);
  const m2 = html.match(/<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)["']/i);
  if (m2 && m2[1]) return cleanupPageTitle(m2[1]);
  const m3 = html.match(/<meta[^>]+name=["']twitter:title["'][^>]+content=["']([^"']+)["']/i);
  if (m3 && m3[1]) return cleanupPageTitle(m3[1]);
  return null;
}
export function titleFromLetrasUrl(u) {
  try {
    const { pathname } = new URL(u);
    const parts = pathname.split('/').filter(Boolean);
    if (parts.length >= 2) {
      const artist = decodeURIComponent(parts[0]).replace(/-/g, ' ');
      const song = decodeURIComponent(parts[1]).replace(/-/g, ' ');
      const cap = (x) => x.replace(/\b\w/g, (c) => c.toUpperCase());
      return `${cap(song)} - ${cap(artist)}`;
    }
  } catch {}
  return null;
}
export function deriveNiceTitle({ url, html, plainText }) {
  const fromHtml = titleFromHtml(html || '');
  if (fromHtml) return fromHtml;
  if (/letras\.com/i.test(url || '')) {
    const fromUrl = titleFromLetrasUrl(url);
    if (fromUrl) return fromUrl;
  }
  if (plainText) {
    const first = plainText
      .split('\n')
      .map((l) => l.trim())
      .find((l) => / - [^-]+ - LETRAS\.COM/i.test(l));
    if (first) return cleanupPageTitle(first);
  }
  return null;
}

// ---------- Anti-noise + scoring ----------
const NAV_WORDS_RX =
  /(start|assine|login|log\s?in|account|conta|genres?|artists?|playlists?|blog|pronunciation|lessons?|courses?|submit|options?|notific|views?|translation|meaning|favorites?|font size|tab|print|correct|auto-?scroll|notes?|written by|sent by|revised by|comments?|related|most|browse|plans?|subscribe|terms?|privacy|apps?|extension|localization|appearance|follow|home|about|contact|help|faq|donate|permissions)/i;
const FINAL_MARKERS_RX =
  /^(download lyrics|written by|songwriters|themes|scripture|keys|resources?|comprar|videos?|subscribe|©|copyright|comments?|related|most played|most popular|browse without ads)/i;
const LANG_SWITCH_RX =
  /^(english|portugu[eê]s|ingl[eé]s|espa[ñn]ol|hispanic america|brazil|mexico|argentina|spain|colombia)$/i;
const URLISH_RX = /(https?:\/\/|www\.[a-z0-9]|@[A-Za-z0-9_])/i;

function isAllCapsNonTag(s) {
  const tag = /^(verso|verse|coro|chorus|puente|bridge|intro|outro)\b/i;
  if (tag.test(s)) return false;
  const hasLetters = /[A-Za-zÁÉÍÓÚáéíóúÑñÜü]/.test(s);
  if (!hasLetters) return false;
  return s.length >= 16 && s === s.toUpperCase();
}
function baseClean(lines) {
  return lines.filter((l) => {
    if (!l) return false;
    if (l.length > 260) return false;
    if (URLISH_RX.test(l)) return false;
    if (LANG_SWITCH_RX.test(l)) return false;
    if (/^lyrics(?: views.*)?$/i.test(l)) return false;
    if (/^log\s?in\s*account$/i.test(l)) return false;
    if (NAV_WORDS_RX.test(l)) return false;
    if (isAllCapsNonTag(l)) return false;
    return true;
  });
}
function pickBestLyricsBlock(lines) {
  const ok = (l) =>
    l && l.length <= 140 && !NAV_WORDS_RX.test(l) && !URLISH_RX.test(l) && !isAllCapsNonTag(l);

  const blocks = [];
  let cur = [];
  for (const l of lines) {
    if (ok(l)) cur.push(l);
    else {
      if (cur.length) blocks.push(cur), (cur = []);
    }
  }
  if (cur.length) blocks.push(cur);
  if (!blocks.length) return lines;
  blocks.sort((a, b) => b.length - a.length);
  return blocks[0];
}
export function refineToLyrics(fullText) {
  const rawLines = (fullText || '')
    .replace(/\r/g, '')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

  let lines = baseClean(rawLines);
  const idx = lines.findIndex((l) => FINAL_MARKERS_RX.test(l));
  if (idx > -1) lines = lines.slice(0, idx);
  lines = pickBestLyricsBlock(lines);

  const out = [];
  for (const l of lines) {
    if (l === '' && out[out.length - 1] === '') continue;
    out.push(l);
  }
  return out.join('\n').trim();
}

// ---------- Site-specific helpers ----------
export function isLetrasUrl(u) {
  return /(^|\/\/)(www\.)?letras\.com\//i.test(u || '');
}
export function isSovereignGraceUrl(u) {
  return /(^|\/\/)(www\.)?sovereigngracemusic\.org\//i.test(u || '');
}

export function extractLyricsHtmlBlockFromLetras(html) {
  if (!html) return null;
  const patterns = [
    /<div[^>]+class="[^"]*(?:cnt-letra|lyric|letra|letra\-cnt|lyric\-content|cnt\-lyric)[^"]*"[^>]*>([\s\S]*?)<\/div>/i,
    /<article[^>]+class="[^"]*(?:cnt\-letra|letra|lyric)[^"]*"[^>]*>([\s\S]*?)<\/article>/i,
  ];
  for (const rx of patterns) {
    const m = html.match(rx);
    if (m && m[1]) {
      const inner = m[1]
        .replace(/<aside[\s\S]*?<\/aside>/gi, '')
        .replace(/<nav[\s\S]*?<\/nav>/gi, '')
        .replace(/<header[\s\S]*?<\/header>/gi, '')
        .replace(/<footer[\s\S]*?<\/footer>/gi, '');
      const asText = htmlToPlainText(inner);
      if (asText && asText.trim().length > 0) return asText;
    }
  }
  return null;
}

export function extractLyricsBlockFromSovereignGrace(html) {
  if (!html) return null;
  const rx =
    /<h[12][^>]*>\s*Lyrics\s*<\/h[12]>([\s\S]*?)(?=<h[12][^>]*>[^<]*<\/h[12]>|<section|<footer|<\/main>|$)/i;
  const m = html.match(rx);
  if (m && m[1]) return htmlToPlainText(m[1]);
  return null;
}
