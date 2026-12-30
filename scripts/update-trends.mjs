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

const SPAM_RE = /\b(garden|gardening|lawn|hedge|pruning|soil|fertilizer|review|unboxing|manual|warranty|real estate|mortgage|sklep|promocja|kod rabatowy)\b/i;

// PL dramy — kanały commentary YT (bez zmian)
const YT_RSS_FEEDS = [
  { name: 'ZeboPL', url: 'https://www.youtube.com/feeds/videos.xml?channel_id=UCsmh4UF_PaQRqQcLPXk39Zg' },
  { name: 'Konopskyy', url: 'https://www.youtube.com/feeds/videos.xml?channel_id=UCR7uLtPuXsDpN8N6ocFQyeg' },
  { name: 'Gimper', url: 'https://www.youtube.com/feeds/videos.xml?channel_id=UCFBH3Bdhgh3_cCToEQsUp6Q' }
];

// WORLD dramy — młodzieżowe / popkulturowe (bez zmian)
const WORLD_DRAMA_RSS_FEEDS = [
  { name: 'r/youtubedrama', url: 'https://www.reddit.com/r/youtubedrama/hot/.rss?limit=15' },
  { name: 'r/tiktokgossip', url: 'https://www.reddit.com/r/tiktokgossip/hot/.rss?limit=15' },
  { name: 'r/popculturechat', url: 'https://www.reddit.com/r/popculturechat/hot/.rss?limit=15' }
];

const TIKTOK_TREND_RSS = [
  { name: 'Tokchart', url: 'https://tokchart.com/rss/trending-sounds' },
  { name: 'Reddit TikTok', url: 'https://www.reddit.com/r/TikTokCringe/hot/.rss?limit=10' }
];

const BLOCKED_TOPICS_RE = /\b(war|wars|ukraine|russia|gaza|israel|trump|biden|election|senate|congress|parliament|tariff|nato|putin|zelensky|ceasefire|protest|riot|wojna|sejm|rząd|wybory|polityk)\b/i;

const SYSTEM_PROMPT = `Jesteś strategiem social media (TikTok/Reels) dla marki streetfoodowej Viral Kebab w Polsce.
Twoim zadaniem jest wyciąganie aktualnych trendów formatowych/FYP, memicznych dźwięków oraz utrzymanie najświeższych dram/afer.

ZASADY:
1. Pisz po polsku (tytuły trendów, opisy, tagi, kebabIdea). NIE tłumacz nazw własnych piosenek, wykonawców i oryginalnych dźwięków.
2. Bazuj na dostarczonych danych z Tokchart, Later, KnowYourMeme i RSS. Odrzucaj recenzje ogrodów, poradniki SEO i klasyki świąteczne.
3. Zwróć DOKŁADNIE 5 trends, 5 sounds i 3 dramas w czystym JSON bez markdowna.`;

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
      body: JSON.stringify({ query, freshness, summary: true, count })
    });
    if (!res.ok) return [];
    const json = await res.json();
    const items = json?.data?.webPages?.value || json?.webPages?.value || [];
    return items
      .map((item) => ({
        title: String(item.name || '').trim(),
        url: String(item.url || '').trim(),
        snippet: String(item.summary || item.snippet || '').trim()
      }))
      .filter((it) => it.title && !SPAM_RE.test(`${it.title} ${it.snippet}`));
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
      const title = decodeEntities((block.match(/<title>(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?<\/title>/i)?.[1] || '')).trim();
      const url = (block.match(/<link[^>]*href="([^"]+)"/i)?.[1] || '').trim();
      const publishedAt = (block.match(/<published>([\s\S]*?)<\/published>/i)?.[1] || '').trim();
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
    out.push({ channel: sourceName, title, url: link, note: `Dyskusja z ${sourceName}` });
    if (out.length >= limit) break;
  }
  return out;
}

async function gatherRawSources(region) {
  const isWorld = region === 'WORLD';
  const tiktokSignals = [];
  for (const feed of TIKTOK_TREND_RSS) {
    const xml = await fetchText(feed.url);
    if (xml) tiktokSignals.push(...extractRssItems(xml, feed.name, 8, true));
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

  const [trendReports, memeSignals, soundReports] = LANGSEARCH_API_KEY
    ? await Promise.all([
        langSearch(
          isWorld
            ? 'site:later.com OR site:hootsuite.com tiktok trends this week 2026'
            : 'trendy tiktok polska "trend" OR "wyzwanie" grudzień 2026',
          { count: 6, freshness: 'oneWeek' }
        ),
        langSearch(
          'site:knowyourmeme.com tiktok trend OR sound 2026',
          { count: 5, freshness: 'oneWeek' }
        ),
        langSearch(
          'site:tokchart.com OR site:later.com trending tiktok sounds week',
          { count: 6, freshness: 'oneWeek' }
        )
      ])
    : [[], [], []];

  return {
    tiktokSignals: tiktokSignals.slice(0, 10),
    ytEntries: ytEntries.slice(0, 10),
    worldDramas: worldDramas.slice(0, 6),
    langSearchResults: { trendReports, memeSignals, soundReports }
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
    } catch {}
  }
  return null;
}

function padList(items, target, fallbackItems) {
  const out = [...(items || [])].filter((x) => x && x.title);
  const seen = new Set(out.map((x) => String(x.title).toLowerCase()));
  for (const fb of (fallbackItems || [])) {
    if (out.length >= target) break;
    const key = String(fb.title || '').toLowerCase();
    if (!seen.has(key)) {
      out.push(fb);
      seen.add(key);
    }
  }
  return out.slice(0, target);
}

async function buildRegion(region, outFile) {
  const existing = await readExistingJson(outFile);
  const { tiktokSignals, ytEntries, worldDramas, langSearchResults } = await gatherRawSources(region);
  const isWorld = region === 'WORLD';
  const todayStr = new Date().toISOString().slice(0, 10);

  const userPrompt = [
    `Data: ${todayStr}`,
    `Region: ${isWorld ? 'ŚWIAT (bez polityki i wojen)' : 'POLSKA'}`,
    `RSS TikTok (Tokchart + Reddit): ${JSON.stringify(tiktokSignals)}`,
    `LangSearch (Later/KnowYourMeme/Tokchart): ${JSON.stringify(langSearchResults)}`,
    !isWorld && ytEntries.length ? `YT RSS: ${JSON.stringify(ytEntries)}` : '',
    isWorld && worldDramas.length ? `Reddit RSS: ${JSON.stringify(worldDramas)}` : '',
    'Zwróć WYŁĄCZNIE JSON: {"trends":[{"title":"","hashtag":"","note":"","kebabIdea":""}],"sounds":[{"title":"","tag":"","searchQuery":"","kebabIdea":""}],"dramas":[{"title":"","sourceChannel":"","sourceUrl":"","note":"","kebabIdea":""}]}'
  ].filter(Boolean).join('\n');

  const result = await callGemini(userPrompt);
  const p = result?.parsed || {};

  const existingDramas = Array.isArray(existing?.dramas) ? existing.dramas : [];
  const rssDramas = isWorld
    ? worldDramas.slice(0, 3).map((d, i) => ({
        id: `WORLD-d-${i}`,
        title: d.title,
        sourceChannel: d.channel,
        sourceUrl: d.url,
        note: d.note,
        kebabIdea: 'Reakcja ekipy Viral Kebab na ekranie z napisem: „Gdy myślałeś, że to już koniec dramy...”'
      }))
    : ytEntries.slice(0, 3).map((d, i) => ({
        id: `PL-d-${i}`,
        title: d.title,
        sourceChannel: d.channel,
        sourceUrl: d.url,
        note: `Nowy materiał ${d.channel}`,
        kebabIdea: 'Krótki komentarz z dystansem podpięty pod sosy/kolejkę.'
      }));

  const tokchartFallback = tiktokSignals
    .filter((s) => s.channel === 'Tokchart' && !SPAM_RE.test(s.title))
    .map((s, i) => ({
      id: `${region}-tc-${i}`,
      title: s.title,
      tag: 'Tokchart Trending',
      searchQuery: s.title,
      kebabIdea: 'Podłóż pod szybki montaż z przygotowania lub wydawania zamówienia.',
      links: makeSoundLinks(s.title)
    }));

  const mappedTrends = (p.trends || [])
    .filter((t) => t?.title && !SPAM_RE.test(`${t.title} ${t.note || ''}`))
    .map((t) => {
      const tag = slugHashtag(t.hashtag || t.title);
      return {
        title: String(t.title).trim(),
        hashtag: tag,
        note: String(t.note || '').trim(),
        kebabIdea: String(t.kebabIdea || '').trim(),
        query: `#${tag}`,
        tiktokTagUrl: `https://www.tiktok.com/tag/${tag}`
      };
    });

  const mappedSounds = (p.sounds || [])
    .filter((s) => s?.title && !SPAM_RE.test(`${s.title} ${s.tag || ''}`))
    .map((s, i) => {
      const title = String(s.title).trim();
      const searchQuery = String(s.searchQuery || title).trim();
      return {
        id: `${region}-s-${i}`,
        title,
        tag: String(s.tag || 'Viral Audio').trim(),
        searchQuery,
        kebabIdea: String(s.kebabIdea || '').trim(),
        links: makeSoundLinks(searchQuery)
      };
    });

  const mappedDramas = padList(
    (p.dramas || []).map((d, i) => ({
      id: `${region}-d-${i}`,
      title: String(d?.title || '').trim(),
      sourceChannel: String(d?.sourceChannel || '').trim(),
      sourceUrl: String(d?.sourceUrl || '').trim(),
      note: String(d?.note || '').trim(),
      kebabIdea: String(d?.kebabIdea || '').trim()
    })),
    3,
    rssDramas.length ? rssDramas : existingDramas
  );

  const payload = {
    region,
    source: result?.model ? `tokchart + langsearch + ${result.model}` : 'rss-fallback',
    updatedAt: new Date().toISOString(),
    nextRefreshAt: getNext6AMWarsawIso(),
    trends: padList(mappedTrends, 5, existing?.trends || []),
    sounds: padList(mappedSounds, 5, [...tokchartFallback, ...(existing?.sounds || [])]),
    dramas: mappedDramas
  };

  await fs.writeFile(outFile, JSON.stringify(payload, null, 2), 'utf8');
  console.log(`[${region}] Zapisano ${outFile} (${payload.source})`);
}

await buildRegion('PL', 'public/trends-pl.json');
await buildRegion('WORLD', 'public/trends-world.json');
