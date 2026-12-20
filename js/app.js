import { PLAN_META, WEEK_PLANS, HABITS, SWEET_SWAPS, GYM_DAYS } from './data.js';
import {
  loadState,
  saveState,
  todayKey,
  getAllRecipes,
  exportBackupJSON,
  parseBackupJSON,
  getDefaultState,
} from './storage.js';
import { downloadCalendarICS } from './ics.js';
import { generateRecipeAI, askCoachAI } from './ai.js';
import {
  WEEKLY_STAPLES,
  getIngredientMeta,
  getProductPhotoUrl,
  buildWeeklyShoppingList,
} from './shopping.js';

let state = loadState();
let ui = {
  tab: 'today',
  recipeMode: 'meals', // 'meals' | 'sweets' | 'add'
  recipeDays: 3,
  selectedRecipeIdx: 0,
  shoppingMode: false,
  gymDay: 'A',
  aiGeneratingRecipe: false,
  aiCoachLoading: false,
};

const mainView = document.getElementById('mainView');
const headerSubtitle = document.getElementById('headerSubtitle');
const modalOverlay = document.getElementById('modalOverlay');
const modalTitle = document.getElementById('modalTitle');
const modalBody = document.getElementById('modalBody');
const toastEl = document.getElementById('toast');

let toastTimer = null;
function showToast(msg) {
  toastEl.textContent = msg;
  toastEl.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.add('hidden'), 2400);
}

function applyTheme() {
  document.documentElement.setAttribute('data-theme', state.theme || 'dark');
  const metaTheme = document.querySelector('meta[name="theme-color"]');
  if (metaTheme) metaTheme.setAttribute('content', state.theme === 'light' ? '#f1f5f9' : '#0f172a');
}

function getCurrentWeek() {
  if (state.manualWeek) return state.manualWeek;
  const start = new Date((state.startDate || PLAN_META.defaultStartDate) + 'T00:00:00');
  const now = new Date();
  const diffDays = Math.floor((now - start) / (1000 * 60 * 60 * 24));
  if (diffDays < 0) return 1;
  return Math.min(4, Math.floor(diffDays / 7) + 1);
}

function getTodayRecord() {
  const key = todayKey();
  if (!state.daily[key]) {
    state.daily[key] = { waterMl: 0, steps: 0, habits: {} };
  }
  return state.daily[key];
}

function updateAndRender() {
  saveState(state);
  applyTheme();
  render();
}

function formatPLDate(iso) {
  if (!iso) return '';
  const [y, m, d] = iso.split('-');
  const months = ['sty', 'lut', 'mar', 'kwi', 'maj', 'cze', 'lip', 'sie', 'wrz', 'paź', 'lis', 'gru'];
  return `${parseInt(d, 10)} ${months[parseInt(m, 10) - 1]}`;
}

function getStreak() {
  let streak = 0;
  const d = new Date();
  for (let i = 0; i < 90; i++) {
    const key = todayKey(d);
    const rec = state.daily[key];
    const doneAny = rec && (Object.values(rec.habits || {}).some(Boolean) || rec.waterMl >= 500);
    if (doneAny) {
      streak++;
      d.setDate(d.getDate() - 1);
    } else if (i === 0) {
      // allow today to be in progress
      d.setDate(d.getDate() - 1);
    } else {
      break;
    }
  }
  return streak;
}

/* ==================== VIEW 1: TODAY ==================== */
function renderToday() {
  const week = getCurrentWeek();
  const plan = WEEK_PLANS[week];
  const rec = getTodayRecord();
  const activeHabits = HABITS.filter((h) => h.minWeek <= week);

  const waterDone = rec.waterMl >= plan.waterGoal;
  const doneHabits = activeHabits.filter((h) => rec.habits[h.id]).length + (waterDone ? 1 : 0);
  const totalHabits = activeHabits.length + 1;
  const pct = Math.round((doneHabits / totalHabits) * 100);
  const waterPct = Math.min(100, Math.round((rec.waterMl / plan.waterGoal) * 100));
  const stepsPct = Math.min(100, Math.round(((rec.steps || 0) / plan.stepGoal) * 100));
  const streak = getStreak();

  return `
    <div class="seg-control" aria-label="Wybór tygodnia planu">
      ${[1, 2, 3, 4]
        .map(
          (w) => `
        <button class="seg-btn ${week === w ? 'active' : ''}" data-action="set-week" data-val="${w}">
          Tydz. ${w}${w === 4 ? '+' : ''}
        </button>`
        )
        .join('')}
    </div>

    <div class="card card-accent">
      <div class="row-between">
        <div>
          <div class="title-md">${plan.title}</div>
          <div class="muted small">${plan.subtitle}</div>
        </div>
        <div style="text-align:right; flex-shrink:0;">
          <div class="mono" style="font-size:18px; font-weight:800; color:var(--primary);">${pct}%</div>
          <div class="small muted">Seria: ${streak} dni</div>
        </div>
      </div>
      <div class="progress-track">
        <div class="progress-fill" style="width:${pct}%"></div>
      </div>
    </div>

    <!-- Water -->
    <div class="card">
      <div class="row-between">
        <span class="title-md">Woda dzisiaj</span>
        <span class="mono small muted">${rec.waterMl} / ${plan.waterGoal} ml</span>
      </div>
      <div class="progress-track">
        <div class="progress-fill accent" style="width:${waterPct}%"></div>
      </div>
      <div class="row-wrap">
        <button class="btn btn-sm" style="flex:1" data-action="water" data-val="250">+250 ml</button>
        <button class="btn btn-sm" style="flex:1" data-action="water" data-val="500">+500 ml</button>
        <button class="btn btn-sm" data-action="water" data-val="-250">-250</button>
      </div>
    </div>

    <!-- Steps -->
    <div class="card">
      <div class="row-between">
        <span class="title-md">Kroki dzisiaj</span>
        <span class="mono small muted">${(rec.steps || 0).toLocaleString('pl-PL')} / ${plan.stepGoal.toLocaleString('pl-PL')}</span>
      </div>
      <div class="progress-track">
        <div class="progress-fill" style="width:${stepsPct}%"></div>
      </div>
      <div class="row-wrap">
        <button class="btn btn-sm" style="flex:1" data-action="steps-add" data-val="1000">+1000</button>
        <button class="btn btn-sm" style="flex:1" data-action="steps-add" data-val="2100">+2100 (bieżnia)</button>
        <button class="btn btn-sm" data-action="steps-set">Wpisz</button>
      </div>
    </div>

    <div class="section-title">Checklista nawyków</div>
    ${activeHabits
      .map((h) => {
        const done = !!rec.habits[h.id];
        return `
        <button class="check-item ${done ? 'done' : ''}" data-action="toggle-habit" data-id="${h.id}">
          <span class="checkbox-box">${done ? '✓' : ''}</span>
          <span class="check-body">
            <span class="check-label">${h.label}</span>
            <span class="check-tip">${h.tip}</span>
          </span>
          <span class="pill ${done ? 'pill-primary' : ''}">${h.tag}</span>
        </button>`;
      })
      .join('')}

    <!-- Fitatu Hybrid Card -->
    <div class="card">
      <div class="row-between">
        <div>
          <div class="title-md">Kalorie i białko (Fitatu)</div>
          <div class="muted small">Cel: ${PLAN_META.kcalTarget} kcal • ~${PLAN_META.proteinTarget} g białka</div>
        </div>
        <span class="pill pill-primary">Hybryda</span>
      </div>
      <div class="muted small">Skanuj kody kreskowe w darmowym Fitatu (przez pierwsze 3–4 tyg.), a tutaj pilnuj nawyków, wody, kroków i trendu wagi.</div>
    </div>
  `;
}

/* ==================== VIEW 2: RECIPES ==================== */
function renderRecipes() {
  const recipes = getAllRecipes(state);
  if (ui.selectedRecipeIdx >= recipes.length) ui.selectedRecipeIdx = 0;

  const topTabs = `
    <div class="seg-control">
      <button class="seg-btn ${ui.recipeMode === 'meals' ? 'active' : ''}" data-action="recipe-mode" data-val="meals">Obiady</button>
      <button class="seg-btn ${ui.recipeMode === 'weekly' ? 'active' : ''}" data-action="recipe-mode" data-val="weekly">🛒 Tydzień</button>
      <button class="seg-btn ${ui.recipeMode === 'sweets' ? 'active' : ''}" data-action="recipe-mode" data-val="sweets">Słodkie</button>
      <button class="seg-btn ${ui.recipeMode === 'add' ? 'active' : ''}" data-action="recipe-mode" data-val="add">+ Własny</button>
    </div>
  `;

  if (ui.recipeMode === 'weekly') {
    const plan = state.weeklyPlan || {};
    const totalDays = Object.values(plan).reduce((s, v) => s + Number(v || 0), 0);
    const groups = buildWeeklyShoppingList(state, recipes);
    const totalItems = groups.reduce((s, g) => s + g.items.length, 0);
    const checkedCount = groups.reduce(
      (s, g) => s + g.items.filter((i) => state.weeklyChecked[i.key]).length,
      0
    );

    return `
      ${topTabs}
      <div class="card card-accent">
        <div class="row-between">
          <div>
            <div class="title-md">Planer zakupów na cały tydzień</div>
            <div class="muted small">Wybierz 2–3 obiady (po ile dni) + stałe produkty. Lista sama zsumuje ilości i ułoży je działami!</div>
          </div>
          <span class="pill pill-primary">${totalDays} dni</span>
        </div>
      </div>

      <!-- Wybór obiadów na tydzień -->
      <div class="card">
        <div class="title-md">1. Wybierz obiady na ten tydzień</div>
        ${recipes
          .map((rec) => {
            const days = Number(plan[rec.id] || 0);
            return `
            <div class="ing-row">
              <div style="min-width:0; flex:1;">
                <div style="font-weight:600; font-size:13px;">${rec.isAI ? '✨ ' : ''}${rec.name}</div>
                <div class="small muted">${rec.kcalPerDay} kcal • ${rec.proteinPerDay} g B</div>
              </div>
              <div style="display:flex; align-items:center; gap:6px; flex-shrink:0;">
                <button class="btn btn-sm" data-action="week-meal-delta" data-id="${rec.id}" data-val="-1">−</button>
                <span class="mono" style="min-width:26px; text-align:center; font-weight:700;">${days}d</span>
                <button class="btn btn-sm ${days > 0 ? 'btn-primary' : ''}" data-action="week-meal-delta" data-id="${rec.id}" data-val="1">+</button>
              </div>
            </div>`;
          })
          .join('')}
      </div>

      <!-- Stałe produkty -->
      <div class="card">
        <div class="title-md">2. Stałe produkty (przekąski, kawa, słodkie)</div>
        <div class="day-chips">
          ${WEEKLY_STAPLES.map((st) => {
            const active = (state.weeklyStaples || []).includes(st.id);
            return `<button class="day-chip ${active ? 'active' : ''}" data-action="toggle-staple" data-id="${st.id}">${active ? '✓ ' : ''}${st.name} (${st.qty} ${st.unit})</button>`;
          }).join('')}
        </div>
      </div>

      <!-- Dopisz własną rzecz -->
      <form id="addWeeklyExtraForm" class="card">
        <div class="title-md">3. Dopisz coś ekstra do koszyka</div>
        <div style="display:flex; gap:8px;">
          <input class="input" name="name" placeholder="np. woda niegazowana zgrzewka, kawa..." required />
          <button type="submit" class="btn btn-primary">+</button>
        </div>
      </form>

      <!-- Zbiorcza lista działami -->
      <div class="row-between">
        <div class="section-title" style="margin:0;">Lista zakupów (${checkedCount}/${totalItems})</div>
        <button class="btn btn-sm" data-action="clear-weekly-checked">Odznacz koszyk</button>
      </div>

      ${
        groups.length
          ? groups
              .map(
                (g) => `
              <div class="card">
                <div class="title-md" style="font-size:14px;">${g.aisle}</div>
                ${g.items
                  .map((item) => {
                    const done = !!state.weeklyChecked[item.key];
                    return `
                    <div class="ing-row" style="align-items:flex-start;">
                      <div data-action="toggle-weekly-item" data-id="${item.key}" style="display:flex; align-items:flex-start; gap:9px; flex:1; cursor:pointer;">
                        <span class="checkbox-box" style="width:20px; height:20px; ${done ? 'background:var(--primary);border-color:var(--primary);color:var(--primary-fg);' : ''}">${done ? '✓' : ''}</span>
                        <div style="min-width:0; flex:1;">
                          <div style="font-weight:600; ${done ? 'text-decoration:line-through; color:var(--muted);' : ''}">${item.name}</div>
                          <div class="small muted">${item.hint}</div>
                        </div>
                      </div>
                      <div style="display:flex; flex-direction:column; align-items:flex-end; gap:4px; flex-shrink:0;">
                        <span class="mono" style="font-weight:700; font-size:13px;">${item.qty} ${item.unit}</span>
                        <a href="${item.photoUrl}" target="_blank" rel="noopener" class="pill pill-accent" style="text-decoration:none; font-size:11px;">🔍 Zdjęcie</a>
                      </div>
                    </div>`;
                  })
                  .join('')}
              </div>`
              )
              .join('')
          : `<div class="card muted small" style="text-align:center;">Wybierz przynajmniej 1 obiad albo produkt powyżej, aby zbudować listę zakupów.</div>`
      }
    `;
  }

  if (ui.recipeMode === 'sweets') {
    return `
      ${topTabs}
      <div class="card card-accent">
        <div class="title-md">Słodki bezpiecznik (zasada 80/20)</div>
        <div class="muted small">Zostaw sobie dziennie 150–200 kcal na coś słodkiego – dzięki temu nie rzucisz się wieczorem na całą tabliczkę czekolady.</div>
      </div>
      ${SWEET_SWAPS.map(
        (s) => `
        <div class="card">
          <div class="row-between">
            <span class="title-md">${s.name}</span>
            <span class="pill pill-primary">${s.protein}</span>
          </div>
          <div class="row-between small muted">
            <span>${s.note}</span>
            <span class="mono" style="font-weight:700; color:var(--text);">${s.kcal}</span>
          </div>
        </div>`
      ).join('')}
    `;
  }

  if (ui.recipeMode === 'add') {
    return `
      ${topTabs}
      <form id="addRecipeForm" class="card">
        <div class="title-md">Dodaj własny przepis (1 porcja)</div>
        <div class="field">
          <label>Nazwa dania</label>
          <input class="input" name="name" required placeholder="np. Kurczak teriyaki z ryżem" />
        </div>
        <div style="display:grid; grid-template-columns:1fr 1fr; gap:8px;">
          <div class="field">
            <label>Kalorie / porcja (kcal)</label>
            <input class="input" name="kcal" type="number" required value="720" />
          </div>
          <div class="field">
            <label>Białko / porcja (g)</label>
            <input class="input" name="protein" type="number" required value="50" />
          </div>
        </div>
        <div class="field">
          <label>Składniki na 1 porcję (każdy w nowej linii: Nazwa | ilość | jednostka)</label>
          <textarea class="input" name="ingredients" rows="5" required placeholder="Pierś z kurczaka | 170 | g&#10;Ryż basmati | 80 | g&#10;Brokuł | 120 | g"></textarea>
        </div>
        <div class="field">
          <label>Krótki opis przygotowania</label>
          <textarea class="input" name="steps" rows="3" placeholder="Podsmaż kurczaka, ugotuj ryż i wymieszaj z sosem..."></textarea>
        </div>
        <button type="submit" class="btn btn-primary btn-full">Zapisz przepis</button>
      </form>
    `;
  }

  const r = recipes[ui.selectedRecipeIdx];
  const aiGenBox = `
    <div class="card card-accent">
      <div class="row-between">
        <span class="title-md">✨ Wygeneruj nowy przepis (AI)</span>
        <span class="pill ${state.geminiApiKey ? 'pill-primary' : ''}">${state.geminiApiKey ? 'Gemini OK' : 'Ustaw klucz'}</span>
      </div>
      <div style="display:flex; gap:8px;">
        <input id="aiRecipeHint" class="input" type="text" placeholder="Opcjonalnie: np. coś z indykiem, makaron..." ${ui.aiGeneratingRecipe ? 'disabled' : ''} />
        <button class="btn btn-primary" data-action="ai-gen-recipe" ${ui.aiGeneratingRecipe ? 'disabled' : ''}>
          ${ui.aiGeneratingRecipe ? 'Tworzę...' : '✨ Nowy'}
        </button>
      </div>
      <div class="small muted">AI omija: ${(state.dislikedFoods || []).join(', ') || 'brak wykluczeń'}.</div>
    </div>
  `;

  if (!r) {
    return `
      ${topTabs}
      ${aiGenBox}
      <div class="card" style="text-align:center;">
        <div class="muted small">Odrzuciłeś wszystkie obecne przepisy. Wygeneruj nowy przez AI powyżej lub przywróć domyślne.</div>
        <button class="btn btn-sm" data-action="restore-recipes">Przywróć domyślne przepisy</button>
      </div>
    `;
  }

  return `
    ${topTabs}
    ${aiGenBox}
    <div class="row-between">
      <div class="muted small">Lodówka 2–3 dni • Przelicznik porcji</div>
      <div class="seg-control" style="width:auto; padding:3px;">
        <button class="seg-btn ${ui.recipeDays === 2 ? 'active' : ''}" style="padding:5px 10px;" data-action="recipe-days" data-val="2">2 dni</button>
        <button class="seg-btn ${ui.recipeDays === 3 ? 'active' : ''}" style="padding:5px 10px;" data-action="recipe-days" data-val="3">3 dni</button>
      </div>
    </div>

    <div class="chip-scroll">
      ${recipes
        .map(
          (rec, idx) => `
        <button class="chip ${ui.selectedRecipeIdx === idx ? 'active' : ''}" data-action="select-recipe" data-val="${idx}">
          ${rec.isAI ? '✨ ' : ''}${rec.name.split(' ').slice(0, 3).join(' ')}
        </button>`
        )
        .join('')}
    </div>

    <div class="card">
      <div>
        <div class="row-between" style="align-items:flex-start;">
          <div class="title-md">${r.isAI ? '✨ ' : ''}${r.name}</div>
          <button class="btn btn-sm btn-danger" data-action="reject-recipe" data-id="${r.id}" title="Odrzuć ten przepis">✕ Odrzuć</button>
        </div>
        <div class="row-wrap" style="margin-top:8px;">
          <span class="pill pill-primary">${r.kcalPerDay} kcal / porcja</span>
          <span class="pill pill-accent">${r.proteinPerDay} g białka</span>
          <span class="pill">${r.time || '25 min'} • ${r.stores || 'Własny'}</span>
        </div>
      </div>

      <div class="row-between" style="border-top:1px solid var(--border); padding-top:10px;">
        <span class="small" style="font-weight:700;">Składniki na ${ui.recipeDays} pudełka</span>
        <button class="btn btn-sm" data-action="toggle-shopping">${ui.shoppingMode ? 'Widok przepisu' : 'Lista zakupów ✓'}</button>
      </div>

      <div>
        ${r.ingredients
          .map((ing, i) => {
            const key = `${r.id}-${i}`;
            const qty = Math.round(ing.qty * ui.recipeDays * 10) / 10;
            const checked = !!state.shoppingChecked[key];
            const meta = getIngredientMeta(ing.name);
            const photoUrl = getProductPhotoUrl(ing.name);
            return `
            <div class="ing-row" style="align-items:flex-start;">
              <div ${ui.shoppingMode ? `data-action="toggle-shop-item" data-id="${key}" style="cursor:pointer; display:flex; align-items:flex-start; gap:8px; flex:1;"` : 'style="flex:1;"'}>
                ${
                  ui.shoppingMode
                    ? `<span class="checkbox-box" style="width:19px; height:19px; ${checked ? 'background:var(--primary);border-color:var(--primary);color:var(--primary-fg);' : ''}">${checked ? '✓' : ''}</span>`
                    : ''
                }
                <div>
                  <div style="font-weight:600; ${ui.shoppingMode && checked ? 'text-decoration:line-through; color:var(--muted);' : ''}">${ing.name}</div>
                  <div class="small muted">${meta.aisle} • ${meta.hint}</div>
                </div>
              </div>
              <div style="display:flex; flex-direction:column; align-items:flex-end; gap:4px; flex-shrink:0;">
                <span class="mono muted">${qty} ${ing.unit}</span>
                <a href="${photoUrl}" target="_blank" rel="noopener" class="pill pill-accent" style="text-decoration:none; font-size:11px;">🔍 Jak wygląda</a>
              </div>
            </div>`;
          })
          .join('')}
      </div>

      ${
        !ui.shoppingMode && r.steps && r.steps.length
          ? `
        <div style="border-top:1px solid var(--border); padding-top:10px;">
          <div class="small" style="font-weight:700; margin-bottom:6px;">Jak zrobić (${r.storage || 'lodówka 2–3 dni'}):</div>
          <ol class="step-list">
            ${r.steps.map((st) => `<li>${st}</li>`).join('')}
          </ol>
        </div>`
          : ''
      }

      ${
        ui.shoppingMode
          ? `<button class="btn btn-sm" data-action="clear-shopping">Odznacz listę zakupów</button>`
          : `<div class="small muted" style="background:var(--surface-2); padding:9px 11px; border-radius:10px;">
              <strong>Tip do Fitatu:</strong> wpisz 1 porcję (${r.kcalPerDay} kcal, ${r.proteinPerDay} g B) jako „Moje danie” i kopiuj przez ${ui.recipeDays} dni.
            </div>`
      }
    </div>
  `;
}

/* ==================== VIEW 3: PROGRESS ==================== */
function computeMovingAvg(entries) {
  return entries.map((item, idx) => {
    const startIdx = Math.max(0, idx - 2);
    const slice = entries.slice(startIdx, idx + 1);
    const avg = slice.reduce((acc, x) => acc + x.value, 0) / slice.length;
    return { ...item, avg: Math.round(avg * 10) / 10 };
  });
}

function renderProgress() {
  const sorted = [...state.weights].sort((a, b) => a.date.localeCompare(b.date));
  const withAvg = computeMovingAvg(sorted);
  const latest = withAvg[withAvg.length - 1];
  const currentAvg = latest ? latest.avg : state.startWeight;
  const diff = Math.round((state.startWeight - currentAvg) * 10) / 10;
  const toGo = Math.max(0, Math.round((currentAvg - state.goalWeight) * 10) / 10);

  // Chart SVG
  let chartHtml = `<div class="muted small" style="padding:18px 0; text-align:center;">Dodaj pierwszy pomiar wagi (np. 1 stycznia rano), aby zobaczyć wykres średniej tygodniowej.</div>`;
  if (withAvg.length >= 1) {
    const allVals = [...withAvg.map((x) => x.value), state.goalWeight, state.startWeight];
    const minW = Math.floor(Math.min(...allVals) - 0.8);
    const maxW = Math.ceil(Math.max(...allVals) + 0.8);
    const w = 320,
      h = 150,
      padL = 34,
      padR = 12,
      padT = 16,
      padB = 24;
    const plotW = w - padL - padR;
    const plotH = h - padT - padB;
    const xFor = (i) =>
      withAvg.length === 1 ? padL + plotW / 2 : padL + (i / (withAvg.length - 1)) * plotW;
    const yFor = (val) => padT + ((maxW - val) / Math.max(1, maxW - minW)) * plotH;
    const goalY = yFor(state.goalWeight);
    const avgPts = withAvg.map((p, i) => `${xFor(i).toFixed(1)},${yFor(p.avg).toFixed(1)}`).join(' ');

    chartHtml = `
      <svg viewBox="0 0 ${w} ${h}" style="width:100%; height:auto; overflow:visible;">
        <line x1="${padL}" y1="${goalY.toFixed(1)}" x2="${w - padR}" y2="${goalY.toFixed(1)}" stroke="var(--primary)" stroke-dasharray="4 3" stroke-width="1.5" />
        <text x="${w - padR}" y="${(goalY - 5).toFixed(1)}" text-anchor="end" fill="var(--primary)" font-size="11">Cel ${state.goalWeight} kg</text>

        <text x="0" y="${(yFor(maxW) + 4).toFixed(1)}" fill="var(--muted)" font-size="11">${maxW}</text>
        <text x="0" y="${(yFor((maxW + minW) / 2) + 4).toFixed(1)}" fill="var(--muted)" font-size="11">${((maxW + minW) / 2).toFixed(1)}</text>
        <text x="0" y="${(yFor(minW) + 4).toFixed(1)}" fill="var(--muted)" font-size="11">${minW}</text>

        ${withAvg.length > 1 ? `<polyline fill="none" stroke="var(--accent)" stroke-width="2.5" points="${avgPts}" />` : ''}

        ${withAvg
          .map(
            (p, i) => `
          <circle cx="${xFor(i).toFixed(1)}" cy="${yFor(p.value).toFixed(1)}" r="3.2" fill="var(--muted)" opacity="0.6" />
          <circle cx="${xFor(i).toFixed(1)}" cy="${yFor(p.avg).toFixed(1)}" r="4" fill="var(--accent)" />
        `
          )
          .join('')}

        <text x="${padL}" y="${h - 4}" fill="var(--muted)" font-size="11">${formatPLDate(withAvg[0].date)}</text>
        ${
          withAvg.length > 1
            ? `<text x="${w - padR}" y="${h - 4}" text-anchor="end" fill="var(--muted)" font-size="11">${formatPLDate(latest.date)}</text>`
            : ''
        }
      </svg>
    `;
  }

  const latestWaist = [...state.waists].sort((a, b) => a.date.localeCompare(b.date)).pop();

  return `
    <div class="kpi-grid">
      <div class="kpi-card">
        <div class="small muted">Średnia</div>
        <div class="kpi-val mono">${currentAvg.toFixed(1)} kg</div>
      </div>
      <div class="kpi-card">
        <div class="small muted">Spadek</div>
        <div class="kpi-val mono" style="color:${diff >= 0 ? 'var(--primary)' : 'var(--warning)'};">${diff >= 0 ? '-' : '+'}${Math.abs(diff).toFixed(1)} kg</div>
      </div>
      <div class="kpi-card">
        <div class="small muted">Do celu</div>
        <div class="kpi-val mono" style="color:var(--accent);">${toGo.toFixed(1)} kg</div>
      </div>
    </div>

    <div class="card">
      <div class="row-between">
        <span class="title-md">Trend wagi (średnia)</span>
        <span class="small muted">linia = średnia, kropki = dni</span>
      </div>
      ${chartHtml}
    </div>

    <!-- Add weight -->
    <form id="addWeightForm" class="card">
      <div class="title-md">Wpisz ważenie (rano na czczo)</div>
      <div style="display:grid; grid-template-columns:1fr 1fr auto; gap:8px;">
        <input class="input" type="date" name="date" value="${todayKey()}" required />
        <input class="input" type="number" step="0.1" min="40" max="180" name="weight" placeholder="np. 78.6" required />
        <button type="submit" class="btn btn-primary">+</button>
      </div>
    </form>

    <!-- Add waist -->
    <form id="addWaistForm" class="card">
      <div class="row-between">
        <span class="title-md">Obwód pasa (wysokość pępka)</span>
        <span class="pill">${latestWaist ? `${latestWaist.value} cm` : 'Co 2 tyg.'}</span>
      </div>
      <div style="display:grid; grid-template-columns:1fr 1fr auto; gap:8px;">
        <input class="input" type="date" name="date" value="${todayKey()}" required />
        <input class="input" type="number" step="0.5" min="50" max="160" name="waist" placeholder="np. 91.5 cm" required />
        <button type="submit" class="btn btn-primary">+</button>
      </div>
    </form>

    <!-- Calendar Reminder CTA -->
    <div class="card card-accent">
      <div class="title-md">Przypomnienia o ważeniu (7:00 / 9:00)</div>
      <div class="muted small">Wygeneruj plik kalendarza z alarmami na dni robocze (${state.reminders.weekdayTime}) i weekend (${state.reminders.weekendTime}) + pomiar pasa co 2 tyg.</div>
      <button class="btn btn-primary btn-full" data-action="open-calendar-modal">📅 Ustaw i pobierz przypomnienia (.ics)</button>
    </div>

    ${
      sorted.length
        ? `
      <div class="card">
        <div class="title-md">Ostatnie pomiary wagi</div>
        ${[...sorted]
          .reverse()
          .slice(0, 6)
          .map(
            (w) => `
          <div class="history-row">
            <span>${formatPLDate(w.date)}</span>
            <div style="display:flex; align-items:center; gap:10px;">
              <strong class="mono">${w.value.toFixed(1)} kg</strong>
              <button class="btn btn-sm btn-danger" data-action="del-weight" data-date="${w.date}">✕</button>
            </div>
          </div>`
          )
          .join('')}
      </div>`
        : ''
    }
  `;
}

/* ==================== VIEW 4: GYM ==================== */
function getWorkoutsThisWeek() {
  const now = new Date();
  const day = (now.getDay() + 6) % 7; // Mon=0
  const mon = new Date(now);
  mon.setDate(now.getDate() - day);
  const monKey = todayKey(mon);
  return (state.gymSessions || []).filter((d) => d >= monKey).length;
}

function renderGym() {
  const dayObj = GYM_DAYS[ui.gymDay];
  const today = todayKey();
  const doneCount = dayObj.exercises.filter((ex) => state.gymLogs[ex.id]?.doneDate === today).length;
  const weekSessions = getWorkoutsThisWeek();
  const loggedToday = (state.gymSessions || []).includes(today);

  return `
    <div class="seg-control">
      ${['A', 'B', 'C']
        .map(
          (d) => `
        <button class="seg-btn ${ui.gymDay === d ? 'active' : ''}" data-action="gym-day" data-val="${d}">
          Dzień ${d}
        </button>`
        )
        .join('')}
    </div>

    <div class="card card-accent">
      <div class="row-between">
        <div>
          <div class="title-md">${dayObj.title}</div>
          <div class="muted small">${dayObj.focus}</div>
        </div>
        <span class="pill pill-primary">${weekSessions} / 3 w tyg.</span>
      </div>
    </div>

    ${dayObj.exercises
      .map((ex) => {
        const log = state.gymLogs[ex.id] || {};
        const done = log.doneDate === today;
        return `
        <div class="gym-card ${done ? 'done' : ''}">
          <div class="row-between" style="align-items:flex-start;">
            <button style="display:flex; align-items:flex-start; gap:10px; background:none; border:none; color:inherit; text-align:left; padding:0; cursor:pointer; flex:1;" data-action="toggle-gym" data-id="${ex.id}">
              <span class="checkbox-box" style="${done ? 'background:var(--primary);border-color:var(--primary);color:var(--primary-fg);' : ''}">${done ? '✓' : ''}</span>
              <div>
                <div style="font-size:14px; font-weight:600; ${done ? 'text-decoration:line-through;color:var(--muted);' : ''}">${ex.name}</div>
                <div class="small muted">${ex.note}</div>
              </div>
            </button>
            <span class="pill mono">${ex.sets}</span>
          </div>
          <div class="row-between" style="padding-left:32px;">
            <span class="small muted">Ciężar / notatka:</span>
            <input class="gym-weight-input" type="text" placeholder="np. 45 kg" value="${log.weight || ''}" data-action="gym-weight" data-id="${ex.id}" />
          </div>
        </div>`;
      })
      .join('')}

    <button class="btn ${loggedToday ? '' : 'btn-primary'} btn-full" data-action="finish-gym">
      ${loggedToday ? '✓ Trening zapisany dzisiaj' : `Zakończ trening (${doneCount}/${dayObj.exercises.length})`}
    </button>
  `;
}

/* ==================== MODALS ==================== */
function openModal(title, html) {
  modalTitle.textContent = title;
  modalBody.innerHTML = html;
  modalOverlay.classList.remove('hidden');
}

function closeModal() {
  modalOverlay.classList.add('hidden');
}

function openCalendarModal() {
  const r = state.reminders;
  const allWeekdays = [
    { code: 'MO', label: 'Pon' },
    { code: 'TU', label: 'Wt' },
    { code: 'WE', label: 'Śr' },
    { code: 'TH', label: 'Czw' },
    { code: 'FR', label: 'Pt' },
  ];
  openModal(
    'Przypomnienia do kalendarza (.ics)',
    `
      <div class="muted small">
        Kliknięcie przycisku poniżej pobierze plik <strong>.ics</strong>. Otwórz go na telefonie – doda cykliczne przypomnienia z alarmem do Kalendarza Google / Apple na cały okres redukcji.
      </div>

      <div class="field">
        <label>Dni ważenia w tygodniu</label>
        <div class="day-chips">
          ${allWeekdays
            .map(
              (d) => `
            <button type="button" class="day-chip ${r.weekdays.includes(d.code) ? 'active' : ''}" data-action="toggle-rem-day" data-val="${d.code}">${d.label}</button>`
            )
            .join('')}
        </div>
      </div>

      <div style="display:grid; grid-template-columns:1fr 1fr; gap:10px;">
        <div class="field">
          <label>Godzina (dni robocze)</label>
          <input class="input" id="remWeekdayTime" type="time" value="${r.weekdayTime}" />
        </div>
        <div class="field">
          <label>Godzina (weekend)</label>
          <input class="input" id="remWeekendTime" type="time" value="${r.weekendTime}" />
        </div>
      </div>

      <div class="field">
        <label style="display:flex; align-items:center; gap:8px; cursor:pointer; color:var(--text);">
          <input type="checkbox" id="remIncludeSleep" ${r.includeSleep ? 'checked' : ''} />
          Dodaj codzienne przypomnienie o spaniu (${r.sleepTime})
        </label>
      </div>

      <button class="btn btn-primary btn-full" data-action="download-ics">📅 Pobierz plik kalendarza (.ics)</button>

      <div class="small muted" style="background:var(--surface-2); padding:10px; border-radius:10px;">
        <strong>Wskazówka dot. budzika:</strong> Aplikacja webowa nie może przestawić systemowego Zegara w telefonie. Jeśli chcesz głośny budzik, ustaw jednorazowo w Zegarze cykliczny alarm na <strong>${r.weekdayTime}</strong> (Pon/Śr/Pt) i <strong>${r.weekendTime}</strong> (Sob), a kalendarz przypomni Ci o wpisaniu wyniku.
      </div>
    `
  );
}

function openAiCoachModal() {
  const history = (state.aiChatHistory || []).slice(-6);
  const hasKey = !!(state.geminiApiKey || '').trim();

  openModal(
    '✨ Trener i Dietetyk AI',
    `
      ${
        !hasKey
          ? `<div class="card card-accent">
              <div class="title-md">Włącz Asystenta AI (za darmo)</div>
              <div class="muted small">Wklej darmowy klucz Gemini API z Google AI Studio w Ustawieniach. Klucz zapisuje się wyłącznie w Twoim telefonie.</div>
              <button class="btn btn-primary btn-sm" data-action="open-settings-from-ai">Otwórz Ustawienia</button>
            </div>`
          : ''
      }

      <div class="row-wrap">
        <button class="btn btn-sm" data-action="ai-quick" data-val="Oceń moje aktualne postępy i podpowiedz 1 konkretną rzecz na ten tydzień.">📊 Oceń postępy</button>
        <button class="btn btn-sm" data-action="ai-quick" data-val="Mam ochotę na coś słodkiego wieczorem, co mogę kupić w Lidlu lub Biedronce do 200 kcal?">🍫 Słodkie w sklepie</button>
        <button class="btn btn-sm" data-action="ai-quick" data-val="Waga stoi od kilku dni, czy powinienem coś zmienić?">⚖️ Waga stoi</button>
      </div>

      <div id="aiChatBox" style="display:flex; flex-direction:column; gap:8px; max-height:42dvh; overflow-y:auto;">
        ${
          history.length
            ? history
                .map(
                  (m) => `
                <div style="padding:10px 12px; border-radius:12px; font-size:13px; white-space:pre-wrap; ${
                  m.role === 'user'
                    ? 'background:var(--primary); color:var(--primary-fg); align-self:flex-end; max-width:88%;'
                    : 'background:var(--surface-2); color:var(--text); align-self:flex-start; max-width:94%;'
                }">${m.text}</div>`
                )
                .join('')
            : `<div class="muted small" style="padding:8px 0;">Zapytaj o swoje wyniki, zamiennik posiłku albo ćwiczenie – AI widzi Twoją wagę, kroki i tydzień planu.</div>`
        }
        ${ui.aiCoachLoading ? `<div class="muted small">✨ Analizuję Twoje dane...</div>` : ''}
      </div>

      <form id="aiCoachForm" style="display:flex; gap:8px;">
        <input class="input" name="q" placeholder="Napisz pytanie do trenera AI..." required ${ui.aiCoachLoading ? 'disabled' : ''} />
        <button type="submit" class="btn btn-primary" ${ui.aiCoachLoading ? 'disabled' : ''}>Wyślij</button>
      </form>
    `
  );
}

function openSettingsModal() {
  openModal(
    'Ustawienia i kopia zapasowa',
    `
      <div class="field">
        <label>Klucz Gemini API (do generowania przepisów i Trenera AI)</label>
        <input class="input" id="setGeminiKey" type="password" placeholder="AIzaSy..." value="${state.geminiApiKey || ''}" />
        <div class="small muted">Darmowy klucz wygenerujesz na <a href="https://aistudio.google.com/apikey" target="_blank" rel="noopener" style="color:var(--accent);">aistudio.google.com/apikey</a>. Zapisuje się tylko w Twoim telefonie.</div>
      </div>

      <div class="field">
        <label>Nielubiane składniki (oddzielone przecinkiem – AI ich unika)</label>
        <input class="input" id="setDisliked" type="text" value="${(state.dislikedFoods || []).join(', ')}" placeholder="np. surowy zielony ogórek, brukselka" />
      </div>

      <div class="field">
        <label>Data startu planu (auto-obliczanie tygodnia 1–4)</label>
        <input class="input" id="setStartDate" type="date" value="${state.startDate}" />
      </div>
      <div style="display:grid; grid-template-columns:1fr 1fr; gap:10px;">
        <div class="field">
          <label>Waga startowa (kg)</label>
          <input class="input" id="setStartWeight" type="number" step="0.1" value="${state.startWeight}" />
        </div>
        <div class="field">
          <label>Cel wagi (kg)</label>
          <input class="input" id="setGoalWeight" type="number" step="0.1" value="${state.goalWeight}" />
        </div>
      </div>

      <div class="row-between">
        <span class="small" style="font-weight:600;">Motyw aplikacji</span>
        <button class="btn btn-sm" data-action="toggle-theme">${state.theme === 'dark' ? '☀️ Jasny' : '🌙 Ciemny'}</button>
      </div>

      <button class="btn btn-primary btn-full" data-action="save-settings">Zapisz ustawienia</button>

      ${
        (state.rejectedRecipeIds || []).length
          ? `<button class="btn btn-sm btn-full" data-action="restore-recipes">Przywróć odrzucone przepisy (${state.rejectedRecipeIds.length})</button>`
          : ''
      }

      <div style="border-top:1px solid var(--border); padding-top:12px; display:flex; flex-direction:column; gap:8px;">
        <div class="small" style="font-weight:700;">Kopia zapasowa danych (JSON)</div>
        <div class="row-wrap">
          <button class="btn btn-sm" style="flex:1" data-action="export-json">⬇️ Eksportuj kopię</button>
          <label class="btn btn-sm" style="flex:1; cursor:pointer;">
            ⬆️ Wgraj kopię
            <input id="importJsonInput" type="file" accept=".json" style="display:none;" />
          </label>
        </div>
        <button class="btn btn-sm btn-danger" data-action="reset-all">Wyczyść wszystkie dane</button>
      </div>
    `
  );
}

/* ==================== RENDER & EVENTS ==================== */
function render() {
  const week = getCurrentWeek();
  headerSubtitle.textContent = `${formatPLDate(todayKey())} • Tydzień ${week}`;

  document.querySelectorAll('.nav-item').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.tab === ui.tab);
  });

  if (ui.tab === 'today') mainView.innerHTML = renderToday();
  else if (ui.tab === 'recipes') mainView.innerHTML = renderRecipes();
  else if (ui.tab === 'progress') mainView.innerHTML = renderProgress();
  else if (ui.tab === 'gym') mainView.innerHTML = renderGym();
}

document.addEventListener('click', (e) => {
  const nav = e.target.closest('.nav-item');
  if (nav) {
    ui.tab = nav.dataset.tab;
    render();
    window.scrollTo({ top: 0, behavior: 'smooth' });
    return;
  }

  const el = e.target.closest('[data-action]');
  if (!el) return;
  const action = el.dataset.action;

  if (action === 'set-week') {
    state.manualWeek = Number(el.dataset.val);
    updateAndRender();
  } else if (action === 'water') {
    const rec = getTodayRecord();
    rec.waterMl = Math.max(0, Math.min(5000, rec.waterMl + Number(el.dataset.val)));
    updateAndRender();
  } else if (action === 'steps-add') {
    const rec = getTodayRecord();
    rec.steps = Math.max(0, (rec.steps || 0) + Number(el.dataset.val));
    updateAndRender();
    showToast(`Kroki: ${rec.steps.toLocaleString('pl-PL')}`);
  } else if (action === 'steps-set') {
    const rec = getTodayRecord();
    const val = prompt('Wpisz aktualną liczbę kroków z aplikacji w telefonie:', rec.steps || 3200);
    if (val !== null && !isNaN(Number(val))) {
      rec.steps = Math.max(0, Math.round(Number(val)));
      updateAndRender();
    }
  } else if (action === 'toggle-habit') {
    const rec = getTodayRecord();
    const id = el.dataset.id;
    rec.habits[id] = !rec.habits[id];
    updateAndRender();
  } else if (action === 'recipe-mode') {
    ui.recipeMode = el.dataset.val;
    render();
  } else if (action === 'recipe-days') {
    ui.recipeDays = Number(el.dataset.val);
    render();
  } else if (action === 'select-recipe') {
    ui.selectedRecipeIdx = Number(el.dataset.val);
    render();
  } else if (action === 'toggle-shopping') {
    ui.shoppingMode = !ui.shoppingMode;
    render();
  } else if (action === 'toggle-shop-item') {
    const id = el.dataset.id;
    state.shoppingChecked[id] = !state.shoppingChecked[id];
    updateAndRender();
  } else if (action === 'clear-shopping') {
    state.shoppingChecked = {};
    updateAndRender();
    showToast('Lista zakupów wyczyszczona');
  } else if (action === 'week-meal-delta') {
    const id = el.dataset.id;
    const delta = Number(el.dataset.val);
    if (!state.weeklyPlan) state.weeklyPlan = {};
    const next = Math.max(0, Math.min(7, Number(state.weeklyPlan[id] || 0) + delta));
    if (next === 0) delete state.weeklyPlan[id];
    else state.weeklyPlan[id] = next;
    updateAndRender();
  } else if (action === 'toggle-staple') {
    const id = el.dataset.id;
    const list = state.weeklyStaples || [];
    state.weeklyStaples = list.includes(id) ? list.filter((x) => x !== id) : [...list, id];
    updateAndRender();
  } else if (action === 'toggle-weekly-item') {
    const id = el.dataset.id;
    if (!state.weeklyChecked) state.weeklyChecked = {};
    state.weeklyChecked[id] = !state.weeklyChecked[id];
    updateAndRender();
  } else if (action === 'clear-weekly-checked') {
    state.weeklyChecked = {};
    state.weeklyExtras = [];
    updateAndRender();
    showToast('Koszyk tygodniowy wyczyszczony');
  } else if (action === 'del-weight') {
    state.weights = state.weights.filter((w) => w.date !== el.dataset.date);
    updateAndRender();
    showToast('Usunięto pomiar');
  } else if (action === 'gym-day') {
    ui.gymDay = el.dataset.val;
    render();
  } else if (action === 'toggle-gym') {
    const id = el.dataset.id;
    const today = todayKey();
    const prev = state.gymLogs[id] || {};
    state.gymLogs[id] = { ...prev, doneDate: prev.doneDate === today ? null : today };
    updateAndRender();
  } else if (action === 'finish-gym') {
    const today = todayKey();
    if (!state.gymSessions.includes(today)) {
      state.gymSessions.push(today);
      updateAndRender();
      showToast('Brawo! Trening zapisany 💪');
    } else {
      showToast('Dzisiejszy trening jest już zapisany');
    }
  } else if (action === 'open-calendar-modal') {
    openCalendarModal();
  } else if (action === 'toggle-rem-day') {
    const code = el.dataset.val;
    const list = state.reminders.weekdays;
    state.reminders.weekdays = list.includes(code) ? list.filter((x) => x !== code) : [...list, code];
    saveState(state);
    openCalendarModal();
  } else if (action === 'download-ics') {
    state.reminders.weekdayTime = document.getElementById('remWeekdayTime').value || '07:00';
    state.reminders.weekendTime = document.getElementById('remWeekendTime').value || '09:00';
    state.reminders.includeSleep = document.getElementById('remIncludeSleep').checked;
    saveState(state);
    downloadCalendarICS(state);
    showToast('Pobrano plik kalendarza (.ics)');
    closeModal();
  } else if (action === 'toggle-theme') {
    state.theme = state.theme === 'dark' ? 'light' : 'dark';
    updateAndRender();
    openSettingsModal();
  } else if (action === 'save-settings') {
    state.geminiApiKey = (document.getElementById('setGeminiKey').value || '').trim();
    const rawDisliked = document.getElementById('setDisliked').value || '';
    state.dislikedFoods = rawDisliked
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    state.startDate = document.getElementById('setStartDate').value || PLAN_META.defaultStartDate;
    state.startWeight = parseFloat(document.getElementById('setStartWeight').value) || 79.0;
    state.goalWeight = parseFloat(document.getElementById('setGoalWeight').value) || 74.0;
    state.manualWeek = null;
    updateAndRender();
    closeModal();
    showToast('Zapisano ustawienia');
  } else if (action === 'open-settings-from-ai') {
    openSettingsModal();
  } else if (action === 'reject-recipe') {
    const id = el.dataset.id;
    const reason = prompt('Odrzucam przepis! Jeśli nie lubisz w nim konkretnego składnika, wpisz go poniżej (AI będzie go unikać) lub zostaw puste:', '');
    if (reason === null) return;
    if (!state.rejectedRecipeIds.includes(id)) state.rejectedRecipeIds.push(id);
    if (reason.trim()) {
      const clean = reason.trim();
      if (!state.dislikedFoods.includes(clean)) state.dislikedFoods.push(clean);
    }
    ui.selectedRecipeIdx = 0;
    updateAndRender();
    showToast('Przepis odrzucony 👍');
  } else if (action === 'restore-recipes') {
    state.rejectedRecipeIds = [];
    ui.selectedRecipeIdx = 0;
    updateAndRender();
    if (!modalOverlay.classList.contains('hidden')) openSettingsModal();
    showToast('Przywrócono domyślne przepisy');
  } else if (action === 'ai-gen-recipe') {
    if (!state.geminiApiKey) {
      showToast('Najpierw wpisz klucz Gemini API w Ustawieniach');
      openSettingsModal();
      return;
    }
    const hintEl = document.getElementById('aiRecipeHint');
    const hint = hintEl ? hintEl.value.trim() : '';
    ui.aiGeneratingRecipe = true;
    render();
    const existingNames = getAllRecipes(state).map((r) => r.name);
    generateRecipeAI(state, hint, existingNames)
      .then((newRec) => {
        state.customRecipes.push(newRec);
        ui.aiGeneratingRecipe = false;
        ui.selectedRecipeIdx = getAllRecipes(state).length - 1;
        updateAndRender();
        showToast(`Dodano: ${newRec.name}`);
      })
      .catch((err) => {
        ui.aiGeneratingRecipe = false;
        render();
        showToast(err.message || 'Błąd generowania przepisu');
      });
  } else if (action === 'ai-quick') {
    sendCoachQuestion(el.dataset.val);
  } else if (action === 'export-json') {
    exportBackupJSON(state);
    showToast('Pobrano kopię zapasową JSON');
  } else if (action === 'reset-all') {
    if (confirm('Na pewno usunąć wszystkie zapisane dane?')) {
      state = getDefaultState();
      updateAndRender();
      closeModal();
      showToast('Dane wyczyszczone');
    }
  }
});

document.addEventListener('input', (e) => {
  if (e.target.dataset.action === 'gym-weight') {
    const id = e.target.dataset.id;
    state.gymLogs[id] = { ...(state.gymLogs[id] || {}), weight: e.target.value };
    saveState(state);
  }
});

document.addEventListener('change', (e) => {
  if (e.target.id === 'importJsonInput' && e.target.files[0]) {
    const reader = new FileReader();
    reader.onload = () => {
      try {
        state = parseBackupJSON(reader.result);
        updateAndRender();
        closeModal();
        showToast('Przywrócono kopię zapasową!');
      } catch {
        showToast('Błąd: nieprawidłowy plik kopii');
      }
    };
    reader.readAsText(e.target.files[0]);
  }
});

document.addEventListener('submit', (e) => {
  if (e.target.id === 'addWeightForm') {
    e.preventDefault();
    const fd = new FormData(e.target);
    const date = fd.get('date');
    const value = parseFloat(fd.get('weight'));
    if (!date || isNaN(value)) return;
    state.weights = state.weights.filter((w) => w.date !== date);
    state.weights.push({ date, value });
    updateAndRender();
    showToast(`Zapisano wagę: ${value.toFixed(1)} kg`);
  } else if (e.target.id === 'addWaistForm') {
    e.preventDefault();
    const fd = new FormData(e.target);
    const date = fd.get('date');
    const value = parseFloat(fd.get('waist'));
    if (!date || isNaN(value)) return;
    state.waists = state.waists.filter((w) => w.date !== date);
    state.waists.push({ date, value });
    updateAndRender();
    showToast(`Zapisano pas: ${value} cm`);
  } else if (e.target.id === 'addRecipeForm') {
    e.preventDefault();
    const fd = new FormData(e.target);
    const rawIng = String(fd.get('ingredients') || '')
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean)
      .map((line) => {
        const [name, qty, unit] = line.split('|').map((s) => (s || '').trim());
        return { name: name || line, qty: parseFloat(qty) || 1, unit: unit || 'szt.' };
      });
    const rawSteps = String(fd.get('steps') || '')
      .split('\n')
      .map((s) => s.trim())
      .filter(Boolean);
    const newRec = {
      id: 'custom-' + Date.now(),
      name: String(fd.get('name')).trim(),
      kcalPerDay: parseInt(fd.get('kcal'), 10) || 700,
      proteinPerDay: parseInt(fd.get('protein'), 10) || 45,
      time: 'Własny',
      stores: 'Własny',
      storage: 'Lodówka 2–3 dni',
      ingredients: rawIng,
      steps: rawSteps,
    };
    state.customRecipes.push(newRec);
    ui.recipeMode = 'meals';
    ui.selectedRecipeIdx = getAllRecipes(state).length - 1;
    updateAndRender();
    showToast('Dodano własny przepis!');
  } else if (e.target.id === 'addWeeklyExtraForm') {
    e.preventDefault();
    const fd = new FormData(e.target);
    const name = String(fd.get('name') || '').trim();
    if (!name) return;
    if (!state.weeklyExtras) state.weeklyExtras = [];
    state.weeklyExtras.push({ name, qty: 1, unit: 'szt.' });
    updateAndRender();
    showToast(`Dopisano: ${name}`);
  } else if (e.target.id === 'aiCoachForm') {
    e.preventDefault();
    const fd = new FormData(e.target);
    const q = String(fd.get('q') || '').trim();
    if (q) sendCoachQuestion(q);
  }
});

function sendCoachQuestion(question) {
  if (!state.geminiApiKey) {
    showToast('Najpierw wpisz klucz Gemini API w Ustawieniach');
    openSettingsModal();
    return;
  }
  state.aiChatHistory = [...(state.aiChatHistory || []), { role: 'user', text: question }].slice(-12);
  ui.aiCoachLoading = true;
  saveState(state);
  openAiCoachModal();

  askCoachAI(state, question, getCurrentWeek(), getWorkoutsThisWeek())
    .then((reply) => {
      state.aiChatHistory = [...(state.aiChatHistory || []), { role: 'ai', text: reply }].slice(-12);
      ui.aiCoachLoading = false;
      saveState(state);
      openAiCoachModal();
    })
    .catch((err) => {
      ui.aiCoachLoading = false;
      openAiCoachModal();
      showToast(err.message || 'Błąd AI');
    });
}

document.getElementById('btnAiCoach').addEventListener('click', openAiCoachModal);
document.getElementById('btnCalendarQuick').addEventListener('click', openCalendarModal);
document.getElementById('btnSettings').addEventListener('click', openSettingsModal);
document.getElementById('modalClose').addEventListener('click', closeModal);
modalOverlay.addEventListener('click', (e) => {
  if (e.target === modalOverlay) closeModal();
});

// Register Service Worker for offline PWA support
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  });
}

applyTheme();
render();
