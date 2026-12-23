import React from 'react';
import { Sparkles, Target, X } from 'lucide-react';
import { AppSettings } from '../types';
import { formatDurationHM } from '../utils/dateAndStats';
import { TUS_BRANCH_PRESETS, TargetScorePlan } from '../utils/targetScoreEngine';

interface TargetScoreModalProps {
  open: boolean;
  settings: AppSettings;
  plan: TargetScorePlan;
  onClose: () => void;
  onApplyTargetScore: (
    nextScore: number,
    nextType: 'klinik' | 'temel',
    branchLabel?: string,
    autoAdapt?: boolean
  ) => void;
  onToggleAutoAdapt: (enabled: boolean) => void;
  onApplyAllToApp: () => void;
}

export const TargetScoreModal: React.FC<TargetScoreModalProps> = ({
  open,
  settings,
  plan,
  onClose,
  onApplyTargetScore,
  onToggleAutoAdapt,
  onApplyAllToApp,
}) => {
  if (!open) return null;

  return (
    <div className="modal-backdrop" onClick={onClose} role="dialog" aria-modal="true">
      <div className="modal-sheet" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div className="goal-label-group">
            <div className="modal-icon-badge">
              <Target size={18} />
            </div>
            <div>
              <h3>Hedef TUS Puanım</h3>
              <span className="muted-sm">
                Hedef puanına göre tüm günlük/haftalık hedefler ve etütler otomatik şekillenir
              </span>
            </div>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Kapat">
            <X size={16} />
          </button>
        </div>

        {/* Score Type + Big Slider / Stepper */}
        <div className="target-hero-box">
          <div className="target-hero-top">
            <div className="mini-tabs">
              <button
                type="button"
                className={settings.targetScoreType === 'klinik' ? 'active' : ''}
                onClick={() =>
                  onApplyTargetScore(
                    settings.targetTusScore,
                    'klinik',
                    settings.targetBranchName,
                    settings.autoAdaptToTargetScore
                  )
                }
              >
                Klinik Puanı (K)
              </button>
              <button
                type="button"
                className={settings.targetScoreType === 'temel' ? 'active' : ''}
                onClick={() =>
                  onApplyTargetScore(
                    settings.targetTusScore,
                    'temel',
                    settings.targetBranchName,
                    settings.autoAdaptToTargetScore
                  )
                }
              >
                Temel Puanı (T)
              </button>
            </div>
            <span className="intensity-pill">{plan.intensityLabel}</span>
          </div>

          <div className="target-score-big-row">
            <button
              type="button"
              className="btn-outline btn-sm"
              onClick={() =>
                onApplyTargetScore(
                  Math.max(48, Math.round((settings.targetTusScore - 0.5) * 10) / 10),
                  settings.targetScoreType,
                  settings.targetBranchName,
                  settings.autoAdaptToTargetScore
                )
              }
            >
              -0.5
            </button>

            <div className="target-score-readout">
              <strong className="tabular-nums">{settings.targetTusScore.toFixed(1)}</strong>
              <span>
                {settings.targetBranchName
                  ? `${settings.targetBranchName} · `
                  : ''}
                {settings.targetScoreType === 'temel' ? 'Temel (T)' : 'Klinik (K)'}
              </span>
            </div>

            <button
              type="button"
              className="btn-outline btn-sm"
              onClick={() =>
                onApplyTargetScore(
                  Math.min(82, Math.round((settings.targetTusScore + 0.5) * 10) / 10),
                  settings.targetScoreType,
                  settings.targetBranchName,
                  settings.autoAdaptToTargetScore
                )
              }
            >
              +0.5
            </button>
          </div>

          <input
            type="range"
            className="target-slider"
            min={50}
            max={80}
            step={0.5}
            value={settings.targetTusScore}
            onChange={(e) =>
              onApplyTargetScore(
                Number(e.target.value),
                settings.targetScoreType,
                undefined,
                settings.autoAdaptToTargetScore
              )
            }
          />
        </div>

        {/* Quick TUS Branch Reference Presets */}
        <div>
          <div className="subject-group-label">Branş Referansları (Yaklaşık Taban Puan)</div>
          <div className="subject-grid">
            {TUS_BRANCH_PRESETS.map((b) => {
              const isMatch =
                settings.targetBranchName === b.name &&
                Math.abs(settings.targetTusScore - b.score) < 0.2;
              return (
                <button
                  key={b.id}
                  type="button"
                  className={`subject-chip ${isMatch ? 'selected' : ''}`}
                  onClick={() =>
                    onApplyTargetScore(
                      b.score,
                      b.scoreType,
                      b.name,
                      settings.autoAdaptToTargetScore
                    )
                  }
                >
                  <span>{b.name}</span>
                  <small style={{ opacity: 0.78 }}>{b.score.toFixed(1)}</small>
                </button>
              );
            })}
          </div>
        </div>

        {/* Auto-Shaped Plan Preview */}
        <div className="shaped-plan-grid">
          <div className="shaped-plan-tile">
            <span className="muted-sm">Gereken Tahmini Net</span>
            <strong className="tabular-nums">~{plan.neededTotalNet} net</strong>
            <small className="muted-sm">
              T: ~{plan.neededTemelNet} · K: ~{plan.neededKlinikNet}
            </small>
          </div>
          <div className="shaped-plan-tile">
            <span className="muted-sm">Günlük Takvim Hedefi</span>
            <strong className="tabular-nums">{formatDurationHM(plan.recommendedDailyMin * 60)}</strong>
            <small className="muted-sm">
              Haftalık: {formatDurationHM(plan.recommendedWeeklyMin * 60)}
            </small>
          </div>
          <div className="shaped-plan-tile">
            <span className="muted-sm">Önerilen Etüt Düzeni</span>
            <strong className="tabular-nums">
              {plan.recommendedSchedule.studyMin}/{plan.recommendedSchedule.breakMin} dk ×{' '}
              {plan.recommendedSchedule.repeats}
            </strong>
            <small className="muted-sm">
              İdeal: %{plan.idealTemelSharePct} T / %{plan.idealKlinikSharePct} K
            </small>
          </div>
        </div>

        <label className="checkbox-pill">
          <input
            type="checkbox"
            checked={settings.autoAdaptToTargetScore}
            onChange={(e) => onToggleAutoAdapt(e.target.checked)}
          />
          <span>Hedef puanı değiştirdikçe günlük/haftalık hedefleri ve kotaları otomatik güncelle</span>
        </label>

        <div className="modal-footer">
          <button
            type="button"
            className="btn-primary"
            style={{ width: '100%' }}
            onClick={() => {
              onApplyAllToApp();
              onClose();
            }}
          >
            <Sparkles size={16} />
            <span>Tüm Uygulamayı {settings.targetTusScore.toFixed(1)} Hedefine Göre Şekillendir</span>
          </button>
        </div>
      </div>
    </div>
  );
};
