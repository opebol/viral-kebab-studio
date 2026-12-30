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

const SPAM_RE = /\b(garden|gardening|lawn|hedge|pruning|soil|fertilizer|review|unboxing|manual|warranty|real estate|mortgage|sklep|promocja|kod rabatowy)\b/i;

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

function slugHashtag(value) {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9]+/g, '')
    .toLowerCase() || 'tiktoktrend';
}

function makeSoundLinks(query) {
  const q = encodeURIComponent(String(query || 'tiktok sound').trim());
  return {
    tiktokApp: `https://www.tiktok.com/search?q=${q}`,
    tiktokWeb: `https://www.tiktok.com/search?q=${q}`,
    youtube: `https://www.youtube.com/results?search_query=${q}`,
    spotify: `https://open.spotify.com/search/${q}`
  };
}

function decodeEntities(str) {
  return String(str || '')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>');
}

async function fetchText(url, timeoutMs = 6000) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: ctrl.signal,
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) ViralKebabBot/1.0',
        'Accept': 'application/rss+xml, application/xml, text/html, */*'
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

async function fetchTokchartSounds(limit = 8) {
  const xml = await fetchText('https://tokchart.com/rss/trending-sounds');
  if (!xml) return [];
  const items = [...xml.matchAll(/<item>([\s\S]*?)<\/item>/gi)];
  const out = [];
  for (const m of items) {
    const block = m[1];
    const title = decodeEntities((block.match(/<title>(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?<\/title>/i)?.[1] || '')).trim();
    const link = (block.match(/<link>([\s\S]*?)<\/link>/i)?.[1] || '').trim();
    if (!title || SPAM_RE.test(title)) continue;
    out.push({ title, url: link, source: 'Tokchart' });
    if (out.length >= limit) break;
  }
  return out;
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

function fallbackData(region) {
  const isWorld = region === 'WORLD';
  return {
    region,
    source: 'fallback-real-dec-2026',
    trends: isWorld
      ? [
          {
            title: 'Format „Boy, Man, Kebab” (3 panele)',
            hashtag: 'boymankebab',
            note: 'Trzy pionowe ujęcia z kontrastem reakcji — jeden z najmocniejszych formatów na FYP.',
            kebabIdea: '3 ujęcia z lokalu: głodny klient, ekipa na kuchni i gotowy kebab na ladzie.',
            query: '#boymankebab'
          },
          {
            title: '„Someone’s gotta hold it down” (nocna zmiana)',
            hashtag: 'holditdown',
            note: 'Wszyscy bawią się na mieście, a jedna osoba trzyma fort w pracy.',
            kebabIdea: 'Ujęcie na osobę kręcącą mięso o 1:00 w nocy z napisem o ostatniej zmianie.',
            query: '#holditdown'
          },
          {
            title: 'Podsumowanie roku z jednym cięciem',
            hashtag: 'yearreview',
            note: 'Krótki hook o tym, że „niby nic się nie działo”, a potem szybki montaż.',
            kebabIdea: 'Szybki montaż najlepszych rolek, wydawek i pełnych boxów z Viral Kebab.',
            query: '#yearreview'
          },
          {
            title: 'Kontrast spokoju i chaosu (POV)',
            hashtag: 'pov',
            note: 'Spokojny start i gwałtowne cięcie na szczytowy ruch.',
            kebabIdea: 'Spokojne „dzień dobry” i cięcie na szczyt przy nalewaniu sosów.',
            query: '#pov'
          },
          {
            title: 'Wabi-sabi — niedoskonały kadr wygrywa',
            hashtag: 'wabisabi',
            note: 'Rezygnacja z idealnej estetyki na rzecz autentycznego, surowego ujęcia.',
            kebabIdea: 'Pokaż lekko rozwalony lawasz z dopiskiem, że smak broni się sam.',
            query: '#wabisabi'
          }
        ]
      : [
          {
            title: '„Someone’s gotta hold it down” po polsku',
            hashtag: 'nocnazmiana',
            note: 'Wszyscy wrzucają stories z imprezy, a ekipa trzyma zmianę w lokalu.',
            kebabIdea: 'Kamerzysta za ladą w nocy, gdy znajomi są na mieście.',
            query: '#nocnazmiana'
          },
          {
            title: '„Jak bardzo różni się nasze życie”',
            hashtag: 'kontrast',
            note: 'Porównanie dwóch skrajnych scenariuszy dnia bez narzekania.',
            kebabIdea: 'Ktoś pije matchę w kawiarni, a u nas leci ostry sos na grubym.',
            query: '#kontrast'
          },
          {
            title: 'Szybkie cięcia pod rytm (6–8 ujęć)',
            hashtag: 'montaz',
            note: 'Dynamiczny montaż na wysokim tempie utrzymujący retencję do końca.',
            kebabIdea: 'Cięcie na każdy etap składania kebaba aż do pierwszego kęsa.',
            query: '#montaz'
          },
          {
            title: '3 reakcje na pytanie z lady',
            hashtag: 'pytanie',
            note: 'Format trójdzielny oparty na krótkich, powtarzalnych reakcjach.',
            kebabIdea: 'Reakcja na „jaki sos?”: łagodny, mieszany i najostrzejszy.',
            query: '#pytanie'
          },
          {
            title: 'Porównanie skali / wagi porcji',
            hashtag: 'porcja',
            note: 'Memiczny kontrast małego standardu z przesadnie dużą porcją.',
            kebabIdea: 'Zestawienie małej bułki z pełnym zawinięciem na wadze.',
            query: '#porcja'
          }
        ],
    sounds: isWorld
      ? [
          { id: 'w-1', title: 'Ain’t In LA – ADÉLA (edit)', tag: 'Rising / Meme Audio', searchQuery: 'Aint In LA ADELA tiktok sound', kebabIdea: 'Podłóż pod nocną zmianę i wydawanie zamówień.', links: makeSoundLinks('Aint In LA ADELA tiktok sound') },
          { id: 'w-2', title: 'The End Of The World – SIENNA SPIRO', tag: 'Viral Edit', searchQuery: 'The End Of The World SIENNA SPIRO tiktok', kebabIdea: 'Dramatyczne zwolnienie na moment krojenia mięsa.', links: makeSoundLinks('The End Of The World SIENNA SPIRO tiktok') },
          { id: 'w-3', title: 'We felt the mog – podcast clip', tag: 'Original Sound', searchQuery: 'we felt the mog tiktok audio', kebabIdea: 'Wejście zamówienia XXL na ladę.', links: makeSoundLinks('we felt the mog tiktok audio') },
          { id: 'w-4', title: 'My Moon My Man – FINNEAS', tag: 'Cover Viral', searchQuery: 'My Moon My Man FINNEAS tiktok', kebabIdea: 'Spokojne ujęcie porannego otwarcia lokalu.', links: makeSoundLinks('My Moon My Man FINNEAS tiktok') },
          { id: 'w-5', title: 'Kung Fu Fighting (sped up)', tag: 'Meme Trend', searchQuery: 'Kung Fu Fighting tiktok trend', kebabIdea: 'Przyspieszony montaż pakowania na dowóz.', links: makeSoundLinks('Kung Fu Fighting tiktok trend') }
        ]
      : [
          { id: 'p-1', title: 'Ain’t In LA – ADÉLA', tag: 'Trend Hold It Down', searchQuery: 'Aint In LA ADELA tiktok sound', kebabIdea: 'Podłóż pod ostatnią zmianę w lokalu.', links: makeSoundLinks('Aint In LA ADELA tiktok sound') },
          { id: 'p-2', title: 'The End Of The World – SIENNA SPIRO', tag: 'Viral Audio', searchQuery: 'The End Of The World SIENNA SPIRO tiktok', kebabIdea: 'Zastosuj przy teście najostrzejszego sosu.', links: makeSoundLinks('The End Of The World SIENNA SPIRO tiktok') },
          { id: 'p-3', title: 'My Moon My Man – FINNEAS', tag: 'Mood PL', searchQuery: 'My Moon My Man FINNEAS tiktok', kebabIdea: 'Ujęcia z przygotowań przed otwarciem.', links: makeSoundLinks('My Moon My Man FINNEAS tiktok') },
          { id: 'p-4', title: 'Kung Fu Fighting', tag: 'Meme Trend', searchQuery: 'Kung Fu Fighting tiktok trend', kebabIdea: 'Szybkie cięcia przy krojeniu warzyw i mięsa.', links: makeSoundLinks('Kung Fu Fighting tiktok trend') },
          { id: 'p-5', title: 'We felt the mog – meme audio', tag: 'Rising Audio', searchQuery: 'we felt the mog tiktok audio', kebabIdea: 'Żartobliwy pokaz wagi porcji.', links: makeSoundLinks('we felt the mog tiktok audio') }
        ],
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
    const [tokchartSounds, trendReports, memeSignals, soundReports, dramaWeb] = await Promise.all([
      fetchTokchartSounds(8),
      hasLangSearch
        ? langSearch(
            isWorld
              ? 'site:later.com OR site:hootsuite.com tiktok trends this week 2026'
              : 'trendy tiktok polska "trend" OR "wyzwanie" grudzień 2026',
            { count: 6, freshness: 'oneWeek' }
          )
        : Promise.resolve([]),
      hasLangSearch
        ? langSearch(
            'site:knowyourmeme.com tiktok trend OR sound 2026',
            { count: 5, freshness: 'oneWeek' }
          )
        : Promise.resolve([]),
      hasLangSearch
        ? langSearch(
            'site:tokchart.com OR site:later.com trending tiktok sounds week',
            { count: 6, freshness: 'oneWeek' }
          )
        : Promise.resolve([]),
      hasLangSearch
        ? langSearch(
            isWorld
              ? 'site:reddit.com/r/youtubedrama OR site:reddit.com/r/tiktokgossip'
              : 'afery dramy polski youtube commentary 2026',
            { count: 5, freshness: 'oneWeek' }
          )
        : Promise.resolve([])
    ]);

    const scope = isWorld
      ? 'globalnym TikToku i Reels (młodzież, memy, popkultura — zero polityki i wojen)'
      : 'polskim TikToku i Reels (memy, formaty, audio oraz afery z commentary YT)';

    const prompt = [
      `Jesteś strategiem TikTok/Reels dla lokalu Viral Kebab. Dzień: ${dayKey}. Zakres: ${scope}.`,
      'Zasady językowe: WSZYSTKIE opisy, tytuły trendów, tagi i pola kebabIdea pisz PO POLSKU. NIE tłumacz nazw własnych piosenek, wykonawców i oryginalnych dźwięków (np. zostaw "Ain’t In LA – ADÉLA").',
      'Zasady jakości: bazuj na poniższych raportach (Tokchart, Later, KnowYourMeme). Odrzucaj recenzje ogrodów, poradniki SEO i klasyki świąteczne.',
      'Zwróć WYŁĄCZNIE poprawny JSON z DOKŁADNIE 5 trends, 5 sounds i 3 dramas:',
      '{"trends":[{"title":"","hashtag":"","note":"","kebabIdea":""}],"sounds":[{"title":"","tag":"","searchQuery":"","kebabIdea":""}],"dramas":[{"title":"","sourceChannel":"","sourceUrl":"","note":"","kebabIdea":"","safeTopic":""}]}',
      `Dane z Tokchart RSS: ${JSON.stringify(tokchartSounds)}`,
      `Raporty trendów (LangSearch): ${JSON.stringify(trendReports)}`,
      `Memy z KnowYourMeme (LangSearch): ${JSON.stringify(memeSignals)}`,
      `Raporty audio (LangSearch): ${JSON.stringify(soundReports)}`,
      `Dramy (LangSearch): ${JSON.stringify(dramaWeb)}`
    ].join('\n');

    const result = await callGeminiWithFallback(apiKey, prompt);
    const parsed = result.parsed;

    if (parsed && (Array.isArray(parsed.trends) || Array.isArray(parsed.sounds) || Array.isArray(parsed.dramas))) {
      const trends = ensureExactCount(parsed.trends, 5, base.trends, (t) => {
        const title = String(t?.title || '').trim();
        if (!title || SPAM_RE.test(`${title} ${t?.note || ''}`)) return null;
        const tag = slugHashtag(t?.hashtag || title);
        return {
          title,
          hashtag: tag,
          note: String(t?.note || '').trim(),
          kebabIdea: String(t?.kebabIdea || '').trim(),
          query: `#${tag}`
        };
      });

      const tokchartFallback = tokchartSounds.map((s, i) => ({
        id: `${region}-tc-${i}`,
        title: s.title,
        tag: 'Tokchart Trending',
        searchQuery: s.title,
        kebabIdea: 'Podłóż pod szybki montaż z przygotowania lub wydawania zamówienia.',
        links: makeSoundLinks(s.title)
      }));

      const sounds = ensureExactCount(
        parsed.sounds,
        5,
        [...tokchartFallback, ...base.sounds],
        (s, i) => {
          const title = String(s?.title || '').trim();
          if (!title || SPAM_RE.test(`${title} ${s?.tag || ''}`)) return null;
          const searchQuery = String(s?.searchQuery || title).trim();
          return {
            id: `${region}-s-${i}`,
            title,
            tag: String(s?.tag || 'Viral Audio').trim(),
            searchQuery,
            kebabIdea: String(s?.kebabIdea || '').trim(),
            links: makeSoundLinks(searchQuery)
          };
        }
      );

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
        source: `tokchart + langsearch + ${result.model}`,
        updatedAt: new Date().toISOString(),
        nextRefreshAt: getNext6AMWarsawIso(),
        trends,
        sounds,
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
