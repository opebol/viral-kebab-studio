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

function makeSoundLinks(query) {
  const q = encodeURIComponent(query);
  return {
    tiktokApp: `https://www.tiktok.com/search?q=${q}`,
    tiktokWeb: `https://www.tiktok.com/search?q=${q}`,
    youtube: `https://www.youtube.com/results?search_query=${q}`,
    spotify: `https://open.spotify.com/search/${q}`
  };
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

function fallbackData(region) {
  const isWorld = region === 'WORLD';
  return {
    region,
    source: 'fallback-real-dec-2026',
    trends: isWorld
      ? [
          {
            title: 'The "Boy, Man, Kebab" trend',
            note: '3 klipy jeden pod drugim: jak reaguje chłopiec, mężczyzna i... kebab.',
            kebabIdea: '3 pionowe ujęcia z lokalu: głodny klient, ekipa na kuchni i gotowy kebab na ladzie.',
            query: 'boy man kebab tiktok trend'
          },
          {
            title: 'Someone’s gotta hold it down',
            note: 'Inni są na evencie, a jedna osoba trzyma fort (ostatnia zmiana / nocna kuchnia).',
            kebabIdea: 'Ujęcie na jedną osobę kręcącą mięso w nocy z podpisem, że reszta już dawno śpi.',
            query: 'someones gotta hold it down aint in la'
          },
          {
            title: 'I feel like I haven’t done much this year',
            note: 'Tekst na start, a potem szybki montaż ujęć z całego roku.',
            kebabIdea: 'Szybki montaż najlepszych rolek, dostaw i wydawek z Viral Kebab.',
            query: 'i feel like i havent done much this year tiktok'
          },
          {
            title: 'Famous (I’m the One) – kontrast',
            note: 'Ktoś udaje spokojnego, a potem cięcie na chaos na kuchni.',
            kebabIdea: 'Spokojne „dzień dobry” i cięcie na szczytowy ruch przy sosach.',
            query: 'famous im the one tiktok trend'
          },
          {
            title: 'Wabi-sabi (drobne niedoskonałości)',
            note: 'Luz zamiast idealnego kadru — krzywy lawasz, który i tak schodzi w sekundę.',
            kebabIdea: 'Pokaż lekko rozwaloną bułkę z dopiskiem, że smak i tak wygrywa.',
            query: 'wabi sabi tiktok trend'
          }
        ]
      : [
          {
            title: 'Trend „Someone’s gotta hold it down”',
            note: 'Wszyscy poszli na imprezę, a Ty trzymasz fort na zmianie w lokalu.',
            kebabIdea: 'Kamerzysta stoi za ladą o 1:00 w nocy, gdy wszyscy znajomi wrzucają stories.',
            query: 'someones gotta hold it down tiktok'
          },
          {
            title: 'Trend „How different our lives are”',
            note: 'Kontrast codziennych sytuacji bez narzekania.',
            kebabIdea: 'Ktoś pije matchę w kawiarni, a u nas leci ostry sos na grubym.',
            query: 'how different our lives are tiktok'
          },
          {
            title: '„Everything Hallelujah” (6–8 cięć)',
            note: 'Szybkie cięcia pod rytm.',
            kebabIdea: 'Cięcia na każdy etap składania kebaba aż do pierwszego kęsa.',
            query: 'everything hallelujah tiktok trend'
          },
          {
            title: 'Trend „Boy, Man, Kebab”',
            note: '3 panele reakcji na sytuacje z lokalu.',
            kebabIdea: 'Reakcja na pytanie „jaki sos?” — łagodny, mieszany, najostrzejszy.',
            query: 'boy man kebab tiktok'
          },
          {
            title: '„We felt the mog all the way across the gym”',
            note: 'Wirusowe audio pod memy o przewadze rozmiarem lub jakością.',
            kebabIdea: 'Porównanie małej porcji z konkurencji do pełnego zawinięcia u nas.',
            query: 'we felt the mog tiktok audio'
          }
        ],
    sounds: isWorld
      ? [
          { id: 'w-1', title: 'Ain’t In LA – ADÉLA (edit)', tag: 'Rising / Meme Audio', kebabIdea: 'Podłóż pod nocną zmianę i wydawanie zamówień.', links: makeSoundLinks('Aint In LA ADELA tiktok sound') },
          { id: 'w-2', title: 'The End Of The World – SIENNA SPIRO', tag: 'Viral Edit', kebabIdea: 'Dramatyczne zwolnienie na moment krojenia mięsa.', links: makeSoundLinks('The End Of The World SIENNA SPIRO tiktok') },
          { id: 'w-3', title: 'We felt the mog – podcast clip', tag: 'Original Sound', kebabIdea: 'Wejście zamówienia XXL na ladę.', links: makeSoundLinks('we felt the mog tiktok audio') },
          { id: 'w-4', title: 'My Moon My Man – FINNEAS', tag: 'Cover Viral', kebabIdea: 'Spokojne ujęcie porannego otwarcia lokalu.', links: makeSoundLinks('My Moon My Man FINNEAS tiktok') },
          { id: 'w-5', title: 'Kung Fu Fighting (sped up)', tag: 'Meme Trend', kebabIdea: 'Przyspieszony montaż pakowania na dowóz.', links: makeSoundLinks('Kung Fu Fighting tiktok trend') }
        ]
      : [
          { id: 'p-1', title: 'Ain’t In LA – ADÉLA', tag: 'Trend Hold It Down', kebabIdea: 'Podłóż pod ostatnią zmianę w lokalu.', links: makeSoundLinks('Aint In LA ADELA tiktok sound') },
          { id: 'p-2', title: 'The End Of The World – SIENNA SPIRO', tag: 'Viral Audio', kebabIdea: 'Zastosuj przy teście najostrzejszego sosu.', links: makeSoundLinks('The End Of The World SIENNA SPIRO tiktok') },
          { id: 'p-3', title: 'My Moon My Man – FINNEAS', tag: 'Mood PL', kebabIdea: 'Ujęcia z przygotowań przed otwarciem.', links: makeSoundLinks('My Moon My Man FINNEAS tiktok') },
          { id: 'p-4', title: 'Kung Fu Fighting', tag: 'Meme Trend', kebabIdea: 'Szybkie cięcia przy krojeniu warzyw i mięsa.', links: makeSoundLinks('Kung Fu Fighting tiktok trend') },
          { id: 'p-5', title: 'We felt the mog – meme audio', tag: 'Rising Audio', kebabIdea: 'Żartobliwy pokaz wagi porcji.', links: makeSoundLinks('we felt the mog tiktok audio') }
        ],
    dramas: isWorld
      ? [
          {
            id: 'dw-1',
            title: 'Trend audio „we felt the mog” (Clavicular)',
            note: 'Wirusowy klip z podcastu wywołujący memy w sieci.',
            kebabIdea: 'Żartobliwy skit: „U nas jedyny mogging robi sos czosnkowy”.',
            safeTopic: 'Żartobliwy kąt dla Viral Kebab: kiedy nasz kebab wchodzi na ladę i „mogguje” konkurencję samą wagą.'
          },
          {
            id: 'dw-2',
            title: 'Szał na Avengers: Doomsday i audio SIENNA SPIRO',
            note: 'Dyskusje fanów i zalew edytów.',
            kebabIdea: 'Zwiastun „Koniec świata? Nie, skończył się lawasz”.',
            safeTopic: 'Dramatyczny montaż w stylu zwiastuna.'
          },
          {
            id: 'dw-3',
            title: 'Fala memów „Boy, Man, Kebab”',
            note: 'Format 3-panelowych reakcji na sytuacje konfliktowe.',
            kebabIdea: '3 reakcje na brak frytek w zestawie.',
            safeTopic: 'Wrzuć własną wersję z lokalu.'
          }
        ]
      : [
          {
            id: 'dp-1',
            title: 'Sprawy hazardowe i commentary YT (Konopskyy / Gimper)',
            note: 'Temat dyskusji w polskim internecie.',
            kebabIdea: '„Jedyny hazard u nas to kliknięcie ostrego sosu”.',
            safeTopic: 'Bezpieczny żart z dystansem.'
          },
          {
            id: 'dp-2',
            title: 'Dramy ze środowiska freak fightów',
            note: 'Głośne dyskusje w socialach.',
            kebabIdea: '„U nas jedyne starcie to cienkie vs grube ciasto”.',
            safeTopic: 'Neutralny mem bez wchodzenia w prywatne brudy.'
          },
          {
            id: 'dp-3',
            title: 'Wycieki danych i alerty w PL',
            note: 'Fala memów o bezpieczeństwie w sieci.',
            kebabIdea: '„Nie chcemy PESEL-u, tylko czy na wynos”.',
            safeTopic: 'Lekki hook z dystansem.'
          }
        ]
  };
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

  const base = fallbackData(region);
  const apiKey = process.env.GEMINI_API_KEY;
  const hasLangSearch = Boolean(process.env.LANGSEARCH_API_KEY);
  let payload = {
    ...base,
    updatedAt: new Date().toISOString(),
    nextRefreshAt: getNext6AMWarsawIso()
  };

  if (apiKey) {
    const isWorld = region === 'WORLD';
    const [trendWeb, soundWeb, dramaWeb] = hasLangSearch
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

    const scope = isWorld
      ? 'globalnym TikToku i światowym internecie (młodzież, popkultura — bez polityki i wojen)'
      : 'polskim TikToku i polskim internecie (w tym afery w stylu Konopskyy / Gimper / freak fighty)';

    const prompt = [
      `Na podstawie poniższych wyników wyszukiwania (oraz wiedzy o ${scope} na dzień ${dayKey}) ułóż aktualne trendy, dźwięki i afery.`,
      'Ignoruj sezonowe klasyki świąteczne/radiowe, chyba że powstał z nich nowy mem. Szukaj rising/memicznych audio i formatów z FYP.',
      'Zwróć WYŁĄCZNIE poprawny JSON:',
      '{"trends":[{"title":"","note":"","kebabIdea":"","query":""}],"sounds":[{"title":"","tag":"","kebabIdea":"","query":""}],"dramas":[{"title":"","sourceChannel":"","sourceUrl":"","note":"","kebabIdea":"","safeTopic":""}]}',
      'Wymagania: trends 5, sounds 5, dramas 3; kebabIdea to 1 konkretne zdanie jak to nagrać w Viral Kebab.',
      `Wyniki LangSearch: ${JSON.stringify({ trends: trendWeb, sounds: soundWeb, dramas: dramaWeb })}`
    ].join('\n');

    const result = await callGeminiWithFallback(apiKey, prompt);
    const parsed = result.parsed;
    const trends = Array.isArray(parsed?.trends) ? parsed.trends.slice(0, 5) : [];
    const sounds = Array.isArray(parsed?.sounds) ? parsed.sounds.slice(0, 5) : [];
    const dramas = Array.isArray(parsed?.dramas) ? parsed.dramas.slice(0, 3) : [];

    if (trends.length && sounds.length) {
      payload = {
        region,
        source: hasLangSearch ? `langsearch + ${result.model}` : `gemini (${result.model})`,
        updatedAt: new Date().toISOString(),
        nextRefreshAt: getNext6AMWarsawIso(),
        trends: trends.map((t) => ({
          title: String(t.title || '').trim(),
          note: String(t.note || '').trim(),
          kebabIdea: String(t.kebabIdea || '').trim(),
          query: String(t.query || t.title || '').trim()
        })),
        sounds: sounds.map((s, i) => ({
          id: `${region}-s-${i}`,
          title: String(s.title || '').trim(),
          tag: String(s.tag || region).trim(),
          kebabIdea: String(s.kebabIdea || '').trim(),
          links: makeSoundLinks(s.query || s.title || 'tiktok')
        })),
        dramas: dramas.map((d, i) => ({
          id: `${region}-d-${i}`,
          title: String(d.title || '').trim(),
          sourceChannel: String(d.sourceChannel || '').trim(),
          sourceUrl: String(d.sourceUrl || '').trim(),
          note: String(d.note || '').trim(),
          kebabIdea: String(d.kebabIdea || d.safeTopic || '').trim(),
          safeTopic: String(d.safeTopic || `Bezpieczny TikTok z dystansem do tematu: ${d.title}`).trim()
        }))
      };
      store[region] = { dayKey, payload };
    } else {
      payload.error = (result.errors || []).join(' | ');
    }
  }

  res.setHeader('Cache-Control', force ? 'no-store' : 'public, s-maxage=3600, stale-while-revalidate=86400');
  return res.status(200).json(payload);
}
