const LOCATION_NAMES = { sz: '深圳', lyg: '连云港' };
const params = new URLSearchParams(window.location.search);
const locationCode = String(params.get('location') || '').toLowerCase();
const role = params.get('control') === 'true' ? 'control' : 'display';
const enabled = Object.hasOwn(LOCATION_NAMES, locationCode);
const invalidLocation = Boolean(params.get('location')) && !enabled;

let manager = null;

function createUi() {
  const gate = document.createElement('div');
  gate.className = 'sync-gate';
  gate.innerHTML = `
    <section class="sync-login" role="dialog" aria-modal="true" aria-labelledby="sync-login-title">
      <p class="sync-login-kicker">LIANSHEN MARINE</p>
      <h1 id="sync-login-title"></h1>
      <p class="sync-login-copy"></p>
      <form class="sync-login-form">
        <label for="sync-password">地点登录密码</label>
        <input id="sync-password" name="password" type="password" inputmode="numeric" autocomplete="current-password" maxlength="32" required />
        <button type="submit">登录并进入</button>
      </form>
      <p class="sync-login-message" role="alert"></p>
    </section>`;
  document.body.append(gate);

  const status = document.createElement('div');
  status.className = 'sync-status';
  status.setAttribute('role', 'status');
  status.hidden = true;
  document.body.append(status);

  const controllerBar = document.createElement('aside');
  controllerBar.className = 'controller-bar';
  controllerBar.hidden = true;
  controllerBar.innerHTML = `<span></span><button type="button">退出</button>`;
  document.body.append(controllerBar);

  return {
    controllerBar,
    controllerLabel: controllerBar.querySelector('span'),
    gate,
    form: gate.querySelector('form'),
    input: gate.querySelector('input'),
    message: gate.querySelector('.sync-login-message'),
    copy: gate.querySelector('.sync-login-copy'),
    status,
    title: gate.querySelector('h1'),
  };
}

class PresentationSync {
  constructor(adapter) {
    this.adapter = adapter;
    this.ui = createUi();
    this.socket = null;
    this.token = localStorage.getItem(this.storageKey);
    this.authenticated = false;
    this.everAuthenticated = false;
    this.applyingRemote = false;
    this.publishQueued = false;
    this.reconnectTimer = null;
    this.reconnectDelay = 1000;
    this.forcedLogout = false;
    this.ui.title.textContent = `${LOCATION_NAMES[locationCode]}大屏${role === 'control' ? '控制端' : '展示端'}`;
    this.ui.copy.textContent = role === 'control'
      ? '登录后可直接操作完整页面，操作会同步到该地点的大屏。'
      : '进入后将自动接收该地点控制端的页面状态。';
    this.ui.form.addEventListener('submit', (event) => this.login(event));
    this.ui.controllerBar.querySelector('button').addEventListener('click', () => this.logout());
    document.body.dataset.syncRole = role;
    if (role === 'display') {
      this.ui.gate.hidden = true;
      this.unlock();
      this.connect();
    } else if (this.token) {
      this.connect();
    } else {
      this.showLogin();
    }
  }

  get storageKey() {
    return `lianshen-session-${locationCode}-${role}`;
  }

  lock() {
    document.body.dataset.presentationLocked = 'true';
  }

  unlock() {
    document.body.dataset.presentationLocked = 'false';
  }

  showLogin(message = '') {
    this.lock();
    this.ui.gate.hidden = false;
    this.ui.form.hidden = false;
    this.ui.message.textContent = message;
    this.ui.controllerBar.hidden = true;
    this.ui.status.hidden = true;
    window.setTimeout(() => this.ui.input.focus(), 0);
  }

  showConnecting() {
    this.lock();
    this.ui.gate.hidden = false;
    this.ui.form.hidden = true;
    this.ui.message.textContent = '正在连接同步服务…';
  }

  showStatus(message) {
    this.ui.status.textContent = message;
    this.ui.status.hidden = false;
  }

  hideStatus() {
    this.ui.status.hidden = true;
  }

  async login(event) {
    event.preventDefault();
    const submit = this.ui.form.querySelector('button');
    submit.disabled = true;
    this.ui.message.textContent = '正在验证…';
    try {
      const response = await fetch('./api/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ location: locationCode, role, password: this.ui.input.value }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || '登录失败。');
      this.token = result.token;
      localStorage.setItem(this.storageKey, this.token);
      this.ui.input.value = '';
      this.forcedLogout = false;
      this.connect();
    } catch (error) {
      this.showLogin(error.message || '无法连接同步服务。');
    } finally {
      submit.disabled = false;
    }
  }

  connect() {
    if (role === 'control' && !this.token) {
      this.showLogin();
      return;
    }
    window.clearTimeout(this.reconnectTimer);
    this.socket?.close();
    if (role === 'display') {
      this.ui.gate.hidden = true;
      this.unlock();
      if (this.everAuthenticated) this.showStatus('同步连接已断开，正在重连…');
    } else if (this.everAuthenticated) {
      this.ui.gate.hidden = true;
      this.unlock();
      this.showStatus('同步连接已断开，正在重连…');
    } else {
      this.showConnecting();
    }
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    this.socket = new WebSocket(`${protocol}//${window.location.host}/ws`);
    this.socket.addEventListener('open', () => {
      this.socket.send(JSON.stringify(role === 'display'
        ? { type: 'authenticate', location: locationCode, role: 'display' }
        : { type: 'authenticate', token: this.token }));
    });
    this.socket.addEventListener('message', (event) => this.receive(event));
    this.socket.addEventListener('close', () => this.disconnected());
    this.socket.addEventListener('error', () => this.socket?.close());
  }

  receive(event) {
    let message;
    try {
      message = JSON.parse(event.data);
    } catch {
      return;
    }
    if (message.type === 'session-invalid') {
      if (role === 'display') return;
      this.invalidateSession('登录已失效，请重新登录。');
      return;
    }
    if (message.type === 'controller-replaced') {
      this.forcedLogout = true;
      this.invalidateSession(message.message || '另一台设备已登录，当前控制已退出。');
      return;
    }
    if (message.type === 'authenticated') {
      this.authenticated = true;
      this.everAuthenticated = true;
      this.reconnectDelay = 1000;
      this.apply(message.state);
      this.ui.gate.hidden = true;
      this.unlock();
      this.hideStatus();
      if (role === 'control') {
        this.ui.controllerLabel.textContent = `${LOCATION_NAMES[locationCode]} · 主控制端`;
        this.ui.controllerBar.hidden = false;
      }
      return;
    }
    if (message.type === 'state' && this.authenticated) this.apply(message.state);
  }

  apply(state) {
    this.applyingRemote = true;
    try {
      this.adapter.applyState(state);
    } finally {
      this.applyingRemote = false;
    }
  }

  disconnected() {
    const wasAuthenticated = this.authenticated;
    this.authenticated = false;
    if (this.forcedLogout || (role === 'control' && !this.token)) return;
    if (wasAuthenticated) {
      this.unlock();
      this.showStatus('同步连接已断开，正在重连…');
      this.ui.gate.hidden = true;
    }
    window.clearTimeout(this.reconnectTimer);
    this.reconnectTimer = window.setTimeout(() => this.connect(), this.reconnectDelay);
    this.reconnectDelay = Math.min(this.reconnectDelay * 1.7, 5000);
  }

  invalidateSession(message) {
    this.authenticated = false;
    this.token = null;
    localStorage.removeItem(this.storageKey);
    this.socket?.close();
    this.showLogin(message);
  }

  schedulePublish() {
    if (this.applyingRemote || this.publishQueued) return;
    this.publishQueued = true;
    queueMicrotask(() => {
      this.publishQueued = false;
      if (!this.authenticated || this.socket?.readyState !== WebSocket.OPEN) return;
      this.socket.send(JSON.stringify({ type: 'state', state: this.adapter.getState() }));
    });
  }

  async logout() {
    const token = this.token;
    this.forcedLogout = true;
    this.authenticated = false;
    this.token = null;
    localStorage.removeItem(this.storageKey);
    this.socket?.close();
    this.showLogin('已退出当前控制端。');
    if (!token) return;
    try {
      await fetch('./api/logout', { method: 'POST', headers: { Authorization: `Bearer ${token}` } });
    } catch {
      // 本地状态已经退出；网络恢复后可重新登录。
    }
  }
}

export function initializePresentationSync(adapter) {
  if (invalidLocation) {
    const ui = createUi();
    ui.title.textContent = '地址参数错误';
    ui.copy.textContent = 'location 只支持 sz 或 lyg。';
    ui.form.hidden = true;
    document.body.dataset.presentationLocked = 'true';
    return null;
  }
  if (!enabled) return null;
  manager = new PresentationSync(adapter);
  return manager;
}

export function publishPresentationState() {
  manager?.schedulePublish();
}
