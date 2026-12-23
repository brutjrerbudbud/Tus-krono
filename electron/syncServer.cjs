const http = require('http');
const os = require('os');

const DEFAULT_PORT = 48731;

function getLanUrls(port) {
  const nets = os.networkInterfaces();
  const urls = [];
  for (const name of Object.keys(nets)) {
    for (const net of nets[name] || []) {
      if (net.family === 'IPv4' && !net.internal) {
        urls.push(`http://${net.address}:${port}`);
      }
    }
  }
  return urls;
}

function mergeStates(local, remote) {
  if (!local) return remote;
  if (!remote) return local;

  const sessionMap = new Map();
  for (const s of local.sessions || []) sessionMap.set(s.id, s);
  for (const s of remote.sessions || []) {
    const prev = sessionMap.get(s.id);
    if (!prev || (s.updatedAt || 0) > (prev.updatedAt || 0)) {
      sessionMap.set(s.id, s);
    }
  }

  const examMap = new Map();
  for (const e of local.exams || []) examMap.set(e.id, e);
  for (const e of remote.exams || []) {
    const prev = examMap.get(e.id);
    if (!prev || (e.updatedAt || 0) > (prev.updatedAt || 0)) {
      examMap.set(e.id, e);
    }
  }

  const remoteSettingsNewer =
    (remote.settings?.updatedAt || 0) > (local.settings?.updatedAt || 0);

  const localReview = local.settings?.lastGeminiReview;
  const remoteReview = remote.settings?.lastGeminiReview;
  const newestGeminiReview =
    (remoteReview?.createdAt || 0) > (localReview?.createdAt || 0)
      ? remoteReview
      : localReview;

  const unionGcalSyncedIds = Array.from(
    new Set([
      ...(local.settings?.googleCalendarSyncedIds || []),
      ...(remote.settings?.googleCalendarSyncedIds || []),
    ])
  );

  const baseSettings = remoteSettingsNewer
    ? { ...local.settings, ...remote.settings }
    : { ...remote.settings, ...local.settings };

  const mergedSettings = {
    ...baseSettings,
    subjectWeeklyGoalsMin: remoteSettingsNewer
      ? { ...(remote.settings?.subjectWeeklyGoalsMin || {}) }
      : { ...(local.settings?.subjectWeeklyGoalsMin || {}) },
    googleCalendarSyncedIds: unionGcalSyncedIds,
    lastGeminiReview: newestGeminiReview,
    geminiApiKey:
      (remoteSettingsNewer ? remote.settings?.geminiApiKey : local.settings?.geminiApiKey) ||
      local.settings?.geminiApiKey ||
      remote.settings?.geminiApiKey ||
      '',
    googleOAuthClientId:
      (remoteSettingsNewer
        ? remote.settings?.googleOAuthClientId
        : local.settings?.googleOAuthClientId) ||
      local.settings?.googleOAuthClientId ||
      remote.settings?.googleOAuthClientId ||
      '',
    googleCalendarToken:
      (remoteSettingsNewer
        ? remote.settings?.googleCalendarToken
        : local.settings?.googleCalendarToken) ||
      local.settings?.googleCalendarToken ||
      remote.settings?.googleCalendarToken ||
      '',
    syncPeerUrl: local.settings?.syncPeerUrl || '',
    autoLandscapeScreensaver: local.settings?.autoLandscapeScreensaver ?? true,
    screensaverDimLevel: local.settings?.screensaverDimLevel ?? 0.85,
    updatedAt: Math.max(local.settings?.updatedAt || 0, remote.settings?.updatedAt || 0),
  };

  const remoteScheduleNewer =
    (remote.schedule?.updatedAt || 0) > (local.schedule?.updatedAt || 0);
  const mergedSchedule = remoteScheduleNewer
    ? { ...local.schedule, ...remote.schedule }
    : { ...remote.schedule, ...local.schedule };

  const remotePresetsNewer =
    (remote.presetsUpdatedAt || 0) > (local.presetsUpdatedAt || 0);
  const mergedPresets =
    remotePresetsNewer && Array.isArray(remote.presets) && remote.presets.length > 0
      ? remote.presets
      : local.presets;

  const remoteSubjectNewer =
    (remote.activeSubjectUpdatedAt || 0) > (local.activeSubjectUpdatedAt || 0);
  const mergedActiveSubjectId = remoteSubjectNewer
    ? remote.activeSubjectId || local.activeSubjectId
    : local.activeSubjectId || remote.activeSubjectId;

  const remoteTimerNewer =
    (remote.liveTimer?.updatedAt || 0) > (local.liveTimer?.updatedAt || 0);
  const mergedLiveTimer = remoteTimerNewer ? remote.liveTimer : local.liveTimer;

  return {
    version: 1,
    sessions: Array.from(sessionMap.values()).sort((a, b) => b.startTime - a.startTime),
    exams: Array.from(examMap.values()).sort((a, b) => a.date.localeCompare(b.date)),
    settings: mergedSettings,
    schedule: mergedSchedule,
    presets: mergedPresets,
    presetsUpdatedAt: Math.max(local.presetsUpdatedAt || 0, remote.presetsUpdatedAt || 0),
    activeSubjectId: mergedActiveSubjectId,
    activeSubjectUpdatedAt: Math.max(
      local.activeSubjectUpdatedAt || 0,
      remote.activeSubjectUpdatedAt || 0
    ),
    liveTimer: mergedLiveTimer,
  };
}

class LocalSyncServer {
  constructor(onMergedCallback) {
    this.server = null;
    this.pin = '4873';
    this.port = DEFAULT_PORT;
    this.latestState = null;
    this.onMergedCallback = onMergedCallback;
  }

  setState(state) {
    this.latestState = state;
    if (state && state.settings && typeof state.settings.syncPin === 'string') {
      this.pin = state.settings.syncPin || '4873';
    }
  }

  getStatus() {
    return {
      running: Boolean(this.server),
      urls: this.server ? getLanUrls(this.port) : [],
      port: this.port,
    };
  }

  start(pin) {
    this.pin = pin || '4873';
    if (this.server) {
      return Promise.resolve(this.getStatus());
    }

    return new Promise((resolve, reject) => {
      const server = http.createServer((req, res) => {
        res.setHeader('Access-Control-Allow-Origin', '*');
        res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
        res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-TUS-PIN');

        if (req.method === 'OPTIONS') {
          res.writeHead(204);
          res.end();
          return;
        }

        if (req.url === '/health' && req.method === 'GET') {
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ ok: true, app: 'tus-kronometre' }));
          return;
        }

        if (req.url === '/sync' && req.method === 'POST') {
          const reqPin = req.headers['x-tus-pin'];
          if (this.pin && reqPin !== this.pin) {
            res.writeHead(401, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ error: 'Invalid PIN' }));
            return;
          }

          let body = '';
          req.on('data', (chunk) => {
            body += chunk;
            if (body.length > 10 * 1024 * 1024) {
              req.destroy();
            }
          });

          req.on('end', () => {
            try {
              const incoming = JSON.parse(body);
              const merged = mergeStates(this.latestState, incoming);
              this.latestState = merged;
              if (this.onMergedCallback) {
                this.onMergedCallback(merged);
              }
              res.writeHead(200, { 'Content-Type': 'application/json' });
              res.end(JSON.stringify(merged));
            } catch {
              res.writeHead(400, { 'Content-Type': 'application/json' });
              res.end(JSON.stringify({ error: 'Invalid JSON payload' }));
            }
          });
          return;
        }

        res.writeHead(404);
        res.end();
      });

      server.on('error', (err) => {
        this.server = null;
        reject(err);
      });

      server.listen(this.port, '0.0.0.0', () => {
        this.server = server;
        resolve(this.getStatus());
      });
    });
  }

  stop() {
    return new Promise((resolve) => {
      if (!this.server) {
        resolve({ running: false });
        return;
      }
      this.server.close(() => {
        this.server = null;
        resolve({ running: false });
      });
    });
  }
}

module.exports = { LocalSyncServer, mergeStates };
