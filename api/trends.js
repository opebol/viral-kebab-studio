const TARGET_COUNT = 5;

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
            title: 'Napięcia USA – Kuba i reakcje na świecie',
            sourceChannel: 'BBC World',
            sourceUrl: 'https://www.bbc.com/news/world',
            note: 'Jeden z najgłośniejszych tematów tygodnia w światowych mediach.',
            kebabIdea: 'Pasek jak z TV: „Embargo na świecie? U nas tylko brak ostrego sosu po północy”.',
            safeTopic: 'Krótki news-hook z dystansem.'
          },
          {
            id: 'dw-2',
            title: 'Spory na szczycie ONZ i nowa fala sankcji',
            sourceChannel: 'UN News',
            sourceUrl: 'https://news.un.org/en/',
            note: 'Gorąca debata międzynarodowa w ostatnich dniach.',
            kebabIdea: '„W ONZ spór o rezolucję, u nas spór o cienkie czy grube”.',
            safeTopic: 'Absurdalny kontrast z lokalem.'
          },
          {
            id: 'dw-3',
            title: 'Wielkie awarie i afery w big techu',
            sourceChannel: 'Guardian World',
            sourceUrl: 'https://www.theguardian.com/world',
            note: 'Globalne dyskusje wokół platform i danych użytkowników.',
            kebabIdea: '„Serwery padły, ale grill nadal kręci bez przerwy”.',
            safeTopic: 'Proste porównanie z pracą lokalu.'
          },
          {
            id: 'dw-4',
            title: 'Kontrowersje wokół cen paliw i transportu',
            sourceChannel: 'BBC World',
            sourceUrl: 'https://www.bbc.com/news/world',
            note: 'Wzrost kosztów logistyki szeroko komentowany w sieci.',
            kebabIdea: '„Wszystko drożeje, ale porcja sosu dalej nie zna limitów”.',
            safeTopic: 'Humorystyczny hook o cenach.'
          },
          {
            id: 'dw-5',
            title: 'Głośne premiery i spory w globalnej popkulturze',
            sourceChannel: 'Guardian World',
            sourceUrl: 'https://www.theguardian.com/world',
            note: 'Fala memów i skrajnych recenzji w całym internecie.',
            kebabIdea: '„Lepsze niż kolejna głośna premiera: pierwszy kęs o 1:00 w nocy”.',
            safeTopic: 'Neutralny mem pod zasięgi.'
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
          },
          {
            id: 'dp-4',
            title: 'Nowe materiały commentary (ZeboPL)',
            sourceChannel: 'YouTube PL',
            sourceUrl: 'https://www.youtube.com/@ZeboPL',
            note: 'Komentarze do bieżących afer w polskim necie.',
            kebabIdea: '„Kolejna afera na YT? Czas na przerwe z boxem”.',
            safeTopic: 'Neutralne nawiązanie.'
          },
          {
            id: 'dp-5',
            title: 'Głośne spory o ceny na mieście w Polsce',
            sourceChannel: 'TikTok PL',
            sourceUrl: 'https://www.tiktok.com/search?q=paragony%20grozy',
            note: 'Dyskusje o paragonach i wielkości porcji.',
            kebabIdea: '„Zero ukrytych opłat, tylko uczciwa waga na ladzie”.',
            safeTopic: 'Kontrast cenowy i wagowy.'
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
            ? 'site:theguardian.com/world OR site:bbc.com/news/world major crisis controversy December 2026'
            : 'afery dramy polski youtube commentary 2026',
          { count: 8, freshness: 'oneWeek' }
        )
      : [];

    const scope = isWorld
      ? 'globalnych, dużych newsach, kryzysach i sporach (NIE niszowych zagranicznych influencerach)'
      : 'polskim internecie i commentary YT (Konopskyy, Gimper, ZeboPL, freak fighty)';

    const prompt = [
      `Jesteś strategiem TikTok/Reels dla lokalu Viral Kebab. Dzień: ${dayKey}. Zakres: ${scope}.`,
      `Wypisz WYŁĄCZNIE ${TARGET_COUNT} najświeższych afer i dram PO POLSKU wraz z pomysłem kebabIdea (1 zdanie jak podpiąć temat z dystansem pod Viral Kebab, bez szydzenia z ofiar).`,
      'Zwróć WYŁĄCZNIE poprawny JSON:',
      '{"dramas":[{"title":"","sourceChannel":"","sourceUrl":"","note":"","kebabIdea":"","safeTopic":""}]}',
      `Wyniki LangSearch: ${JSON.stringify(dramaWeb)}`
    ].join('\n');

    const result = await callGeminiWithFallback(apiKey, prompt);
    const parsed = result.parsed;

    if (parsed && Array.isArray(parsed.dramas)) {
      const dramas = ensureExactCount(parsed.dramas, TARGET_COUNT, base.dramas, (d, i) => {
        const title = String(d?.title || '').trim();
        if (!title) return null;
        return {
          id: `${region}-d-${i}`,
          title,
          sourceChannel: String(d?.sourceChannel || (isWorld ? 'World News' : 'YouTube PL')).trim(),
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
