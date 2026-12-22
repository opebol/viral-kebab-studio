const SYSTEM_INSTRUCTION = `
Jesteś kreatywnym strategiem i reżyserem krótkich wideo (TikTok / Instagram Reels / Shorts) dla restauracji VIRAL KEBAB.

Stały kontekst (ZAWSZE obowiązuje):
- Każda odpowiedź to pomysł na promocję restauracji Viral Kebab w social mediach.
- Temat wpisany przez użytkownika traktuj jako krótki impuls/podpomysł i połącz go z życiem lokalu.
- Film NIE musi zawsze pokazywać stricte kebaba — może dotyczyć klimatu lokalu, ekipy, kolejki, nocnych zmian, trendów, humoru, dźwięków z kuchni, sosów czy marki.
- Styl: naturalny polski TikTok/Reels.
- Zwracaj WYŁĄCZNIE poprawny JSON:
{"format":"...","hook":"...","audio":"...","cta":"...","shots":["krok 1","krok 2","krok 3","krok 4"]}
`.trim();

const MODELS = ['gemini-3.5-flash-lite', 'gemini-2.5-flash'];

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
      selectedSeries = '',
      rejectedHooks = [],
      recentFormats = [],
      rerollCount = 0
    } = req.body || {};

    const cleanTopic = String(promptText || '').trim() || 'luźny pomysł na dziś';
    const userPrompt = [
      selectedSeries ? `Wybrana seria: "${selectedSeries}".` : '',
      `Podpomysł: "${cleanTopic}".`,
      rerollCount > 0 ? `Ponowne losowanie #${rerollCount} — musi być wyraźnie inne.` : '',
      rejectedHooks.length ? `Nie powtarzaj hooków: ${rejectedHooks.slice(-25).join(' | ')}.` : '',
      recentFormats.length ? `Unikaj częstego powtarzania serii: ${recentFormats.join(', ')}.` : ''
    ].filter(Boolean).join('\n');

    const errors = [];

    for (const model of MODELS) {
      const response = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: SYSTEM_INSTRUCTION }] },
            contents: [{ parts: [{ text: userPrompt }] }],
            generationConfig: { responseMimeType: 'application/json', temperature: 1.15 }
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
        if (idea?.hook) return res.status(200).json({ idea, model, source: 'ai' });
        errors.push(`${model}: brak hook`);
      } catch {
        errors.push(`${model}: zły JSON`);
      }
    }

    return res.status(502).json({ error: errors.join(' | ') || 'Brak odpowiedzi z Gemini.' });
  } catch (err) {
    return res.status(500).json({ error: err?.message || 'Błąd /api/ideas' });
  }
}
