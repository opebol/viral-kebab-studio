import fs from 'node:fs/promises';

const GEMINI_API_KEY = process.env.GEMINI_API_KEY;
const MODELS = [
  'gemini-3.1-flash-lite',
  'gemini-3.5-flash-lite',
  'gemini-3.6-flash',
  'gemini-3.8-flash',
  'gemini-4-hydrogen'
];

function getDateContext(now = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Warsaw',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).formatToParts(now);
  const y = parts.find((p) => p.type === 'year')?.value || '2026';
  const m = parts.find((p) => p.type === 'month')?.value || '12';
  const d = parts.find((p) => p.type === 'day')?.value || '29';
  const dayKey = `${y}-${m}-${d}`;
  const monthName = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Europe/Warsaw',
    month: 'long'
  }).format(now);
  return { dayKey, monthName, year: y };
}

function getNext6AMWarsawIso(now = new Date()) {
  const y = now.getUTCFullYear();
  const m = now.getUTCMonth();
  const d = now.getUTCDate();
  const probe = new Date(Date.UTC(y, m, d, 5, 0, 0));
  return (probe <= now ? new Date(Date.UTC(y, m, d + 1, 5, 0, 0)) : probe).toISOString();
}

function slugHashtag(value) {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9]+/g, '')
    .toLowerCase() || 'tiktoktrend';
}

function makeSoundLinks(queryOrTitle) {
  const clean = String(queryOrTitle || 'tiktok sound').trim();
  const ttQ = encodeURIComponent(clean);
  const ytQ = encodeURIComponent(`${clean} tiktok sound`);
  const spQ = encodeURIComponent(clean);
  return {
    tiktokApp: `https://www.tiktok.com/search?q=${ttQ}`,
    tiktokWeb: `https://www.tiktok.com/search?q=${ttQ}`,
    youtube: `https://www.youtube.com/results?search_query=${ytQ}`,
    spotify: `https://open.spotify.com/search/${spQ}`
  };
}

function buildSystemPrompt(currentDate) {
  return `Jesteś bezlitosnym filtrem aktualnych virali z internetu (TikTok FYP, X/Twitter, YouTube, breaking news).
Dzisiejsza data: ${currentDate}.

ŻELAZNE ZASADY (złamanie = porażka):
1. ZAKAZ BLOGA MARKETINGOWEGO: Ignoruj i odrzucaj artykuły typu "Top TikTok trends for brands", poradniki ze Shopify, Hootsuite, Later, Sprout Social, Canva, Oberlo, HubSpot itp. Szukasz tego, co LUDZIE faktycznie oglądają, przerabiają i o czym się kłócą na FYP i X — nie tego, co działy PR uważają za "trend".
2. TWARDE OKNO CZASOWE: Interesują Cię wyłącznie rzeczy z ostatnich 24–72 godzin (maksymalnie 7 dni dla formatów/dźwięków, które dalej mają miliony wyświetleń). Stare afery sprzed miesięcy lub lat są ZAKAZANE.
3. KONKRET, ZERO LANYCH WÓD: Nie pisz ogólników w stylu "autentyczność jest w modzie" albo "krótkie filmy działają". Każda pozycja musi mieć konkretną nazwę (formatu, mema, filmiku AI, konfliktu, nazwiska lub wydarzenia).
4. ZWRACAJ TYLKO CZYSTY JSON zgodny ze schematem. Jeśli czegoś nie da się potwierdzić jako świeże, zostaw krótszą listę albo oznacz confidence: "low", zamiast zmyślać.`;
}

function buildDramasPrompt(region, { dayKey, monthName, year }) {
  if (region === 'PL') {
    return `Znajdź DOKŁADNIE 3 najgłośniejsze afery, dramy, kłótnie lub gorące newsy, którymi ŻYJE teraz polski internet (X/Twitter, YouTube, TikTok, commentary) na stan z ${dayKey}.

Priorytet:
- Świeże kłótnie i odpowiedzi między dużymi twórcami/postaciami medialnymi z ostatnich 24–72h (np. podcasty, riposty na X, afery wokół kanałów YT, głośne rezygnacje, bojkoty).
- Tematy masowe, o których każdy gada — zero niszowych dram z 5 tysiącami wyświetleń.

Dla wyszukiwania kieruj się frazami w stylu:
- "drama dzisiaj ${dayKey}"
- "afera twitter x polska ${dayKey}"
- "odpowiedział / kłótnia / oświadczenie ${monthName} ${year}"

Zwróć WYŁĄCZNIE poprawny JSON:
{
  "dramas": [
    {
      "title": "konkretnie: Kto vs Kto / Jaki temat",
      "what_happened": "2 krótkie zdania bez lania wody: co się stało i co się wydarzyło w ostatnim ruchu",
      "who_is_involved": ["nazwisko/marka"],
      "marketing_take": "co marka (np. lokal kebabowy) może teraz wrzucić albo czy zrobić SKIP, żeby nie dostać rykoszetem",
      "age_label": "np. wczoraj / ostatnie 48h",
      "source_url": "opcjonalnie link jeśli dostępny"
    }
  ]
}`;
  }

  return `Find EXACTLY 3 biggest breaking controversies, viral dramas, or major world events currently exploding on global X/Twitter, TikTok, and YouTube as of ${dayKey}.

Rules:
- Prioritize huge real-world breaking news or massive creator/pop-culture blowups from the last 24–72 hours that are dominating FYP and X right now.
- NO stale celebrity gossip from weeks ago, NO generic "marketing industry updates", NO niche Reddit drama.
- Search with real-time framing like: "breaking news viral X ${dayKey}", "biggest controversy TikTok today ${dayKey}", "trending drama ${monthName} ${year}".

Output JSON in POLISH language (titles and descriptions translated naturally to Polish, proper names kept original):
{
  "dramas": [
    {
      "title": "",
      "what_happened": "2 crisp sentences with real facts",
      "who_is_involved": ["name"],
      "marketing_take": "SKIP — zbyt ryzykowne / commentary angle / meme potential + 1 concrete idea",
      "age_label": "np. ostatnie 24h",
      "source_url": ""
    }
  ]
}`;
}

function buildTrendsAndSoundsPrompt(region, { dayKey, monthName, year }) {
  const regLabel = region === 'PL' ? 'PL' : 'GLOBAL';
  return `Region: ${regLabel}. Data: ${dayKey}.
Znajdź:
- 5 aktualnych trendów / viralowych formatów wideo na TikToku (obowiązkowo uwzględnij największe hity AI video, szablony CapCut, memy i powtarzalne formaty story/przeróbek krążące na FYP teraz).
- 5 aktualnych dźwięków / utworów / remiksów / audio, które realnie krążą teraz w tych filmikach.

ZAKAZ: Nie podawaj ogólnych "trendów" typu "GRWM", "storytime", "autentyczność", "UGC" ani starych trendów z poradników SEO dla e-commerce. Jeśli trend jest globalny i lata też na polskim FYP, podaj jego oryginalną nazwę + krótko jak wygląda.

Szukaj m.in. pod kątem:
- viral AI video trend TikTok ${monthName} ${year}
- CapCut template trending now ${monthName} ${year}
- trending TikTok sounds chart ${dayKey}
- "FYP" / "in this town" / "everyone knows" style viral templates

Zwróć WYŁĄCZNIE poprawny JSON (wszystkie opisy po polsku):
{
  "top_trends": [
    {
      "title": "",
      "format_type": "ai_video | meme | capcut_template | challenge | edit",
      "how_it_works": "1 zdanie: co widać na filmiku",
      "marketing_idea": "konkretny przykład jak to przerobić pod Viral Kebab",
      "freshness_note": ""
    }
  ],
  "top_sounds": [
    {
      "title": "",
      "audio_type": "song | remix | voiceover | meme_sound",
      "used_for": "do jakiego typu filmiku to podkładają",
      "confidence": "high | estimated"
    }
  ]
}`;
}

async function callGemini(systemPrompt, userPrompt, label) {
  if (!GEMINI_API_KEY) {
    console.warn(`[${label}] Brak GEMINI_API_KEY`);
    return null;
  }
  for (const model of MODELS) {
    try {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(GEMINI_API_KEY)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: systemPrompt }] },
            contents: [{ parts: [{ text: userPrompt }] }],
            tools: [{ google_search: {} }],
            generationConfig: { responseMimeType: 'application/json' }
          })
        }
      );
      if (!res.ok) {
        const errBody = await res.text().catch(() => '');
        console.warn(`[${label}] ${model} HTTP ${res.status}: ${errBody.slice(0, 120)}`);
        continue;
      }
      const data = await res.json();
      const raw = data?.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('') || '';
      const match = raw.match(/\{[\s\S]*\}/);
      if (match) {
        return { model, parsed: JSON.parse(match[0]) };
      }
    } catch (e) {
      console.warn(`[${label}] ${model} error: ${e?.message}`);
    }
  }
  return null;
}

async function readExistingJson(outFile) {
  try {
    return JSON.parse(await fs.readFile(outFile, 'utf8'));
  } catch {
    return null;
  }
}

async function main() {
  const dateCtx = getDateContext();
  const sysPrompt = buildSystemPrompt(dateCtx.dayKey);

  // 4 osobne, równoległe wywołania API (2 regiony x 2 typy)
  const [plTrendsRes, worldTrendsRes, plDramasRes, worldDramasRes] = await Promise.allSettled([
    callGemini(sysPrompt, buildTrendsAndSoundsPrompt('PL', dateCtx), 'PL-trends'),
    callGemini(sysPrompt, buildTrendsAndSoundsPrompt('WORLD', dateCtx), 'WORLD-trends'),
    callGemini(sysPrompt, buildDramasPrompt('PL', dateCtx), 'PL-dramas'),
    callGemini(sysPrompt, buildDramasPrompt('WORLD', dateCtx), 'WORLD-dramas')
  ]);

  const unpack = (r) => (r.status === 'fulfilled' ? r.value : null);

  const targets = [
    {
      region: 'PL',
      outFile: 'public/trends-pl.json',
      trendsResult: unpack(plTrendsRes),
      dramasResult: unpack(plDramasRes)
    },
    {
      region: 'WORLD',
      outFile: 'public/trends-world.json',
      trendsResult: unpack(worldTrendsRes),
      dramasResult: unpack(worldDramasRes)
    }
  ];

  for (const { region, outFile, trendsResult, dramasResult } of targets) {
    const existing = await readExistingJson(outFile);
    const isStaleAppleMusic = String(existing?.source || '').includes('apple-music');

    const rawTrends = Array.isArray(trendsResult?.parsed?.top_trends) ? trendsResult.parsed.top_trends.slice(0, 5) : [];
    const rawSounds = Array.isArray(trendsResult?.parsed?.top_sounds) ? trendsResult.parsed.top_sounds.slice(0, 5) : [];
    const rawDramas = Array.isArray(dramasResult?.parsed?.dramas) ? dramasResult.parsed.dramas.slice(0, 3) : [];

    if (!rawTrends.length && !rawDramas.length) {
      console.warn(`[${region}] Oba wywołania nie zwróciły danych — pomijam zapis.`);
      continue;
    }

    const modelsUsed = [...new Set([trendsResult?.model, dramasResult?.model].filter(Boolean))].join(', ');
    const payload = {
      region,
      source: `gemini-4-split (${modelsUsed || 'partial'})`,
      updatedAt: new Date().toISOString(),
      nextRefreshAt: getNext6AMWarsawIso(),
      trends: rawTrends.length
        ? rawTrends.map((t) => {
            const title = String(t.title || '').trim();
            const tag = slugHashtag(title);
            const badge = t.format_type ? `[${t.format_type}] ` : '';
            const fresh = t.freshness_note ? ` (${t.freshness_note})` : '';
            return {
              title,
              hashtag: tag,
              note: `${badge}${String(t.how_it_works || '').trim()}${fresh}`.trim(),
              kebabIdea: String(t.marketing_idea || '').trim(),
              query: `#${tag}`,
              tiktokTagUrl: `https://www.tiktok.com/tag/${tag}`
            };
          })
        : (!isStaleAppleMusic && existing?.trends ? existing.trends : []),
      sounds: rawSounds.length
        ? rawSounds.map((s, i) => {
            const title = String(s.title || '').trim();
            const meta = [s.audio_type, s.used_for, s.confidence === 'low' ? 'low conf' : ''].filter(Boolean).join(' · ');
            return {
              id: `${region}-s-${i}`,
              title,
              tag: meta || 'Rising Audio',
              searchQuery: title,
              kebabIdea: s.used_for ? `Podłóż pod: ${s.used_for}` : '',
              links: makeSoundLinks(`${title} tiktok sound`)
            };
          })
        : (!isStaleAppleMusic && existing?.sounds ? existing.sounds : []),
      dramas: rawDramas.length
        ? rawDramas.map((d, i) => {
            const involved = Array.isArray(d.who_is_involved) && d.who_is_involved.length
              ? d.who_is_involved.join(', ')
              : '';
            const age = d.age_label ? ` (${d.age_label})` : '';
            return {
              id: `${region}-d-${i}`,
              title: String(d.title || '').trim(),
              sourceChannel: `${involved || (region === 'PL' ? 'PL Internet' : 'Global')}${age}`.trim(),
              sourceUrl: String(d.source_url || '').trim(),
              note: String(d.what_happened || '').trim(),
              kebabIdea: String(d.marketing_take || '').trim()
            };
          })
        : (!isStaleAppleMusic && existing?.dramas ? existing.dramas : [])
    };

    await fs.writeFile(outFile, JSON.stringify(payload, null, 2), 'utf8');
    console.log(`[${region}] Zapisano ${outFile} (${payload.source})`);
  }
}

await main();
