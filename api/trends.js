const MODELS = [
  'gemini-3.1-flash-lite',
  'gemini-3.5-flash-lite',
  'gemini-3.6-flash',
  'gemini-3.8-flash',
  'gemini-4-hydrogen'
];

const SLOP_TITLE_RE = /\b(wes anderson|grwm|cooking asmr|asmr food|outfit transition|studywithme|relacje|dramy|tiktoknews|cringe)\b/i;

const store = {
  PL: { dayKey: '', payload: null },
  WORLD: { dayKey: '', payload: null }
};

function getWarsawDayKey(now = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Warsaw',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).formatToParts(now);
  const y = parts.find((p) => p.type === 'year')?.value || '2026';
  const m = parts.find((p) => p.type === 'month')?.value || '12';
  const d = parts.find((p) => p.type === 'day')?.value || '30';
  return `${y}-${m}-${d}`;
}

function getNext6AMWarsawIso(now = new Date()) {
  const fmt = new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Europe/Warsaw',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit'
  });
  const [datePart] = fmt.format(now).split(' ');
  const [y, m, d] = datePart.split('-').map(Number);
  const probe = new Date(Date.UTC(y, m - 1, d, 5, 0, 0));
  const candidate = probe.getTime() <= now.getTime()
    ? new Date(Date.UTC(y, m - 1, d + 1, 5, 0, 0))
    : probe;
  return candidate.toISOString();
}

function makeSoundLinks(query) {
  const q = encodeURIComponent(query);
  return {
    tiktokApp: `https://www.tiktok.com/search?q=${q}`,
    tiktokWeb: `https://www.tiktok.com/search?q=${q}`,
    youtube: `https://www.youtube.com/results?search_query=${q}`,
    spotify: `https://open.spotify.com/search/${q}`
  };
}

async function langSearch(query, { count = 8, freshness = 'oneWeek' } = {}) {
  const apiKey = process.env.LANGSEARCH_API_KEY;
  if (!apiKey) return [];

  try {
    const res = await fetch('https://api.langsearch.com/v1/web-search', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${apiKey}`,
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
      snippet: String(item.summary || item.snippet || '').trim().slice(0, 320)
    }));
  } catch {
    return [];
  }
}

function dedupeByTitle(list) {
  const seen = new Set();
  return list.filter((it) => {
    const key = String(it.title || '').toLowerCase().replace(/[^a-z0-9ąćęłńóśźż]+/g, '').slice(0, 40);
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

async function callGeminiWithFallback(apiKey, prompt) {
  const errors = [];
  for (const model of MODELS) {
    try {
      const response = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{ parts: [{ text: prompt }] }],
            generationConfig: { responseMimeType: 'application/json' }
          })
        }
      );
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        errors.push(`${model}: ${data?.error?.message || `HTTP ${response.status}`}`);
        continue;
      }
      const raw = data?.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('') || '';
      const match = raw.match(/\{[\s\S]*\}/);
      if (!match) {
        errors.push(`${model}: brak JSON`);
        continue;
      }
      return { model, parsed: JSON.parse(match[0]) };
    } catch (err) {
      errors.push(`${model}: ${err?.message || 'błąd sieci'}`);
    }
  }
  return { model: null, parsed: null, errors };
}

export default async function handler(req, res) {
  const region = String(req.query?.region || 'PL').toUpperCase() === 'WORLD' ? 'WORLD' : 'PL';
  const force = req.query?.force === '1';
  const dayKey = getWarsawDayKey();

  const cached = store[region];
  if (!force && cached.payload && cached.dayKey === dayKey) {
    res.setHeader('Cache-Control', force ? 'no-store' : 'public, s-maxage=3600, stale-while-revalidate=86400');
    return res.status(200).json(cached.payload);
  }

  const apiKey = process.env.GEMINI_API_KEY;
  const hasLangSearch = Boolean(process.env.LANGSEARCH_API_KEY);
  const isWorld = region === 'WORLD';

  const [trendA, trendB, soundA, soundB, dramaWeb] = hasLangSearch
    ? await Promise.all([
        langSearch(
          isWorld
            ? 'site:tiktok.com OR site:knowyourmeme.com OR site:dexerto.com trending tiktok meme trend 2026'
            : 'trendy tiktok polska memy wyzwania wirale 2026',
          { count: 8, freshness: 'oneWeek' }
        ),
        langSearch(
          isWorld
            ? 'viral tiktok trends this week format challenge'
            : 'najpopularniejsze trendy tiktok polska ten tydzien',
          { count: 6, freshness: 'oneWeek' }
        ),
        langSearch(
          isWorld
            ? 'site:tokchart.com OR trending tiktok sounds viral audio 2026'
            : 'viral dzwieki tiktok polska audio mem 2026',
          { count: 8, freshness: 'oneWeek' }
        ),
        langSearch(
          isWorld
            ? 'tiktok viral sound sped up remix meme audio'
            : 'tiktok sound polska mem audio remix',
          { count: 6, freshness: 'oneWeek' }
        ),
        langSearch(
          isWorld
            ? 'internet drama controversy creators YouTube TikTok 2026'
            : 'afery dramy polski internet YouTube commentary 2026',
          { count: 6, freshness: 'oneMonth' }
        )
      ])
    : [[], [], [], [], []];

  const trendCandidates = dedupeByTitle([...trendA, ...trendB]).slice(0, 12);
  const soundCandidates = dedupeByTitle([...soundA, ...soundB]).slice(0, 12);

  let payload = {
    region,
    source: hasLangSearch ? 'langsearch-only' : 'no-keys',
    updatedAt: new Date().toISOString(),
    nextRefreshAt: getNext6AMWarsawIso(),
    trends: [],
    sounds: [],
    dramas: []
  };

  if (apiKey) {
    const prompt = [
      `Jesteś kuratorem trendów TikToka dla marki Viral Kebab (${isWorld ? 'ŚWIAT' : 'POLSKA'}, data ${dayKey}).`,
      'ZASADA TWARDYCH FAKTOW: Wybieraj WYŁĄCZNIE konkretne memy, formaty, hasztagi i audio, które pojawiają się w poniższych wynikach LangSearch.',
      'ZAKAZ ogólników typu: "GRWM", "Wes Anderson vlog", "Cooking ASMR", "outfit transition", "relacje", "dramy", oraz sezonowych piosenek świątecznych bez nowego mema.',
      'Jeśli w wynikach LangSearch jest mniej niż 5 konkretnych trendów lub dźwięków, zwróć tyle ile jest realnie w wynikach (nie zmyślaj na siłę).',
      'Zwróć WYŁĄCZNIE poprawny JSON:',
      '{"trends":[{"title":"","hashtag":"","note":"","kebabIdea":"","query":""}],"sounds":[{"title":"","tag":"","searchQuery":"","kebabIdea":""}],"dramas":[{"title":"","sourceChannel":"","sourceUrl":"","note":"","kebabIdea":"","safeTopic":""}]}',
      `Kandydaci TRENDY: ${JSON.stringify(trendCandidates)}`,
      `Kandydaci DŹWIĘKI: ${JSON.stringify(soundCandidates)}`,
      `Kandydaci DRAMY: ${JSON.stringify(dramaWeb.slice(0, 8))}`
    ].join('\n');

    const result = await callGeminiWithFallback(apiKey, prompt);
    const parsed = result.parsed;

    const trends = (Array.isArray(parsed?.trends) ? parsed.trends : [])
      .filter((t) => t?.title && !SLOP_TITLE_RE.test(`${t.title} ${t.hashtag || ''}`))
      .slice(0, 5)
      .map((t) => ({
        title: String(t.title).trim(),
        hashtag: String(t.hashtag || t.title).replace(/[^a-zA-Z0-9]/g, '').toLowerCase(),
        note: String(t.note || '').trim(),
        kebabIdea: String(t.kebabIdea || '').trim(),
        query: String(t.query || t.title).trim()
      }));

    const sounds = (Array.isArray(parsed?.sounds) ? parsed.sounds : [])
      .filter((s) => s?.title && !/christmas|jingle bell|sleigh ride|mariah carey/i.test(s.title))
      .slice(0, 5)
      .map((s, i) => {
        const searchQuery = String(s.searchQuery || s.title).trim();
        return {
          id: `${region}-s-${i}`,
          title: String(s.title).trim(),
          tag: String(s.tag || 'LangSearch Audio').trim(),
          searchQuery,
          kebabIdea: String(s.kebabIdea || '').trim(),
          links: makeSoundLinks(searchQuery)
        };
      });

    const dramas = (Array.isArray(parsed?.dramas) ? parsed.dramas : [])
      .slice(0, 3)
      .map((d, i) => ({
        id: `${region}-d-${i}`,
        title: String(d.title || '').trim(),
        sourceChannel: String(d.sourceChannel || '').trim(),
        sourceUrl: String(d.sourceUrl || '').trim(),
        note: String(d.note || '').trim(),
        kebabIdea: String(d.kebabIdea || d.safeTopic || '').trim(),
        safeTopic: String(d.safeTopic || '').trim()
      }));

    payload = {
      region,
      source: hasLangSearch ? `langsearch + ${result.model}` : `gemini (${result.model})`,
      updatedAt: new Date().toISOString(),
      nextRefreshAt: getNext6AMWarsawIso(),
      trends,
      sounds,
      dramas
    };

    if (trends.length || sounds.length || dramas.length) {
      store[region] = { dayKey, payload };
    } else if (result.errors?.length) {
      payload.error = result.errors.join(' | ');
    }
  }

  res.setHeader('Cache-Control', force ? 'no-store' : 'public, s-maxage=3600, stale-while-revalidate=86400');
  return res.status(200).json(payload);
}
