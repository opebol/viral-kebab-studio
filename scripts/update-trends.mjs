import fs from 'node:fs/promises';

const GEMINI_API_KEY = process.env.GEMINI_API_KEY;
const MAX_VIDEO_AGE_DAYS = 14;
const MODELS = [
  'gemini-3.1-flash-lite',
  'gemini-3.5-flash-lite',
  'gemini-3.6-flash',
  'gemini-3.8-flash',
  'gemini-4-hydrogen'
];

const YT_RSS_FEEDS = [
  { name: 'ZeboPL', url: 'https://www.youtube.com/feeds/videos.xml?channel_id=UCsmh4UF_PaQRqQcLPXk39Zg' },
  { name: 'Konopskyy', url: 'https://www.youtube.com/feeds/videos.xml?channel_id=UCR7uLtPuXsDpN8N6ocFQyeg' },
  { name: 'Gimper', url: 'https://www.youtube.com/feeds/videos.xml?channel_id=UCFBH3Bdhgh3_cCToEQsUp6Q' }
];

const WORLD_DRAMA_RSS_FEEDS = [
  { name: 'r/youtubedrama', url: 'https://www.reddit.com/r/youtubedrama/hot/.rss?limit=15' },
  { name: 'r/tiktokgossip', url: 'https://www.reddit.com/r/tiktokgossip/hot/.rss?limit=15' },
  { name: 'r/popculturechat', url: 'https://www.reddit.com/r/popculturechat/hot/.rss?limit=15' }
];

const BLOCKED_TOPICS_RE = /\b(war|wars|ukraine|russia|gaza|israel|trump|biden|election|senate|congress|parliament|tariff|nato|putin|zelensky|ceasefire|protest|riot|wojna|sejm|rząd|wybory|polityk)\b/i;

function slugHashtag(value) {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9]+/g, '')
    .toLowerCase() || 'tiktoktrend';
}

function makeSoundLinks(title, youtubeQuery, spotifyQuery) {
  const cleanTitle = String(title || 'tiktok sound').trim();
  const ttQ = encodeURIComponent(`${cleanTitle} tiktok sound`);
  const ytQ = encodeURIComponent(youtubeQuery || `${cleanTitle} tiktok sound`);
  const spQ = encodeURIComponent(spotifyQuery || cleanTitle);
  return {
    tiktokApp: `https://www.tiktok.com/search?q=${ttQ}`,
    tiktokWeb: `https://www.tiktok.com/search?q=${ttQ}`,
    youtube: `https://www.youtube.com/results?search_query=${ytQ}`,
    spotify: `https://open.spotify.com/search/${spQ}`
  };
}

async function fetchText(url, timeoutMs = 9000) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: ctrl.signal,
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) ViralKebabBot/1.0',
        'Accept': 'application/rss+xml, application/atom+xml, application/xml, text/xml, */*'
      }
    });
    if (!res.ok) return '';
    return await res.text();
  } catch {
    return '';
  } finally {
    clearTimeout(t);
  }
}

function decodeEntities(str) {
  return String(str || '')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>');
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

      const title = decodeEntities(titleMatch?.[1] || '').trim();
      const url = (linkMatch?.[1] || '').trim();
      const publishedAt = (pubMatch?.[1] || '').trim();
      const publishedMs = publishedAt ? Date.parse(publishedAt) : 0;

      return { channel: channelName, title, url, publishedAt, publishedMs };
    })
    .filter((e) => e.title && (!e.publishedMs || e.publishedMs >= cutoffMs))
    .sort((a, b) => b.publishedMs - a.publishedMs)
    .slice(0, limit);
}

function extractRedditDramas(xml, sourceName, limit = 5) {
  const items = [...xml.matchAll(/<item>([\s\S]*?)<\/item>/gi)];
  const out = [];
  for (const m of items) {
    const block = m[1];
    const title = decodeEntities((block.match(/<title>(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?<\/title>/i)?.[1] || '')).trim();
    const link = (block.match(/<link>([\s\S]*?)<\/link>/i)?.[1] || '').trim();
    if (!title || !link) continue;
    if (BLOCKED_TOPICS_RE.test(title)) continue;
    out.push({
      channel: sourceName,
      title,
      url: link,
      note: `Dyskusja młodzieżowa / internetowa (${sourceName})`
    });
    if (out.length >= limit) break;
  }
  return out;
}

function extractTitlesFromXml(xml, limit = 15) {
  const matches = [...xml.matchAll(/<title>(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?<\/title>/gi)];
  return matches
    .slice(1)
    .map((m) => decodeEntities(m[1]).trim())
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
  const worldDramas = [];

  if (!isWorld) {
    for (const feed of YT_RSS_FEEDS) {
      const xml = await fetchText(feed.url);
      ytEntries.push(...extractEntriesFromXml(xml, feed.name, 5));
    }
    ytEntries.sort((a, b) => b.publishedMs - a.publishedMs);
  } else {
    for (const feed of WORLD_DRAMA_RSS_FEEDS) {
      const xml = await fetchText(feed.url);
      worldDramas.push(...extractRedditDramas(xml, feed.name, 4));
    }
  }

  return {
    googleTrends,
    ytEntries: ytEntries.slice(0, 10),
    worldDramas: worldDramas.slice(0, 6)
  };
}

function getNext6AMWarsawIso(now = new Date()) {
  const y = now.getUTCFullYear();
  const m = now.getUTCMonth();
  const d = now.getUTCDate();
  const probe = new Date(Date.UTC(y, m, d, 5, 0, 0));
  return (probe <= now ? new Date(Date.UTC(y, m, d + 1, 5, 0, 0)) : probe).toISOString();
}

async function readExistingJson(outFile) {
  try {
    const raw = await fs.readFile(outFile, 'utf8');
    return JSON.parse(raw);
  } catch {
    return null;
  }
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
  const existing = await readExistingJson(outFile);
  const { googleTrends, ytEntries, worldDramas } = await gatherRawSources(region);
  const isWorld = region === 'WORLD';

  const scope = isWorld
    ? 'światowego TikToka i dram młodzieżowych/popkulturowych (twórcy, muzyka, celebryci, internet — ZERO polityki i wojen)'
    : 'polskiego TikToka i polskiego commentary (ZeboPL, Konopskyy, Gimper)';

  const prompt = [
    `Masz poniżej aktualne dane dla ${scope}.`,
    `Google Trends: ${JSON.stringify(googleTrends)}`,
    !isWorld && ytEntries.length
      ? `Najnowsze filmy YT z ostatnich ${MAX_VIDEO_AGE_DAYS} dni (afery/dramy): ${JSON.stringify(ytEntries)}`
      : '',
    isWorld && worldDramas.length
      ? `Światowe dramy młodzieżowe/popkulturowe z RSS (bez polityki i wojen): ${JSON.stringify(worldDramas)}`
      : '',
    'Zwróć WYŁĄCZNIE poprawny JSON:',
    '{"trends":[{"title":"","hashtag":"","note":""}],"sounds":[{"title":"","tag":"","youtubeQuery":"","spotifyQuery":""}],"dramas":[{"title":"","sourceChannel":"","sourceUrl":"","note":""}]}',
    'Wymagania:',
    '- trends: dokładnie 5 aktualnych trendów z TikToka; "hashtag" bez # i spacji.',
    '- sounds: dokładnie 5 dźwięków/piosenek z TikToka.',
    isWorld
      ? '- dramas: dokładnie 3 dramy/tematy młodzieżowe lub popkulturowe ze świata (ZERO polityki, wyborów, rządów i wojen).'
      : `- dramas: dokładnie 3 najświeższe afery/dramy WYŁĄCZNIE z powyższych filmów YT (ostatnie ${MAX_VIDEO_AGE_DAYS} dni; zachowaj prawdziwe sourceChannel i sourceUrl).`
  ].filter(Boolean).join('\n');

  const result = await callGemini(prompt);

  if (!result?.parsed?.trends?.length) {
    // Brak limitu/kwoty Gemini: nie kasuj istniejących trendów, ale zaktualizuj linki dźwięków i świeże dramy WORLD z RSS
    if (existing) {
      const updatedSounds = (existing.sounds || []).map((snd, i) => ({
        ...snd,
        id: snd.id || `${region}-s-${i}`,
        links: makeSoundLinks(snd.title, snd.title, snd.title)
      }));

      let updatedDramas = existing.dramas || [];
      if (isWorld && worldDramas.length) {
        updatedDramas = worldDramas.slice(0, 3).map((d, i) => ({
          id: `WORLD-d-${i}`,
          title: d.title,
          sourceChannel: d.channel,
          sourceUrl: d.url,
          note: d.note
        }));
      }

      const payload = {
        ...existing,
        source: existing.source ? `${existing.source} (rss-refresh)` : 'rss-refresh',
        updatedAt: new Date().toISOString(),
        nextRefreshAt: getNext6AMWarsawIso(),
        sounds: updatedSounds,
        dramas: updatedDramas
      };
      await fs.writeFile(outFile, JSON.stringify(payload, null, 2), 'utf8');
      console.log(`[${region}] Quota/brak AI — zaktualizowano linki i RSS w ${outFile}`);
      return;
    }
    console.log(`[${region}] Pominięto nadpisanie — brak odpowiedzi z AI i brak pliku bazowego.`);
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
      return {
        id: `${region}-s-${i}`,
        title,
        tag: String(s.tag || region).trim(),
        links: makeSoundLinks(title, s.youtubeQuery, s.spotifyQuery)
      };
    }),
    dramas: isWorld
      ? (p.dramas || [])
          .filter((d) => !BLOCKED_TOPICS_RE.test(`${d.title} ${d.note}`))
          .slice(0, 3)
          .map((d, i) => {
            const fallback = worldDramas[i] || {};
            return {
              id: `WORLD-d-${i}`,
              title: String(d.title || fallback.title || '').trim(),
              sourceChannel: String(d.sourceChannel || fallback.channel || 'Reddit Pop/Creator').trim(),
              sourceUrl: String(d.sourceUrl || fallback.url || '').trim(),
              note: String(d.note || fallback.note || '').trim()
            };
          })
      : ytEntries.length
        ? (p.dramas || []).slice(0, 3).map((d, i) => {
            const fallbackEntry = ytEntries[i] || {};
            return {
              id: `PL-d-${i}`,
              title: String(d.title || fallbackEntry.title || '').trim(),
              sourceChannel: String(d.sourceChannel || fallbackEntry.channel || '').trim(),
              sourceUrl: String(d.sourceUrl || fallbackEntry.url || '').trim(),
              note: String(d.note || '').trim()
            };
          })
        : (existing?.dramas || [])
  };

  await fs.writeFile(outFile, JSON.stringify(payload, null, 2), 'utf8');
  console.log(`[${region}] Zapisano ${outFile}`);
}

await buildRegion('PL', 'public/trends-pl.json');
await buildRegion('WORLD', 'public/trends-world.json');
