const statusEl = document.getElementById('status');
const logEl = document.getElementById('log');
const loginView = document.getElementById('loginView');
const appView = document.getElementById('appView');
const sheetLink = document.getElementById('sheetLink');
const modal = document.getElementById('modal');
const modalMessage = document.getElementById('modalMessage');
const modalColumn = document.getElementById('modalColumn');
const modalText = document.getElementById('modalText');
const modalSubmit = document.getElementById('modalSubmit');
const modalCancel = document.getElementById('modalCancel');

let currentKind = 'daily';
let eventSource = null;

const originalTitle = document.title;
let titleFlashTimer = null;

function startTitleFlash() {
  if (titleFlashTimer) return;
  let toggle = false;
  titleFlashTimer = setInterval(() => {
    document.title = toggle ? originalTitle : '(1) 記録してください';
    toggle = !toggle;
  }, 1000);
}

function stopTitleFlash() {
  if (titleFlashTimer) {
    clearInterval(titleFlashTimer);
    titleFlashTimer = null;
    document.title = originalTitle;
  }
}

window.addEventListener('focus', stopTitleFlash);

// 通知音を鳴らすためのAudioContext。ブラウザの自動再生制限を避けるため、
// 最初のクリック操作のタイミングで初期化しておく。
let audioCtx = null;
function ensureAudioContext() {
  if (!audioCtx && (window.AudioContext || window.webkitAudioContext)) {
    audioCtx = new (window.AudioContext || window.webkitAudioContext)();
  }
  if (audioCtx && audioCtx.state === 'suspended') {
    audioCtx.resume();
  }
  return audioCtx;
}
document.addEventListener('click', ensureAudioContext, { once: true });

function playChime() {
  const ctx = ensureAudioContext();
  if (!ctx) return;
  const now = ctx.currentTime;
  [880, 1320].forEach((freq, i) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(0.0001, now + i * 0.15);
    gain.gain.exponentialRampToValueAtTime(0.2, now + i * 0.15 + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + i * 0.15 + 0.25);
    osc.connect(gain).connect(ctx.destination);
    osc.start(now + i * 0.15);
    osc.stop(now + i * 0.15 + 0.3);
  });
}

function logLine(text) {
  const li = document.createElement('li');
  const time = new Date().toLocaleTimeString('ja-JP');
  li.textContent = `[${time}] ${text}`;
  logEl.prepend(li);
}

function openModal(kind, message) {
  currentKind = kind;
  modalMessage.textContent = message;
  modalColumn.classList.toggle('hidden', kind === 'weekly');
  modalColumn.value = 'メモ';
  modalText.value = '';
  modal.classList.remove('hidden');
  modalText.focus();
}

function closeModal() {
  modal.classList.add('hidden');
  stopTitleFlash();
}

modalCancel.addEventListener('click', closeModal);

modalSubmit.addEventListener('click', async () => {
  const text = modalText.value.trim();
  if (!text) return;
  modalSubmit.disabled = true;
  try {
    const res = await fetch('/api/entry', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text, kind: currentKind, column: modalColumn.value }),
    });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      throw new Error(data.error || '書き込みに失敗しました');
    }
    logLine('記録しました: ' + text);
    closeModal();
  } catch (e) {
    alert('記録に失敗しました: ' + e.message);
  } finally {
    modalSubmit.disabled = false;
  }
});

document.getElementById('manualDaily').addEventListener('click', () => {
  openModal('daily', 'この時間、何がありましたか？');
});

document.getElementById('manualWeekly').addEventListener('click', () => {
  openModal('weekly', '今週1週間を振り返ってみましょう');
});

if ('Notification' in window && Notification.permission === 'default') {
  Notification.requestPermission();
}

function notify(message) {
  if ('Notification' in window && Notification.permission === 'granted') {
    new Notification('ライフログ', { body: message, requireInteraction: true });
  }
}

function connectEvents() {
  if (eventSource) return;
  eventSource = new EventSource('/events');
  eventSource.onmessage = (e) => {
    const data = JSON.parse(e.data);
    if (data.type === 'prompt') {
      notify(data.message);
      playChime();
      if (document.hidden || !document.hasFocus()) {
        startTitleFlash();
      }
      openModal(data.kind, data.message);
    }
  };
  eventSource.onerror = () => {
    eventSource.close();
    eventSource = null;
    setTimeout(connectEvents, 3000);
  };
}

async function checkStatus() {
  try {
    const res = await fetch('/api/status');
    const data = await res.json();
    if (data.authenticated) {
      statusEl.textContent = `連携済み（${data.email}）`;
      statusEl.className = 'status ok';
      loginView.classList.add('hidden');
      appView.classList.remove('hidden');
      sheetLink.href = data.spreadsheetUrl;
      connectEvents();
    } else {
      statusEl.textContent = '未ログイン';
      statusEl.className = 'status warn';
      appView.classList.add('hidden');
      loginView.classList.remove('hidden');
    }
  } catch (e) {
    statusEl.textContent = 'サーバーに接続できません';
    statusEl.className = 'status warn';
  }
}

checkStatus();
