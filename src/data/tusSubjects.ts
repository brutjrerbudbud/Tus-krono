import { SchedulePreset, TusSubject, TusSubjectId } from '../types';

export const TUS_SUBJECTS: TusSubject[] = [
  // Temel Bilimler (100 soru dağılımı)
  {
    id: 'anatomi',
    name: 'Anatomi',
    shortName: 'Anatomi',
    category: 'temel',
    color: '#f97316',
    questionCount: 14,
  },
  {
    id: 'fizyoloji_histoloji',
    name: 'Fizyoloji - Histoloji - Embriyoloji',
    shortName: 'Fizyoloji/Histo',
    category: 'temel',
    color: '#eab308',
    questionCount: 18,
  },
  {
    id: 'biyokimya',
    name: 'Biyokimya',
    shortName: 'Biyokimya',
    category: 'temel',
    color: '#84cc16',
    questionCount: 18,
  },
  {
    id: 'mikrobiyoloji',
    name: 'Mikrobiyoloji',
    shortName: 'Mikrobiyoloji',
    category: 'temel',
    color: '#10b981',
    questionCount: 18,
  },
  {
    id: 'patoloji',
    name: 'Patoloji',
    shortName: 'Patoloji',
    category: 'temel',
    color: '#ec4899',
    questionCount: 18,
  },
  {
    id: 'farmakoloji',
    name: 'Farmakoloji',
    shortName: 'Farmakoloji',
    category: 'temel',
    color: '#a855f7',
    questionCount: 18,
  },
  // Klinik Bilimler (100 soru dağılımı)
  {
    id: 'dahiliye',
    name: 'Dahiliye',
    shortName: 'Dahiliye',
    category: 'klinik',
    color: '#3b82f6',
    questionCount: 28,
  },
  {
    id: 'pediatri',
    name: 'Pediatri',
    shortName: 'Pediatri',
    category: 'klinik',
    color: '#06b6d4',
    questionCount: 24,
  },
  {
    id: 'genel_cerrahi',
    name: 'Genel Cerrahi',
    shortName: 'Genel Cerrahi',
    category: 'klinik',
    color: '#ef4444',
    questionCount: 20,
  },
  {
    id: 'kadin_dogum',
    name: 'Kadın Doğum',
    shortName: 'Kadın Doğum',
    category: 'klinik',
    color: '#f43f5e',
    questionCount: 12,
  },
  {
    id: 'kucuk_stajlar',
    name: 'Küçük Stajlar',
    shortName: 'Küçük Stajlar',
    category: 'klinik',
    color: '#6366f1',
    questionCount: 16,
  },
];

export const SUBJECT_MAP: Record<TusSubjectId, TusSubject> = TUS_SUBJECTS.reduce(
  (acc, s) => {
    acc[s.id] = s;
    return acc;
  },
  {} as Record<TusSubjectId, TusSubject>
);

export const DEFAULT_PRESETS: SchedulePreset[] = [
  { id: 'p-50-10-5', name: '50/10 Klasik Etüt (×5)', studyMin: 50, breakMin: 10, repeats: 5 },
  { id: 'p-60-15-4', name: '60/15 Derin Blok (×4)', studyMin: 60, breakMin: 15, repeats: 4 },
  { id: 'p-45-10-6', name: '45/10 Tempo (×6)', studyMin: 45, breakMin: 10, repeats: 6 },
  { id: 'p-25-5-8', name: '25/5 Pomodoro (×8)', studyMin: 25, breakMin: 5, repeats: 8 },
];

export interface ExamSimPreset {
  id: string;
  name: string;
  durationMin: number;
  description: string;
  defaultSubjectId: TusSubjectId;
}

export const TUS_EXAM_SIM_PRESETS: ExamSimPreset[] = [
  {
    id: 'sim-temel',
    name: 'TUS Temel Bilimler',
    durationMin: 135,
    description: '100 soru · 135 dakika (Gerçek TUS süresi)',
    defaultSubjectId: 'patoloji',
  },
  {
    id: 'sim-klinik',
    name: 'TUS Klinik Bilimler',
    durationMin: 135,
    description: '100 soru · 135 dakika (Gerçek TUS süresi)',
    defaultSubjectId: 'dahiliye',
  },
  {
    id: 'sim-mini',
    name: 'Mini Branş Denemesi',
    durationMin: 45,
    description: 'Hızlı branş testi · 45 dakika',
    defaultSubjectId: 'dahiliye',
  },
];
