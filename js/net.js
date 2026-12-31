// 두 폰 연결 (WebRTC, PeerJS). 방 번호 4자리로 만난다.
const PREFIX = 'ar-duel-v1-';

// 테스트할 때만 ?peer=localhost:9000 으로 중계 서버를 바꾼다.
function peerOptions() {
  const custom = new URLSearchParams(location.search).get('peer');
  if (!custom || location.hostname !== 'localhost') return {};
  const [host, port] = custom.split(':');
  return { host, port: Number(port), path: '/', secure: false, config: { iceServers: [] } };
}

function wrap(peer, conn, handlers) {
  conn.on('data', handlers.onMessage);
  conn.on('close', handlers.onClose);
  return {
    send: (msg) => conn.open && conn.send(msg),
    close: () => peer.destroy(),
  };
}

const ERRORS = {
  'peer-unavailable': '그 번호의 방이 없어요.',
  'network': '연결 서버에 접속할 수 없어요. 인터넷을 확인하세요.',
  'server-error': '연결 서버에 접속할 수 없어요. 잠시 후 다시 해보세요.',
  'browser-incompatible': '이 브라우저는 지원되지 않아요.',
};
const toError = (e) => new Error(ERRORS[e.type] ?? `연결 실패 (${e.type})`);

export function hostRoom(onCode, handlers) {
  return new Promise((resolve, reject) => {
    const code = String(Math.floor(1000 + Math.random() * 9000));
    const peer = new window.Peer(PREFIX + code, peerOptions());
    let taken = false;
    peer.on('open', () => onCode(code, () => peer.destroy()));
    peer.on('connection', (conn) => {
      if (taken) return conn.close(); // 1:1 전용
      taken = true;
      conn.on('open', () => resolve(wrap(peer, conn, handlers)));
    });
    peer.on('error', (e) => {
      if (e.type === 'unavailable-id') { // 번호가 겹치면 새로 뽑는다
        peer.destroy();
        hostRoom(onCode, handlers).then(resolve, reject);
      } else reject(toError(e));
    });
  });
}

export function joinRoom(code, handlers) {
  return new Promise((resolve, reject) => {
    const peer = new window.Peer(peerOptions());
    const timer = setTimeout(() => {
      peer.destroy();
      reject(new Error('연결 시간이 초과됐어요. 두 폰을 같은 와이파이에 연결해 보세요.'));
    }, 20000);
    peer.on('open', () => {
      const conn = peer.connect(PREFIX + code, { reliable: true });
      conn.on('open', () => { clearTimeout(timer); resolve(wrap(peer, conn, handlers)); });
    });
    peer.on('error', (e) => { clearTimeout(timer); peer.destroy(); reject(toError(e)); });
  });
}
