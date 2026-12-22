import fs from 'node:fs/promises';

const GEMINI_API_KEY = process.env.GEMINI_API_KEY;
const MODELS = [
  'gemini-4-hydrogen',
  'gemini-3.8-flash',
  'gemini-3.6-flash',
  'gemini-3.5-flash-lite',
  'gemini-3.1-flash-lite'
];

// Możesz tu wkleić ID dowolnych kanałów YouTube (np. Konopskyy, Gimper, kanały newsowe).
// Jak znaleźć ID kanału? Wejdź na kanał YT -> "Więcej" -> "Udostępnij kanał" -> "Kopiuj identyfikator kanału".
const YT_RSS_FEEDS = [
  'https://www.youtube.com/feeds/videos.xml?channel_id=UCqL4R5t-z9c6zM_9-6t7A', // podmień na właściwe channel_id jeśli potrzebujesz
  'https://www.youtube.com/feeds/videos.xml?channel_id=UC9vA4z-7t5k8p2Q_1-4m8B'
];

async function fetchText(url, timeoutMs = 8000) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: ctrl.signal,
      headers: { 'User-Agent': 'Mozilla/5.0 (compatible; ViralKebabBot/1.0)' }
    });
    if (!res.ok) return '';
    return await res.text();
  } catch {
    return '';
  } finally {
    clearTimeout(t);
  }
}

function extractTitlesFromXml(xml, limit = 10) {
  const matches = [...xml.matchAll(/<title>(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?<\/title>/gi)];
  return matches
    .slice(1) // pomija tytuł samego kanału / feedu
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

  const ytHeadlines = [];
  if (!isWorld) {
    for (const url of YT_RSS_FEEDS) {
      const xml = await fetchText(url);
      ytHeadlines.push(...extractTitlesFromXml(xml, 6));
    }
  }

  return { googleTrends, ytHeadlines };
}

function getNext6AMWarsawIso(now = new Date()) {
  const y = now.getUTCFullYear();
  const m = now.getUTCMonth();
  const d = now.getUTCDate();
  const probe = new Date(Date.UTC(y, m, d, 5, 0, 0));
  return (probe <= now ? new Date(Date.UTC(y, m, d + 1, 5, 0, 0)) : probe).toISOString();
}

function makeLinks(q) {
  const enc = encodeURIComponent(q);
  return {
    tiktokApp: `https://www.tiktok.com/search?q=${enc}`,
    tiktokWeb: `https://www.tiktok.com/search?q=${enc}`,
    youtube: `https://www.youtube.com/results?search_query=${enc}`,
    spotify: `https://open.spotify.com/search/${enc}`
  };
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
  const { googleTrends, ytHeadlines } = await gatherRawSources(region);
  const scope = region === 'WORLD' ? 'światowego internetu' : 'polskiego internetu (w stylu Konopskyy / Gimper)';

  const prompt = [
    `Masz poniżej PRAWDZIWE, dzisiejsze nagłówki z RSS dla ${scope}.`,
    `Google Trends: ${JSON.stringify(googleTrends)}`,
    ytHeadlines.length ? `YouTube commentary: ${JSON.stringify(ytHeadlines)}` : '',
    'Wybierz tylko to, co da się przerobić na TikToka dla lokalu Viral Kebab (nocne jedzenie, kolejki, sosy, dystans, memy — bez hejtu i pomówień).',
    'Zwróć WYŁĄCZNIE poprawny JSON:',
    '{"trends":[{"title":"","note":"","query":""}],"sounds":[{"title":"","tag":"","query":""}],"dramas":[{"title":"","note":"","safeTopic":""}]}',
    '- trends: dokładnie 5',
    '- sounds: dokładnie 5 (realne, pasujące viralowe dźwięki / piosenki)',
    '- dramas: dokładnie 3'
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
    trends: p.trends.slice(0, 5).map((t) => ({
      title: String(t.title || '').trim(),
      note: String(t.note || '').trim(),
      query: String(t.query || t.title || '').trim()
    })),
    sounds: (p.sounds || []).slice(0, 5).map((s, i) => ({
      id: `${region}-s-${i}`,
      title: String(s.title || '').trim(),
      tag: String(s.tag || region).trim(),
      links: makeLinks(s.query || s.title || 'tiktok')
    })),
    dramas: (p.dramas || []).slice(0, 3).map((d, i) => ({
      id: `${region}-d-${i}`,
      title: String(d.title || '').trim(),
      note: String(d.note || '').trim(),
      safeTopic: String(d.safeTopic || d.title || '').trim()
    }))
  };

  await fs.writeFile(outFile, JSON.stringify(payload, null, 2), 'utf8');
  console.log(`[${region}] Zapisano ${outFile}`);
}

await buildRegion('PL', 'public/trends-pl.json');
await buildRegion('WORLD', 'public/trends-world.json');
