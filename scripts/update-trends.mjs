import fs from 'node:fs/promises';

const GEMINI_API_KEY = process.env.GEMINI_API_KEY;
const LANGSEARCH_API_KEY = process.env.LANGSEARCH_API_KEY;
const MAX_VIDEO_AGE_DAYS = 14;
const MODELS = [
  'gemini-3.1-flash-lite',
  'gemini-3.5-flash-lite',
  'gemini-3.6-flash',
  'gemini-3.8-flash',
  'gemini-4-hydrogen'
];

// PL dramy — kanały commentary YT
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

// Źródła pomocnicze pod TikToka
const TIKTOK_TREND_RSS = [
  { name: 'Tokchart', url: 'https://tokchart.com/rss/trending-sounds' },
  { name: 'Reddit TikTok', url: 'https://www.reddit.com/r/TikTokCringe/hot/.rss?limit=10' }
];

const BLOCKED_TOPICS_RE = /\b(war|wars|ukraine|russia|gaza|israel|trump|biden|election|senate|congress|parliament|tariff|nato|putin|zelensky|ceasefire|protest|riot|wojna|sejm|rząd|wybory|polityk)\b/i;

const SYSTEM_PROMPT = `Jesteś strategiem social media (TikTok/Reels) dla marki streetfoodowej Viral Kebab w Polsce.
Twoim zadaniem jest wyszukiwanie najświeższych, najszybciej rosnących (breakout/rising) trendów, memicznych dźwięków oraz głośnych dram/afer z ostatnich 7 dni w Polsce i na świecie.

ZASADY:
1. Kategorycznie ignoruj sezonowe klasyki (np. piosenki świąteczne, sylwestrowe, oklepane hity z radia), chyba że powstał wokół nich zupełnie nowy, absurdalny mem lub remiks.
2. Szukaj memów i audio z "oryginalnym dźwiękiem" (np. viralowe cytaty z podcastów, dramy influencerów, niszowe remiksy, sped-up, edity), które realnie dominują na karcie "Dla Ciebie" (FYP).
3. Przy KAŻDYM punkcie dopisz pole "kebabIdea": 1 konkretne zdanie "Jak nagrać to pod Viral Kebab?" (np. skit z klientem, pracownikiem, reakcją na sos/cenę/kolejkę).
4. Podawaj max 3-5 najbardziej aktualnych rzeczy, bez lania wody.
5. Zwróć WYŁĄCZNIE poprawny JSON bez markdowna.`;

function slugHashtag(value) {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9]+/g, '')
    .toLowerCase() || 'tiktoktrend';
}

function makeSoundLinks(queryOrTitle) {
  const clean = String(queryOrTitle || 'tiktok sound').trim();
  const ttQ = encodeURIComponent(clean);
  const ytQ = encodeURIComponent(`${clean} tiktok sound`);
  const spQ = encodeURIComponent(clean);
  return {
    tiktokApp: `https://www.tiktok.com/search?q=${ttQ}`,
    tiktokWeb: `https://www.tiktok.com/search?q=${ttQ}`,
    youtube: `https://www.youtube.com/results?search_query=${ytQ}`,
    spotify: `https://open.spotify.com/search/${spQ}`
  };
}

async function langSearch(query, { count = 6, freshness = 'oneWeek' } = {}) {
  if (!LANGSEARCH_API_KEY) return [];
  try {
    const res = await fetch('https://api.langsearch.com/v1/web-search', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${LANGSEARCH_API_KEY}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        query,
        freshness,
        summary: true,
        count
      })
    });
    if (!res.ok) return [];
    const json = await res.json();
    const items = json?.data?.webPages?.value || json?.webPages?.value || [];
    return items.map((item) => ({
      title: String(item.name || '').trim(),
      url: String(item.url || '').trim(),
      snippet: String(item.summary || item.snippet || '').trim()
    }));
  } catch {
    return [];
  }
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
      note: `Dyskusja z ${sourceName}`
    });
    if (out.length >= limit) break;
  }
  return out;
}

async function gatherRawSources(region) {
  const isWorld = region === 'WORLD';
  const tiktokSignals = [];
  for (const feed of TIKTOK_TREND_RSS) {
    const xml = await fetchText(feed.url);
    if (xml) tiktokSignals.push(...extractRssItems(xml, feed.name, 5, true));
  }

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
      worldDramas.push(...extractRssItems(xml, feed.name, 5, true));
    }
  }

  const [trendWeb, soundWeb, dramaWeb] = LANGSEARCH_API_KEY
    ? await Promise.all([
        langSearch(
          isWorld
            ? 'trending TikTok challenges formats memes 2026'
            : 'trendy TikTok Polska wirale wyzwania memy 2026',
          { count: 6, freshness: 'oneWeek' }
        ),
        langSearch(
          isWorld
            ? 'trending TikTok sounds viral audio meme 2026'
            : 'najpopularniejsze dźwięki TikTok Polska viral audio 2026',
          { count: 6, freshness: 'oneWeek' }
        ),
        langSearch(
          isWorld
            ? 'internet drama controversy creators YouTube TikTok 2026'
            : 'afery dramy polski internet YouTube commentary 2026',
          { count: 5, freshness: 'oneMonth' }
        )
      ])
    : [[], [], []];

  return {
    tiktokSignals: tiktokSignals.slice(0, 8),
    ytEntries: ytEntries.slice(0, 10),
    worldDramas: worldDramas.slice(0, 6),
    langSearchResults: { trends: trendWeb, sounds: soundWeb, dramas: dramaWeb }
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
    return JSON.parse(await fs.readFile(outFile, 'utf8'));
  } catch {
    return null;
  }
}

async function callGemini(userPrompt) {
  if (!GEMINI_API_KEY) return null;
  for (const model of MODELS) {
    try {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(GEMINI_API_KEY)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: SYSTEM_PROMPT }] },
            contents: [{ parts: [{ text: userPrompt }] }],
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
  const { tiktokSignals, ytEntries, worldDramas, langSearchResults } = await gatherRawSources(region);
  const isWorld = region === 'WORLD';
  const todayStr = new Date().toISOString().slice(0, 10);

  const userPrompt = [
    `Data: ${todayStr}`,
    `Region: ${isWorld ? 'ŚWIAT (młodzież/internet/popkultura — ZERO polityki i wojen)' : 'POLSKA (TikTok PL, X, Wykop, commentary YT)'}`,
    `Wyniki LangSearch: ${JSON.stringify(langSearchResults)}`,
    `Sygnały z RSS TikTok: ${JSON.stringify(tiktokSignals)}`,
    !isWorld && ytEntries.length ? `Najnowsze filmy YT (PL dramy): ${JSON.stringify(ytEntries)}` : '',
    isWorld && worldDramas.length ? `Najnowsze dramy ŚWIAT z Reddita: ${JSON.stringify(worldDramas)}` : '',
    'Zwróć WYŁĄCZNIE JSON:',
    '{"trends":[{"title":"","hashtag":"","note":"","kebabIdea":""}],"sounds":[{"title":"","tag":"","searchQuery":"","kebabIdea":""}],"dramas":[{"title":"","sourceChannel":"","sourceUrl":"","note":"","kebabIdea":""}]}',
    'Wymagania:',
    '- trends: 4-5 świeżych formatów/memów z FYP (nie ogólne hasła).',
    '- sounds: 4-5 rising/memicznych audio (oryginalne dźwięki, cytaty, remiksy, sped-up — bez piosenek świątecznych/radiowych).',
    isWorld
      ? '- dramas: 3 dramy twórców/popkultury z ostatnich 48-72h (ZERO polityki i wojen).'
      : '- dramas: 3 najświeższe afery PL z powyższych filmów YT/LangSearch (zachowaj prawdziwe sourceChannel i sourceUrl).'
  ].filter(Boolean).join('\n');

  const result = await callGemini(userPrompt);

  if (!result?.parsed?.trends?.length) {
    if (existing) {
      let updatedDramas = existing.dramas || [];
      if (isWorld && worldDramas.length) {
        updatedDramas = worldDramas.slice(0, 3).map((d, i) => ({
          id: `WORLD-d-${i}`,
          title: d.title,
          sourceChannel: d.channel,
          sourceUrl: d.url,
          note: d.note,
          kebabIdea: 'Reakcja ekipy Viral Kebab na ekranie z napisem: „Gdy myślałeś, że to już koniec dramy...”'
        }));
      }
      const payload = {
        ...existing,
        source: existing.source ? `${existing.source} (rss-fallback)` : 'rss-fallback',
        updatedAt: new Date().toISOString(),
        nextRefreshAt: getNext6AMWarsawIso(),
        dramas: updatedDramas
      };
      await fs.writeFile(outFile, JSON.stringify(payload, null, 2), 'utf8');
      console.log(`[${region}] Quota/brak AI — zachowano dane i odświeżono RSS.`);
      return;
    }
    return;
  }

  const p = result.parsed;
  const payload = {
    region,
    source: LANGSEARCH_API_KEY ? `langsearch + ${result.model}` : `rss + ${result.model}`,
    updatedAt: new Date().toISOString(),
    nextRefreshAt: getNext6AMWarsawIso(),
    trends: (p.trends || []).slice(0, 5).map((t) => {
      const tag = slugHashtag(t.hashtag || t.title);
      return {
        title: String(t.title || '').trim(),
        hashtag: tag,
        note: String(t.note || '').trim(),
        kebabIdea: String(t.kebabIdea || '').trim(),
        query: `#${tag}`,
        tiktokTagUrl: `https://www.tiktok.com/tag/${tag}`
      };
    }),
    sounds: (p.sounds || []).slice(0, 5).map((s, i) => {
      const title = String(s.title || '').trim();
      const searchQuery = String(s.searchQuery || title).trim();
      return {
        id: `${region}-s-${i}`,
        title,
        tag: String(s.tag || 'Rising / Meme Audio').trim(),
        searchQuery,
        kebabIdea: String(s.kebabIdea || '').trim(),
        links: makeSoundLinks(searchQuery)
      };
    }),
    dramas: isWorld
      ? (p.dramas || [])
          .filter((d) => !BLOCKED_TOPICS_RE.test(`${d.title} ${d.note}`))
          .slice(0, 3)
          .map((d, i) => {
            const fb = worldDramas[i] || {};
            return {
              id: `WORLD-d-${i}`,
              title: String(d.title || fb.title || '').trim(),
              sourceChannel: String(d.sourceChannel || fb.channel || 'Reddit').trim(),
              sourceUrl: String(d.sourceUrl || fb.url || '').trim(),
              note: String(d.note || fb.note || '').trim(),
              kebabIdea: String(d.kebabIdea || '').trim()
            };
          })
      : (p.dramas || []).slice(0, 3).map((d, i) => {
          const fb = ytEntries[i] || {};
          return {
            id: `PL-d-${i}`,
            title: String(d.title || fb.title || '').trim(),
            sourceChannel: String(d.sourceChannel || fb.channel || '').trim(),
            sourceUrl: String(d.sourceUrl || fb.url || '').trim(),
            note: String(d.note || '').trim(),
            kebabIdea: String(d.kebabIdea || '').trim()
          };
        })
  };

  await fs.writeFile(outFile, JSON.stringify(payload, null, 2), 'utf8');
  console.log(`[${region}] Zapisano ${outFile} (${payload.source})`);
}

await buildRegion('PL', 'public/trends-pl.json');
await buildRegion('WORLD', 'public/trends-world.json');
