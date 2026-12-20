// Grupowanie zakupów działami w sklepie + podpowiedzi gdzie szukać + link do zdjęcia produktu

export const AISLE_ORDER = [
  '🥦 Warzywa i owoce',
  '🥩 Mięso i ryby',
  '🧀 Nabiał i lodówki',
  '🍝 Suche, makarony i pieczywo',
  '🥫 Puszki, słoiki i sosy',
  '🫒 Oleje, słodziki i przyprawy',
  '🛒 Inne',
];

export const WEEKLY_STAPLES = [
  { id: 'st-skyr', name: 'Skyr pitny lub owocowy (na 10:15)', qty: 5, unit: 'szt.' },
  { id: 'st-pudding', name: 'Pudding proteinowy High Protein', qty: 4, unit: 'szt.' },
  { id: 'st-milk', name: 'Mleko bez laktozy 1,5%', qty: 1, unit: 'l' },
  { id: 'st-erythritol', name: 'Erytrytol (zamiennik cukru)', qty: 1, unit: 'opak.' },
  { id: 'st-bananas', name: 'Banany lub jabłka', qty: 5, unit: 'szt.' },
];

export function getProductPhotoUrl(name) {
  const clean = String(name || '').replace(/\(.*?\)/g, '').trim();
  return `https://www.google.com/search?tbm=isch&q=${encodeURIComponent(clean + ' Lidl Biedronka')}`;
}

export function getIngredientMeta(name) {
  const n = String(name || '').toLowerCase();

  if (/tuńczyk|łosoś|dorsz|ryba|makrela/.test(n)) {
    if (/sosie własnym|puszk/.test(n)) {
      return {
        aisle: '🥫 Puszki, słoiki i sosy',
        hint: 'Półka z konserwami rybnymi – szukaj „w sosie własnym” (nie w oleju)',
      };
    }
    return { aisle: '🥩 Mięso i ryby', hint: 'Chłodnia z rybami świeżymi / wędzonymi' };
  }

  if (/kurczak|indyk|schab|wołowin|mięso|pierś|polędwic|szynk/.test(n)) {
    return {
      aisle: '🥩 Mięso i ryby',
      hint: 'Lodówka z mięsem świeżym – przy mielonym szukaj chudego (<7% tłuszczu)',
    };
  }

  if (/skyr|mozzarella|ser|mleko bez|mleko |jogurt|pudding|twaróg|jaja|jajk/.test(n)) {
    return {
      aisle: '🧀 Nabiał i lodówki',
      hint: /light|protein|skyr/.test(n)
        ? 'Lodówka z nabiałem – szukaj etykiety Light / High Protein / Skyr'
        : 'Dział nabiałowy (lodówki)',
    };
  }

  if (/papryk|pomidor(?!.*puszk)(?!.*suszon)(?!.*koncentr)|cebul|szpinak|pieczark|brokuł|cukini|czosnek|banan|jabłk|marchew|sałat|rukola|ziemniak/.test(n)) {
    return {
      aisle: '🥦 Warzywa i owoce',
      hint: 'Ryneczek / dział świeżych warzyw przy wejściu do sklepu',
    };
  }

  if (/mleczko kokosowe/.test(n)) {
    return {
      aisle: '🥫 Puszki, słoiki i sosy',
      hint: 'Dział kuchnie świata / azjatycki – szukaj puszki z napisem Light',
    };
  }

  if (/passat|puszk|fasol|kukurydz|koncentrat|suszon|sos |pesto|ciecierzyc|groszek/.test(n)) {
    return {
      aisle: '🥫 Puszki, słoiki i sosy',
      hint: 'Alejka z przetworami, sosami pomidorowymi i warzywami w puszkach',
    };
  }

  if (/ryż|makaron|kasz|tortill|chleb|bułk|płatki|mąk/.test(n)) {
    return {
      aisle: '🍝 Suche, makarony i pieczywo',
      hint: /tortill/.test(n)
        ? 'Dział pieczywa pakowanego lub kuchnie świata (szukaj pełnoziarnistej)'
        : 'Alejka z makaronami, ryżem i kaszami',
    };
  }

  if (/oliw|olej|erytrytol|słodzik|przypraw|curry|sól|pieprz/.test(n)) {
    return {
      aisle: '🫒 Oleje, słodziki i przyprawy',
      hint: /erytrytol/.test(n)
        ? 'Dział ze zdrową żywnością / bio lub obok cukru'
        : 'Alejka z olejami i przyprawami',
    };
  }

  return {
    aisle: '🛒 Inne',
    hint: 'Sprawdź dział spożywczy / zdrowa żywność',
  };
}

export function buildWeeklyShoppingList(state, allRecipes) {
  const plan = state.weeklyPlan || {};
  const map = new Map();

  const addItem = (name, qty, unit, source) => {
    const normName = String(name || '').trim();
    const normUnit = String(unit || 'szt.').trim();
    const key = `${normName.toLowerCase()}__${normUnit.toLowerCase()}`;
    if (map.has(key)) {
      const existing = map.get(key);
      existing.qty = Math.round((existing.qty + qty) * 10) / 10;
      if (source && !existing.sources.includes(source)) existing.sources.push(source);
    } else {
      const meta = getIngredientMeta(normName);
      map.set(key, {
        key,
        name: normName,
        qty: Math.round(qty * 10) / 10,
        unit: normUnit,
        aisle: meta.aisle,
        hint: meta.hint,
        photoUrl: getProductPhotoUrl(normName),
        sources: source ? [source] : [],
      });
    }
  };

  // 1. Obiady wybrane na tydzień
  for (const r of allRecipes) {
    const days = Number(plan[r.id] || 0);
    if (days > 0) {
      for (const ing of r.ingredients || []) {
        addItem(ing.name, ing.qty * days, ing.unit, `${r.name.split(' ').slice(0, 2).join(' ')} (${days}d)`);
      }
    }
  }

  // 2. Stałe produkty tygodniowe (skyr, puddingi, erytrytol itp.)
  const activeStaples = new Set(state.weeklyStaples || []);
  for (const st of WEEKLY_STAPLES) {
    if (activeStaples.has(st.id)) {
      addItem(st.name, st.qty, st.unit, 'Stałe');
    }
  }

  // 3. Własne dopisane pozycje
  for (const ex of state.weeklyExtras || []) {
    addItem(ex.name, ex.qty || 1, ex.unit || 'szt.', 'Dopisane');
  }

  // Grupowanie po działach
  const groups = {};
  for (const item of map.values()) {
    if (!groups[item.aisle]) groups[item.aisle] = [];
    groups[item.aisle].push(item);
  }

  return AISLE_ORDER.filter((aisle) => groups[aisle]?.length).map((aisle) => ({
    aisle,
    items: groups[aisle].sort((a, b) => a.name.localeCompare(b.name, 'pl')),
  }));
}
