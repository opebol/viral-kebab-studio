const MODELS = [
  'gemini-3.1-flash-lite',
  'gemini-3.5-flash-lite',
  'gemini-3.6-flash',
  'gemini-3.8-flash',
  'gemini-4-hydrogen'
];

const SLOP_RE = /\b(wes anderson|grwm|cooking asmr|asmr food|outfit transition|studywithme|relacje|dramy|tiktoknews|cringe|in my world|w moim swiecie|w moim świecie)\b/i;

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

function slugHashtag(value) {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9]+/g, '')
    .toLowerCase() || 'tiktoktrend';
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
      snippet: String(item.summary || item.snippet || '').trim().slice(0, 280)
    }));
  } catch {
    return [];
  }
}

function dedupeByTitle(list) {
  const seen = new Set();
  return list.filter((it) => {
    const k = String(it?.title || '').toLowerCase().replace(/[^a-z0-9ąćęłńóśźż]+/g, '').slice(0, 42);
    if (!k || seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

function fallbackPack(region) {
  const isWorld = region === 'WORLD';
  if (isWorld) {
    return {
      trends: [
        { title: 'Boy, Man, Kebab 3-panel reaction', hashtag: 'boymankebab', note: 'Trzy cięcia reakcji na ten sam scenariusz.', kebabIdea: '3 ujęcia z lokalu: głodny klient, kuchnia i gotowy kebab.', query: 'boy man kebab tiktok trend' },
        { title: 'Someone’s gotta hold it down shift', hashtag: 'holditdown', note: 'Jedna osoba trzyma fort podczas nocnej zmiany.', kebabIdea: 'Nocne kręcenie mięsa z napisem, że reszta już dawno śpi.', query: 'someones gotta hold it down tiktok' },
        { title: 'Last-minute year recap cut', hashtag: 'yearrecap', note: 'Szybkie cięcia najlepszych momentów w rytm bitu.', kebabIdea: 'Montaż top wydawek i reakcji klientów z ostatnich miesięcy.', query: 'tiktok year recap trend' },
        { title: 'Calm vs kitchen chaos smash cut', hashtag: 'smashcut', note: 'Kontrast spokojnego startu i pełnego obłożenia.', kebabIdea: 'Spokojne „dzień dobry” i cięcie na szczyt przy sosach.', query: 'tiktok smash cut trend' },
        { title: 'Unfiltered prep check', hashtag: 'prepcheck', note: 'Surowe ujęcia bez filtrów i udawania.', kebabIdea: 'Pokaż prawdziwe krojenie mięsa i sosy bez lukru.', query: 'tiktok prep check trend' }
      ],
      sounds: [
        { title: 'Ain’t In LA – ADÉLA (edit)', tag: 'Meme Edit', searchQuery: 'Aint In LA ADELA tiktok sound', kebabIdea: 'Podłóż pod nocną zmianę i wydawanie boxów.' },
        { title: 'The End Of The World – SIENNA SPIRO', tag: 'Rising Audio', searchQuery: 'The End Of The World SIENNA SPIRO tiktok', kebabIdea: 'Zwolnienie na moment krojenia mięsa.' },
        { title: 'Podcast clip – mogging audio', tag: 'Original Sound', searchQuery: 'tiktok podcast meme audio', kebabIdea: 'Wejście zamówienia XXL na ladę.' },
        { title: 'My Moon My Man – FINNEAS', tag: 'Edit Audio', searchQuery: 'My Moon My Man FINNEAS tiktok', kebabIdea: 'Poranne otwarcie lokalu i para z rożna.' },
        { title: 'Sped-up arcade montage beat', tag: 'Sped Up', searchQuery: 'tiktok sped up montage sound', kebabIdea: 'Przyspieszone pakowanie zamówień na dowóz.' }
      ],
      dramas: [
        { id: 'WORLD-d-0', title: 'Spor twórców o algorytmy i zasięgi na FYP', sourceChannel: 'Reddit / Creators', sourceUrl: 'https://www.reddit.com/r/youtubedrama/', note: 'Dyskusje o nagłych spadkach zasięgów.', kebabIdea: '„Algorytm może spaść, ale kolejka po ostry sos trzyma się sama”.' },
        { id: 'WORLD-d-1', title: 'Kontrowersje wokół sponsorowanych recenzji jedzenia', sourceChannel: 'TikTok Gossip', sourceUrl: 'https://www.reddit.com/r/tiktokgossip/', note: 'Widzowie coraz mocniej sprawdzają autentyczność.', kebabIdea: 'Pokaż surowy test sosu bez montażu i cięć.' },
        { id: 'WORLD-d-2', title: 'Spór o kopiowanie formatów między montażystami', sourceChannel: 'PopCulture', sourceUrl: 'https://www.reddit.com/r/popculturechat/', note: 'Kłótnie o autorstwo szablonów wideo.', kebabIdea: '„Kradniemy tylko apetyt, nie cudze żarty”.' }
      ]
    };
  }
  return {
    trends: [
      { title: 'Ostatnia zmiana trzyma fort', hashtag: 'ostatniazmiana', note: 'Wszyscy na mieście, a ekipa domyka lokal.', kebabIdea: 'Ujęcie za ladą o 1:00 w nocy z podpisem o nocnej warcie.', query: 'tiktok polska nocna zmiana trend' },
      { title: 'Kontrast: kawiarnia vs ostry na grubym', hashtag: 'nagrubym', note: 'Zderzenie modnych póz z konkretnym jedzeniem.', kebabIdea: 'Ktoś pije matchę, a u nas leci mieszany + ekstra ostry.', query: 'tiktok polska jedzenie trend' },
      { title: '6 cięć do pierwszego kęsa', hashtag: 'pierwszykes', note: 'Szybkie cięcia pod rytm bez gadania.', kebabIdea: 'Bułka, mięso, sosy, zawinięcie, przekrój.', query: 'tiktok food cuts trend' },
      { title: '3 reakcje na „jaki sos?”', hashtag: 'jakisos', note: 'Rozbicie jednej decyzji na krótkie scenki.', kebabIdea: 'Łagodny, mieszany i ten, po którym nikt nie oddycha.', query: 'tiktok polska skecz sos' },
      { title: 'Porównanie gramatury na wadze', hashtag: 'gramatura', note: 'Konkretny dowód zamiast pustych haseł.', kebabIdea: 'Połóż box na wadze i pokaż zawartość od środka.', query: 'tiktok kebab waga' }
    ],
    sounds: [
      { title: 'Ain’t In LA – ADÉLA (PL edits)', tag: 'Trend Audio', searchQuery: 'Aint In LA ADELA tiktok sound', kebabIdea: 'Podłóż pod zamykanie lokalu.' },
      { title: 'The End Of The World – SIENNA SPIRO', tag: 'Viral Audio', searchQuery: 'The End Of The World SIENNA SPIRO tiktok', kebabIdea: 'Użyj przy teście najostrzejszego sosu.' },
      { title: 'My Moon My Man – FINNEAS', tag: 'Mood Audio', searchQuery: 'My Moon My Man FINNEAS tiktok', kebabIdea: 'Przygotowania przed otwarciem.' },
      { title: 'Sped-up kuchnia / pakowanie', tag: 'Rising Audio', searchQuery: 'tiktok sped up cooking sound', kebabIdea: 'Szybkie zawijanie na dowóz.' },
      { title: 'Podcast / komentarz meme audio', tag: 'Original Sound', searchQuery: 'tiktok polska mem audio', kebabIdea: 'Krótka riposta na komentarz klienta.' }
    ],
    dramas: [
      { id: 'PL-d-0', title: 'Commentary YT o aferach reklamowych twórców', sourceChannel: 'YouTube PL', sourceUrl: 'https://www.youtube.com/results?search_query=afera+reklamowa+youtube+pl', note: 'Kolejna fala dyskusji o oznaczaniu współprac.', kebabIdea: '„Jedyna współpraca u nas to sos czosnkowy z ostrym”.' },
      { id: 'PL-d-1', title: 'Napięcia przed galami freak fightów', sourceChannel: 'Social PL', sourceUrl: 'https://www.youtube.com/results?search_query=freak+fight+drama+pl', note: 'Gorące programy i wymiany zdań w sieci.', kebabIdea: '„U nas jedyne ważenie to box na ladzie”.' },
      { id: 'PL-d-2', title: 'Dyskusje o cenach na mieście i paragonach grozy', sourceChannel: 'Internet PL', sourceUrl: 'https://www.youtube.com/results?search_query=paragony+grozy+polska', note: 'Temat wracający przy każdej podwyżce.', kebabIdea: 'Pokaż dokładnie, co dostajesz w cenie i dlaczego.' }
    ]
  };
}

function padToCount(items, fallbackItems, count, mapper) {
  const clean = (Array.isArray(items) ? items : [])
    .filter((x) => x && String(x.title || '').trim() && !SLOP_RE.test(`${x.title} ${x.hashtag || ''} ${x.note || ''}`))
    .map(mapper);
  const out = dedupeByTitle(clean).slice(0, count);
  for (const fb of fallbackItems) {
    if (out.length >= count) break;
    const mapped = mapper(fb);
    if (!out.some((existing) => existing.title.toLowerCase() === mapped.title.toLowerCase())) {
      out.push(mapped);
    }
  }
  return out.slice(0, count);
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

  const isWorld = region === 'WORLD';
  const fb = fallbackPack(region);
  const apiKey = process.env.GEMINI_API_KEY;
  const hasLangSearch = Boolean(process.env.LANGSEARCH_API_KEY);

  const [trendA, trendB, soundA, soundB, dramaWeb] = hasLangSearch
    ? await Promise.all([
        langSearch(
          isWorld
            ? 'trending tiktok memes challenges formats december 2026'
            : 'trendy tiktok polska memy wyzwania grudzien 2026',
          { count: 8, freshness: 'oneWeek' }
        ),
        langSearch(
          isWorld
            ? 'knowyourmeme tiktok trend viral format 2026'
            : 'viral tiktok polska formaty hasztagi 2026',
          { count: 6, freshness: 'oneWeek' }
        ),
        langSearch(
          isWorld
            ? 'tokchart trending tiktok sounds viral audio 2026'
            : 'najpopularniejsze dzwieki tiktok polska audio 2026',
          { count: 8, freshness: 'oneWeek' }
        ),
        langSearch(
          isWorld
            ? 'tiktok viral sound remix meme audio 2026'
            : 'tiktok sound polska mem audio 2026',
          { count: 6, freshness: 'oneWeek' }
        ),
        langSearch(
          isWorld
            ? 'youtube tiktok creator drama controversy 2026'
            : 'afery dramy polski internet youtube commentary 2026',
          { count: 6, freshness: 'oneMonth' }
        )
      ])
    : [[], [], [], [], []];

  let parsed = null;
  let usedModel = null;
  let errors = [];

  if (apiKey) {
    const prompt = [
      `Jesteś kuratorem trendów TikToka dla Viral Kebab (${isWorld ? 'ŚWIAT' : 'POLSKA'}, dzień ${dayKey}).`,
      'Zwróć DOKŁADNIE: 5 trends, 5 sounds, 3 dramas w poprawnym JSON.',
      'Nie używaj ogólników ani fraz "in my world" / "w moim świecie" / "GRWM" / "Wes Anderson" / "relacje".',
      'Każdy trend ma mieć konkretny format/mem i kebabIdea (1 zdanie jak nagrać w lokalu).',
      'Każdy dźwięk ma mieć title, tag, searchQuery, kebabIdea.',
      'Każda drama ma mieć title, sourceChannel, sourceUrl, note, kebabIdea.',
      `Wyniki LangSearch trendy: ${JSON.stringify(dedupeByTitle([...trendA, ...trendB]).slice(0, 10))}`,
      `Wyniki LangSearch dźwięki: ${JSON.stringify(dedupeByTitle([...soundA, ...soundB]).slice(0, 10))}`,
      `Wyniki LangSearch dramy: ${JSON.stringify(dedupeByTitle(dramaWeb).slice(0, 8))}`,
      'JSON: {"trends":[{"title":"","hashtag":"","note":"","kebabIdea":"","query":""}],"sounds":[{"title":"","tag":"","searchQuery":"","kebabIdea":""}],"dramas":[{"title":"","sourceChannel":"","sourceUrl":"","note":"","kebabIdea":""}]}'
    ].join('\n');

    const result = await callGeminiWithFallback(apiKey, prompt);
    parsed = result.parsed;
    usedModel = result.model;
    errors = result.errors || [];
  }

  const trends = padToCount(parsed?.trends, fb.trends, 5, (t) => {
    const tag = slugHashtag(t.hashtag || t.query || t.title);
    return {
      title: String(t.title || '').trim(),
      hashtag: tag,
      note: String(t.note || '').trim(),
      kebabIdea: String(t.kebabIdea || '').trim(),
      query: String(t.query || `#${tag}`).trim(),
      tiktokTagUrl: `https://www.tiktok.com/tag/${tag}`
    };
  });

  const sounds = padToCount(parsed?.sounds, fb.sounds, 5, (s, i) => {
    const title = String(s.title || '').trim();
    const searchQuery = String(s.searchQuery || title).trim();
    return {
      id: `${region}-s-${i}`,
      title,
      tag: String(s.tag || (isWorld ? 'WORLD Audio' : 'PL Audio')).trim(),
      searchQuery,
      kebabIdea: String(s.kebabIdea || '').trim(),
      links: makeSoundLinks(searchQuery)
    };
  });

  const dramas = padToCount(parsed?.dramas, fb.dramas, 3, (d, i) => ({
    id: `${region}-d-${i}`,
    title: String(d.title || '').trim(),
    sourceChannel: String(d.sourceChannel || (isWorld ? 'Internet WORLD' : 'Internet PL')).trim(),
    sourceUrl: String(d.sourceUrl || '').trim(),
    note: String(d.note || '').trim(),
    kebabIdea: String(d.kebabIdea || d.safeTopic || '').trim()
  }));

  const payload = {
    region,
    source: usedModel ? (hasLangSearch ? `langsearch + ${usedModel}` : `gemini (${usedModel})`) : (hasLangSearch ? 'langsearch + fallback' : 'fallback'),
    updatedAt: new Date().toISOString(),
    nextRefreshAt: getNext6AMWarsawIso(),
    trends,
    sounds,
    dramas,
    ...(trends.length === 0 && errors.length ? { error: errors.join(' | ') } : {})
  };

  store[region] = { dayKey, payload };
  res.setHeader('Cache-Control', force ? 'no-store' : 'public, s-maxage=3600, stale-while-revalidate=86400');
  return res.status(200).json(payload);
}
