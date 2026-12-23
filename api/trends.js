const MODELS = [
  'gemini-4-hydrogen',
  'gemini-3.8-flash',
  'gemini-3.6-flash',
  'gemini-3.5-flash-lite',
  'gemini-3.1-flash-lite'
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
  const d = parts.find((p) => p.type === 'day')?.value || '22';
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
    tiktokApp: `snssdk1233://search?keyword=${q}`,
    tiktokWeb: `https://www.tiktok.com/search?q=${q}`,
    youtube: `https://www.youtube.com/results?search_query=${q}`,
    spotify: `https://open.spotify.com/search/${q}`
  };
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
            note: '3 klipy jeden pod drugim: jak reaguje chłopiec, mężczyzna i... kebab. Idealne wprost pod Viral Kebab.',
            query: 'boy man kebab tiktok trend'
          },
          {
            title: 'Someone’s gotta hold it down',
            note: 'Inni są na evencie, a jedna osoba trzyma fort (ostatnia zmiana / nocna kuchnia). Dźwięk: Ain’t In LA – ADÉLA.',
            query: 'someones gotta hold it down aint in la'
          },
          {
            title: 'I feel like I haven’t done much this year',
            note: 'Tekst na start, a potem szybki montaż osiągnięć miesiąc po miesiącu z całego 2026.',
            query: 'i feel like i havent done much this year tiktok'
          },
          {
            title: 'Famous (I’m the One) – kontrast',
            note: 'Ktoś udaje spokojnego, a potem cięcie na stare nagranie / chaos na kuchni.',
            query: 'famous im the one tiktok trend'
          },
          {
            title: 'Wabi-sabi (drobne niedoskonałości)',
            note: 'Celebrowanie niedoskonałości zamiast idealnego kadru — krzywy lawasz, który i tak schodzi w 30 sekund.',
            query: 'wabi sabi tiktok trend'
          }
        ]
      : [
          {
            title: 'Trend „Someone’s gotta hold it down”',
            note: 'Wszyscy poszli na imprezę, a Ty trzymasz fort na zmianie w lokalu. Dźwięk: Ain’t In LA – ADÉLA.',
            query: 'someones gotta hold it down tiktok'
          },
          {
            title: 'Trend „How different our lives are”',
            note: 'Kontrast: ktoś wsiada do samolotu, a ktoś kręci mięso na nocnej zmianie. Zero narzekania, czysty klimat.',
            query: 'how different our lives are tiktok'
          },
          {
            title: '„Everything Hallelujah” (6–8 cięć)',
            note: 'Szybkie cięcia pod rytm słowa „hallelujah” — poranek, pierwsza bułka, sos, wydawka.',
            query: 'everything hallelujah tiktok trend'
          },
          {
            title: 'Trend „Boy, Man, Kebab”',
            note: '3 pionowe panele reakcji (chłopiec / mężczyzna / kebab) — darmowy strzał pod viral dla lokalu.',
            query: 'boy man kebab tiktok'
          },
          {
            title: '„We felt the mog all the way across the gym”',
            note: 'Wirusowe audio pod memy o „zdominowaniu” konkurencji rozmiarem lub jakością porcji.',
            query: 'we felt the mog tiktok audio'
          }
        ],
    sounds: isWorld
      ? [
          { id: 'w-1', title: 'We Wish you a Merry Christmas (cover) – neozilla', tag: '+50K / dzień', links: makeSoundLinks('We Wish you a Merry Christmas neozilla') },
          { id: 'w-2', title: 'The End Of The World – SIENNA SPIRO', tag: 'Avengers: Doomsday', links: makeSoundLinks('The End Of The World SIENNA SPIRO') },
          { id: 'w-3', title: 'Rockin’ Around The Christmas Tree – Brenda Lee', tag: 'Holiday Top', links: makeSoundLinks('Rockin Around The Christmas Tree Brenda Lee') },
          { id: 'w-4', title: 'My Moon My Man – FINNEAS', tag: 'Cover Viral', links: makeSoundLinks('My Moon My Man FINNEAS') },
          { id: 'w-5', title: 'Christmas Bells – Lil New Prophet', tag: 'Commercial Safe', links: makeSoundLinks('Christmas Bells Lil New Prophet') }
        ]
      : [
          { id: 'p-1', title: 'Ain’t In LA – ADÉLA', tag: 'Trend Hold It Down', links: makeSoundLinks('Aint In LA ADELA') },
          { id: 'p-2', title: 'We Wish you a Merry Christmas – neozilla', tag: 'Top Święta', links: makeSoundLinks('We Wish you a Merry Christmas neozilla') },
          { id: 'p-3', title: 'The End Of The World – SIENNA SPIRO', tag: 'Viral Audio', links: makeSoundLinks('The End Of The World SIENNA SPIRO') },
          { id: 'p-4', title: 'My Moon My Man – FINNEAS', tag: 'Mood PL', links: makeSoundLinks('My Moon My Man FINNEAS') },
          { id: 'p-5', title: 'Kung Fu Fighting', tag: 'Meme Trend', links: makeSoundLinks('Kung Fu Fighting tiktok trend') }
        ],
    dramas: isWorld
      ? [
          {
            id: 'dw-1',
            title: 'Trend audio „we felt the mog” (Clavicular)',
            note: 'Wirusowy klip z podcastu o „moggingu” wywołujący memy i dyskusje w sieci.',
            safeTopic: 'Żartobliwy kąt dla Viral Kebab: kiedy nasz kebab wchodzi na ladę i „mogguje” konkurencję samą wagą.'
          },
          {
            id: 'dw-2',
            title: 'Szał na Avengers: Doomsday i audio SIENNA SPIRO',
            note: 'Dyskusje fanów i zalew edytów pod „The End Of The World”.',
            safeTopic: 'Dramatyczny montaż w stylu zwiastuna: „Koniec świata? Nie, po prostu zamknęliśmy kuchnię o 2:00”.'
          },
          {
            id: 'dw-3',
            title: 'Fala memów „Boy, Man, Kebab”',
            note: 'Światowy format 3-panelowych reakcji na sytuacje konfliktowe.',
            safeTopic: 'Wrzuć własną wersję z lokalu: jak reaguje klient głodny, wściekły i po pierwszym gryzie.'
          }
        ]
      : [
          {
            id: 'dp-1',
            title: 'Konopskyy wezwany za promowanie kasyn & Gimper przed sądem',
            note: 'Głośny temat z grudnia 2026: wezwania sądowe w sprawach promowania hazardu i dawnych loterii.',
            safeTopic: 'Bezpieczny żart z dystansem (zero oskarżeń): „Jedyny hazard u nas to jak bierzesz najostrzejszy sos bez jogurtu”.'
          },
          {
            id: 'dp-2',
            title: 'Oskarżenia Sandry Staniszewskiej wobec Denisa Załęckiego',
            note: 'Głośna drama ze świata freak fightów, którą żyje polski internet w grudniu 2026.',
            safeTopic: 'Neutralny mem bez wchodzenia w prywatne brudy: „U nas jedyne dramy są o to, czy brać mieszany czy ostry”.'
          },
          {
            id: 'dp-3',
            title: 'Wycieki danych (Vienna Life / biznes.gov.pl / Autopay)',
            note: 'Grudniowa fala cyberataków i ostrzeżeń o wyciekach PESEL-i i kart w Polsce.',
            safeTopic: 'Lekki hook z dystansem: „Nie potrzebujemy Twojego PESEL-u ani maila — wystarczy, że powiesz czy na cienkim czy na grubym”.'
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
            tools: [{ google_search: {} }],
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
  let payload = {
    ...base,
    updatedAt: new Date().toISOString(),
    nextRefreshAt: getNext6AMWarsawIso()
  };

  if (apiKey) {
    const scope = region === 'WORLD'
      ? 'globalnym TikToku i światowym internecie'
      : 'polskim TikToku i polskim internecie (w tym afery w stylu Konopskyy / Gimper / freak fighty)';

    const prompt = [
      `Wyszukaj PRAWDZIWE, aktualne trendy, dźwięki i afery na ${scope} na dzień ${dayKey} (grudzień 2026).`,
      'NIE zmyślaj fikcyjnych dram ani ogólników. Każdy wynik musi odnosić się do realnego, obecnego teraz trendu, piosenki lub afery, a następnie mieć dopisane jak to wykorzystać w social mediach lokalu Viral Kebab.',
      'Zwróć WYŁĄCZNIE poprawny JSON:',
      '{"trends":[{"title":"","note":"","query":""}],"sounds":[{"title":"","tag":"","query":""}],"dramas":[{"title":"","note":"","safeTopic":""}]}',
      'Wymagania:',
      '- trends: dokładnie 5 prawdziwych trendów TikTokowych (w "note" napisz na czym polega + krótko jak podpiąć pod Viral Kebab).',
      '- sounds: dokładnie 5 prawdziwych viralowych piosenek/dźwięków.',
      '- dramas: dokładnie 3 prawdziwe aktualne afery/dramy (w "safeTopic" konkretny, bezpieczny kąt na TikToka dla Viral Kebab bez hejtu i pomówień).'
    ].join('\n');

    const result = await callGeminiWithFallback(apiKey, prompt);
    const parsed = result.parsed;
    const trends = Array.isArray(parsed?.trends) ? parsed.trends.slice(0, 5) : [];
    const sounds = Array.isArray(parsed?.sounds) ? parsed.sounds.slice(0, 5) : [];
    const dramas = Array.isArray(parsed?.dramas) ? parsed.dramas.slice(0, 3) : [];

    if (trends.length && sounds.length) {
      payload = {
        region,
        source: `gemini-search (${result.model})`,
        updatedAt: new Date().toISOString(),
        nextRefreshAt: getNext6AMWarsawIso(),
        trends: trends.map((t) => ({
          title: String(t.title || '').trim(),
          note: String(t.note || '').trim(),
          query: String(t.query || t.title || '').trim()
        })),
        sounds: sounds.map((s, i) => ({
          id: `${region}-s-${i}`,
          title: String(s.title || '').trim(),
          tag: String(s.tag || region).trim(),
          links: makeSoundLinks(s.query || s.title || 'tiktok')
        })),
        dramas: dramas.map((d, i) => ({
          id: `${region}-d-${i}`,
          title: String(d.title || '').trim(),
          note: String(d.note || '').trim(),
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
