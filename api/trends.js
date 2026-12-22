const MODELS = [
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
    source: 'fallback',
    trends: isWorld
      ? [
          { title: 'Late-night POV cuts', note: 'Szybkie cięcia nocą — łatwe do przełożenia na wydawkę.', query: 'late night pov tiktok trend' },
          { title: 'Year-in-review receipts', note: 'Podsumowanie roku w liczbach — pod wagę, sosy i kolejki.', query: 'tiktok year in review trend' },
          { title: 'Before / After texture', note: 'Kontrast przed i po — idealny pod lawasz i box.', query: 'before after food tiktok trend' },
          { title: 'Looping sound transitions', note: 'Zapętlone wejście w kadr bez pauzy.', query: 'tiktok loop transition' },
          { title: 'Unpopular opinion card', note: 'Krótka teza wywołująca komentarze pod rolką.', query: 'unpopular opinion tiktok trend' }
        ]
      : [
          { title: 'Podsumowanie roku w 7 sekund', note: 'Szybkie ujęcia z lokalu pod koniec roku.', query: 'polski tiktok podsumowanie roku' },
          { title: 'POV „ostatnie zamówienie”', note: 'Klimat nocnego powrotu i głodu.', query: 'polski tiktok pov noc' },
          { title: 'Test 1 vs 10', note: 'Skala ostrości lub dodatków w prostym montażu.', query: 'tiktok test skala polska' },
          { title: 'Reakcja na komentarz z dołu', note: 'Odpowiedź wideo na najczęstszy zarzut.', query: 'tiktok odpowiedz na komentarz' },
          { title: 'Nocny przejazd pod dźwięk', note: 'Światła miasta i szybkie cięcie na bułkę.', query: 'nocny tiktok polska' }
        ],
    sounds: isWorld
      ? [
          { id: 'w-1', title: 'Rockin’ Around The Christmas Tree', tag: 'Holiday / Global', links: makeSoundLinks('Rockin Around The Christmas Tree') },
          { id: 'w-2', title: 'My Moon My Man (FINNEAS)', tag: 'Mood / Global', links: makeSoundLinks('FINNEAS My Moon My Man') },
          { id: 'w-3', title: 'Babydoll (Jamie Miller)', tag: 'Dance / Global', links: makeSoundLinks('Jamie Miller Babydoll') },
          { id: 'w-4', title: 'The One That Got Away', tag: 'Throwback / Global', links: makeSoundLinks('Katy Perry The One That Got Away') },
          { id: 'w-5', title: 'Midnight Sun (Zara Larsson)', tag: 'Pop / Global', links: makeSoundLinks('Zara Larsson Midnight Sun') }
        ]
      : [
          { id: 'p-1', title: 'Flower in a Hurricane', tag: 'Top PL', links: makeSoundLinks('Flower in a Hurricane') },
          { id: 'p-2', title: '5 malin (Mata)', tag: 'Top PL', links: makeSoundLinks('Mata 5 malin') },
          { id: 'p-3', title: 'Babydoll (Jamie Miller)', tag: 'Trend PL', links: makeSoundLinks('Jamie Miller Babydoll') },
          { id: 'p-4', title: 'The One That Got Away', tag: 'Nostalgia PL', links: makeSoundLinks('Katy Perry The One That Got Away') },
          { id: 'p-5', title: 'Midnight Sun (Zara Larsson)', tag: 'Pop PL', links: makeSoundLinks('Zara Larsson Midnight Sun') }
        ],
    dramas: isWorld
      ? [
          {
            id: 'dw-1',
            title: 'Oświadczenia marek po wpadkach w sieci',
            note: 'Twórcy i internauci punktują sztywne PR-owe przeprosiny.',
            safeTopic: 'Parodia korpo-przeprosin za zbyt ostry sos: zero lania wody, dokładamy jogurt.'
          },
          {
            id: 'dw-2',
            title: 'Spory o „prawdziwość” kadrów i AI',
            note: 'Dyskusje o podkręcaniu zdjęć i filtrach w socialach.',
            safeTopic: 'Dystans do podkręcania fotek: u nas na zdjęciu i na tacce jest ten sam rozmiar.'
          },
          {
            id: 'dw-3',
            title: 'Wojny o algorytm i rage-bait',
            note: 'Komentarze, że sztuczne kłótnie już nie niosą tak jak kiedyś.',
            safeTopic: 'Komentarz w stylu YT: zamiast sztucznej dramy lepiej pokazać prawdziwy ruch na kuchni.'
          }
        ]
      : [
          {
            id: 'dp-1',
            title: 'Komentarzowe wojenki twórców o „rzetelność”',
            note: 'Kolejna odsłona internetowych rozliczeń i screenów w stylu YT.',
            safeTopic: 'Dystans do „śledztw z TikToka”: jedyny audyt u nas to waga porcji i temperatura.'
          },
          {
            id: 'dp-2',
            title: 'Spory o regulaminy, cenniki i „ukryte haczyki”',
            note: 'Internauci prześwietlają drobny druk u marek i organizatorów.',
            safeTopic: 'Żart z drobnego druku: u nas gwiazdka oznacza tylko extra mięso albo ostrość.'
          },
          {
            id: 'dp-3',
            title: 'Odklejki w komentarzach pod viralowymi recenzjami',
            note: 'Komentarze „ekspertów”, którzy nie byli na miejscu, ale wiedzą lepiej.',
            safeTopic: 'Komentarz w stylu Konopa/Gimpera: recenzja z kanapy vs prawdziwa kolejka o 1:00.'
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
            generationConfig: { temperature: 0.55 }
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
  let payload = {
    ...base,
    updatedAt: new Date().toISOString(),
    nextRefreshAt: getNext6AMWarsawIso()
  };

  if (apiKey) {
    const scope = region === 'WORLD'
      ? 'globalnym internecie i światowym TikToku'
      : 'polskim internecie i polskim TikToku';

    const prompt = [
      `Zbierz aktualne dane dla ${scope} (grudzień 2026) — KAŻDA pozycja musi mieć praktyczny zaczep pod social media lokalu typu kebab (nocne POV, kolejki, ceny, ostrość, dystans, memy).`,
      'Zwróć WYŁĄCZNIE poprawny JSON bez markdownu:',
      '{"trends":[{"title":"","note":"","query":""}],"sounds":[{"title":"","tag":"","query":""}],"dramas":[{"title":"","note":"","safeTopic":""}]}',
      'Wymagania:',
      '- trends: dokładnie 5 trendów/formatów wideo, które da się zaadaptować na TikToka Viral Kebab.',
      '- sounds: dokładnie 5 popularnych dźwięków/piosenek.',
      '- dramas: dokładnie 3 głośne afery/dramy w stylu polskiego komentarza YT (jak Konopskyy / Gimper), w "safeTopic" konkretny bezpieczny kąt pod Viral Kebab (zero hejtu, pomówień i ryzyka cancela).'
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
        dramas: (dramas.length ? dramas : base.dramas).map((d, i) => ({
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

  res.setHeader('Cache-Control', 'public, s-maxage=3600, stale-while-revalidate=86400');
  return res.status(200).json(payload);
}
