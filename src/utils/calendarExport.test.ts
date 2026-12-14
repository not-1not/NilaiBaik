import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildDefaultAcademicMilestones,
  buildGoogleCalendarTemplateUrl,
  generateIcsCalendar,
  getLocalIsoDate,
} from './calendarExport';

test('getLocalIsoDate formats local date components with zero-padding', () => {
  const localMorning = new Date(2026, 0, 5, 0, 15, 0);
  assert.equal(getLocalIsoDate(localMorning), '2026-01-05');
});

test('buildDefaultAcademicMilestones returns 4 semester-aware milestones', () => {
  const sem1 = buildDefaultAcademicMilestones('2025/2026', '1');
  const sem2 = buildDefaultAcademicMilestones('2025/2026', '2');
  assert.equal(sem1.length, 4);
  assert.equal(sem2.length, 4);
  assert.ok(sem1[0].date.startsWith('2025-'));
  assert.ok(sem2[0].date.startsWith('2026-'));
});

test('generateIcsCalendar and buildGoogleCalendarTemplateUrl produce valid calendar payloads', () => {
  const reminders = buildDefaultAcademicMilestones('2025/2026', '2');
  const ics = generateIcsCalendar(reminders, 'SD Negeri 1 Nusantara', 'Kelas 4A');
  assert.ok(ics.includes('BEGIN:VCALENDAR'));
  assert.ok(ics.includes('END:VCALENDAR'));
  assert.ok(ics.includes('DTSTART;VALUE=DATE:20260316'));
  assert.ok(ics.includes('DTEND;VALUE=DATE:20260317'));

  const gcalUrl = buildGoogleCalendarTemplateUrl(
    reminders[0],
    'SD Negeri 1 Nusantara',
    'Kelas 4A'
  );
  assert.ok(gcalUrl.startsWith('https://calendar.google.com/calendar/render?'));
  assert.ok(gcalUrl.includes('action=TEMPLATE'));
  assert.ok(gcalUrl.includes('20260316%2F20260317'));
});
