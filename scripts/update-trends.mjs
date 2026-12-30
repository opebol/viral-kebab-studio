import fs from 'node:fs/promises';

const GEMINI_API_KEY = process.env.GEMINI_API_KEY;
const LANGSEARCH_API_KEY = process.env.LANGSEARCH_API_KEY;
const MAX_VIDEO_AGE_DAYS = 14;
const TARGET_COUNT = 5;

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

// WORLD — duże światowe newsy, afery i spory (zamiast niszowych influencerów)
const WORLD_NEWS_RSS_FEEDS = [
  { name: 'BBC World', url: 'https://feeds.bbci.co.uk/news/world/rss.xml' },
  { name: 'Guardian World', url: 'https://www.theguardian.com/world/rss' },
  { name: 'UN News', url: 'https://news.un.org/feed/subscribe/en/news/all/rss.xml' }
];

const SYSTEM_PROMPT = `Jesteś strategiem TikTok/Reels dla lokalu Viral Kebab w Polsce.
Dla PL wybierasz ${TARGET_COUNT} najświeższych afer/dram z polskiego YT.
Dla WORLD wybierasz ${TARGET_COUNT} głośnych, rozpoznawalnych na całym świecie afer/kryzysów/sporów (NIE niszowych zagranicznych influencerów, o których nikt w PL nie słyszał).
Zasady kebabIdea:
- Krótki, bezczelny lub absurdalny kontrast z Viral Kebab (jedzenie, kolejka, sosy, dowóz), ZERO cringe'owych "collabów" i ZERO szydzenia z ofiar.
Zwróć WYŁĄCZNIE poprawny JSON bez markdowna.`;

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

function extractEntriesFromXml(xml, channelName, limit = 6) {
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

function extractRssItems(xml, sourceName, limit = 6) {
  const items = [...xml.matchAll(/<item>([\s\S]*?)<\/item>/gi)];
  const out = [];
  for (const m of items) {
    const block = m[1];
    const title = decodeEntities((block.match(/<title>(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?<\/title>/i)?.[1] || '')).trim();
    const link = (block.match(/<link>([\s\S]*?)<\/link>/i)?.[1] || '').trim();
    if (!title || !link) continue;
    out.push({ channel: sourceName, title, url: link, note: `Nagłówek ${sourceName}` });
    if (out.length >= limit) break;
  }
  return out;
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
      .filter((it) => it.title);
  } catch {
    return [];
  }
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
  const isWorld = region === 'WORLD';
  const todayStr = new Date().toISOString().slice(0, 10);

  const ytEntries = [];
  const worldNews = [];

  if (!isWorld) {
    for (const feed of YT_RSS_FEEDS) {
      const xml = await fetchText(feed.url);
      ytEntries.push(...extractEntriesFromXml(xml, feed.name, 6));
    }
    ytEntries.sort((a, b) => b.publishedMs - a.publishedMs);
  } else {
    for (const feed of WORLD_NEWS_RSS_FEEDS) {
      const xml = await fetchText(feed.url);
      worldNews.push(...extractRssItems(xml, feed.name, 6));
    }
  }

  const extraWeb = isWorld && LANGSEARCH_API_KEY
    ? await langSearch('major world news crisis conflict controversy this week December 2026', { count: 6, freshness: 'oneWeek' })
    : [];

  const rawList = isWorld ? [...worldNews, ...extraWeb] : ytEntries;
  const userPrompt = [
    `Data: ${todayStr}`,
    `Region: ${isWorld ? 'ŚWIAT (duże kryzysy, spory i newsy, które zna każdy)' : 'POLSKA'}`,
    `Źródła: ${JSON.stringify(rawList.slice(0, 15))}`,
    `Zwróć WYŁĄCZNIE JSON z ${TARGET_COUNT} pozycjami (zachowaj prawdziwe sourceChannel i sourceUrl):`,
    '{"dramas":[{"title":"","sourceChannel":"","sourceUrl":"","note":"","kebabIdea":""}]}'
  ].join('\n');

  const result = await callGemini(userPrompt);
  const p = result?.parsed || {};

  const rssDramas = isWorld
    ? worldNews.slice(0, TARGET_COUNT).map((d, i) => ({
        id: `WORLD-d-${i}`,
        title: d.title,
        sourceChannel: d.channel,
        sourceUrl: d.url,
        note: d.note,
        kebabIdea: 'Szybki hook z paska newsów: „Cały świat kłóci się o nagłówki, a u nas dalej spór o ostry sos”.'
      }))
    : ytEntries.slice(0, TARGET_COUNT).map((d, i) => ({
        id: `PL-d-${i}`,
        title: d.title,
        sourceChannel: d.channel,
        sourceUrl: d.url,
        note: `Nowy materiał ${d.channel}`,
        kebabIdea: 'Krótki komentarz z dystansem podpięty pod sosy/kolejkę.'
      }));

  const mappedDramas = padList(
    (p.dramas || []).map((d, i) => {
      const fb = rawList[i] || {};
      return {
        id: `${region}-d-${i}`,
        title: String(d?.title || fb.title || '').trim(),
        sourceChannel: String(d?.sourceChannel || fb.channel || '').trim(),
        sourceUrl: String(d?.sourceUrl || fb.url || '').trim(),
        note: String(d?.note || '').trim(),
        kebabIdea: String(d?.kebabIdea || '').trim()
      };
    }),
    TARGET_COUNT,
    rssDramas.length ? rssDramas : (existing?.dramas || [])
  );

  const payload = {
    region,
    source: result?.model ? `world-news + ${result.model}` : 'rss-only',
    updatedAt: new Date().toISOString(),
    nextRefreshAt: getNext6AMWarsawIso(),
    dramas: mappedDramas
  };

  await fs.writeFile(outFile, JSON.stringify(payload, null, 2), 'utf8');
  console.log(`[${region}] Zapisano ${outFile} (${payload.source}) — ${mappedDramas.length} pozycji`);
}

await buildRegion('PL', 'public/trends-pl.json');
await buildRegion('WORLD', 'public/trends-world.json');
