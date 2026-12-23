// 친구와 같이 하기의 통신. 따로 운영하는 서버 없이 무료 공개 MQTT 중계 두 곳에 동시에 붙어 상태를 주고받는다.
// 한 곳이 멈춰도 다른 한 곳으로 이어진다. 공개 중계이므로 별명과 게임 상태 말고는 아무것도 보내지 않는다.
// 경주 계산이 바뀌면 ROOT의 버전을 올린다. 옛 화면과 섞이면 서로 다른 결과를 보게 된다.
// index.html은 window.claude.use('room')으로 이 객체를 받는다.
{
const BROKERS = window.KT_BROKERS || ['wss://broker.emqx.io:8084/mqtt', 'wss://broker.hivemq.com:8884/mqtt'];
const ROOT = 'kaltoe-derby/v2/', BEAT = 5000, DEAD = 90000, SUSPECT = 8000;
const id = [...crypto.getRandomValues(new Uint8Array(8))].map(v => v.toString(36).padStart(2, '0')).join('');
const byeTopic = ROOT + 'bye/' + id;
const dec = new TextDecoder();
let clients = null, lib = null, seq = 0;
const rooms = new Map();

const loadLib = () => lib ??= new Promise((ok, no) => {
  const s = document.createElement('script');
  s.src = 'mqtt.min.js'; s.onload = ok;
  s.onerror = () => { lib = null; no(new Error('mqtt load')); };
  document.head.append(s);
});

function receive(topic, buf) {
  if (buf.length > 8192 || !topic.startsWith(ROOT)) return;
  const [a, b] = topic.slice(ROOT.length).split('/');
  if (a === 'bye') { for (const r of rooms.values()) r.suspect(b); return; }
  let m; try { m = JSON.parse(dec.decode(buf)); } catch { return; }
  rooms.get(a)?.receive(b, m);
}

async function connect() {
  await loadLib();
  if (clients) return;
  clients = BROKERS.map(url => {
    const c = mqtt.connect(url, { clientId: 'kt-' + id, keepalive: 20, reconnectPeriod: 4000, connectTimeout: 8000, will: { topic: byeTopic, payload: '1', qos: 0, retain: false } });
    c.on('message', receive);
    c.on('error', () => {});
    // 다시 붙었을 때도 구독을 되살리고 내 상태를 알린다
    c.on('connect', () => { for (const r of rooms.values()) r.subscribe(c); });
    return c;
  });
}
const send = (topic, text) => { for (const c of clients || []) if (c.connected) c.publish(topic, text); };

async function join(name) {
  if (rooms.has(name)) return rooms.get(name).api;
  await connect();
  let me = {}, snap = [], timer = 0, note = 0, open;
  const opened = new Promise(ok => open = ok), others = new Map(), subs = new Set();
  const topics = [ROOT + name + '/+', ROOT + 'bye/+'];
  const peer = (p, presence, mine) => Object.freeze({ peer: p, by: null, isMe: mine, sameTab: mine, kind: 'viewer', guest: !mine, presence });
  const changed = () => {
    snap = [peer(id, me, true), ...[...others].map(([k, o]) => peer(k, o.p, false))];
    note ||= setTimeout(() => { note = 0; for (const f of [...subs]) f({ peers: snap }); });
  };
  const say = hi => send(ROOT + name + '/' + id, JSON.stringify({ s: ++seq, p: me, ...(hi && { hi: 1 }) }));
  const sweep = () => { let ch = 0; for (const [k, o] of others) if (Date.now() - o.at > DEAD) { others.delete(k); ch = 1; } if (ch) changed(); };
  const beat = setInterval(() => { sweep(); say(); }, BEAT);
  const r = {
    subscribe(c) { c.subscribe(topics, e => { if (!e && rooms.get(name) === r) { say(1); open(); } }); },
    receive(from, m) {
      if (from === id || !/^[a-z0-9]{8,24}$/.test(from) || !m || !Number.isInteger(m.s)) return;
      const o = others.get(from);
      if (m.bye) { if (others.delete(from)) changed(); return; }
      if (o && m.s <= o.s) return; // 두 중계에서 같은 소식이 두 번 온다
      if (!m.p || typeof m.p !== 'object' || Array.isArray(m.p) || (!o && others.size >= 30)) return;
      const same = o && JSON.stringify(o.p) === JSON.stringify(m.p);
      others.set(from, { s: m.s, at: Date.now(), p: same ? o.p : m.p });
      if (m.hi) say();
      if (!same) changed();
    },
    // 한쪽 중계 연결만 끊겼을 수도 있으니 잠시 기다렸다가 소식이 없으면 뺀다
    suspect(from) { const o = others.get(from); if (o) { o.at = Math.min(o.at, Date.now() - DEAD + SUSPECT); setTimeout(sweep, SUSPECT + 200); } },
    bye() { send(ROOT + name + '/' + id, JSON.stringify({ s: ++seq, bye: 1 })); }
  };
  r.api = {
    name,
    presence: async patch => {
      me = { ...me, ...patch };
      for (const k in me) if (me[k] === null) delete me[k];
      changed();
      timer ||= setTimeout(() => { timer = 0; if (rooms.get(name) === r) say(); }, 50);
    },
    peers: () => snap,
    onPeers: f => { subs.add(f); changed(); return () => subs.delete(f); },
    leave: async () => {
      if (rooms.get(name) !== r) return;
      r.bye(); rooms.delete(name); clearInterval(beat); clearTimeout(timer); subs.clear();
      for (const c of clients) if (c.connected) c.unsubscribe(topics[0]);
    }
  };
  rooms.set(name, r); changed();
  for (const c of clients) if (c.connected) r.subscribe(c);
  const ok = await Promise.race([opened.then(() => 1), new Promise(t => setTimeout(t, 12000))]);
  if (!ok) { clearInterval(beat); rooms.delete(name); throw Object.assign(new Error('중계에 연결하지 못함'), { code: 'upstream_error' }); }
  return r.api;
}
addEventListener('pagehide', () => { for (const r of rooms.values()) r.bye(); });

// 누구나 여는 페이지라 방 목록은 공개하지 않는다. 방은 초대 링크로만 들어온다.
const lobby = { peers: () => [], onPeers: () => () => {}, presence: async () => {}, join };
window.claude = { use: async n => n === 'room' ? lobby : null };
}
