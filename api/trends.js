const TTL_MS = 24 * 60 * 60 * 1000;
const cache = {
  PL: { expiresAt: 0, payload: null },
  WORLD: { expiresAt: 0, payload: null }
};

const MODEL = 'gemini-3.5-flash-lite';

function fallbackTrends(region) {
  const isWorld = region === 'WORLD';
  return {
    updatedAt: new Date().toISOString(),
    region,
    source: 'cache-fallback',
    trends: isWorld
      ? [
          {
            title: 'POV pary / ekipy przy ladzie',
            note: 'Krótkie porównanie kontrastów (np. ostre vs łagodne) z szybkim cięciem.',
            prompt: 'globalny trend POV kontrast przy ladzie dla restauracji'
          },
          {
            title: 'Zero-talk prep loop',
            note: 'Zapętlone ujęcia przygotowania jedzenia bez lektora, liczy się dźwięk otoczenia.',
            prompt: 'globalny trend zero talk prep loop w restauracji'
          }
        ]
      : [
          {
            title: 'Nocne zamówienia po 23:00',
            note: 'Naturalne ujęcia zza lady i krótkie pytania do gości.',
            prompt: 'trend PL nocne zamówienia w lokalu'
          },
          {
            title: 'Rzeczywistość vs kadr',
            note: 'Estetyczne otwarcie i szybkie cofnięcie do prawdziwego ruchu na kuchni.',
            prompt: 'trend PL rzeczywistość vs kadr w restauracji'
          }
        ],
    sounds: isWorld
      ? [
          { id: 'w-1', title: 'He’s my boyfriend / She’s my girlfriend (rytm)', tag: 'Global · 122 BPM', notes: [587.33, 783.99, 659.25, 880.0, 987.77] }
        ]
      : [
          { id: 'pl-1', title: 'Szybkie wejście na ladę (rytm)', tag: 'Polska · 128 BPM', notes: [523.25, 659.25, 783.99, 659.25, 880.0] }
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
    const payload = fallbackTrends(region);
    return res.status(200).json(payload);
  }

  const regionLabel = region === 'WORLD' ? 'na świecie (globalny TikTok)' : 'w Polsce (polski TikTok)';
  const prompt = [
    `Sprawdź aktualne trendy i popularne typy dźwięków na TikToku ${regionLabel} (stan na grudzień 2026).`,
    'Zwróć WYŁĄCZNIE poprawny JSON bez markdownu w tym formacie:',
    '{"trends":[{"title":"...","note":"...","prompt":"..."}],"sounds":[{"id":"...","title":"...","tag":"...","notes":[523,659,784,659,880]}]}',
    'Daj 3 trendy i 2 dźwięki. W "notes" podaj 5 liczb (częstotliwości Hz do krótkiego odsłuchu).'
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
          generationConfig: { temperature: 0.8 }
        })
      }
    );

    const data = await response.json().catch(() => ({}));
    const rawText = data?.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('') || '';
    const jsonMatch = rawText.match(/\{[\s\S]*\}/);

    if (response.ok && jsonMatch) {
      const parsed = JSON.parse(jsonMatch[0]);
      if (Array.isArray(parsed.trends) && parsed.trends.length) {
        const payload = {
          updatedAt: new Date().toISOString(),
          region,
          source: `gemini-search (${MODEL})`,
          trends: parsed.trends.slice(0, 4),
          sounds: Array.isArray(parsed.sounds) && parsed.sounds.length
            ? parsed.sounds.slice(0, 3)
            : fallbackTrends(region).sounds
        };
        cache[region] = { expiresAt: Date.now() + TTL_MS, payload };
        res.setHeader('Cache-Control', 'public, s-maxage=86400, stale-while-revalidate=3600');
        return res.status(200).json(payload);
      }
    }
  } catch {
    // spada do fallbacku poniżej
  }

  const payload = fallbackTrends(region);
  cache[region] = { expiresAt: Date.now() + 60 * 60 * 1000, payload };
  return res.status(200).json(payload);
}
