// WebSocket wrapper: request/response for menus (login, shop) and
// fire-and-forget events for realtime match traffic.

const REQUEST_TIMEOUT_MS = 8000;

let ws = null;
let nextRequestId = 1;
const pendingRequests = new Map();
const handlers = new Map();

export function connect() {
  return new Promise((resolve, reject) => {
    const protocol = location.protocol === 'https:' ? 'wss' : 'ws';
    ws = new WebSocket(`${protocol}://${location.host}`);
    ws.onopen = () => resolve();
    ws.onerror = () => reject(new Error('Could not reach game server'));
    ws.onmessage = (event) => dispatch(JSON.parse(event.data));
    ws.onclose = () => emit('disconnected', {});
  });
}

function dispatch(msg) {
  if (msg.t === 'res') {
    const pending = pendingRequests.get(msg.id);
    if (!pending) return;
    pendingRequests.delete(msg.id);
    clearTimeout(pending.timer);
    if (msg.ok) pending.resolve(msg.data);
    else pending.reject(new Error(msg.error));
    return;
  }
  emit(msg.t, msg);
}

function emit(type, payload) {
  handlers.get(type)?.forEach((fn) => fn(payload));
}

export function on(type, fn) {
  if (!handlers.has(type)) handlers.set(type, []);
  handlers.get(type).push(fn);
}

export function request(type, payload = {}) {
  return new Promise((resolve, reject) => {
    const id = nextRequestId++;
    const timer = setTimeout(() => {
      pendingRequests.delete(id);
      reject(new Error('Server did not respond'));
    }, REQUEST_TIMEOUT_MS);
    pendingRequests.set(id, { resolve, reject, timer });
    ws.send(JSON.stringify({ t: type, id, ...payload }));
  });
}

export function send(type, data) {
  if (ws?.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify({ t: type, d: data }));
  }
}
