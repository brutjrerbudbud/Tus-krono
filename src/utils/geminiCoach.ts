import { TUS_SUBJECTS } from '../data/tusSubjects';
import { AppState } from '../types';
import {
  StudyStatsSummary,
  formatDurationHM,
  getTusCountdown,
} from './dateAndStats';

export function buildTusReviewPrompt(state: AppState, stats: StudyStatsSummary): string {
  const countdown = getTusCountdown(state.settings.tusExamDate);
  const activeExams = state.exams
    .filter((e) => !e.deleted)
    .sort((a, b) => a.date.localeCompare(b.date));
  const generalExams = activeExams.filter((e) => e.kind === 'general').slice(-6);
  const subjectExams = activeExams.filter((e) => e.kind === 'subject').slice(-8);

  const subjectLines = TUS_SUBJECTS.map((s) => {
    const weekSec = stats.subjectTotalsWeek[s.id] || 0;
    const monthSec = stats.subjectTotalsMonth[s.id] || 0;
    return `- ${s.name} (${s.category}): Bu hafta ${formatDurationHM(weekSec)}, Bu ay ${formatDurationHM(monthSec)}`;
  }).join('\n');

  const generalExamLines =
    generalExams.length > 0
      ? generalExams
          .map(
            (e) =>
              `- ${e.date} | ${e.title}: Temel ${e.temelNet ?? '-'} net, Klinik ${
                e.klinikNet ?? '-'
              } net, Toplam ${e.totalNet} net, Puan: ${
                (state.settings.targetScoreType === 'temel' ? e.temelScore : e.klinikScore) ??
                e.score ??
                '-'
              }`
          )
          .join('\n')
      : '- Henüz genel deneme kaydı yok';

  const subjectExamLines =
    subjectExams.length > 0
      ? subjectExams
          .map((e) => `- ${e.date} | ${e.title} (${e.subjectId}): ${e.totalNet} net`)
          .join('\n')
      : '- Henüz ders bazlı deneme kaydı yok';

  return `Sen deneyimli bir TUS (Tıpta Uzmanlık Sınavı) çalışma koçusun. Aşağıdaki gerçek çalışma ve deneme verilerimi analiz edip bana kısa, somut ve motive edici bir Türkçe değerlendirme yaz.

## Mevcut TUS Durumu
- Sınav: ${state.settings.tusExamTitle} (${state.settings.tusExamDate}) — Kalan: ${countdown.days} gün ${countdown.hours} saat
- Hedef TUS Puanı: ${state.settings.targetTusScore.toFixed(1)} (${
    state.settings.targetScoreType === 'temel' ? 'Temel Puan' : 'Klinik Puan'
  }${state.settings.targetBranchName ? ` · Hedef Branş: ${state.settings.targetBranchName}` : ''})
- Günlük Hedef: ${formatDurationHM(state.settings.dailyGoalMin * 60)} | Haftalık Hedef: ${formatDurationHM(
    state.settings.weeklyGoalMin * 60
  )}
- Bugün: ${formatDurationHM(stats.todaySec)} | Bu Hafta: ${formatDurationHM(
    stats.currentWeekSec
  )} | Bu Ay: ${formatDurationHM(stats.currentMonthSec)}
- 7 Günlük Ortalama: ${formatDurationHM(stats.dailyAverage7dSec)} | 30 Günlük Ortalama: ${formatDurationHM(
    stats.dailyAverage30dSec
  )}
- Seri (Streak): ${stats.streakDays} gün (En iyi: ${stats.bestStreakDays} gün)
- En Verimli Saat: ${
    stats.peakHour !== null ? `${String(stats.peakHour).padStart(2, '0')}:00` : 'Henüz veri yok'
  }

## Ders Bazlı Çalışma Dağılımı
${subjectLines}

## Son Genel TUS Denemeleri
${generalExamLines}

## Son Ders Bazlı Denemeler
${subjectExamLines}

Lütfen şu 4 başlıkta net ve uygulanabilir yanıt ver:
1. Genel Tempo & Hedef Durumu
2. İhmal Edilen / Dengesiz TUS Dersleri
3. Deneme Trendi & Hedef Puan (${state.settings.targetTusScore.toFixed(1)}) Analizi
4. Önümüzdeki 7 Gün İçin 3 Somut Aksiyon`;
}

export async function requestGeminiCoachReview(
  apiKey: string,
  state: AppState,
  stats: StudyStatsSummary
): Promise<{ text?: string; error?: string }> {
  const key = apiKey.trim();
  if (!key) {
    return {
      error:
        'Doğrudan analiz için Gemini API anahtarı gir ya da "Özeti Kopyala & Gemini App\'te Aç" butonunu kullan.',
    };
  }

  const prompt = buildTusReviewPrompt(state, stats);

  try {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(
        key
      )}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ role: 'user', parts: [{ text: prompt }] }],
          generationConfig: {
            temperature: 0.6,
            maxOutputTokens: 1200,
          },
        }),
      }
    );

    if (!res.ok) {
      const errText =
        res.status === 400 || res.status === 403
          ? 'Gemini API anahtarı geçersiz veya yetkisiz.'
          : `Gemini API hatası (${res.status}).`;
      return { error: errText };
    }

    const data = (await res.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    const text =
      data?.candidates?.[0]?.content?.parts
        ?.map((p) => p.text || '')
        .join('')
        .trim() || '';

    if (!text) {
      return { error: 'Gemini boş yanıt döndürdü.' };
    }

    return { text };
  } catch {
    return { error: 'Gemini API sunucusuna ulaşılamadı. İnternet bağlantını kontrol et.' };
  }
}
