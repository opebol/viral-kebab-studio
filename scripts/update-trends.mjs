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

// PL dramy — bez zmian (Twoje kanały YT)
const YT_RSS_FEEDS = [
  { name: 'ZeboPL', url: 'https://www.youtube.com/feeds/videos.xml?channel_id=UCsmh4UF_PaQRqQcLPXk39Zg' },
  { name: 'Konopskyy', url: 'https://www.youtube.com/feeds/videos.xml?channel_id=UCR7uLtPuXsDpN8N6ocFQyeg' },
  { name: 'Gimper', url: 'https://www.youtube.com/feeds/videos.xml?channel_id=UCFBH3Bdhgh3_cCToEQsUp6Q' }
];

// WORLD dramy — młodzieżowe / popkulturowe (bez polityki i wojen)
const WORLD_DRAMA_RSS_FEEDS = [
  { name: 'r/youtubedrama', url: 'https://www.reddit.com/r/youtubedrama/hot/.rss?limit=15' },
  { name: 'r/tiktokgossip', url: 'https://www.reddit.com/r/tiktokgossip/hot/.rss?limit=15' },
  { name: 'r/popculturechat', url: 'https://www.reddit.com/r/popculturechat/hot/.rss?limit=15' }
];

// Źródła muzyczne (oficjalne Apple Music RSS Charts — bez klucza i bez limitów)
const APPLE_MUSIC_CHARTS = {
  PL: 'https://rss.applemarketingtools.com/api/v2/pl/music/most-played/10/songs.json',
  WORLD: 'https://rss.applemarketingtools.com/api/v2/us/music/most-played/10/songs.json'
};

// Źródła trendów pod TikToka (zamiast ogólnego Google Trends)
const TIKTOK_TREND_RSS = {
  PL: [
    { name: 'Tokchart', url: 'https://tokchart.com/rss/trending-sounds' },
    { name: 'Reddit TikTok', url: 'https://www.reddit.com/r/TikTokCringe/hot/.rss?limit=10' }
  ],
  WORLD: [
    { name: 'Tokchart', url: 'https://tokchart.com/rss/trending-sounds' },
    { name: 'Reddit TikTok', url: 'https://www.reddit.com/r/TikTokCringe/hot/.rss?limit=10' }
  ]
};

const BLOCKED_TOPICS_RE = /\b(war|wars|ukraine|russia|gaza|israel|trump|biden|election|senate|congress|parliament|tariff|nato|putin|zelensky|ceasefire|protest|riot|wojna|sejm|rząd|wybory|polityk)\b/i;

function slugHashtag(value) {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9]+/g, '')
    .toLowerCase() || 'tiktoktrend';
}

function makeSoundLinks(title, artist = '') {
  const full = [title, artist].filter(Boolean).join(' ').trim() || 'tiktok sound';
  const ttQ = encodeURIComponent(`${full} tiktok sound`);
  const ytQ = encodeURIComponent(`${full} official audio`);
  const spQ = encodeURIComponent(full);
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
        'Accept': 'application/json, application/rss+xml, application/atom+xml, application/xml, text/xml, */*'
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

async function fetchJson(url, timeoutMs = 9000) {
  const text = await fetchText(url, timeoutMs);
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    return null;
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

function extractRssItems(xml, sourceName, limit = 6, filterPolitics = false) {
  const items = [...xml.matchAll(/<item>([\s\S]*?)<\/item>/gi)];
  const out = [];
  for (const m of items) {
    const block = m[1];
    const title = decodeEntities((block.match(/<title>(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?<\/title>/i)?.[1] || '')).trim();
    const link = (block.match(/<link>([\s\S]*?)<\/link>/i)?.[1] || '').trim();
    if (!title || !link) continue;
    if (filterPolitics && BLOCKED_TOPICS_RE.test(title)) continue;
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

async function fetchAppleMusicSounds(region, limit = 5) {
  const url = APPLE_MUSIC_CHARTS[region] || APPLE_MUSIC_CHARTS.WORLD;
  const data = await fetchJson(url);
  const results = data?.feed?.results;
  if (!Array.isArray(results) || !results.length) return [];

  return results.slice(0, limit).map((item, i) => {
    const songName = String(item?.name || '').trim();
    const artistName = String(item?.artistName || '').trim();
    const title = artistName ? `${songName} – ${artistName}` : songName;
    const genre = item?.genres?.[0]?.name || (region === 'PL' ? 'Top PL' : 'Top World');
    return {
      id: `${region}-s-${i}`,
      title,
      tag: `Apple Music #${i + 1} · ${genre}`,
      links: makeSoundLinks(songName, artistName)
    };
  });
}

async function fetchTikTokTrends(region, limit = 5) {
  const feeds = TIKTOK_TREND_RSS[region] || TIKTOK_TREND_RSS.WORLD;
  const raw = [];
  for (const feed of feeds) {
    const xml = await fetchText(feed.url);
    if (!xml) continue;
    raw.push(...extractRssItems(xml, feed.name, 5, true));
  }
  return raw.slice(0, limit).map((item) => {
    const shortTitle = item.title.length > 72 ? `${item.title.slice(0, 69)}...` : item.title;
    const tag = slugHashtag(shortTitle.split(/\s+/).slice(0, 3).join(''));
    return {
      title: shortTitle,
      hashtag: tag,
      note: `Trend / viral z ${item.channel}`,
      query: `#${tag}`,
      tiktokTagUrl: `https://www.tiktok.com/search?q=${encodeURIComponent(shortTitle)}`
    };
  });
}

async function gatherRawSources(region) {
  const isWorld = region === 'WORLD';

  const [appleSounds, tiktokTrends] = await Promise.all([
    fetchAppleMusicSounds(region, 5),
    fetchTikTokTrends(region, 5)
  ]);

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
      worldDramas.push(...extractRssItems(xml, feed.name, 4, true));
    }
  }

  return {
    appleSounds,
    tiktokTrends,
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
  const { appleSounds, tiktokTrends, ytEntries, worldDramas } = await gatherRawSources(region);
  const isWorld = region === 'WORLD';

  // Dźwięki ZAWSZE z prawdziwego Apple Music Charts (jeśli zwróci dane)
  const finalSounds = appleSounds.length
    ? appleSounds
    : (existing?.sounds || []).map((snd, i) => ({
        ...snd,
        id: snd.id || `${region}-s-${i}`,
        links: makeSoundLinks(snd.title)
      }));

  // Dramy bazowe bez AI (żeby działało nawet przy 429)
  const fallbackDramas = isWorld
    ? worldDramas.slice(0, 3).map((d, i) => ({
        id: `WORLD-d-${i}`,
        title: d.title,
        sourceChannel: d.channel,
        sourceUrl: d.url,
        note: d.note
      }))
    : ytEntries.slice(0, 3).map((e, i) => ({
        id: `PL-d-${i}`,
        title: e.title,
        sourceChannel: e.channel,
        sourceUrl: e.url,
        note: `Najnowszy film (${e.channel})`
      }));

  const scope = isWorld
    ? 'światowego TikToka i dram młodzieżowych/popkulturowych (ZERO polityki i wojen)'
    : 'polskiego TikToka i polskiego commentary (ZeboPL, Konopskyy, Gimper)';

  const prompt = [
    `Masz poniżej aktualne dane dla ${scope}.`,
    `Trendy / virale z TikToka: ${JSON.stringify(tiktokTrends)}`,
    !isWorld && ytEntries.length
      ? `Najnowsze filmy YT z ostatnich ${MAX_VIDEO_AGE_DAYS} dni (afery/dramy): ${JSON.stringify(ytEntries)}`
      : '',
    isWorld && worldDramas.length
      ? `Światowe dramy młodzieżowe/popkulturowe z RSS (bez polityki i wojen): ${JSON.stringify(worldDramas)}`
      : '',
    'Zwróć WYŁĄCZNIE poprawny JSON:',
    '{"trends":[{"title":"","hashtag":"","note":""}],"dramas":[{"title":"","sourceChannel":"","sourceUrl":"","note":""}]}',
    'Wymagania:',
    '- trends: dokładnie 5 aktualnych trendów / pomysłów na TikToka na podstawie powyższych virali; "hashtag" bez # i spacji.',
    isWorld
      ? '- dramas: dokładnie 3 dramy/tematy młodzieżowe lub popkulturowe ze świata (ZERO polityki, wyborów, rządów i wojen).'
      : `- dramas: dokładnie 3 najświeższe afery/dramy WYŁĄCZNIE z powyższych filmów YT (ostatnie ${MAX_VIDEO_AGE_DAYS} dni; zachowaj prawdziwe sourceChannel i sourceUrl).`
  ].filter(Boolean).join('\n');

  const result = await callGemini(prompt);
  const p = result?.parsed || {};

  const finalTrends = (Array.isArray(p.trends) && p.trends.length)
    ? p.trends.slice(0, 5).map((t) => {
        const tag = slugHashtag(t.hashtag || t.title);
        return {
          title: String(t.title || '').trim(),
          hashtag: tag,
          note: String(t.note || '').trim(),
          query: `#${tag}`,
          tiktokTagUrl: `https://www.tiktok.com/tag/${tag}`
        };
      })
    : (tiktokTrends.length ? tiktokTrends : (existing?.trends || []));

  const finalDramas = (Array.isArray(p.dramas) && p.dramas.length)
    ? (isWorld
        ? p.dramas
            .filter((d) => !BLOCKED_TOPICS_RE.test(`${d.title} ${d.note}`))
            .slice(0, 3)
            .map((d, i) => {
              const fb = worldDramas[i] || {};
              return {
                id: `WORLD-d-${i}`,
                title: String(d.title || fb.title || '').trim(),
                sourceChannel: String(d.sourceChannel || fb.channel || 'Reddit Pop/Creator').trim(),
                sourceUrl: String(d.sourceUrl || fb.url || '').trim(),
                note: String(d.note || fb.note || '').trim()
              };
            })
        : p.dramas.slice(0, 3).map((d, i) => {
            const fb = ytEntries[i] || {};
            return {
              id: `PL-d-${i}`,
              title: String(d.title || fb.title || '').trim(),
              sourceChannel: String(d.sourceChannel || fb.channel || '').trim(),
              sourceUrl: String(d.sourceUrl || fb.url || '').trim(),
              note: String(d.note || '').trim()
            };
          }))
    : (fallbackDramas.length ? fallbackDramas : (existing?.dramas || []));

  const payload = {
    region,
    source: result?.model
      ? `apple-music + rss (${result.model})`
      : 'apple-music + rss (bez AI)',
    updatedAt: new Date().toISOString(),
    nextRefreshAt: getNext6AMWarsawIso(),
    trends: finalTrends,
    sounds: finalSounds,
    dramas: finalDramas
  };

  await fs.writeFile(outFile, JSON.stringify(payload, null, 2), 'utf8');
  console.log(`[${region}] Zapisano ${outFile} (source: ${payload.source})`);
}

await buildRegion('PL', 'public/trends-pl.json');
await buildRegion('WORLD', 'public/trends-world.json');
