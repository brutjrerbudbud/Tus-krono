import { SUBJECT_MAP } from '../data/tusSubjects';
import { StudySession } from '../types';
import { formatDurationHM } from './dateAndStats';

function toUtcIcsStamp(ms: number): string {
  const d = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, '0');
  return (
    d.getUTCFullYear() +
    pad(d.getUTCMonth() + 1) +
    pad(d.getUTCDate()) +
    'T' +
    pad(d.getUTCHours()) +
    pad(d.getUTCMinutes()) +
    pad(d.getUTCSeconds()) +
    'Z'
  );
}

function escapeIcsText(text: string): string {
  return text
    .replace(/\\/g, '\\\\')
    .replace(/\n/g, '\\n')
    .replace(/,/g, '\\,')
    .replace(/;/g, '\\;');
}

export function buildGoogleCalendarEventUrl(params: {
  title: string;
  startMs: number;
  endMs: number;
  details?: string;
}): string {
  const qs = new URLSearchParams({
    action: 'TEMPLATE',
    text: params.title,
    dates: `${toUtcIcsStamp(params.startMs)}/${toUtcIcsStamp(params.endMs)}`,
    details: params.details || 'TUS Kronometre üzerinden eklendi.',
  });
  return `https://calendar.google.com/calendar/render?${qs.toString()}`;
}

export function buildSessionGoogleCalendarUrl(session: StudySession): string {
  const subject = SUBJECT_MAP[session.subjectId];
  const title = `TUS Çalışma: ${subject?.name || session.subjectId} (${formatDurationHM(
    session.durationSec
  )})`;
  const parts = [
    `Ders: ${subject?.name || session.subjectId}`,
    `Süre: ${formatDurationHM(session.durationSec)}`,
    session.questionsSolved ? `Çözülen Soru: ${session.questionsSolved}` : '',
    session.note ? `Not: ${session.note}` : '',
  ].filter(Boolean);

  return buildGoogleCalendarEventUrl({
    title,
    startMs: session.startTime,
    endMs: Math.max(session.endTime, session.startTime + 60000),
    details: parts.join('\n'),
  });
}

export function buildIcsContent(
  sessions: StudySession[],
  tusExamDate: string,
  tusExamTitle: string
): string {
  const active = sessions.filter((s) => !s.deleted && s.durationSec > 0);
  const nowStamp = toUtcIcsStamp(Date.now());
  const lines: string[] = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//TUS Kronometre//TR',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'X-WR-CALNAME:TUS Kronometre',
  ];

  // Add TUS Exam event
  if (tusExamDate) {
    const [y, m, d] = tusExamDate.split('-').map(Number);
    const examStart = new Date(y || 2027, (m || 3) - 1, d || 21, 10, 15, 0).getTime();
    const examEnd = examStart + 135 * 60 * 1000;
    lines.push(
      'BEGIN:VEVENT',
      `UID:tus-exam-${tusExamDate}@tuskronometre`,
      `DTSTAMP:${nowStamp}`,
      `DTSTART:${toUtcIcsStamp(examStart)}`,
      `DTEND:${toUtcIcsStamp(examEnd)}`,
      `SUMMARY:${escapeIcsText(tusExamTitle || 'TUS Sınavı')}`,
      `DESCRIPTION:${escapeIcsText('TUS Kronometre sınav geri sayım hedefi')}`,
      'END:VEVENT'
    );
  }

  for (const ses of active) {
    const sub = SUBJECT_MAP[ses.subjectId];
    const summary = `TUS: ${sub?.shortName || ses.subjectId} (${formatDurationHM(ses.durationSec)})`;
    const desc = [
      `Ders: ${sub?.name || ses.subjectId}`,
      `Süre: ${formatDurationHM(ses.durationSec)}`,
      ses.questionsSolved ? `Soru: ${ses.questionsSolved}` : '',
      ses.note ? `Not: ${ses.note}` : '',
    ]
      .filter(Boolean)
      .join('\n');

    lines.push(
      'BEGIN:VEVENT',
      `UID:${ses.id}@tuskronometre`,
      `DTSTAMP:${nowStamp}`,
      `DTSTART:${toUtcIcsStamp(ses.startTime)}`,
      `DTEND:${toUtcIcsStamp(Math.max(ses.endTime, ses.startTime + 60000))}`,
      `SUMMARY:${escapeIcsText(summary)}`,
      `DESCRIPTION:${escapeIcsText(desc)}`,
      'END:VEVENT'
    );
  }

  lines.push('END:VCALENDAR');
  return lines.join('\r\n');
}

export async function pushSessionsToGoogleCalendarApi(params: {
  sessions: StudySession[];
  calendarId: string;
  accessToken: string;
  alreadySyncedIds: string[];
}): Promise<{ syncedIds: string[]; uploadedCount: number; error?: string }> {
  const { sessions, calendarId, accessToken, alreadySyncedIds } = params;
  const token = accessToken.trim();
  const calId = (calendarId || 'primary').trim();
  if (!token) {
    return {
      syncedIds: alreadySyncedIds,
      uploadedCount: 0,
      error: 'Google Calendar API erişim belirteci (Access Token) gerekli.',
    };
  }

  const syncedSet = new Set(alreadySyncedIds);
  const pending = sessions.filter(
    (s) => !s.deleted && s.durationSec >= 60 && !syncedSet.has(s.id)
  );

  if (pending.length === 0) {
    return { syncedIds: Array.from(syncedSet), uploadedCount: 0 };
  }

  let uploadedCount = 0;
  for (const ses of pending) {
    const sub = SUBJECT_MAP[ses.subjectId];
    const summary = `TUS: ${sub?.shortName || ses.subjectId} (${formatDurationHM(ses.durationSec)})`;
    const description = [
      `Ders: ${sub?.name || ses.subjectId}`,
      `Süre: ${formatDurationHM(ses.durationSec)}`,
      ses.questionsSolved ? `Çözülen Soru: ${ses.questionsSolved}` : '',
      ses.note ? `Not: ${ses.note}` : '',
    ]
      .filter(Boolean)
      .join('\n');

    const res = await fetch(
      `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calId)}/events`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          summary,
          description,
          start: { dateTime: new Date(ses.startTime).toISOString() },
          end: {
            dateTime: new Date(Math.max(ses.endTime, ses.startTime + 60000)).toISOString(),
          },
        }),
      }
    );

    if (!res.ok) {
      const msg =
        res.status === 401
          ? 'Google erişim belirteci geçersiz veya süresi dolmuş (401).'
          : `Google Calendar API hatası (${res.status}).`;
      return { syncedIds: Array.from(syncedSet), uploadedCount, error: msg };
    }

    syncedSet.add(ses.id);
    uploadedCount++;
  }

  return { syncedIds: Array.from(syncedSet), uploadedCount };
}
