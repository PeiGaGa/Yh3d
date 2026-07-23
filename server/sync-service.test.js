import assert from 'node:assert/strict';
import http from 'node:http';
import test from 'node:test';
import { WebSocket } from 'ws';
import { createSyncService } from './sync-service.js';

function waitForMessage(socket, predicate = () => true) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      socket.off('message', onMessage);
      reject(new Error('Timed out waiting for WebSocket message'));
    }, 2500);
    function onMessage(data) {
      const message = JSON.parse(data.toString());
      if (!predicate(message)) return;
      clearTimeout(timer);
      socket.off('message', onMessage);
      resolve(message);
    }
    socket.on('message', onMessage);
  });
}

async function openClient(port, token, displayLocation = null) {
  const socket = new WebSocket(`ws://127.0.0.1:${port}/ws`);
  const authenticated = waitForMessage(socket, (message) => message.type === 'authenticated');
  await new Promise((resolve, reject) => {
    socket.once('open', resolve);
    socket.once('error', reject);
  });
  socket.send(JSON.stringify(displayLocation
    ? { type: 'authenticate', location: displayLocation, role: 'display' }
    : { type: 'authenticate', token }));
  socket.initialState = (await authenticated).state;
  return socket;
}

test('synchronizes room state and replaces the previous controller on latest login', async (t) => {
  const service = createSyncService({ passwords: { sz: '0755', lyg: '0518' } });
  const server = http.createServer((req, res) => {
    if (service.matchesHttp(req)) service.handleHttp(req, res);
    else res.writeHead(404).end();
  });
  server.on('upgrade', (req, socket, head) => {
    if (!service.handleUpgrade(req, socket, head)) socket.destroy();
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();

  async function login(role) {
    const response = await fetch(`http://127.0.0.1:${port}/api/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ location: 'sz', role, password: '0755' }),
    });
    assert.equal(response.status, 200);
    return response.json();
  }

  const firstControlLogin = await login('control');
  const display = await openClient(port, null, 'sz');
  const firstControl = await openClient(port, firstControlLogin.token);
  t.after(() => {
    display.terminate();
    firstControl.terminate();
    service.close();
    server.close();
  });

  const stateMessage = waitForMessage(display, (message) => message.type === 'state');
  firstControl.send(JSON.stringify({
    type: 'state',
    state: {
      section: 'system-intro',
      dialog: null,
      mapDialogIndex: -1,
      systemDialogIndex: -1,
      auditTechnology: 'sea',
      auditDimension: 'disease',
      journey: 'egg',
      blueprintOpen: false,
      freshness: { active: false, runId: 0, startedAt: 0 },
    },
  }));
  assert.equal((await stateMessage).state.section, 'system-intro');

  const replaced = waitForMessage(firstControl, (message) => message.type === 'controller-replaced');
  const secondControlLogin = await login('control');
  assert.match((await replaced).message, /另一台设备登录/);

  const secondControl = await openClient(port, secondControlLogin.token);
  t.after(() => secondControl.terminate());
  const lygDisplay = await openClient(port, null, 'lyg');
  t.after(() => lygDisplay.terminate());
  assert.equal(lygDisplay.initialState.section, 'home');

  const authenticatedState = await new Promise((resolve) => {
    const probe = new WebSocket(`ws://127.0.0.1:${port}/ws`);
    probe.once('open', () => probe.send(JSON.stringify({ type: 'authenticate', location: 'sz', role: 'display' })));
    probe.on('message', (data) => {
      const message = JSON.parse(data.toString());
      if (message.type !== 'authenticated') return;
      probe.terminate();
      resolve(message.state);
    });
  });
  assert.equal(authenticatedState.section, 'system-intro');
});
