const TTL_MS = 24 * 60 * 60 * 1000;
const cache = {
  PL: { expiresAt: 0, payload: null },
  WORLD: { expiresAt: 0, payload: null }
};

const MODEL = 'gemini-2.5-flash';

function makeLinks(query) {
  const q = encodeURIComponent(query);
  return {
    tiktok: `https://www.tiktok.com/search?q=${q}`,
    youtube: `https://www.youtube.com/results?search_query=${q}`,
    spotify: `https://open.spotify.com/search/${q}`
  };
}

function fallbackTrends(region) {
  const isWorld = region === 'WORLD';
  return {
    updatedAt: new Date().toISOString(),
    region,
    source: 'fallback-verified',
    trends: isWorld
      ? [
          {
            title: 'GTA 6 / Vice City edits & clips',
            note: 'Montaże, porównania i nocne przejścia inspirowane premierowym hajpem wokół GTA VI.',
            query: 'GTA 6 tiktok trend'
          },
          {
            title: 'Year-in-review montages',
            note: 'Szybkie cięcia miesiąc po miesiącu z podsumowaniem roku i zmian.',
            query: 'tiktok year in review trend'
          },
          {
            title: 'Escalator / motion outfit transitions',
            note: 'Cięcia w ruchu bez zatrzymywania kadru.',
            query: 'tiktok escalator outfit change'
          }
        ]
      : [
          {
            title: 'Muzyka i edity z GTA VI / końcówki 2026',
            note: 'Jedne z najgłośniejszych dźwięków i klipów w polskim feedzie.',
            query: 'Flower in a Hurricane Justice tiktok'
          },
          {
            title: '„Someone’s gotta hold it down”',
            note: 'Krótkie ujęcia „ktoś musi pilnować posterunku”, gdy inni wyjechali lub imprezują.',
            query: 'Aint In LA ADELA tiktok'
          },
          {
            title: 'Kontrasty życia / podsumowania roku',
            note: 'Zestawienia dwóch skrajnych sytuacji albo szybkiego progresu z całego roku.',
            query: 'polski tiktok trendy grudzien 2026'
          }
        ],
    sounds: isWorld
      ? [
          {
            id: 'w-raindance',
            title: 'Dave feat. Tems — Raindance',
            tag: 'Global · TikTok / charts',
            links: makeLinks('Dave Tems Raindance')
          },
          {
            id: 'w-rockin',
            title: 'Brenda Lee — Rockin’ Around The Christmas Tree',
            tag: 'Global · Sezonowe',
            links: makeLinks('Brenda Lee Rockin Around The Christmas Tree')
          },
          {
            id: 'w-moon',
            title: 'FINNEAS — My Moon My Man',
            tag: 'Global · Edity / nastrój',
            links: makeLinks('FINNEAS My Moon My Man')
          }
        ]
      : [
          {
            id: 'pl-flower',
            title: 'Justice, Tame Impala, SZA — Flower in a Hurricane',
            tag: 'PL · Top dźwięk',
            links: makeLinks('Justice Flower in a Hurricane')
          },
          {
            id: 'pl-adela',
            title: 'ADÉLA — Ain’t In LA',
            tag: 'PL · Trend dźwiękowy',
            links: makeLinks('ADELA Aint In LA')
          },
          {
            id: 'pl-maliny',
            title: 'Mata — 5 malin',
            tag: 'PL · Nostalgia / recap',
            links: makeLinks('Mata 5 malin')
          }
        ]
  };
}

export default async function handler(req, res) {
  const region = String(req.query?.region || 'PL').toUpperCase() === 'WORLD' ? 'WORLD' : 'PL';
  const force = req.query?.force === '1';

  const existing = cache[region];
  if (!force && existing.payload && Date.now() < existing.expiresAt) {
    res.setHeader('Cache-Control', 'public, s-maxage=86400, stale-while-revalidate=3600');
    return res.status(200).json(existing.payload);
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return res.status(200).json(fallbackTrends(region));
  }

  const scope = region === 'WORLD'
    ? 'globalnym internecie i światowym TikToku'
    : 'polskim internecie i polskim TikToku';

  const prompt = [
    `Podaj aktualne trendy internetowe, memy, formaty wideo oraz popularne piosenki/dźwięki na ${scope} (grudzień 2026).`,
    'NIE nawiązuj do kebabów, gastronomii ani żadnego konkretnego lokalu.',
    'Zwróć WYŁĄCZNIE poprawny JSON bez markdownu:',
    '{"trends":[{"title":"...","note":"...","query":"..."}],"sounds":[{"id":"...","title":"...","tag":"...","query":"..."}]}',
    'Daj 4 trendy i 4 piosenki/dźwięki.'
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
          generationConfig: { temperature: 0.7 }
        })
      }
    );

    const data = await response.json().catch(() => ({}));
    const rawText = data?.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('') || '';
    const match = rawText.match(/\{[\s\S]*\}/);

    if (response.ok && match) {
      const parsed = JSON.parse(match[0]);
      if (Array.isArray(parsed.trends) && parsed.trends.length) {
        const sounds = (Array.isArray(parsed.sounds) ? parsed.sounds : []).slice(0, 5).map((s, i) => ({
          id: s.id || `${region}-s-${i}`,
          title: s.title || 'Dźwięk TikTok',
          tag: s.tag || (region === 'WORLD' ? 'Świat' : 'Polska'),
          links: makeLinks(s.query || s.title || 'tiktok sound')
        }));

        const payload = {
          updatedAt: new Date().toISOString(),
          region,
          source: `gemini-search (${MODEL})`,
          trends: parsed.trends.slice(0, 5).map((t) => ({
            title: t.title,
            note: t.note,
            query: t.query || t.title
          })),
          sounds: sounds.length ? sounds : fallbackTrends(region).sounds
        };

        cache[region] = { expiresAt: Date.now() + TTL_MS, payload };
        res.setHeader('Cache-Control', 'public, s-maxage=86400, stale-while-revalidate=3600');
        return res.status(200).json(payload);
      }
    }
  } catch {
    // fallback niżej
  }

  return res.status(200).json(fallbackTrends(region));
}
