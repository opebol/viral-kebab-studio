const MODEL = 'gemini-2.5-flash';

// Cache w pamięci instancji serverless (wspólny dla trends, sounds i dramas)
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

  // Przybliżenie UTC dla 06:00 CET/CEST; dla precyzji używamy offsetu z Intl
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
          { title: 'Year-in-review month montages', note: 'Szybkie cięcia podsumowujące rok.', query: 'tiktok year in review 2026' },
          { title: 'GTA VI hype & night edits', note: 'Klimatyczne przejścia i ujęcia nocą.', query: 'gta 6 tiktok trend' },
          { title: 'Two-step & outfit cuts', note: 'Proste przejścia w ruchu.', query: 'tiktok outfit transition' },
          { title: 'Nostalgia throwback loops', note: 'Powroty do starszych hitów.', query: 'tiktok nostalgia trend 2026' },
          { title: 'POV contrast hooks', note: 'Zderzenie dwóch skrajnych sytuacji.', query: 'tiktok pov trend' }
        ]
      : [
          { title: 'Podsumowania roku w rolkach', note: 'Montaże najważniejszych momentów z 2026.', query: 'polski tiktok podsumowanie roku 2026' },
          { title: 'Muzyka i edity z GTA VI', note: 'Wysoka rozpoznawalność w końcówce roku.', query: 'flower in a hurricane tiktok' },
          { title: 'Krótkie POV z miasta', note: 'Naturalne ujęcia bez scenariusza.', query: 'polski tiktok pov' },
          { title: 'Nostalgiczne powroty', note: 'Stare numery w nowych montażach.', query: 'polski tiktok nostalgia' },
          { title: 'Szybkie porównania 1 vs 2', note: 'Czytelne zestawienia w 3 sekundy.', query: 'tiktok porownanie polska' }
        ],
    sounds: isWorld
      ? [
          { id: 'w-1', title: 'Rockin’ Around The Christmas Tree', tag: 'Holiday / Global', links: makeSoundLinks('Rockin Around The Christmas Tree') },
          { id: 'w-2', title: 'My Moon My Man (FINNEAS)', tag: 'Mood / Global', links: makeSoundLinks('FINNEAS My Moon My Man') },
          { id: 'w-3', title: 'Babydoll (Jamie Miller)', tag: 'Dance / Global', links: makeSoundLinks('Jamie Miller Babydoll') },
          { id: 'w-4', title: 'The One That Got Away', tag: 'Throwback / Global', links: makeSoundLinks('Katy Perry The One That Got Away') },
          { id: 'w-5', title: 'My Starlight Angel', tag: 'Viral / Global', links: makeSoundLinks('Martina Beckley My Starlight Angel') }
        ]
      : [
          { id: 'p-1', title: 'Flower in a Hurricane', tag: 'Top PL', links: makeSoundLinks('Flower in a Hurricane Justice') },
          { id: 'p-2', title: '5 malin (Mata)', tag: 'Top PL', links: makeSoundLinks('Mata 5 malin') },
          { id: 'p-3', title: 'Babydoll (Jamie Miller)', tag: 'Trend PL', links: makeSoundLinks('Jamie Miller Babydoll') },
          { id: 'p-4', title: 'The One That Got Away', tag: 'Nostalgia PL', links: makeSoundLinks('Katy Perry The One That Got Away') },
          { id: 'p-5', title: 'Midnight Sun (Zara Larsson)', tag: 'Pop PL', links: makeSoundLinks('Zara Larsson Midnight Sun') }
        ],
    dramas: isWorld
      ? [
          {
            id: 'dw-1',
            title: 'Kryzysy ambasadorskie i reakcje marek',
            note: 'Spory o tempo oświadczeń i wycofywanie kampanii po wpisach w sieci.',
            safeTopic: 'Dystans do PR-owych wpadek: u nas komunikacja jest prosta — świeże, ciepłe, na czas.'
          },
          {
            id: 'dw-2',
            title: 'Weryfikacja treści AI w socialach',
            note: 'Dyskusje o tym, co jest prawdziwym kadrem, a co generatem.',
            safeTopic: 'Żart o autentyczności: zero AI w bułce, wszystko kręcone na żywo.'
          },
          {
            id: 'dw-3',
            title: 'Zmęczenie algorytmem i „rage baitem”',
            note: 'Twórcy komentują spadek zasięgów przy sztucznych kontrowersjach.',
            safeTopic: 'Lekki komentarz do algorytmu: zamiast krzyczeć w sieci, lepiej zrobić porządną porcję.'
          }
        ]
      : [
          {
            id: 'dp-1',
            title: 'Zamieszanie wokół preselekcji i regulaminów',
            note: 'Internetowe dyskusje o procedurach, terminach i decyzjach komisji.',
            safeTopic: 'Żartobliwy dystans do regulaminów: u nas liczy się tylko czas wydania i sos.'
          },
          {
            id: 'dp-2',
            title: 'Spory o obsady i powroty w kultowych tytułach',
            note: 'Komentarze fanów i twórców wokół zmian w znanych markach.',
            safeTopic: 'Lekki komentarz o zmianach składu: rotacja bywa głośna, ale klasyk musi się obronić.'
          },
          {
            id: 'dp-3',
            title: 'Fala ostrzeżeń o bezpieczeństwie w sieci',
            note: 'Głośne komunikaty o wyciekach i fałszywych wiadomościach.',
            safeTopic: 'Bezpieczny hook edukacyjno-humorystyczny: uważaj na podejrzane linki, nie na ostre sosy.'
          }
        ]
  };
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
      `Zbierz aktualne dane dla ${scope} (grudzień 2026) — ZERO nawiązań do kebabów czy gastronomii.`,
      'Zwróć WYŁĄCZNIE poprawny JSON bez markdownu:',
      '{"trends":[{"title":"","note":"","query":""}],"sounds":[{"title":"","tag":"","query":""}],"dramas":[{"title":"","note":"","safeTopic":""}]}',
      'Wymagania:',
      '- trends: dokładnie 5 aktualnych trendów/formatów wideo.',
      '- sounds: dokładnie 5 popularnych piosenek lub dźwięków.',
      '- dramas: dokładnie 3 głośne afery/dramy w stylu polskiego YouTube-komentarza (jak Konopskyy / Gimper): twórcy, sponsorzy, regulaminy, odklejki, kulisy branży. W "note" krótko o co chodzi, w "safeTopic" konkretny kąt na TikToka dla Viral Kebab (dystans, mem, porównanie do lokalu — zero hejtu i pomówień).'
    ].join('\n');

    try {
      const response = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent?key=${encodeURIComponent(apiKey)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            tools: [{ google_search: {} }],
            contents: [{ parts: [{ text: prompt }] }],
            generationConfig: { temperature: 0.5 }
          })
        }
      );
      const data = await response.json().catch(() => ({}));
      const raw = data?.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('') || '';
      const match = raw.match(/\{[\s\S]*\}/);

      if (response.ok && match) {
        const parsed = JSON.parse(match[0]);
        const trends = Array.isArray(parsed.trends) ? parsed.trends.slice(0, 5) : [];
        const sounds = Array.isArray(parsed.sounds) ? parsed.sounds.slice(0, 5) : [];
        const dramas = Array.isArray(parsed.dramas) ? parsed.dramas.slice(0, 3) : [];

        if (trends.length && sounds.length) {
          payload = {
            region,
            source: `gemini-search (${MODEL})`,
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
        }
      }
    } catch {
      // zostaje fallbackData z aktualnymi znacznikami czasu
    }
  }

  store[region] = { dayKey, payload };
  res.setHeader('Cache-Control', 'public, s-maxage=3600, stale-while-revalidate=86400');
  return res.status(200).json(payload);
}
