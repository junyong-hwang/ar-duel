import { FilesetResolver, PoseLandmarker } from '../vendor/vision_bundle.mjs';
import { RULES, Pistol, applyHit, newTally, score } from './rules.js';
import { bestHit } from './hit.js';
import { sfx, unlockAudio } from './sound.js';
import { hostRoom, joinRoom } from './net.js?v=3';

const $ = (id) => document.getElementById(id);
const video = $('video');
const pistol = new Pistol();

let detector = null;
let link = null;          // 상대 연결 (연습 모드면 null)
let practice = false;
let playing = false;
let myHp = RULES.maxHp;
let foeHp = RULES.maxHp;
let reloadTimer = 0;
let wantRematch = false;
let foeWantsRematch = false;
let myTally = newTally();
let foeTally = newTally();

const PARTS = [['head', '머리'], ['body', '몸통'], ['limb', '팔다리']];

const PART_NAME = { head: '헤드샷!', body: '몸통 명중', limb: '팔다리 명중' };

// ---------- 준비: 카메라 + 사람 인식 ----------
async function prepare() {
  unlockAudio();
  if (!video.srcObject) {
    if (!navigator.mediaDevices?.getUserMedia) throw new Error('카메라를 쓰려면 https 주소로 접속해야 해요.');
    setStatus('카메라 켜는 중…');
    try {
      video.srcObject = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } },
      });
    } catch {
      throw new Error('카메라 권한을 허용해 주세요.');
    }
    await video.play();
  }
  if (!detector) {
    setStatus('사람 인식 모델 불러오는 중… (처음엔 조금 걸려요)');
    const files = await FilesetResolver.forVisionTasks('vendor/wasm');
    const options = (delegate) => ({
      baseOptions: { modelAssetPath: 'models/pose_landmarker_lite.task', delegate },
      runningMode: 'IMAGE',
      numPoses: 3,
    });
    try {
      detector = await PoseLandmarker.createFromOptions(files, options('GPU'));
    } catch {
      detector = await PoseLandmarker.createFromOptions(files, options('CPU'));
    }
    detector.detect(video); // 첫 발이 느리지 않게 미리 한 번 실행
  }
  navigator.wakeLock?.request('screen').catch(() => {});
}

// 화면 가운데(조준점)는 영상의 가운데와 같다 (object-fit: cover)
function aimedPart() {
  const w = video.videoWidth, h = video.videoHeight;
  if (!w) return null;
  const { landmarks } = detector.detect(video);
  return bestHit(landmarks, { x: w / 2, y: h / 2 }, w, h);
}

// ---------- 전투 ----------
function startMatch() {
  clearTimeout(reloadTimer);
  pistol.reset();
  myHp = foeHp = RULES.maxHp;
  myTally = newTally();
  foeTally = newTally();
  $('gun').classList.remove('fire', 'reload');
  wantRematch = foeWantsRematch = false;
  playing = true;
  $('lobby').hidden = true;
  $('result').hidden = true;
  $('hud').hidden = false;
  $('foe').hidden = practice;
  $('me').hidden = practice;
  $('foeScore').hidden = practice;
  render();
}

function fire() {
  if (!playing) return;
  const outcome = pistol.trigger(performance.now());
  if (outcome === 'empty') {
    sfx.empty();
    toast('총알이 없어요! 재장전');
  }
  if (outcome !== 'fired') return render();

  sfx.shot();
  navigator.vibrate?.(40);
  flash('muzzle');
  flash('gun', 'fire');
  const part = aimedPart();
  if (part) {
    myTally[part] += 1;
    sfx.hit();
    flash('marker');
    toast(PART_NAME[part]);
    link?.send({ type: 'hit', part });
  } else if (practice) {
    toast('빗나감');
  }
  render();
}

function reload() {
  if (!playing || !pistol.reload(performance.now())) return;
  sfx.reload();
  flash('gun', 'reload');
  render();
  reloadTimer = setTimeout(() => { pistol.finishReload(); render(); }, RULES.reloadMs);
}

// 맞은 쪽이 자기 체력을 계산해서 알려준다.
function onMessage(msg) {
  if (msg.type === 'hit' && playing) {
    myHp = applyHit(myHp, msg.part);
    if (msg.part in foeTally) foeTally[msg.part] += 1;
    sfx.hurt();
    navigator.vibrate?.([120, 60, 120]);
    flash('blood');
    link.send({ type: 'hp', hp: myHp });
    if (myHp === 0) finish(false);
  } else if (msg.type === 'hp' && playing) {
    foeHp = msg.hp;
    if (foeHp === 0) finish(true);
  } else if (msg.type === 'rematch') {
    foeWantsRematch = true;
    if (wantRematch) startMatch();
    else $('resultNote').textContent = '상대가 다시 하기를 원해요';
  }
  render();
}

function finish(won) {
  playing = false;
  clearTimeout(reloadTimer);
  (won ? sfx.win : sfx.lose)();
  $('resultTitle').textContent = won ? '승리!' : '패배';
  $('resultNote').textContent = '';
  renderSummary();
  $('result').hidden = false;
}

function leave(message = '') {
  playing = false;
  clearTimeout(reloadTimer);
  link?.close();
  link = null;
  $('hud').hidden = true;
  $('result').hidden = true;
  $('lobby').hidden = false;
  $('menu').hidden = false;
  $('waiting').hidden = true;
  setStatus(message);
}

// ---------- 화면 ----------
function render() {
  const reloading = pistol.isReloading(performance.now());
  $('bullets').innerHTML = Array.from({ length: RULES.magazine },
    (_, i) => `<i class="${i < pistol.ammo ? '' : 'spent'}"></i>`).join('');
  $('ammoText').textContent = reloading ? '재장전 중…' : `${pistol.ammo} / ${RULES.magazine}`;
  $('reload').classList.toggle('urge', pistol.ammo === 0 && !reloading);
  $('myHp').style.width = `${(myHp / RULES.maxHp) * 100}%`;
  $('foeHp').style.width = `${(foeHp / RULES.maxHp) * 100}%`;
  $('gun').classList.toggle('empty', pistol.ammo === 0 && !reloading);
  for (const [part] of PARTS) $(`n-${part}`).textContent = `${myTally[part]}발`;
  $('total').textContent = `${score(myTally)}점`;
  $('foeTotal').textContent = `${score(foeTally)}점`;
}

// 게임이 끝나면 두 사람의 기록을 나란히 보여준다.
function renderSummary() {
  const rows = PARTS.map(([part, name]) => [name, `${myTally[part]}발`, `${foeTally[part]}발`]);
  rows.push(['합계', `${score(myTally)}점`, `${score(foeTally)}점`]);
  $('summary').innerHTML = [['', '나', '상대'], ...rows]
    .map((row) => `<tr>${row.map((v) => `<td>${v}</td>`).join('')}</tr>`).join('');
}

function setStatus(text) { $('status').textContent = text; }

let toastTimer = 0;
function toast(text) {
  $('toast').textContent = text;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { $('toast').textContent = ''; }, 900);
}

function flash(id, name = 'on') {
  const el = $(id);
  el.classList.remove(name);
  void el.getBoundingClientRect(); // 애니메이션 다시 시작
  el.classList.add(name);
}

// ---------- 메뉴 ----------
let attempt = 0; // 취소한 연결이 나중에 끝나도 무시하기 위한 번호
let cancelHost = null;

async function begin(mode) {
  const code = $('code').value.trim();
  if (mode === 'join' && !/^\d{4}$/.test(code)) return setStatus('방 번호 4자리를 입력하세요.');
  const mine = ++attempt;
  $('menu').hidden = true;
  try {
    await prepare();
    if (mine !== attempt) return;
    practice = mode === 'practice';
    if (practice) return startMatch();

    const handlers = {
      onMessage: (msg) => mine === attempt && onMessage(msg),
      onClose: () => mine === attempt && leave('상대와 연결이 끊겼어요.'),
    };
    setStatus('연결 중…');
    const made = mode === 'host'
      ? await hostRoom((roomCode, cancel) => {
          cancelHost = cancel;
          $('roomCode').textContent = roomCode;
          $('waiting').hidden = false;
          setStatus('');
        }, handlers)
      : await joinRoom(code, handlers);
    if (mine !== attempt) return made.close();
    link = made;
    cancelHost = null;
    $('waiting').hidden = true;
    setStatus('');
    startMatch();
  } catch (e) {
    console.error(e);
    if (mine === attempt) leave(e.message);
  }
}

$('host').onclick = () => begin('host');
$('join').onclick = () => begin('join');
$('practice').onclick = () => begin('practice');
$('cancel').onclick = () => { attempt++; cancelHost?.(); leave(); };
$('quit').onclick = () => { attempt++; leave(); };
$('exit').onclick = () => { attempt++; leave(); };
$('again').onclick = () => {
  if (practice) return startMatch();
  wantRematch = true;
  link?.send({ type: 'rematch' });
  if (foeWantsRematch) startMatch();
  else $('resultNote').textContent = '상대를 기다리는 중…';
};
// 누르는 순간 바로 발사되도록 pointerdown 사용
$('fire').addEventListener('pointerdown', (e) => { e.preventDefault(); fire(); });
$('reload').addEventListener('pointerdown', (e) => { e.preventDefault(); reload(); });
