const MODELS = [
  'gemini-3.1-flash-lite',
  'gemini-3.5-flash-lite',
  'gemini-3.6-flash',
  'gemini-3.8-flash',
  'gemini-4-hydrogen'
];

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

async function langSearch(query, { count = 6, freshness = 'oneWeek' } = {}) {
  const apiKey = process.env.LANGSEARCH_API_KEY;
  if (!apiKey) return [];
  try {
    const res = await fetch('https://api.langsearch.com/v1/web-search', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${apiKey}`,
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

function fallbackData(region) {
  const isWorld = region === 'WORLD';
  return {
    region,
    source: 'fallback-dramas',
    dramas: isWorld
      ? [
          {
            id: 'dw-1',
            title: 'Trend audio „we felt the mog” (Clavicular)',
            sourceChannel: 'TikTok / Podcasty',
            sourceUrl: 'https://www.tiktok.com/search?q=we%20felt%20the%20mog',
            note: 'Wirusowy klip z podcastu wywołujący memy w sieci.',
            kebabIdea: 'Żartobliwy skit: „U nas jedyny mogging robi sos czosnkowy”.',
            safeTopic: 'Żartobliwy kąt dla Viral Kebab.'
          },
          {
            id: 'dw-2',
            title: 'Szał na Avengers: Doomsday i audio SIENNA SPIRO',
            sourceChannel: 'Popkultura',
            sourceUrl: 'https://www.tiktok.com/search?q=Avengers%20Doomsday%20edit',
            note: 'Dyskusje fanów i zalew edytów.',
            kebabIdea: 'Zwiastun „Koniec świata? Nie, skończył się lawasz”.',
            safeTopic: 'Dramatyczny montaż w stylu zwiastuna.'
          },
          {
            id: 'dw-3',
            title: 'Fala memów „Boy, Man, Kebab”',
            sourceChannel: 'FYP / Memy',
            sourceUrl: 'https://www.tiktok.com/search?q=boy%20man%20kebab',
            note: 'Format 3-panelowych reakcji na sytuacje konfliktowe.',
            kebabIdea: '3 reakcje na brak frytek w zestawie.',
            safeTopic: 'Wrzuć własną wersję z lokalu.'
          }
        ]
      : [
          {
            id: 'dp-1',
            title: 'Sprawy hazardowe i commentary YT (Konopskyy / Gimper)',
            sourceChannel: 'YouTube PL',
            sourceUrl: 'https://www.youtube.com/@Konopskyy',
            note: 'Temat dyskusji w polskim internecie.',
            kebabIdea: '„Jedyny hazard u nas to kliknięcie ostrego sosu”.',
            safeTopic: 'Bezpieczny żart z dystansem.'
          },
          {
            id: 'dp-2',
            title: 'Dramy ze środowiska freak fightów',
            sourceChannel: 'Social PL',
            sourceUrl: 'https://www.tiktok.com/search?q=freak%20fighty%20drama',
            note: 'Głośne dyskusje w socialach.',
            kebabIdea: '„U nas jedyne starcie to cienkie vs grube ciasto”.',
            safeTopic: 'Neutralny mem bez wchodzenia w prywatne brudy.'
          },
          {
            id: 'dp-3',
            title: 'Wycieki danych i alerty w PL',
            sourceChannel: 'Internet PL',
            sourceUrl: 'https://www.tiktok.com/search?q=wyciek%20danych%20memy',
            note: 'Fala memów o bezpieczeństwie w sieci.',
            kebabIdea: '„Nie chcemy PESEL-u, tylko czy na wynos”.',
            safeTopic: 'Lekki hook z dystansem.'
          }
        ]
  };
}

function ensureExactCount(items, targetCount, fallbackItems, mapFn) {
  const clean = (Array.isArray(items) ? items : [])
    .map(mapFn)
    .filter((x) => x && x.title);

  const seen = new Set(clean.map((x) => x.title.toLowerCase()));
  for (const fb of fallbackItems) {
    if (clean.length >= targetCount) break;
    const key = String(fb.title || '').toLowerCase();
    if (!seen.has(key)) {
      clean.push(fb);
      seen.add(key);
    }
  }
  return clean.slice(0, targetCount);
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
    res.setHeader('Cache-Control', 'public, s-maxage=3600, stale-while-revalidate=86400');
    return res.status(200).json(cached.payload);
  }

  const base = fallbackData(region);
  const apiKey = process.env.GEMINI_API_KEY;
  const hasLangSearch = Boolean(process.env.LANGSEARCH_API_KEY);
  const isWorld = region === 'WORLD';

  let payload = {
    ...base,
    updatedAt: new Date().toISOString(),
    nextRefreshAt: getNext6AMWarsawIso()
  };

  if (apiKey) {
    const dramaWeb = hasLangSearch
      ? await langSearch(
          isWorld
            ? 'site:reddit.com/r/youtubedrama OR site:reddit.com/r/tiktokgossip'
            : 'afery dramy polski youtube commentary 2026',
          { count: 6, freshness: 'oneWeek' }
        )
      : [];

    const scope = isWorld
      ? 'globalnym internecie / popkulturze (bez polityki i wojen)'
      : 'polskim internecie i commentary YT (Konopskyy, Gimper, ZeboPL, freak fighty)';

    const prompt = [
      `Jesteś strategiem TikTok/Reels dla lokalu Viral Kebab. Dzień: ${dayKey}. Zakres: ${scope}.`,
      'Wypisz WYŁĄCZNIE 3 najświeższe afery i dramy PO POLSKU wraz z pomysłem kebabIdea (1 zdanie jak podpiąć temat z dystansem pod Viral Kebab).',
      'Zwróć WYŁĄCZNIE poprawny JSON:',
      '{"dramas":[{"title":"","sourceChannel":"","sourceUrl":"","note":"","kebabIdea":"","safeTopic":""}]}',
      `Wyniki LangSearch: ${JSON.stringify(dramaWeb)}`
    ].join('\n');

    const result = await callGeminiWithFallback(apiKey, prompt);
    const parsed = result.parsed;

    if (parsed && Array.isArray(parsed.dramas)) {
      const dramas = ensureExactCount(parsed.dramas, 3, base.dramas, (d, i) => {
        const title = String(d?.title || '').trim();
        if (!title) return null;
        return {
          id: `${region}-d-${i}`,
          title,
          sourceChannel: String(d?.sourceChannel || (isWorld ? 'Internet' : 'YouTube PL')).trim(),
          sourceUrl: String(d?.sourceUrl || '').trim(),
          note: String(d?.note || '').trim(),
          kebabIdea: String(d?.kebabIdea || d?.safeTopic || '').trim(),
          safeTopic: String(d?.safeTopic || '').trim()
        };
      });

      payload = {
        region,
        source: hasLangSearch ? `langsearch + ${result.model}` : `gemini (${result.model})`,
        updatedAt: new Date().toISOString(),
        nextRefreshAt: getNext6AMWarsawIso(),
        dramas
      };
      store[region] = { dayKey, payload };
    } else {
      payload.error = (result.errors || []).join(' | ');
    }
  }

  res.setHeader('Cache-Control', force ? 'no-store' : 'public, s-maxage=3600, stale-while-revalidate=86400');
  return res.status(200).json(payload);
}
