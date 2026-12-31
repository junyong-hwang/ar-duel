// 두 폰 연결. 공개 MQTT 중계 서버를 거치므로 와이파이·LTE가 달라도 된다.
// 주고받는 것은 방 번호별 게임 신호(입장, 명중, 체력)뿐이다. 영상은 보내지 않는다.
const TOPIC = 'ar-duel-game/v2/';
const BROKERS = ['wss://broker.emqx.io:8084/mqtt', 'wss://broker.hivemq.com:8884/mqtt'];
const PING_MS = 3000;
const LOST_MS = 45000;    // 이 시간 동안 상대 신호가 없으면 끊긴 것으로 본다
const TIMEOUT_MS = 20000;

// 테스트할 때만 ?broker=ws://localhost:9001 로 바꾼다.
function brokers() {
  const custom = new URLSearchParams(location.search).get('broker');
  return custom && location.hostname === 'localhost' ? custom.split(',') : BROKERS;
}

const newId = () => Math.random().toString(36).slice(2, 10);

// 중계 서버 두 곳에 동시에 접속해 둔다. 한 곳이 안 돼도 게임은 된다.
function openClients(topic, onData, onReady) {
  return brokers().map((url) => {
    const client = window.mqtt.connect(url, { reconnectPeriod: 2000, connectTimeout: 8000 });
    client.on('connect', () => client.subscribe(topic, { qos: 1 }, (err) => !err && onReady(client)));
    client.on('message', (_, payload) => {
      let msg;
      try { msg = JSON.parse(payload.toString()); } catch { return; }
      if (msg && typeof msg === 'object') onData(client, msg);
    });
    client.on('error', (e) => console.warn(url, e.message));
    return client;
  });
}

const publish = (client, topic, msg) => client.publish(topic, JSON.stringify(msg), { qos: 1 });

// 상대가 정해진 뒤의 통로
function makeLink(clients, client, sendTopic, myId, handlers) {
  let lastSeen = Date.now();
  let closed = false;
  const send = (msg) => !closed && publish(client, sendTopic, { ...msg, from: myId });
  const timer = setInterval(() => {
    if (Date.now() - lastSeen > LOST_MS) { close(); handlers.onClose(); }
    else send({ type: 'ping' });
  }, PING_MS);
  function close() {
    if (closed) return;
    send({ type: 'bye' });
    closed = true;
    clearInterval(timer);
    clients.forEach((c) => c.end());
  }
  clients.filter((c) => c !== client).forEach((c) => c.end(true));
  return {
    send,
    close,
    receive(msg) {
      if (closed) return;
      lastSeen = Date.now();
      if (msg.type === 'bye') { close(); handlers.onClose(); }
      else if (['hit', 'hp', 'rematch'].includes(msg.type)) handlers.onMessage(msg);
    },
  };
}

export function hostRoom(onCode, handlers) {
  return new Promise((resolve, reject) => {
    const code = String(Math.floor(1000 + Math.random() * 9000));
    const myId = newId();
    const inbox = `${TOPIC}${code}/host`, outbox = `${TOPIC}${code}/guest`;
    let link = null, chosen = null, guestId = null, announced = false;

    const clients = openClients(inbox, (client, msg) => {
      if (msg.type === 'join' && typeof msg.from === 'string') {
        if (!link) {
          clearTimeout(timer);
          chosen = client;
          guestId = msg.from;
          link = makeLink(clients, client, outbox, myId, handlers);
          resolve(link);
        }
        // 1:1 전용. 같은 상대가 다시 물으면(응답이 유실된 경우) 다시 답한다.
        if (client === chosen && msg.from === guestId) publish(client, outbox, { type: 'welcome', from: myId, to: guestId });
      } else if (link && client === chosen && msg.from === guestId) {
        link.receive(msg);
      }
    }, () => {
      if (announced) return;
      announced = true;
      clearTimeout(timer);
      onCode(code, () => { if (!link) clients.forEach((c) => c.end(true)); });
    });

    const timer = setTimeout(() => {
      clients.forEach((c) => c.end(true));
      reject(new Error('연결 서버에 접속할 수 없어요. 인터넷을 확인하거나 다른 와이파이/데이터로 해보세요.'));
    }, TIMEOUT_MS);
  });
}

export function joinRoom(code, handlers) {
  return new Promise((resolve, reject) => {
    const myId = newId();
    const inbox = `${TOPIC}${code}/guest`, outbox = `${TOPIC}${code}/host`;
    let link = null, chosen = null, hostId = null, reached = false;
    const ready = new Set();
    const ask = (client) => publish(client, outbox, { type: 'join', from: myId });

    const clients = openClients(inbox, (client, msg) => {
      if (msg.type === 'welcome' && msg.to === myId && !link) {
        clearTimeout(timer);
        clearInterval(retry);
        chosen = client;
        hostId = msg.from;
        link = makeLink(clients, client, outbox, myId, handlers);
        resolve(link);
      } else if (link && client === chosen && msg.from === hostId) {
        link.receive(msg);
      }
    }, (client) => {
      reached = true;
      ready.add(client);
      if (!link) ask(client);
    });

    const retry = setInterval(() => ready.forEach((c) => c.connected && ask(c)), 1500);
    const timer = setTimeout(() => {
      clearInterval(retry);
      clients.forEach((c) => c.end(true));
      reject(new Error(reached
        ? '방을 찾지 못했어요. 번호를 확인하고, 방 만든 폰의 화면이 켜져 있는지 보세요.'
        : '연결 서버에 접속할 수 없어요. 인터넷을 확인하거나 다른 와이파이/데이터로 해보세요.'));
    }, TIMEOUT_MS);
  });
}
