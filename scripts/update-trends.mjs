import fs from 'node:fs/promises';

const GEMINI_API_KEY = process.env.GEMINI_API_KEY;
const MAX_VIDEO_AGE_DAYS = 14;
const MODELS = [
  'gemini-4-hydrogen',
  'gemini-3.8-flash',
  'gemini-3.6-flash',
  'gemini-3.5-flash-lite',
  'gemini-3.1-flash-lite'
];

const YT_RSS_FEEDS = [
  { name: 'ZeboPL', url: 'https://www.youtube.com/feeds/videos.xml?channel_id=UCsmh4UF_PaQRqQcLPXk39Zg' },
  { name: 'Konopskyy', url: 'https://www.youtube.com/feeds/videos.xml?channel_id=UCR7uLtPuXsDpN8N6ocFQyeg' },
  { name: 'Gimper', url: 'https://www.youtube.com/feeds/videos.xml?channel_id=UCFBH3Bdhgh3_cCToEQsUp6Q' }
];

function slugHashtag(value) {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9]+/g, '')
    .toLowerCase() || 'tiktoktrend';
}

function normalizeSoundUrl(url, title) {
  const raw = String(url || '').trim();
  if (/^https?:\/\/(www\.|m\.)?tiktok\.com\/music\/.+/i.test(raw)) {
    return raw;
  }
  const slug = String(title || 'sound')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return `https://www.tiktok.com/music/${slug || 'trending-sound'}`;
}

async function fetchText(url, timeoutMs = 8000) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: ctrl.signal,
      headers: { 'User-Agent': 'Mozilla/5.0 (compatible; TrendBot/1.0)' }
    });
    if (!res.ok) return '';
    return await res.text();
  } catch {
    return '';
  } finally {
    clearTimeout(t);
  }
}

function extractEntriesFromXml(xml, channelName, limit = 5) {
  const cutoffMs = Date.now() - MAX_VIDEO_AGE_DAYS * 24 * 60 * 60 * 1000;
  const entries = [...xml.matchAll(/<entry>([\s\S]*?)<\/entry>/gi)];

  return entries
    .map((m) => {
      const block = m[1];
      const titleMatch = block.match(/<title>(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?<\/title>/i);
      const linkMatch = block.match(/<link[^>]*href="([^"]+)"/i);
      const pubMatch = block.match(/<published>([\s\S]*?)<\/published>/i);

      const title = (titleMatch?.[1] || '')
        .replace(/&amp;/g, '&')
        .replace(/&quot;/g, '"')
        .replace(/&#39;/g, "'")
        .trim();
      const url = (linkMatch?.[1] || '').trim();
      const publishedAt = (pubMatch?.[1] || '').trim();
      const publishedMs = publishedAt ? Date.parse(publishedAt) : 0;

      return { channel: channelName, title, url, publishedAt, publishedMs };
    })
    .filter((e) => e.title && e.publishedMs >= cutoffMs)
    .sort((a, b) => b.publishedMs - a.publishedMs)
    .slice(0, limit);
}

function extractTitlesFromXml(xml, limit = 15) {
  const matches = [...xml.matchAll(/<title>(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?<\/title>/gi)];
  return matches
    .slice(1)
    .map((m) => m[1].replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'").trim())
    .filter(Boolean)
    .slice(0, limit);
}

async function gatherRawSources(region) {
  const isWorld = region === 'WORLD';
  const trendsUrl = isWorld
    ? 'https://trends.google.com/trending/rss?geo=US'
    : 'https://trends.google.com/trending/rss?geo=PL';

  const trendsXml = await fetchText(trendsUrl);
  const googleTrends = extractTitlesFromXml(trendsXml, 15);

  const ytEntries = [];
  if (!isWorld) {
    for (const feed of YT_RSS_FEEDS) {
      const xml = await fetchText(feed.url);
      ytEntries.push(...extractEntriesFromXml(xml, feed.name, 5));
    }
    ytEntries.sort((a, b) => b.publishedMs - a.publishedMs);
  }

  return { googleTrends, ytEntries: ytEntries.slice(0, 10) };
}

function getNext6AMWarsawIso(now = new Date()) {
  const y = now.getUTCFullYear();
  const m = now.getUTCMonth();
  const d = now.getUTCDate();
  const probe = new Date(Date.UTC(y, m, d, 5, 0, 0));
  return (probe <= now ? new Date(Date.UTC(y, m, d + 1, 5, 0, 0)) : probe).toISOString();
}

async function callGemini(prompt) {
  if (!GEMINI_API_KEY) return null;
  for (const model of MODELS) {
    try {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(GEMINI_API_KEY)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{ parts: [{ text: prompt }] }],
            generationConfig: { responseMimeType: 'application/json' }
          })
        }
      );
      if (!res.ok) continue;
      const data = await res.json();
      const raw = data?.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('') || '';
      const match = raw.match(/\{[\s\S]*\}/);
      if (match) return { model, parsed: JSON.parse(match[0]) };
    } catch {
      // próbuj następny model
    }
  }
  return null;
}

async function buildRegion(region, outFile) {
  const { googleTrends, ytEntries } = await gatherRawSources(region);
  const scope = region === 'WORLD' ? 'światowego TikToka' : 'polskiego TikToka i polskiego commentary (ZeboPL, Konopskyy, Gimper)';

  const prompt = [
    `Masz poniżej aktualne dane dla ${scope}.`,
    `Google Trends: ${JSON.stringify(googleTrends)}`,
    ytEntries.length ? `Najnowsze filmy YT z ostatnich ${MAX_VIDEO_AGE_DAYS} dni (afery/dramy): ${JSON.stringify(ytEntries)}` : '',
    'NIE dopasowuj treści do żadnej marki ani restauracji. Zwróć WYŁĄCZNIE poprawny JSON:',
    '{"trends":[{"title":"","hashtag":"","note":""}],"sounds":[{"title":"","tag":"","tiktokMusicUrl":"","youtubeQuery":"","spotifyQuery":""}],"dramas":[{"title":"","sourceChannel":"","sourceUrl":"","note":""}]}',
    'Wymagania:',
    '- trends: dokładnie 5 aktualnych trendów lub tańców z TikToka (co jest grane teraz); "hashtag" bez # i spacji.',
    '- sounds: dokładnie 5 dźwięków/piosenek, które teraz kręcą się na TikToku; jeśli znasz dokładny link /music/... z TikToka, wpisz w "tiktokMusicUrl", inaczej pusty string.',
    `- dramas: dokładnie 3 najświeższe afery/dramy WYŁĄCZNIE z powyższych filmów YT (ostatnie ${MAX_VIDEO_AGE_DAYS} dni; nie wymyślaj starszych tematów; zachowaj prawdziwe sourceChannel i sourceUrl; w "note" krótki opis o co chodzi).`
  ].filter(Boolean).join('\n');

  const result = await callGemini(prompt);
  if (!result?.parsed?.trends?.length) {
    console.log(`[${region}] Pominięto nadpisanie — brak odpowiedzi z AI.`);
    return;
  }

  const p = result.parsed;
  const payload = {
    region,
    source: `github-actions-rss (${result.model})`,
    updatedAt: new Date().toISOString(),
    nextRefreshAt: getNext6AMWarsawIso(),
    trends: p.trends.slice(0, 5).map((t) => {
      const tag = slugHashtag(t.hashtag || t.title);
      return {
        title: String(t.title || '').trim(),
        hashtag: tag,
        note: String(t.note || '').trim(),
        query: `#${tag}`,
        tiktokTagUrl: `https://www.tiktok.com/tag/${tag}`
      };
    }),
    sounds: (p.sounds || []).slice(0, 5).map((s, i) => {
      const title = String(s.title || '').trim();
      const ytQ = encodeURIComponent(s.youtubeQuery || title || 'tiktok sound');
      const spQ = encodeURIComponent(s.spotifyQuery || title || 'tiktok');
      return {
        id: `${region}-s-${i}`,
        title,
        tag: String(s.tag || region).trim(),
        links: {
          tiktokMusic: normalizeSoundUrl(s.tiktokMusicUrl, title),
          youtube: `https://www.youtube.com/results?search_query=${ytQ}`,
          spotify: `https://open.spotify.com/search/${spQ}`
        }
      };
    }),
    dramas: ytEntries.length
      ? (p.dramas || []).slice(0, 3).map((d, i) => {
          const fallbackEntry = ytEntries[i] || {};
          return {
            id: `${region}-d-${i}`,
            title: String(d.title || fallbackEntry.title || '').trim(),
            sourceChannel: String(d.sourceChannel || fallbackEntry.channel || '').trim(),
            sourceUrl: String(d.sourceUrl || fallbackEntry.url || '').trim(),
            note: String(d.note || '').trim()
          };
        })
      : []
  };

  await fs.writeFile(outFile, JSON.stringify(payload, null, 2), 'utf8');
  console.log(`[${region}] Zapisano ${outFile}`);
}

await buildRegion('PL', 'public/trends-pl.json');
await buildRegion('WORLD', 'public/trends-world.json');
