const DEFAULT_MODELS = [
  'gemini-4-hydrogen',
  'gemini-3.8-flash',
  'gemini-3.6-flash',
  'gemini-3.5-flash-lite',
  'gemini-3.1-flash-lite'
];

const SYSTEM_INSTRUCTION = `Jesteś kreatywnym strategiem TikToka i Reels dla lokalu **Viral Kebab**.
Twój cel: wymyślać krótkie, viralowe pomysły na wideo (7–25 sekund), które realnie da się nagrać telefonem w lokalu w 5–10 minut.

Zasady:
- Konkretny, mocny hook w pierwszych 2 sekundach (bez nudnego wstępu).
- Jeśli dostałeś wyniki z wyszukiwarki (LangSearch), oprzyj hook, audio lub format na REALNYCH kontekstach z tych wyników (nie zmyślaj nieistniejących trendów).
- Podepnij temat naturalnie pod życie lokalu (nocne kolejki, sosy, waga porcji, dystans, memy) — BEZ hejtu, pomówień i ryzyka cancela.
- Nie powtarzaj odrzuconych hooków z listy.
- Zwróć WYŁĄCZNIE poprawny JSON (bez markdownu i bez dodatkowego tekstu):
{
  "format": "krótka nazwa formatu/serii",
  "hook": "zdanie lub tekst na ekranie na start",
  "audio": "propozycja dźwięku lub klimatu audio",
  "cta": "krótkie wezwanie do działania pod komentarze",
  "shots": ["ujęcie 1", "ujęcie 2", "ujęcie 3", "ujęcie 4"]
}`;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function isTransientError(status, message = '') {
  const m = String(message).toLowerCase();
  return (
    status === 429 ||
    status === 503 ||
    status === 504 ||
    m.includes('high demand') ||
    m.includes('overloaded') ||
    m.includes('temporarily') ||
    m.includes('unavailable')
  );
}

function getModelList() {
  const envModel = String(process.env.GEMINI_MODEL || '').trim();
  if (!envModel || envModel === 'gemini-2.5-flash') {
    return DEFAULT_MODELS;
  }
  return [envModel, ...DEFAULT_MODELS.filter((m) => m !== envModel)];
}

async function searchIdeaContext(promptText, selectedSeries) {
  const apiKey = process.env.LANGSEARCH_API_KEY;
  if (!apiKey) return [];

  const topic = String(promptText || '').trim();
  const series = String(selectedSeries || '').trim();
  const query = topic
    ? `${topic} tiktok trend sound meme ${series}`.trim()
    : `viral tiktok trends sounds memes ${series || 'food'} 2026`.trim();

  try {
    const res = await fetch('https://api.langsearch.com/v1/web-search', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${apiKey}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        query,
        freshness: 'oneWeek',
        summary: true,
        count: 5
      })
    });
    if (!res.ok) return [];
    const data = await res.json().catch(() => ({}));
    const items = data?.data?.webPages?.value || data?.webPages?.value || [];
    return items.slice(0, 5).map((it) => ({
      title: String(it.name || '').trim(),
      url: String(it.url || '').trim(),
      snippet: String(it.summary || it.snippet || '').trim().slice(0, 260)
    }));
  } catch {
    return [];
  }
}

async function generateIdeaWithFallback(apiKey, userPrompt) {
  const models = getModelList();
  const errors = [];

  for (const model of models) {
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const res = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              system_instruction: { parts: [{ text: SYSTEM_INSTRUCTION }] },
              contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
              generationConfig: { responseMimeType: 'application/json' }
            })
          }
        );

        const data = await res.json().catch(() => ({}));
        const msg = data?.error?.message || `HTTP ${res.status}`;

        if (!res.ok) {
          errors.push(`${model}: ${msg}`);
          if (attempt === 0 && isTransientError(res.status, msg)) {
            await sleep(500);
            continue;
          }
          break;
        }

        const raw =
          data?.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('') || '';
        const match = raw.match(/\{[\s\S]*\}/);
        if (!match) {
          errors.push(`${model}: brak poprawnego JSON`);
          break;
        }

        const parsed = JSON.parse(match[0]);
        if (!parsed?.hook) {
          errors.push(`${model}: brak pola hook`);
          break;
        }

        return {
          model,
          idea: {
            format: String(parsed.format || 'TikTok').trim(),
            hook: String(parsed.hook || '').trim(),
            audio: String(parsed.audio || 'trending sound').trim(),
            cta: String(parsed.cta || 'Napisz w komentarzu').trim(),
            shots: Array.isArray(parsed.shots)
              ? parsed.shots.map((s) => String(s).trim()).filter(Boolean)
              : []
          }
        };
      } catch (err) {
        errors.push(`${model}: ${err?.message || 'błąd sieci'}`);
        if (attempt === 0) {
          await sleep(500);
          continue;
        }
        break;
      }
    }
  }

  return { model: null, idea: null, error: errors.join(' | ') };
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method Not Allowed' });
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return res.status(500).json({ error: 'Brak zmiennej środowiskowej GEMINI_API_KEY' });
  }

  const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
  const promptText = String(body.promptText || '').trim();
  const selectedSeries = String(body.selectedSeries || 'POV w kolejce').trim();
  const rejectedHooks = Array.isArray(body.rejectedHooks) ? body.rejectedHooks.slice(-25) : [];
  const rerollCount = Number(body.rerollCount) || 0;

  const searchSources = await searchIdeaContext(promptText, selectedSeries);

  const userPromptParts = [
    `Seria / format docelowy: "${selectedSeries}".`,
    promptText
      ? `Trend / impuls źródłowy: "${promptText}".`
      : 'Brak konkretnego impulsu — wymyśl świeży, chwytliwy pomysł pasujący do tej serii.'
  ];

  if (searchSources.length) {
    userPromptParts.push(
      `Świeże wyniki z LangSearch (użyj ich jako kotwicy, nie zmyślaj): ${JSON.stringify(searchSources)}`
    );
  }

  if (rerollCount > 0) {
    userPromptParts.push(
      `To jest kolejna próba (#${rerollCount + 1}) dla tego samego tematu — zaproponuj zupełnie inny kąt i energię.`
    );
  }

  if (rejectedHooks.length > 0) {
    userPromptParts.push(
      `Odrzucone hooki (NIE powtarzaj ich ani bardzo podobnych): ${rejectedHooks.map((h) => `"${h}"`).join(', ')}.`
    );
  }

  const result = await generateIdeaWithFallback(apiKey, userPromptParts.join('\n'));

  if (!result.idea) {
    return res.status(502).json({ error: result.error || 'Nie udało się wygenerować pomysłu' });
  }

  return res.status(200).json({
    model: result.model,
    searchUsed: searchSources.length > 0,
    sources: searchSources.map((s) => ({ title: s.title, url: s.url })),
    idea: result.idea
  });
}
