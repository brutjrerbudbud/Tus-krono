import React, { useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import {
  BatteryCharging,
  CalendarClock,
  CalendarPlus,
  Camera,
  CheckCircle2,
  Download,
  ExternalLink,
  RefreshCw,
  Smartphone,
  Sparkles,
  Upload,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { AppSettings, AppState } from '../types';
import {
  buildGoogleCalendarEventUrl,
  buildIcsContent,
  pushSessionsToGoogleCalendarApi,
} from '../utils/googleCalendar';
import { mergeAppStates } from '../utils/storage';

interface DesktopBridge {
  isDesktop: boolean;
  startSyncServer: (pin: string) => Promise<{ running: boolean; urls: string[]; port: number }>;
  stopSyncServer: () => Promise<{ running: boolean }>;
  getSyncStatus: () => Promise<{ running: boolean; urls: string[]; port: number }>;
  pushState: (state: AppState) => void;
  onRemoteMergedState: (cb: (merged: AppState) => void) => () => void;
  setKeepAwake: (v: boolean) => void;
}

declare global {
  interface Window {
    tusDesktop?: DesktopBridge;
  }
}

interface SyncViewProps {
  state: AppState;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
  onReplaceState: (next: AppState) => void;
}

export const SyncView: React.FC<SyncViewProps> = ({
  state,
  onUpdateSettings,
  onReplaceState,
}) => {
  const isDesktop = Boolean(window.tusDesktop?.isDesktop);
  const [serverRunning, setServerRunning] = useState(false);
  const [serverUrls, setServerUrls] = useState<string[]>([]);
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [syncStatus, setSyncStatus] = useState<string>('');
  const [syncError, setSyncError] = useState<string>('');
  const [syncing, setSyncing] = useState(false);
  const [gcalSyncing, setGcalSyncing] = useState(false);
  const [gcalMessage, setGcalMessage] = useState('');
  const [gcalError, setGcalError] = useState('');

  // Camera QR Scanner state (BarcodeDetector API on Android/Chromium)
  const [scannerOpen, setScannerOpen] = useState(false);
  const [scannerError, setScannerError] = useState('');
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const stopCameraScanner = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setScannerOpen(false);
  };

  useEffect(() => {
    return () => {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
      }
    };
  }, []);

  const startCameraScanner = async () => {
    setScannerError('');
    const BarcodeDetectorCtor = (
      window as unknown as {
        BarcodeDetector?: new (opts: { formats: string[] }) => {
          detect: (src: HTMLVideoElement) => Promise<Array<{ rawValue: string }>>;
        };
      }
    ).BarcodeDetector;

    if (!navigator.mediaDevices?.getUserMedia) {
      setScannerError('Bu cihazda kamera erişimi desteklenmiyor. Adresi elle girebilirsin.');
      return;
    }
    if (!BarcodeDetectorCtor) {
      setScannerError(
        'Tarayıcıda dahili QR algılayıcı bulunamadı — PC adresini ve PIN kodunu doğrudan yazabilirsin.'
      );
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' },
      });
      streamRef.current = stream;
      setScannerOpen(true);

      window.setTimeout(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.play().catch(() => {});
        }
      }, 80);

      const detector = new BarcodeDetectorCtor({ formats: ['qr_code'] });
      const poll = window.setInterval(async () => {
        if (!videoRef.current || !streamRef.current) {
          window.clearInterval(poll);
          return;
        }
        try {
          const codes = await detector.detect(videoRef.current);
          if (codes.length > 0 && codes[0].rawValue) {
            const parsed = JSON.parse(codes[0].rawValue) as { url?: string; pin?: string };
            if (parsed.url) {
              onUpdateSettings({
                syncPeerUrl: parsed.url,
                syncPin: parsed.pin || state.settings.syncPin,
              });
              setSyncStatus(`QR kod okundu: ${parsed.url} — Şimdi Senkronize Et'e basabilirsin.`);
              window.clearInterval(poll);
              stopCameraScanner();
            }
          }
        } catch {
          // Wait for valid QR frame
        }
      }, 400);
    } catch {
      setScannerError('Kamera izni alınamadı.');
      stopCameraScanner();
    }
  };

  const handleGoogleOAuthSignIn = () => {
    const clientId = (state.settings.googleOAuthClientId || '').trim();
    if (!clientId) {
      setGcalError(
        'Tek tık Google girişi için Google Cloud Console OAuth Client ID gir (veya aşağıya doğrudan Access Token yapıştır).'
      );
      return;
    }
    const redirectUri = `${window.location.origin}${window.location.pathname}`;
    const authUrl = new URL('https://accounts.google.com/o/oauth2/v2/auth');
    authUrl.searchParams.set('client_id', clientId);
    authUrl.searchParams.set('redirect_uri', redirectUri);
    authUrl.searchParams.set('response_type', 'token');
    authUrl.searchParams.set('scope', 'https://www.googleapis.com/auth/calendar.events');
    authUrl.searchParams.set('prompt', 'consent');
    window.open(authUrl.toString(), '_blank', 'noopener,noreferrer');
    setGcalMessage(
      'Google giriş sayfası açıldı. Onay sonrası adres çubuğundaki access_token otomatik algılanır veya kopyalayabilirsin.'
    );
    setGcalError('');
  };

  const primaryUrl = serverUrls[0] || '';

  useEffect(() => {
    if (!isDesktop || !window.tusDesktop) return;
    window.tusDesktop
      .getSyncStatus()
      .then((res) => {
        setServerRunning(res.running);
        setServerUrls(res.urls || []);
      })
      .catch(() => {});
  }, [isDesktop]);

  useEffect(() => {
    if (!serverRunning || !primaryUrl) {
      setQrDataUrl('');
      return;
    }
    const payload = JSON.stringify({ url: primaryUrl, pin: state.settings.syncPin || '4873' });
    QRCode.toDataURL(payload, {
      width: 190,
      margin: 2,
      color: { dark: '#000000', light: '#ffffff' },
    })
      .then(setQrDataUrl)
      .catch(() => setQrDataUrl(''));
  }, [serverRunning, primaryUrl, state.settings.syncPin]);

  const handleToggleServer = async () => {
    if (!window.tusDesktop) return;
    setSyncError('');
    try {
      if (serverRunning) {
        await window.tusDesktop.stopSyncServer();
        setServerRunning(false);
        setServerUrls([]);
        setSyncStatus('Yerel senkronizasyon sunucusu kapatıldı.');
      } else {
        window.tusDesktop.pushState(state);
        const res = await window.tusDesktop.startSyncServer(state.settings.syncPin || '4873');
        setServerRunning(res.running);
        setServerUrls(res.urls || []);
        setSyncStatus('Sunucu aktif. Android cihazından aynı Wi-Fi üzerinden bağlanabilirsin.');
      }
    } catch {
      setSyncError('Senkronizasyon sunucusu başlatılamadı.');
    }
  };

  const handleSyncWithPeer = async () => {
    const rawUrl = state.settings.syncPeerUrl.trim().replace(/\/+$/, '');
    if (!rawUrl) {
      setSyncError('Önce PC uygulamasındaki yerel adres bilgisini (ör. http://192.168.1.25:48731) gir.');
      return;
    }
    setSyncing(true);
    setSyncError('');
    setSyncStatus('');

    try {
      const res = await fetch(`${rawUrl}/sync`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-TUS-PIN': state.settings.syncPin || '4873',
        },
        body: JSON.stringify(state),
      });
      if (!res.ok) {
        const msg = res.status === 401 ? 'PIN kodu eşleşmiyor.' : `Sunucu hatası (${res.status})`;
        throw new Error(msg);
      }
      const remoteMerged = (await res.json()) as AppState;
      const finalMerged = mergeAppStates(state, remoteMerged);
      onReplaceState(finalMerged);
      setSyncStatus(
        `Senkronizasyon başarılı (${new Date().toLocaleTimeString('tr-TR', {
          hour: '2-digit',
          minute: '2-digit',
        })})`
      );
    } catch (err) {
      setSyncError(
        err instanceof Error
          ? err.message
          : 'Bağlantı kurulamadı. İki cihazın da aynı Wi-Fi ağında olduğundan emin ol.'
      );
    } finally {
      setSyncing(false);
    }
  };

  const handleExportIcs = () => {
    const ics = buildIcsContent(
      state.sessions,
      state.settings.tusExamDate,
      state.settings.tusExamTitle
    );
    const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `tus-kronometre-${new Date().toISOString().slice(0, 10)}.ics`;
    a.click();
    URL.revokeObjectURL(url);
    setGcalMessage('.ics takvim dosyası indirildi — Google Takvim > Ayarlar > İçe Aktar ile yükleyebilirsin.');
    setGcalError('');
  };

  const handleGoogleApiSync = async () => {
    setGcalSyncing(true);
    setGcalMessage('');
    setGcalError('');
    try {
      const res = await pushSessionsToGoogleCalendarApi({
        sessions: state.sessions,
        calendarId: state.settings.googleCalendarId || 'primary',
        accessToken: state.settings.googleCalendarToken || '',
        alreadySyncedIds: state.settings.googleCalendarSyncedIds || [],
      });
      if (res.uploadedCount > 0) {
        onUpdateSettings({ googleCalendarSyncedIds: res.syncedIds });
      }
      if (res.error) {
        setGcalError(res.error);
      } else if (res.uploadedCount === 0) {
        setGcalMessage('Tüm çalışma oturumların zaten Google Takvim ile senkronize.');
      } else {
        setGcalMessage(`${res.uploadedCount} yeni çalışma oturumu Google Takvim'e eklendi.`);
      }
    } catch {
      setGcalError('Google Calendar API isteği başarısız oldu.');
    } finally {
      setGcalSyncing(false);
    }
  };

  const tusExamGcalUrl = (() => {
    const [y, m, d] = (state.settings.tusExamDate || '2027-03-21').split('-').map(Number);
    const startMs = new Date(y || 2027, (m || 3) - 1, d || 21, 10, 15, 0).getTime();
    return buildGoogleCalendarEventUrl({
      title: state.settings.tusExamTitle || 'TUS Sınavı',
      startMs,
      endMs: startMs + 135 * 60 * 1000,
      details: 'TUS Kronometre üzerinden eklendi.',
    });
  })();

  const handleExportJson = () => {
    const blob = new Blob([JSON.stringify(state, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `tus-kronometre-yedek-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setSyncStatus('JSON yedek dosyası indirildi.');
  };

  const handleImportJson = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result)) as AppState;
        if (!parsed || !Array.isArray(parsed.sessions)) {
          throw new Error('Geçersiz yedek dosyası.');
        }
        const merged = mergeAppStates(state, parsed);
        onReplaceState(merged);
        setSyncStatus('Yedek verileri mevcut kayıtlarla güvenle birleştirildi.');
        setSyncError('');
      } catch {
        setSyncError('Seçilen dosya geçerli bir TUS Kronometre yedeği değil.');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  return (
    <div className="sync-layout">
      {/* TUS Exam Countdown Settings */}
      <section className="card">
        <div className="section-title-row">
          <div className="goal-label-group">
            <CalendarClock size={18} className="text-emerald" />
            <div>
              <h3>TUS Geri Sayım Ayarı</h3>
              <span className="muted-sm">Üst barda ve screensaver ekranında görünür</span>
            </div>
          </div>
        </div>

        <div className="exam-form-row-2" style={{ marginTop: '0.75rem' }}>
          <label className="num-field">
            <span>Sınav Adı</span>
            <input
              type="text"
              value={state.settings.tusExamTitle}
              onChange={(e) => onUpdateSettings({ tusExamTitle: e.target.value })}
            />
          </label>
          <label className="num-field">
            <span>Sınav Tarihi</span>
            <input
              type="date"
              value={state.settings.tusExamDate}
              onChange={(e) => onUpdateSettings({ tusExamDate: e.target.value })}
            />
          </label>
        </div>
      </section>

      {/* Battery & OLED Screensaver Settings */}
      <section className="card">
        <div className="section-title-row">
          <div className="goal-label-group">
            <BatteryCharging size={18} className="text-emerald" />
            <div>
              <h3>Pil Tasarrufu & Yatay Screensaver</h3>
              <span className="muted-sm">
                Saf siyah OLED arka plan, 1 Hz zaman damgalı sayaç, sıfır gereksiz animasyon
              </span>
            </div>
          </div>
        </div>

        <div className="settings-stack">
          <label className="checkbox-pill">
            <input
              type="checkbox"
              checked={state.settings.autoLandscapeScreensaver}
              onChange={(e) =>
                onUpdateSettings({ autoLandscapeScreensaver: e.target.checked })
              }
            />
            <span>Telefonu yatay çevirince otomatik Screensaver / Odak moduna geç</span>
          </label>

          <label className="num-field" style={{ maxWidth: '320px' }}>
            <span>
              Screensaver Parlaklığı ({Math.round(state.settings.screensaverDimLevel * 100)}%)
            </span>
            <input
              type="range"
              min={0.25}
              max={1}
              step={0.05}
              value={state.settings.screensaverDimLevel}
              onChange={(e) =>
                onUpdateSettings({ screensaverDimLevel: Number(e.target.value) })
              }
            />
          </label>
        </div>
      </section>

      {/* PC <-> Android LAN Sync */}
      <section className="card">
        <div className="section-title-row">
          <div className="goal-label-group">
            <Smartphone size={18} className="text-emerald" />
            <div>
              <h3>PC ↔ Android Tam Senkronizasyon</h3>
              <span className="muted-sm">
                Oturumlar, takvim, denemeler, hedef puan, tüm hedefler, etüt düzeni, canlı kronometre, Gemini yorumları ve ayarlar otomatik eşitlenir
              </span>
            </div>
          </div>
        </div>

        <div className="sync-scope-pills">
          <span>✓ Çalışma Saatleri & Takvim</span>
          <span>✓ Genel & Ders Denemeleri</span>
          <span>✓ Hedef Puan & Branş Planı</span>
          <span>✓ Günlük / Haftalık / Ders Hedefleri</span>
          <span>✓ Etüt Düzeni & Ses Teması</span>
          <span>✓ Aktif Ders & Canlı Sayaç</span>
          <span>✓ TUS Tarihi & Tema</span>
          <span>✓ Gemini Koç Yorumları & Anahtarlar</span>
        </div>

        <div className="sync-grid">
          {isDesktop && (
            <div className="sync-box">
              <div className="sync-box-header">
                <strong>Bu PC (Ana Sunucu)</strong>
                <span className={`status-pill ${serverRunning ? 'online' : ''}`}>
                  {serverRunning ? <Wifi size={13} /> : <WifiOff size={13} />}
                  {serverRunning ? 'Açık' : 'Kapalı'}
                </span>
              </div>

              <label className="num-field">
                <span>Eşleştirme PIN Kodu</span>
                <input
                  type="text"
                  maxLength={8}
                  value={state.settings.syncPin}
                  onChange={(e) => onUpdateSettings({ syncPin: e.target.value })}
                />
              </label>

              <button
                type="button"
                className={serverRunning ? 'btn-outline' : 'btn-primary'}
                onClick={handleToggleServer}
              >
                {serverRunning ? 'Sunucuyu Durdur' : 'Senkronizasyon Sunucusunu Başlat'}
              </button>

              {serverRunning && primaryUrl && (
                <div className="qr-box">
                  {qrDataUrl && <img src={qrDataUrl} alt="Sync QR" className="qr-img" />}
                  <div className="muted-sm">Android uygulamasında bu adresi gir:</div>
                  <code className="url-code">{primaryUrl}</code>
                  {serverUrls.length > 1 && (
                    <div className="muted-sm">Alternatif: {serverUrls.slice(1).join(', ')}</div>
                  )}
                </div>
              )}
            </div>
          )}

          <div className="sync-box">
            <div className="sync-box-header">
              <strong>{isDesktop ? 'Başka Cihaza Bağlan' : 'PC Uygulamasına Bağlan'}</strong>
            </div>

            <label className="num-field">
              <span>PC Yerel Adresi (URL)</span>
              <input
                type="text"
                placeholder="http://192.168.1.25:48731"
                value={state.settings.syncPeerUrl}
                onChange={(e) => onUpdateSettings({ syncPeerUrl: e.target.value })}
              />
            </label>

            <label className="num-field">
              <span>Eşleştirme PIN Kodu</span>
              <input
                type="text"
                maxLength={8}
                value={state.settings.syncPin}
                onChange={(e) => onUpdateSettings({ syncPin: e.target.value })}
              />
            </label>

            <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
              <button
                type="button"
                className="btn-primary"
                disabled={syncing}
                onClick={handleSyncWithPeer}
              >
                <RefreshCw size={15} />
                <span>{syncing ? 'Eşitleniyor...' : 'Şimdi Senkronize Et'}</span>
              </button>

              <button
                type="button"
                className="btn-outline"
                onClick={scannerOpen ? stopCameraScanner : startCameraScanner}
              >
                {scannerOpen ? <X size={15} /> : <Camera size={15} />}
                <span>{scannerOpen ? 'Kamerayı Kapat' : 'QR Kod Tara'}</span>
              </button>
            </div>

            {scannerError && <div className="error-banner">{scannerError}</div>}

            {scannerOpen && (
              <div className="qr-scanner-box">
                <video ref={videoRef} playsInline muted className="qr-video" />
                <div className="muted-sm">PC ekranındaki senkronizasyon QR kodunu okut</div>
              </div>
            )}
          </div>
        </div>

        {syncStatus && (
          <div className="info-banner" style={{ marginTop: '0.75rem' }}>
            <CheckCircle2 size={15} className="text-emerald" />
            <span>{syncStatus}</span>
          </div>
        )}
        {syncError && (
          <div className="error-banner" style={{ marginTop: '0.75rem' }}>
            {syncError}
          </div>
        )}
      </section>

      {/* Google Calendar Integration */}
      <section className="card">
        <div className="section-title-row">
          <div className="goal-label-group">
            <CalendarPlus size={18} className="text-emerald" />
            <div>
              <h3>Google Takvim Entegrasyonu</h3>
              <span className="muted-sm">
                Çalışma oturumlarını ve TUS sınav tarihini Google Takvim'e aktar veya API ile doğrudan gönder
              </span>
            </div>
          </div>
        </div>

        <div className="backup-actions" style={{ marginBottom: '0.85rem' }}>
          <button type="button" className="btn-outline" onClick={handleExportIcs}>
            <Download size={15} />
            <span>Tüm Oturumları .ics Olarak İndir (Google Takvim)</span>
          </button>

          <a
            href={tusExamGcalUrl}
            target="_blank"
            rel="noreferrer"
            className="btn-outline"
            style={{ textDecoration: 'none' }}
          >
            <ExternalLink size={15} />
            <span>TUS Sınavını Google Takvim'e Ekle</span>
          </a>
        </div>

        <div className="sync-box">
          <div className="sync-box-header">
            <strong>Doğrudan Google Calendar API Senkronizasyonu (Opsiyonel)</strong>
            <span className="muted-sm">
              {(state.settings.googleCalendarSyncedIds || []).length} oturum gönderildi
            </span>
          </div>

          <div className="exam-form-row-2">
            <label className="num-field">
              <span>Takvim ID (varsayılan: primary)</span>
              <input
                type="text"
                placeholder="primary"
                value={state.settings.googleCalendarId}
                onChange={(e) => onUpdateSettings({ googleCalendarId: e.target.value })}
              />
            </label>
            <label className="num-field">
              <span>Google OAuth Client ID (tek tık giriş)</span>
              <input
                type="text"
                placeholder="xxx.apps.googleusercontent.com"
                value={state.settings.googleOAuthClientId || ''}
                onChange={(e) => onUpdateSettings({ googleOAuthClientId: e.target.value })}
              />
            </label>
          </div>

          <label className="num-field">
            <span>OAuth2 Access Token</span>
            <input
              type="password"
              placeholder="ya29...."
              value={state.settings.googleCalendarToken}
              onChange={(e) => onUpdateSettings({ googleCalendarToken: e.target.value })}
            />
          </label>

          <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
            <button type="button" className="btn-outline" onClick={handleGoogleOAuthSignIn}>
              <ExternalLink size={14} />
              <span>Google ile Bağlan (OAuth2)</span>
            </button>
            <button
              type="button"
              className="btn-primary"
              disabled={gcalSyncing}
              onClick={handleGoogleApiSync}
            >
              <RefreshCw size={15} />
              <span>
                {gcalSyncing ? 'Gönderiliyor...' : "Yeni Oturumları Google Takvim'e Gönder"}
              </span>
            </button>
          </div>
        </div>

        {gcalMessage && (
          <div className="info-banner" style={{ marginTop: '0.75rem' }}>
            <CheckCircle2 size={15} className="text-emerald" />
            <span>{gcalMessage}</span>
          </div>
        )}
        {gcalError && (
          <div className="error-banner" style={{ marginTop: '0.75rem' }}>
            {gcalError}
          </div>
        )}
      </section>

      {/* Gemini AI Coach Settings */}
      <section className="card">
        <div className="section-title-row">
          <div className="goal-label-group">
            <Sparkles size={18} className="text-emerald" />
            <div>
              <h3>Gemini AI Koç Entegrasyonu</h3>
              <span className="muted-sm">
                İstatistik sekmesinde çalışmalarını, ders dağılımını ve denemelerini yapay zekaya yorumlat
              </span>
            </div>
          </div>
        </div>

        <label className="num-field" style={{ marginTop: '0.6rem', maxWidth: '460px' }}>
          <span>Gemini API Anahtarı (yalnızca bu cihazda saklanır)</span>
          <input
            type="password"
            placeholder="AIza..."
            value={state.settings.geminiApiKey || ''}
            onChange={(e) => onUpdateSettings({ geminiApiKey: e.target.value })}
          />
        </label>
      </section>

      {/* JSON Backup */}
      <section className="card">
        <div className="section-title-row">
          <div>
            <h3>Manuel Yedekleme (JSON)</h3>
            <span className="muted-sm">
              Tüm çalışma geçmişin, hedeflerin ve denemelerin tek dosyada
            </span>
          </div>
        </div>
        <div className="backup-actions">
          <button type="button" className="btn-outline" onClick={handleExportJson}>
            <Download size={15} />
            <span>Yedeği Dışa Aktar (.json)</span>
          </button>

          <label className="btn-outline file-btn">
            <Upload size={15} />
            <span>Yedek İçe Aktar & Birleştir</span>
            <input type="file" accept=".json,application/json" onChange={handleImportJson} />
          </label>
        </div>
      </section>
    </div>
  );
};
