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

  const remoteNewer = (remote.settings?.updatedAt || 0) > (local.settings?.updatedAt || 0);
  const mergedSettings = remoteNewer
    ? {
        ...local.settings,
        ...remote.settings,
        syncPeerUrl: local.settings?.syncPeerUrl || '',
      }
    : local.settings;

  return {
    version: 1,
    sessions: Array.from(sessionMap.values()).sort((a, b) => b.startTime - a.startTime),
    exams: Array.from(examMap.values()).sort((a, b) => a.date.localeCompare(b.date)),
    settings: mergedSettings,
    schedule: local.schedule,
    presets: local.presets,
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

module.exports = { LocalSyncServer };
