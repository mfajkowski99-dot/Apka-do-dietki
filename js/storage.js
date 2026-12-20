import { PLAN_META, DEFAULT_RECIPES } from './data.js';

const STORAGE_KEY = 'plan_5kg_state_v1';

export function todayKey(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getDefaultState() {
  return {
    theme: 'dark',
    startDate: PLAN_META.defaultStartDate,
    manualWeek: null, // null = auto from startDate (or 1 before startDate), 1..4 = manual override
    goalWeight: PLAN_META.goalWeight,
    startWeight: PLAN_META.startWeight,
    daily: {
      // 'YYYY-MM-DD': { waterMl: 0, steps: 0, habits: { id: true } }
    },
    weights: [
      // { date: 'YYYY-MM-DD', value: 79.0 }
    ],
    waists: [
      // { date: 'YYYY-MM-DD', value: 92.0 }
    ],
    customRecipes: [],
    rejectedRecipeIds: [],
    dislikedFoods: ['surowy zielony ogórek'],
    geminiApiKey: '',
    aiChatHistory: [],
    shoppingChecked: {},
    weeklyPlan: {
      'curry-kurczak': 3,
      'chili-indyk': 3,
    },
    weeklyStaples: ['st-skyr', 'st-pudding', 'st-milk', 'st-bananas'],
    weeklyExtras: [],
    weeklyChecked: {},
    gymLogs: {
      // exerciseId: { weight: '40 kg', doneDate: 'YYYY-MM-DD' }
    },
    gymSessions: [], // array of 'YYYY-MM-DD'
    reminders: {
      weekdayTime: '07:00',
      weekendTime: '09:00',
      weekdays: ['MO', 'WE', 'FR'],
      weekendDay: 'SA',
      waistDay: 'SU',
      sleepTime: '22:45',
      includeSleep: true,
    },
  };
}

export function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return getDefaultState();
    const parsed = JSON.parse(raw);
    const def = getDefaultState();
    return {
      ...def,
      ...parsed,
      reminders: { ...def.reminders, ...(parsed.reminders || {}) },
    };
  } catch {
    return getDefaultState();
  }
}

export function saveState(state) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch (err) {
    console.error('Błąd zapisu stanu:', err);
  }
}

export function getAllRecipes(state) {
  const rejected = new Set(state.rejectedRecipeIds || []);
  return [...DEFAULT_RECIPES, ...(state.customRecipes || [])].filter((r) => !rejected.has(r.id));
}

export function exportBackupJSON(state) {
  const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `plan-5kg-kopia-${todayKey()}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export function parseBackupJSON(text) {
  const parsed = JSON.parse(text);
  if (!parsed || typeof parsed !== 'object') throw new Error('Nieprawidłowy plik kopii.');
  const def = getDefaultState();
  return {
    ...def,
    ...parsed,
    reminders: { ...def.reminders, ...(parsed.reminders || {}) },
  };
}
