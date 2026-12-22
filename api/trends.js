const TTL_MS = 24 * 60 * 60 * 1000;
const cache = {
  PL: { expiresAt: 0, payload: null },
  WORLD: { expiresAt: 0, payload: null }
};

const MODEL = 'gemini-2.5-flash';

function makeSoundLinks(query) {
  const q = encodeURIComponent(query);
  return {
    tiktokApp: `snssdk1233://search?keyword=${q}`,
    tiktokWeb: `https://www.tiktok.com/search?q=${q}`,
    youtube: `https://www.youtube.com/results?search_query=${q}`,
    spotify: `https://open.spotify.com/search/${q}`
  };
}

function fallbackPayload(region) {
  const isWorld = region === 'WORLD';
  return {
    updatedAt: new Date().toISOString(),
    region,
    source: 'fallback',
    trends: isWorld
      ? [
          { title: 'GTA 6 / Vice City clips', note: 'Montaże i nocne przejścia.', query: 'GTA 6 tiktok trend' },
          { title: 'Year in review', note: 'Podsumowanie roku w szybkich cięciach.', query: 'tiktok year in review' },
          { title: 'Motion outfit cuts', note: 'Przejścia w ruchu bez pauzy.', query: 'tiktok outfit transition' },
          { title: 'POV contrast', note: 'Dwie skrajne reakcje w 3 sekundy.', query: 'tiktok pov contrast' },
          { title: 'Sound-on loops', note: 'Zapętlone ujęcia z mocnym dźwiękiem.', query: 'tiktok loop trend' }
        ]
      : [
          { title: 'Podsumowania roku i recapy', note: 'Szybkie montaże z ostatnich miesięcy.', query: 'polski tiktok podsumowanie roku' },
          { title: 'Krótkie POV z pracy/miasta', note: 'Naturalne ujęcia bez udawania.', query: 'polski tiktok pov' },
          { title: 'Edity z gier i popkultury', note: 'Szybkie cięcia pod bas.', query: 'tiktok edit polska' },
          { title: 'Rozmówki na kanapie', note: 'Krótkie spięcia zdań i puenta.', query: 'tiktok rozmowa polska' },
          { title: 'Nocne przejazdy', note: 'Światła miasta i klimat.', query: 'nocny tiktok polska' }
        ],
    sounds: isWorld
      ? [
          { id: 'w1', title: 'Raindance — Dave & Tems', tag: 'Global', links: makeSoundLinks('Dave Tems Raindance') },
          { id: 'w2', title: 'Rockin’ Around The Christmas Tree', tag: 'Global', links: makeSoundLinks('Rockin Around The Christmas Tree') },
          { id: 'w3', title: 'My Moon My Man — FINNEAS', tag: 'Global', links: makeSoundLinks('FINNEAS My Moon My Man') },
          { id: 'w4', title: 'Trend remix #1', tag: 'Global', links: makeSoundLinks('tiktok viral sound 2026') },
          { id: 'w5', title: 'Trend remix #2', tag: 'Global', links: makeSoundLinks('tiktok audio trend') }
        ]
      : [
          { id: 'p1', title: 'Flower in a Hurricane', tag: 'PL', links: makeSoundLinks('Flower in a Hurricane') },
          { id: 'p2', title: 'Ain’t In LA — ADÉLA', tag: 'PL', links: makeSoundLinks('ADELA Aint In LA') },
          { id: 'p3', title: '5 malin — Mata', tag: 'PL', links: makeSoundLinks('Mata 5 malin') },
          { id: 'p4', title: 'Polski TikTok mix #1', tag: 'PL', links: makeSoundLinks('polski tiktok dzwiek 2026') },
          { id: 'p5', title: 'Polski TikTok mix #2', tag: 'PL', links: makeSoundLinks('viral sound polska') }
        ],
    dramas: [
      {
        id: 'd-wosp',
        title: 'Spór wokół WOŚP i Krzysztofa Stanowskiego',
        note: 'Głośna wymiana zdań w sieci o zbiórkach i komentarzach twórców.',
        safeTopic: 'Komentarz w stylu internetowych dram: my nie robimy zbiórek ani wojenek, tylko kręcimy sosy.'
      },
      {
        id: 'd-makowski',
        title: 'Kontrowersje wokół MakowskiMusic i kotów',
        note: 'Internetowe dyskusje i memy o zwierzętach w kadrze.',
        safeTopic: 'Żartobliwy dystans do dram o zwierzętach: u nas jedyny drapieżnik to głodny klient po północy.'
      },
      {
        id: 'd-trybunal',
        title: 'Napięcia wokół instytucji i Trybunału',
        note: 'Publicystyczne spięcia przenoszone na memy i rolki.',
        safeTopic: 'Neutralny żart o kolejkach i „posiedzeniach”: jedyny wyrok u nas to ostrość sosu.'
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
  const base = fallbackPayload(region);
  if (!apiKey) return res.status(200).json(base);

  const scope = region === 'WORLD' ? 'światowym TikToku i internecie' : 'polskim TikToku i internecie';
  const prompt = [
    `Podaj aktualne trendy na ${scope} (grudzień 2026) — bez nawiązań do kebabów.`,
    'Zwróć WYŁĄCZNIE JSON:',
    '{"trends":[{"title":"","note":"","query":""}],"sounds":[{"title":"","tag":"","query":""}],"dramas":[{"title":"","note":"","safeTopic":""}]}',
    'Dokładnie 5 pozycji w "trends", 5 w "sounds", 3 w "dramas" (w stylu polskiego komentarza internetowego, bez hejtu i pomówień).'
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
          generationConfig: { temperature: 0.6 }
        })
      }
    );
    const data = await response.json().catch(() => ({}));
    const raw = data?.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('') || '';
    const match = raw.match(/\{[\s\S]*\}/);
    if (response.ok && match) {
      const parsed = JSON.parse(match[0]);
      const payload = {
        updatedAt: new Date().toISOString(),
        region,
        source: `gemini-search (${MODEL})`,
        trends: (parsed.trends || []).slice(0, 5),
        sounds: (parsed.sounds || []).slice(0, 5).map((s, i) => ({
          id: `${region}-s-${i}`,
          title: s.title || base.sounds[i]?.title || 'Dźwięk',
          tag: s.tag || region,
          links: makeSoundLinks(s.query || s.title || 'tiktok')
        })),
        dramas: (parsed.dramas || []).slice(0, 3).map((d, i) => ({
          id: `${region}-d-${i}`,
          title: d.title,
          note: d.note,
          safeTopic: d.safeTopic || `Bezpieczny TikTok z dystansem do tematu: ${d.title}`
        }))
      };
      if (payload.trends.length && payload.sounds.length) {
        cache[region] = { expiresAt: Date.now() + TTL_MS, payload };
        res.setHeader('Cache-Control', 'public, s-maxage=86400, stale-while-revalidate=3600');
        return res.status(200).json(payload);
      }
    }
  } catch {}

  return res.status(200).json(base);
}
