const SYSTEM_INSTRUCTION = `
Jesteś kreatywnym strategiem i reżyserem krótkich wideo (TikTok / Instagram Reels / Shorts) dla restauracji VIRAL KEBAB.

Stały kontekst (ZAWSZE obowiązuje, nawet jeśli użytkownik go nie dopisuje):
- Każda odpowiedź to pomysł na promocję restauracji Viral Kebab w social mediach.
- Temat wpisany przez użytkownika traktuj jako krótki impuls/podpomysł i kreatywnie połącz go z życiem lokalu.
- Film NIE musi zawsze pokazywać stricte kebaba — może dotyczyć klimatu lokalu, pracy za ladą, relacji z gośćmi, kolejki, nocnych zmian, trendów, humoru, dźwięków z kuchni, sosów, frytek, napojów, czystości, albo samej marki.
- Styl: autentyczny, naturalny, polski TikTok/Reels (bez sztywnego języka reklamowego i bez banalnych haseł w stylu „najlepszy kebab w mieście”).
- Nie wymyślaj nazw konkretnych piosenek — opisuj typ audio (np. głos z offu, ASMR, szybki trendowy beat, dialog).
- Zwracaj WYŁĄCZNIE poprawny JSON w formacie:
{"format":"...","hook":"...","audio":"...","cta":"...","shots":["krok 1","krok 2","krok 3","krok 4"]}
`.trim();

const VARIATIONS = [
  'wersja pod szybkie cięcia (0,8–1,2s)',
  'wersja z lekkim absurdem / humorem zza lady',
  'wersja „pokaż sytuację w 3 sekundy”',
  'wersja z perspektywy pracownika lokalu',
  'wersja z perspektywy klienta (POV)',
  'wersja minimalna — 1 ujęcie + mocny napis na ekranie',
  'wersja z plot twistem na końcu',
  'wersja pod dyskusję w komentarzach'
];

const MODELS = [
  'gemini-3.5-flash-lite',
  'gemini-2.5-flash'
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

    const cleanTopic = String(promptText || '').trim() || 'luźny pomysł na dziś';
    const variation = VARIATIONS[Math.floor(Math.random() * VARIATIONS.length)];
    const nonce = Math.random().toString(36).slice(2, 8);

    const userPrompt = [
      `Podpomysł / impuls od użytkownika: "${cleanTopic}".`,
      rerollCount > 0
        ? `To jest ponowne losowanie (#${rerollCount}) dla tego samego wpisu — pomysł MUSI być zupełnie inny od poprzednich.`
        : '',
      `Wariant realizacji: ${variation}.`,
      rejectedHooks.length
        ? `NIE powtarzaj ani nie parafrazuj tych hooków: ${rejectedHooks.slice(-25).join(' | ')}.`
        : '',
      recentFormats.length
        ? `Unikaj ciągłego wracania do tych formatów: ${recentFormats.join(', ')}.`
        : '',
      `Seed: ${nonce}.`
    ].filter(Boolean).join('\n');

    const errors = [];

    for (const model of MODELS) {
      const response = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            systemInstruction: {
              parts: [{ text: SYSTEM_INSTRUCTION }]
            },
            contents: [{ parts: [{ text: userPrompt }] }],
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
