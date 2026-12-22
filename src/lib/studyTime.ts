import type { StudyTimeRecord } from '../types';

/** The day on the user's own calendar, such as '2026-12-21'. */
export function studyDay(date: Date): string {
  const two = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`;
}

/** The seven days of the week that has `date` in it. `firstDay` is 1 for Monday up to 7 for Sunday. */
export function studyWeek(date: Date, firstDay: number): Date[] {
  const back = (date.getDay() - firstDay % 7 + 7) % 7;
  return Array.from({ length: 7 }, (_, index) =>
    new Date(date.getFullYear(), date.getMonth(), date.getDate() - back + index));
}

export function studyTimeKey(day: string, pdfId: string): string {
  return `${day}:${pdfId}`;
}

export function addToStudyTime(records: StudyTimeRecord[], day: string, pdfId: string, ms: number): StudyTimeRecord[] {
  const key = studyTimeKey(day, pdfId);
  if (!records.some((record) => record.key === key)) return [...records, { key, day, pdfId, ms }];
  return records.map((record) => record.key === key ? { ...record, ms: record.ms + ms } : record);
}

export function totalStudyTime(records: StudyTimeRecord[]): number {
  return records.reduce((total, { ms }) => total + ms, 0);
}

export function formatStudyDuration(ms: number): string {
  const minutes = Math.floor(ms / 60_000);
  if (minutes < 1) return ms > 0 ? 'under a minute' : '0 min';
  const hours = Math.floor(minutes / 60);
  if (hours === 0) return `${minutes} min`;
  return minutes % 60 ? `${hours} h ${minutes % 60} min` : `${hours} h`;
}
