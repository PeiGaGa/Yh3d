import { randomBytes } from 'node:crypto';
import { WebSocket, WebSocketServer } from 'ws';

const LOCATIONS = new Set(['sz', 'lyg']);
const ROLES = new Set(['display', 'control']);
const SECTIONS = new Set(['home', 'origin-intro', 'origin-map', 'system-intro', 'system', 'audit-intro', 'audit', 'future-intro', 'freshness', 'journey', 'china']);
const DIALOGS = new Set(['faroe', 'norway', 'chile', 'inland', 'ras', 'offshore', 'sea-cage', 'fresh-cage', 'land-ras', 'ship']);
const AUDIT_TECHNOLOGIES = new Set(['sea', 'fresh', 'land', 'ship']);
const AUDIT_DIMENSIONS = new Set(['disease', 'water', 'space', 'escape']);
const JOURNEY_STAGES = new Set(['egg', 'grow', 'sea']);
const MAX_BODY_SIZE = 8 * 1024;
const AUTH_TIMEOUT = 10_000;

const DEFAULT_STATE = Object.freeze({
  section: 'home',
  dialog: null,
  mapDialogIndex: -1,
  systemDialogIndex: -1,
  auditTechnology: 'sea',
  auditDimension: 'disease',
  journey: 'egg',
  blueprintOpen: false,
  freshness: { active: false, runId: 0, startedAt: 0 },
});

function json(res, status, payload) {
  res.writeHead(status, {
    'Cache-Control': 'no-store',
    'Content-Type': 'application/json; charset=utf-8',
  });
  res.end(JSON.stringify(payload));
}

function parsePath(req) {
  return new URL(req.url || '/', 'http://localhost').pathname;
}

function readJson(req) {
  return new Promise((resolve, reject) => {
    let body = '';
    req.setEncoding('utf8');
    req.on('data', (chunk) => {
      body += chunk;
      if (body.length > MAX_BODY_SIZE) reject(new Error('request-too-large'));
    });
    req.on('end', () => {
      try {
        resolve(body ? JSON.parse(body) : {});
      } catch {
        reject(new Error('invalid-json'));
      }
    });
    req.on('error', reject);
  });
}

function clampIndex(value, max) {
  return Number.isInteger(value) && value >= -1 && value <= max ? value : -1;
}

function sanitizeState(value) {
  if (!value || typeof value !== 'object') return null;
  const freshness = value.freshness && typeof value.freshness === 'object' ? value.freshness : {};
  const runId = Number.isSafeInteger(freshness.runId) && freshness.runId >= 0 ? freshness.runId : 0;
  const startedAt = Number.isFinite(freshness.startedAt) && freshness.startedAt >= 0 ? freshness.startedAt : 0;
  return {
    section: SECTIONS.has(value.section) ? value.section : 'home',
    dialog: value.dialog === null || DIALOGS.has(value.dialog) ? value.dialog : null,
    mapDialogIndex: clampIndex(value.mapDialogIndex, 5),
    systemDialogIndex: clampIndex(value.systemDialogIndex, 3),
    auditTechnology: AUDIT_TECHNOLOGIES.has(value.auditTechnology) ? value.auditTechnology : 'sea',
    auditDimension: AUDIT_DIMENSIONS.has(value.auditDimension) ? value.auditDimension : 'disease',
    journey: JOURNEY_STAGES.has(value.journey) ? value.journey : 'egg',
    blueprintOpen: Boolean(value.blueprintOpen),
    freshness: { active: Boolean(freshness.active), runId, startedAt },
  };
}

function cloneDefaultState() {
  return { ...DEFAULT_STATE, freshness: { ...DEFAULT_STATE.freshness } };
}

function send(socket, payload) {
  if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify(payload));
}

export function createSyncService(options = {}) {
  const passwords = {
    sz: options.passwords?.sz || process.env.SZ_PASSWORD || '0755',
    lyg: options.passwords?.lyg || process.env.LYG_PASSWORD || '0518',
  };
  const rooms = new Map();
  const sessions = new Map();
  const attempts = new Map();
  const wss = new WebSocketServer({ noServer: true });

  function getRoom(location) {
    if (!rooms.has(location)) {
      rooms.set(location, {
        controllerToken: null,
        revision: 0,
        sockets: new Set(),
        state: cloneDefaultState(),
      });
    }
    return rooms.get(location);
  }

  function revokeController(token) {
    if (!token) return;
    const previous = sessions.get(token);
    if (!previous) return;
    previous.sockets.forEach((socket) => {
      send(socket, { type: 'controller-replaced', message: '该地点已在另一台设备登录，当前控制已退出。' });
      socket.close(4003, 'controller-replaced');
    });
    sessions.delete(token);
  }

  function attemptKey(req, location) {
    const forwarded = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
    return `${forwarded || req.socket.remoteAddress || 'unknown'}:${location || 'unknown'}`;
  }

  function isRateLimited(req, location) {
    const key = attemptKey(req, location);
    const now = Date.now();
    const recent = (attempts.get(key) || []).filter((time) => now - time < 5 * 60_000);
    attempts.set(key, recent);
    return recent.length >= 8;
  }

  function recordFailedAttempt(req, location) {
    const key = attemptKey(req, location);
    attempts.set(key, [...(attempts.get(key) || []), Date.now()]);
  }

  function clearAttempts(req, location) {
    attempts.delete(attemptKey(req, location));
  }

  async function login(req, res) {
    let body;
    try {
      body = await readJson(req);
    } catch {
      json(res, 400, { error: '请求格式不正确。' });
      return;
    }

    const location = String(body.location || '').toLowerCase();
    const role = String(body.role || '').toLowerCase();
    const password = String(body.password || '');
    if (!LOCATIONS.has(location) || !ROLES.has(role)) {
      json(res, 400, { error: '地点或设备类型不正确。' });
      return;
    }
    if (isRateLimited(req, location)) {
      json(res, 429, { error: '登录尝试次数过多，请稍后再试。' });
      return;
    }
    if (password !== passwords[location]) {
      recordFailedAttempt(req, location);
      json(res, 401, { error: '密码不正确。' });
      return;
    }

    clearAttempts(req, location);
    const token = randomBytes(32).toString('base64url');
    const session = { location, role, sockets: new Set(), token };
    const room = getRoom(location);
    if (role === 'control') {
      revokeController(room.controllerToken);
      room.controllerToken = token;
    }
    sessions.set(token, session);
    json(res, 200, { token, location, role });
  }

  async function logout(req, res) {
    const token = String(req.headers.authorization || '').replace(/^Bearer\s+/i, '');
    const session = sessions.get(token);
    if (session) {
      const room = getRoom(session.location);
      if (room.controllerToken === token) room.controllerToken = null;
      session.sockets.forEach((socket) => socket.close(1000, 'logout'));
      sessions.delete(token);
    }
    json(res, 200, { ok: true });
  }

  function matchesHttp(req) {
    return parsePath(req).startsWith('/api/');
  }

  async function handleHttp(req, res) {
    const path = parsePath(req);
    if (path === '/api/health' && req.method === 'GET') {
      json(res, 200, { ok: true });
      return;
    }
    if (path === '/api/login' && req.method === 'POST') {
      await login(req, res);
      return;
    }
    if (path === '/api/logout' && req.method === 'POST') {
      await logout(req, res);
      return;
    }
    json(res, 404, { error: '接口不存在。' });
  }

  function broadcast(room, payload) {
    room.sockets.forEach((socket) => send(socket, payload));
  }

  wss.on('connection', (socket) => {
    let session = null;
    let room = null;
    socket.isAlive = true;
    const authTimer = setTimeout(() => socket.close(4001, 'authentication-timeout'), AUTH_TIMEOUT);

    socket.on('pong', () => { socket.isAlive = true; });
    socket.on('message', (data) => {
      let message;
      try {
        message = JSON.parse(data.toString());
      } catch {
        send(socket, { type: 'error', message: '消息格式不正确。' });
        return;
      }

      if (!session) {
        if (message.type !== 'authenticate') {
          socket.close(4001, 'authentication-required');
          return;
        }
        const requestedLocation = String(message.location || '').toLowerCase();
        if (message.role === 'display' && LOCATIONS.has(requestedLocation)) {
          session = { location: requestedLocation, role: 'display', sockets: new Set(), token: null };
        } else {
          session = typeof message.token === 'string' ? sessions.get(message.token) : null;
          if (!session) {
            send(socket, { type: 'session-invalid' });
            socket.close(4001, 'session-invalid');
            return;
          }
        }
        room = getRoom(session.location);
        if (session.role === 'control' && room.controllerToken !== session.token) {
          send(socket, { type: 'controller-replaced', message: '该地点已在另一台设备登录，当前控制已退出。' });
          socket.close(4003, 'controller-replaced');
          return;
        }
        clearTimeout(authTimer);
        session.sockets.add(socket);
        room.sockets.add(socket);
        send(socket, {
          type: 'authenticated',
          location: session.location,
          role: session.role,
          revision: room.revision,
          state: room.state,
        });
        return;
      }

      if (message.type !== 'state') return;
      if (session.role === 'control' && room.controllerToken !== session.token) {
        send(socket, { type: 'controller-replaced', message: '该地点已在另一台设备登录，当前控制已退出。' });
        socket.close(4003, 'controller-replaced');
        return;
      }
      const nextState = sanitizeState(message.state);
      if (!nextState) {
        send(socket, { type: 'error', message: '页面状态不正确。' });
        return;
      }
      room.state = nextState;
      room.revision += 1;
      broadcast(room, { type: 'state', revision: room.revision, state: room.state });
    });

    socket.on('close', () => {
      clearTimeout(authTimer);
      session?.sockets.delete(socket);
      room?.sockets.delete(socket);
    });
  });

  const pingTimer = setInterval(() => {
    wss.clients.forEach((socket) => {
      if (!socket.isAlive) {
        socket.terminate();
        return;
      }
      socket.isAlive = false;
      socket.ping();
    });
  }, 30_000);
  pingTimer.unref?.();

  function matchesUpgrade(req) {
    return parsePath(req) === '/ws';
  }

  function handleUpgrade(req, socket, head) {
    if (!matchesUpgrade(req)) return false;
    wss.handleUpgrade(req, socket, head, (client) => wss.emit('connection', client, req));
    return true;
  }

  function close() {
    clearInterval(pingTimer);
    wss.clients.forEach((socket) => socket.terminate());
    wss.close();
  }

  return { close, handleHttp, handleUpgrade, matchesHttp, matchesUpgrade };
}
