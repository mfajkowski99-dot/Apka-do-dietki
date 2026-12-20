// Generator plików kalendarza (.ics) z alarmami VALARM (działa na Android / Google Calendar oraz iOS / Apple Calendar)

function pad(n) {
  return String(n).padStart(2, '0');
}

function formatDateTimeLocal(date, timeStr) {
  const [hh, mm] = (timeStr || '07:00').split(':').map(Number);
  return `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}T${pad(hh)}${pad(mm)}00`;
}

function nextDayOfWeek(startDateStr, dayCode) {
  const map = { SU: 0, MO: 1, TU: 2, WE: 3, TH: 4, FR: 5, SA: 6 };
  const target = map[dayCode] ?? 1;
  const base = startDateStr ? new Date(startDateStr + 'T00:00:00') : new Date();
  const diff = (target - base.getDay() + 7) % 7;
  base.setDate(base.getDate() + diff);
  return base;
}

function buildEvent({ uid, summary, description, dtstart, rrule }) {
  const now = new Date();
  const dtstamp = `${now.getUTCFullYear()}${pad(now.getUTCMonth() + 1)}${pad(now.getUTCDate())}T${pad(now.getUTCHours())}${pad(now.getUTCMinutes())}${pad(now.getUTCSeconds())}Z`;
  const lines = [
    'BEGIN:VEVENT',
    `UID:${uid}`,
    `DTSTAMP:${dtstamp}`,
    `DTSTART:${dtstart}`,
    'DURATION:PT10M',
    `SUMMARY:${summary}`,
    `DESCRIPTION:${description}`,
    `RRULE:${rrule}`,
    'BEGIN:VALARM',
    'TRIGGER:PT0M',
    'ACTION:DISPLAY',
    `DESCRIPTION:${summary}`,
    'END:VALARM',
    'END:VEVENT',
  ];
  return lines.join('\r\n');
}

export function generateCalendarICS(state) {
  const r = state.reminders;
  const start = state.startDate || '2027-01-01';
  const events = [];

  // 1. Ważenie w dni robocze (np. Pon, Śr, Pt o 7:00)
  if (r.weekdays && r.weekdays.length > 0) {
    const firstWeekday = nextDayOfWeek(start, r.weekdays[0]);
    events.push(
      buildEvent({
        uid: 'plan5kg-weigh-weekdays@local',
        summary: 'Ważenie poranne (Plan -5 kg)',
        description: 'Wejdź na wagę na czczo po toalecie i wpisz wynik w apce Plan -5 kg. Patrzymy na średnią tygodniową!',
        dtstart: formatDateTimeLocal(firstWeekday, r.weekdayTime),
        rrule: `FREQ=WEEKLY;BYDAY=${r.weekdays.join(',')};COUNT=36`,
      })
    );
  }

  // 2. Ważenie weekendowe (np. Sobota o 9:00)
  if (r.weekendDay) {
    const firstWeekend = nextDayOfWeek(start, r.weekendDay);
    events.push(
      buildEvent({
        uid: 'plan5kg-weigh-weekend@local',
        summary: 'Ważenie weekendowe (Plan -5 kg)',
        description: 'Poranne ważenie na czczo. Sprawdź w apce średnią z całego tygodnia!',
        dtstart: formatDateTimeLocal(firstWeekend, r.weekendTime),
        rrule: `FREQ=WEEKLY;BYDAY=${r.weekendDay};COUNT=14`,
      })
    );
  }

  // 3. Pomiar obwodu pasa co 2 tygodnie (np. Niedziela 9:00)
  if (r.waistDay) {
    const firstWaist = nextDayOfWeek(start, r.waistDay);
    events.push(
      buildEvent({
        uid: 'plan5kg-waist@local',
        summary: 'Pomiar pasa na wysokości pępka (Plan -5 kg)',
        description: 'Zmierz obwód pasa rano na czczo, na swobodnym wydechu, bez wciągania brzucha.',
        dtstart: formatDateTimeLocal(firstWaist, r.weekendTime),
        rrule: `FREQ=WEEKLY;INTERVAL=2;BYDAY=${r.waistDay};COUNT=8`,
      })
    );
  }

  // 4. Opcjonalne przypomnienie o śnie
  if (r.includeSleep && r.sleepTime) {
    const firstDay = new Date(start + 'T00:00:00');
    events.push(
      buildEvent({
        uid: 'plan5kg-sleep@local',
        summary: 'Czas się zbierać do spania (cel ~7h snu)',
        description: 'Lepszy sen = mniej hormonu głodu i mniejsza ochota na słodycze jutro!',
        dtstart: formatDateTimeLocal(firstDay, r.sleepTime),
        rrule: 'FREQ=DAILY;COUNT=84',
      })
    );
  }

  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Plan -5 kg//PWA//PL',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    ...events,
    'END:VCALENDAR',
  ].join('\r\n');
}

export function downloadCalendarICS(state) {
  const ics = generateCalendarICS(state);
  const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'plan-5kg-przypomnienia.ics';
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
