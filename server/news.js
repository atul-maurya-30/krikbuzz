const RSS_FEEDS = [
  { source: 'BBC Sport Cricket', url: 'https://feeds.bbci.co.uk/sport/cricket/rss.xml' },
  { source: 'ESPNcricinfo', url: 'https://www.espncricinfo.com/ci/content/rss/news_1.xml' }
];
const LIVE_SCORES_URL = 'https://www.cricinfo.com/rss/livescores.xml';
const LIVE_CACHE_TTL_MS = 3 * 60_000;
const CACHE_TTL_MS = 15 * 60_000;
const FETCH_TIMEOUT_MS = 5000;

let cache = { articles: [], updatedAt: null, expiresAt: 0 };
let liveCache = { matches: [], updatedAt: null, expiresAt: 0 };

function decodeText(raw) {
  return String(raw || '')
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/<[^>]+>/g, '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

function extractTag(block, tag) {
  const re = new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${tag}>`, 'i');
  const m = block.match(re);
  return m ? decodeText(m[1]) : '';
}

function parseRssItems(xml, source, limit = 12) {
  const items = [];
  const matches = String(xml || '').matchAll(/<item\b[^>]*>([\s\S]*?)<\/item>/gi);
  for (const m of matches) {
    const block = m[1];
    const title = extractTag(block, 'title');
    const link = extractTag(block, 'link');
    if (!title || !/^https?:\/\//i.test(link)) continue;
    items.push({
      title,
      link,
      summary: extractTag(block, 'description').slice(0, 220),
      pubDate: extractTag(block, 'pubDate') || null,
      source
    });
    if (items.length >= limit) break;
  }
  return items;
}

export async function getCricketNews() {
  if (cache.articles.length > 0 && Date.now() < cache.expiresAt) {
    return { articles: cache.articles, updatedAt: cache.updatedAt };
  }

  for (const feed of RSS_FEEDS) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
    try {
      const res = await fetch(feed.url, {
        headers: { 'User-Agent': 'KrikbuzzLive/1.0 (+https://krikbuzz-by-dev-atul.onrender.com)' },
        signal: controller.signal
      });
      if (!res.ok) continue;
      const articles = parseRssItems(await res.text(), feed.source, 12);
      if (articles.length > 0) {
        const updatedAt = new Date().toISOString();
        cache = { articles, updatedAt, expiresAt: Date.now() + CACHE_TTL_MS };
        return { articles, updatedAt };
      }
    } catch {
      // Try next official RSS source
    } finally {
      clearTimeout(timer);
    }
  }

  return { articles: cache.articles, updatedAt: cache.updatedAt };
}

export async function getLiveScoresRss() {
  if (liveCache.matches.length > 0 && Date.now() < liveCache.expiresAt) {
    return { matches: liveCache.matches, updatedAt: liveCache.updatedAt };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const res = await fetch(LIVE_SCORES_URL, {
      headers: { 'User-Agent': 'KrikbuzzLive/1.0 (+https://krikbuzz-by-dev-atul.onrender.com)' },
      signal: controller.signal
    });
    if (!res.ok) return { matches: liveCache.matches, updatedAt: liveCache.updatedAt };
    const xml = await res.text();
    const matches = [];
    for (const m of xml.matchAll(/<item\b[^>]*>([\s\S]*?)<\/item>/gi)) {
      const title = extractTag(m[1], 'title');
      const link = extractTag(m[1], 'link');
      if (!title || !/^https?:\/\//i.test(link)) continue;
      matches.push({
        title,
        link,
        summary: extractTag(m[1], 'description').slice(0, 260),
        pubDate: extractTag(m[1], 'pubDate') || null,
        source: 'ESPNcricinfo',
        isLive: title.includes('*')
      });
      if (matches.length >= 10) break;
    }
    if (matches.length > 0) {
      const updatedAt = new Date().toISOString();
      liveCache = { matches, updatedAt, expiresAt: Date.now() + LIVE_CACHE_TTL_MS };
      return { matches, updatedAt };
    }
  } catch {
    // Return last cached snapshot gracefully
  } finally {
    clearTimeout(timer);
  }
  return { matches: liveCache.matches, updatedAt: liveCache.updatedAt };
}
