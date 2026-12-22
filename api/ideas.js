const VARIATIONS = [
  'wersja pod szybkie cięcia (0,8–1,2s)',
  'wersja z lekkim absurdem / prowokacją w komentarzach',
  'wersja „pokaż na dowód w 3 sekundy”',
  'wersja z perspektywy pracownika za ladą',
  'wersja pod nocną zmianę / głodnych po imprezie',
  'wersja minimalna — 1 ujęcie + napis na ekranie',
  'wersja „porównanie dwóch skrajności”',
  'wersja z plot twistem na końcu'
];

// Zostawiamy tylko aktualne modele (bez wycofanego 1.5-flash)
const MODELS = [
  'gemini-2.5-flash',
  'gemini-2.5-flash-lite'
];

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return res.status(503).json({ error: 'Brak GEMINI_API_KEY w zmiennych środowiskowych Vercela.' });
  }

  try {
    const {
      promptText = '',
      rejectedHooks = [],
      recentFormats = [],
      rerollCount = 0
    } = req.body || {};

    const cleanTopic = String(promptText || '').trim() || 'trend teraz na tik toku';
    const variation = VARIATIONS[Math.floor(Math.random() * VARIATIONS.length)];
    const nonce = Math.random().toString(36).slice(2, 8);

    const prompt = [
      'Jesteś kreatywnym reżyserem krótkich wideo (TikTok / Reels / Shorts) dla marki VIRAL KEBAB.',
      `Użytkownik wpisał dokładnie: "${cleanTopic}".`,
      'Wymyśl 1 konkretny, świeży pomysł na rolkę dopasowany do tego wpisu.',
      rerollCount > 0
        ? `To jest ponowne losowanie (#${rerollCount}) dla tego samego wpisu — MUSI być wyraźnie inne od poprzednich.`
        : '',
      `Wariant realizacji: ${variation}.`,
      rejectedHooks.length
        ? `NIE powtarzaj ani nie parafrazuj tych hooków: ${rejectedHooks.slice(-25).join(' | ')}.`
        : '',
      recentFormats.length
        ? `Unikaj ciągłego wracania do tych formatów: ${recentFormats.join(', ')}.`
        : '',
      'Nie wymyślaj nazw konkretnych trendów dźwiękowych — podaj typ audio.',
      `Seed: ${nonce}.`,
      'Zwróć WYŁĄCZNIE poprawny JSON:',
      '{"format":"...","hook":"...","audio":"...","cta":"...","shots":["krok 1","krok 2","krok 3","krok 4"]}'
    ].filter(Boolean).join('\n');

    const errors = [];

    for (const model of MODELS) {
      const response = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{ parts: [{ text: prompt }] }],
            generationConfig: {
              responseMimeType: 'application/json',
              temperature: 1.15
            }
          })
        }
      );

      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        errors.push(`${model}: ${data?.error?.message || `HTTP ${response.status}`}`);
        continue;
      }

      const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
      const cleaned = rawText.replace(/^```json\s*/i, '').replace(/```$/i, '').trim();

      try {
        const idea = JSON.parse(cleaned);
        if (idea?.hook) {
          return res.status(200).json({ idea, model, source: 'ai' });
        }
        errors.push(`${model}: brak pola hook`);
      } catch {
        errors.push(`${model}: niepoprawny JSON`);
      }
    }

    return res.status(502).json({ error: errors.join(' | ') || 'Gemini API nie zwróciło pomysłu.' });
  } catch (err) {
    return res.status(500).json({ error: err?.message || 'Błąd serwera /api/ideas' });
  }
}
