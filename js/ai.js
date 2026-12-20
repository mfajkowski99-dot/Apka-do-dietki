// Integracja z Gemini API (klucz przechowywany wyłącznie lokalnie w telefonie użytkownika)

const GEMINI_MODEL = 'gemini-2.5-flash';

function getEndpoint(apiKey) {
  return `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent?key=${encodeURIComponent(apiKey.trim())}`;
}

export function buildProgressSummary(state, currentWeek, weekWorkouts) {
  const sortedW = [...(state.weights || [])].sort((a, b) => a.date.localeCompare(b.date));
  const lastWeights = sortedW.slice(-5);
  const avgWeight = lastWeights.length
    ? (lastWeights.reduce((s, x) => s + x.value, 0) / lastWeights.length).toFixed(1)
    : state.startWeight.toFixed(1);

  const lastWaist = [...(state.waists || [])].sort((a, b) => a.date.localeCompare(b.date)).pop();

  const dailyKeys = Object.keys(state.daily || {}).sort().slice(-7);
  let avgSteps = 0;
  let avgWater = 0;
  if (dailyKeys.length) {
    avgSteps = Math.round(
      dailyKeys.reduce((s, k) => s + (state.daily[k].steps || 0), 0) / dailyKeys.length
    );
    avgWater = Math.round(
      dailyKeys.reduce((s, k) => s + (state.daily[k].waterMl || 0), 0) / dailyKeys.length
    );
  }

  return [
    `Profil: mężczyzna, 27 lat, 173 cm, start ${state.startWeight} kg -> cel ${state.goalWeight} kg, cel ~2050 kcal i ~145 g białka/dzień.`,
    `Ograniczenia: silna skolioza (bez ciężkich obciążeń osiowych, bezpieczne maszyny + core), wrażliwe kolana (bez biegania, marsz na bieżni/rowerek OK).`,
    `Aktualny tydzień planu nawyków: Tydzień ${currentWeek}/4.`,
    `Ostatnia średnia wagi: ${avgWeight} kg (liczba wpisów: ${sortedW.length}).`,
    `Ostatni obwód pasa: ${lastWaist ? `${lastWaist.value} cm (${lastWaist.date})` : 'brak wpisu'}.`,
    `Ostatnie 7 dni: średnio ${avgSteps} kroków/dzień, ${avgWater} ml wody/dzień, treningi w tym tygodniu: ${weekWorkouts}/3.`,
    `Nielubiane składniki: ${(state.dislikedFoods || []).join(', ') || 'brak'}.`,
  ].join('\n');
}

export async function generateRecipeAI(state, hint, existingNames) {
  const apiKey = (state.geminiApiKey || '').trim();
  if (!apiKey) {
    throw new Error('Brak klucza Gemini API. Wpisz go w Ustawieniach (ikona zębatki).');
  }

  const disliked = (state.dislikedFoods || []).join(', ') || 'surowy zielony ogórek';
  const prompt = `Jesteś polskim dietetykiem praktykiem. Wygeneruj JEDEN nowy, smaczny przepis obiadowy "z jednego gara" na 2-3 dni do lodówki (bez zamrażania) dla mężczyzny na redukcji (cel ~2050 kcal/dzień).

WYMAGANIA:
- Porcja (1 dzień): 650-780 kcal, minimum 45 g białka.
- Składniki łatwo dostępne w polskich dyskontach: Lidl, Biedronka, Dino, Auchan.
- Proste i szybkie przygotowanie (15-35 min), dobrze znosi odgrzewanie w pracy w mikrofali.
- BEZWZGLĘDNIE UNIKAJ tych składników: ${disliked}.
- Nie powtarzaj tych istniejących już dań: ${existingNames.join('; ')}.
${hint ? `- Dodatkowa prośba użytkownika: ${hint}` : ''}

Zwróć WYŁĄCZNIE poprawny obiekt JSON (bez markdowna) o strukturze:
{
  "name": "Nazwa dania po polsku",
  "kcalPerDay": 730,
  "proteinPerDay": 52,
  "time": "25 min",
  "stores": "Lidl / Biedronka",
  "storage": "Lodówka do 3 dni",
  "steps": ["Krok 1...", "Krok 2...", "Krok 3...", "Krok 4..."],
  "ingredients": [
    { "name": "Nazwa składnika", "qty": 180, "unit": "g" }
  ]
}
Wartości qty w ingredients muszą być podane na 1 PORCJĘ (1 dzień) jako liczby.`;

  const res = await fetch(getEndpoint(apiKey), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      generationConfig: {
        responseMimeType: 'application/json',
        temperature: 0.9,
      },
    }),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    if (res.status === 400 || res.status === 403) {
      throw new Error('Nieprawidłowy klucz API Gemini. Sprawdź klucz w Ustawieniach.');
    }
    throw new Error(`Błąd połączenia z Gemini (${res.status}). ${errText.slice(0, 120)}`);
  }

  const data = await res.json();
  const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!rawText) throw new Error('Gemini nie zwróciło przepisu. Spróbuj ponownie.');

  let parsed;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    const match = rawText.match(/\{[\s\S]*\}/);
    if (!match) throw new Error('Nie udało się odczytać przepisu z odpowiedzi AI.');
    parsed = JSON.parse(match[0]);
  }

  if (!parsed.name || !Array.isArray(parsed.ingredients) || parsed.ingredients.length === 0) {
    throw new Error('Niekompletny przepis z AI. Spróbuj ponownie.');
  }

  return {
    id: 'ai-' + Date.now(),
    name: String(parsed.name).trim(),
    kcalPerDay: Math.round(Number(parsed.kcalPerDay) || 720),
    proteinPerDay: Math.round(Number(parsed.proteinPerDay) || 50),
    time: String(parsed.time || '25 min'),
    stores: String(parsed.stores || 'Lidl / Biedronka'),
    storage: String(parsed.storage || 'Lodówka do 3 dni'),
    steps: Array.isArray(parsed.steps) ? parsed.steps.map(String) : [],
    ingredients: parsed.ingredients.map((i) => ({
      name: String(i.name || 'Składnik'),
      qty: Number(i.qty) || 1,
      unit: String(i.unit || 'g'),
    })),
    isAI: true,
  };
}

export async function askCoachAI(state, userQuestion, currentWeek, weekWorkouts) {
  const apiKey = (state.geminiApiKey || '').trim();
  if (!apiKey) {
    throw new Error('Brak klucza Gemini API. Wpisz go w Ustawieniach (ikona zębatki).');
  }

  const summary = buildProgressSummary(state, currentWeek, weekWorkouts);
  const prompt = `Jesteś konkretnym, wspierającym trenerem i dietetykiem. Odpowiadasz po polsku, krótko i praktycznie (max 6-8 zdań lub krótkie punkty).

AKTUALNE DANE UŻYTKOWNIKA:
${summary}

PYTANIE UŻYTKOWNIKA:
${userQuestion}`;

  const res = await fetch(getEndpoint(apiKey), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      generationConfig: { temperature: 0.7 },
    }),
  });

  if (!res.ok) {
    if (res.status === 400 || res.status === 403) {
      throw new Error('Nieprawidłowy klucz API Gemini. Sprawdź klucz w Ustawieniach.');
    }
    throw new Error(`Błąd Gemini API (${res.status}). Spróbuj za chwilę.`);
  }

  const data = await res.json();
  const reply = data?.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!reply) throw new Error('Brak odpowiedzi z AI.');
  return reply.trim();
}
