export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return res.status(503).json({ error: 'Missing GEMINI_API_KEY', fallback: true });
  }

  try {
    const { mood = 'Szybkie (5 min)', recentFormats = [], note = '' } = req.body || {};

    const prompt = [
      'Jesteś strategiem TikTok/Reels dla restauracji VIRAL KEBAB (lawasz, boxy, mięso, sosy, street food).',
      'Zaproponuj 1 konkretny, szybki do nagrania pomysł na polskie social media.',
      `Wybrany format/nastrój: ${mood}.`,
      `Ostatnio użyte formaty (unikaj powtórek): ${recentFormats.join(', ') || 'brak'}.`,
      note ? `Dodatkowy kontekst z lokalu: ${note}.` : '',
      'Nie wymyślaj nazw konkretnych trendów dźwiękowych — podaj typ audio (np. ASMR krojenia, głos z offu, szybki beat).',
      'Zwróć WYŁĄCZNIE poprawny JSON w strukturze:',
      '{"format":"...","hook":"...","audio":"...","cta":"...","shots":["krok 1","krok 2","krok 3","krok 4"]}'
    ].filter(Boolean).join('\n');

    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${apiKey}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: {
            responseMimeType: 'application/json',
            temperature: 0.85
          }
        })
      }
    );

    if (!response.ok) {
      return res.status(502).json({ error: 'Upstream AI error', fallback: true });
    }

    const data = await response.json();
    const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text || '{}';
    const parsed = JSON.parse(rawText);

    return res.status(200).json({ idea: parsed, source: 'ai' });
  } catch (err) {
    return res.status(500).json({ error: err.message, fallback: true });
  }
}