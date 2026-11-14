/* Шахматный Клуб — chess.js */
'use strict';

const firebaseConfig = {
  apiKey: "AIzaSyBIrrVBcjBRJvTJoGjeSjOmr7XJZpQoBi4",
  authDomain: "chess-135ca.firebaseapp.com",
  databaseURL: "https://chess-135ca-default-rtdb.firebaseio.com",
  projectId: "chess-135ca",
  storageBucket: "chess-135ca.firebasestorage.app",
  messagingSenderId: "263018567563",
  appId: "1:263018567563:web:31d716c33c5aab7fa9c18e"
};

let db = null, auth = null, firebaseReady = false, currentUser = null;
let authStateResolve;
const authStatePromise = new Promise(resolve => { authStateResolve = resolve; });
let sessionFlowPromise = null;

function syncFirebaseUser(user) {
  currentUser = user ? {
    uid: user.uid,
    displayName: user.displayName || (user.isAnonymous ? 'Гость' : 'Игрок'),
    email: user.email || null
  } : null;
  if (typeof updateUserHeader === 'function') updateUserHeader();
}

try {
  firebase.initializeApp(firebaseConfig);
  db = firebase.database();
  auth = firebase.auth();
  firebaseReady = true;
  auth.onAuthStateChanged(user => {
    syncFirebaseUser(user);
    authStateResolve(user || null);
    if (user) onUserLoggedIn();
  }, error => {
    console.error('Firebase Auth state error:', error);
    authStateResolve(null);
    showToast('Не удалось проверить вход в Firebase: ' + error.message, 5000);
  });
} catch (e) {
  console.error('Firebase initialization error:', e);
  authStateResolve(null);
  setTimeout(() => showScreen('auth'), 0);
}

function switchAuthTab(tab) {
  document.querySelectorAll('.auth-tab').forEach((t, i) => t.classList.toggle('active', (i===0)===(tab==='login')));
  document.getElementById('auth-login').classList.toggle('hidden', tab !== 'login');
  document.getElementById('auth-register').classList.toggle('hidden', tab !== 'register');
}
async function doLogin() {
  if (!firebaseReady) { showToast('Firebase не настроен'); return; }
  const email = document.getElementById('login-email').value.trim();
  const pass = document.getElementById('login-pass').value;
  const errEl = document.getElementById('login-error');
  errEl.textContent = '';
  if (!email || !pass) { errEl.textContent = 'Заполните все поля.'; return; }
  try { await auth.signInWithEmailAndPassword(email, pass); }
  catch (e) { errEl.textContent = firebaseErrorRu(e.code); }
}
async function doRegister() {
  if (!firebaseReady) { showToast('Firebase не настроен'); return; }
  const name = document.getElementById('reg-name').value.trim();
  const email = document.getElementById('reg-email').value.trim();
  const pass = document.getElementById('reg-pass').value;
  const errEl = document.getElementById('reg-error');
  errEl.textContent = '';
  if (!name || !email || !pass) { errEl.textContent = 'Заполните все поля.'; return; }
  if (pass.length < 6) { errEl.textContent = 'Пароль минимум 6 символов.'; return; }
  try {
    const cred = await auth.createUserWithEmailAndPassword(email, pass);
    await cred.user.updateProfile({ displayName: name });
    await db.ref('users/' + cred.user.uid + '/profile').set({
      displayName: name, email, createdAt: Date.now(), wins:0, losses:0, draws:0, total:0
    });
  } catch (e) { errEl.textContent = firebaseErrorRu(e.code); }
}
async function doGuest() {
  if (!firebaseReady || !auth) {
    showToast('Firebase пока недоступен. Обновите страницу и попробуйте снова.', 5000);
    return;
  }
  try {
    await authStatePromise;
    let user = auth.currentUser;
    if (!user) {
      const credential = await auth.signInAnonymously();
      user = credential.user;
    }
    syncFirebaseUser(user);
    showScreen('lobby');
    await handleAuthenticatedSession();
  } catch (e) {
    console.error('Anonymous sign-in failed:', e);
    showToast('Не удалось войти как гость: ' + firebaseErrorRu(e.code) + ' [' + (e.code || 'unknown') + ']', 6000);
  }
}
async function doLogout() {
  try { if (auth) await auth.signOut(); }
  catch (e) { showToast('Не удалось выйти: ' + e.message, 4000); return; }
  currentUser = null;
  updateUserHeader();
  showScreen('auth');
}
function onUserLoggedIn() {
  updateUserHeader();
  if (document.getElementById('auth').classList.contains('active')) showScreen('lobby');
  handleAuthenticatedSession();
}
function updateUserHeader() {
  const nameEl = document.getElementById('user-name-hdr');
  const avatarEl = document.getElementById('user-avatar-hdr');
  const profBtn = document.getElementById('profile-btn');
  const logoutBtn = document.getElementById('logout-btn');
  if (currentUser) {
    nameEl.textContent = currentUser.displayName;
    avatarEl.textContent = currentUser.displayName[0].toUpperCase();
    profBtn.style.display = ''; logoutBtn.style.display = '';
  } else {
    nameEl.textContent = 'Гость'; avatarEl.textContent = '?';
    profBtn.style.display = 'none'; logoutBtn.style.display = 'none';
  }
}
function firebaseErrorRu(code) {
  const map = {
    'auth/user-not-found': 'Пользователь не найден.',
    'auth/wrong-password': 'Неверный пароль.',
    'auth/email-already-in-use': 'Этот email уже зарегистрирован.',
    'auth/invalid-email': 'Некорректный email.',
    'auth/weak-password': 'Пароль слишком простой.',
    'auth/too-many-requests': 'Слишком много попыток.',
    'auth/network-request-failed': 'Ошибка сети.',
    'auth/operation-not-allowed': 'Анонимный вход отключён в Firebase Authentication. Включите Anonymous.',
    'auth/unauthorized-domain': 'Этот домен не разрешён в Firebase Authentication. Добавьте домен сайта в Authorized domains.'
  };
  return map[code] || 'Ошибка: ' + code;
}
async function loadProfile() {
  if (!currentUser || !db) return;
  document.getElementById('prof-name').textContent = currentUser.displayName;
  document.getElementById('prof-email').textContent = currentUser.email;
  document.getElementById('prof-avatar').textContent = currentUser.displayName[0].toUpperCase();
  try {
    const snap = await db.ref('users/' + currentUser.uid + '/profile').get();
    const data = snap.val() || { wins:0, losses:0, draws:0, total:0 };
    document.getElementById('stat-total').textContent = data.total || 0;
    document.getElementById('stat-wins').textContent = data.wins || 0;
    document.getElementById('stat-losses').textContent = data.losses || 0;
    document.getElementById('stat-draws').textContent = data.draws || 0;
  } catch(e) {}
}
async function updateDisplayName() {
  if (!currentUser || !auth) return;
  const name = document.getElementById('new-name-input').value.trim();
  const msg = document.getElementById('name-change-msg');
  if (!name) { msg.textContent = 'Введите имя.'; return; }
  try {
    await auth.currentUser.updateProfile({ displayName: name });
    await db.ref('users/' + currentUser.uid + '/profile/displayName').set(name);
    currentUser.displayName = name; updateUserHeader(); loadProfile();
    msg.textContent = '✓ Имя изменено!';
  } catch(e) { msg.textContent = 'Ошибка.'; }
}

let currentCode = null, isOnline = false, myColor = null, onlineGameRef = null;
let lastAppliedOnlineSeq = 0;
let onlineConnectionRef = null;
let onlineConnected = true;
let isResumingOnlineGame = false;
let joinInProgress = false;
let memoryClientId = null;

function getOnlineClientId() {
  const key = 'chessOnlineClientId';
  try {
    let id = localStorage.getItem(key);
    if (!id) {
      const bytes = new Uint8Array(18);
      if (window.crypto && window.crypto.getRandomValues) window.crypto.getRandomValues(bytes);
      else for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
      id = Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
      localStorage.setItem(key, id);
    }
    return id;
  } catch (e) {
    if (!memoryClientId) memoryClientId = 'temporary-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2);
    return memoryClientId;
  }
}
function genCode() {
  const bytes = new Uint8Array(12);
  if (window.crypto && window.crypto.getRandomValues) window.crypto.getRandomValues(bytes);
  else for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
  return 'CHESS-' + Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('').toUpperCase();
}
function normalizeRoomCode(value) {
  return String(value || '').trim().replace(/\s+/g, '').toUpperCase();
}
function getInviteLink(code) {
  const url = new URL(window.location.origin + window.location.pathname);
  url.searchParams.set('room', normalizeRoomCode(code));
  return url.toString();
}
let pendingInviteCode = normalizeRoomCode(new URLSearchParams(window.location.search).get('room') || '');
if (!pendingInviteCode && window.location.hash.indexOf('#room=') === 0) {
  try { pendingInviteCode = normalizeRoomCode(decodeURIComponent(window.location.hash.slice(6))); }
  catch (e) { pendingInviteCode = ''; }
}
let inviteJoinStarted = false;

function saveActiveOnlineGame(code, color) {
  try { localStorage.setItem('chessActiveOnlineGame', JSON.stringify({ code, color, savedAt: Date.now() })); }
  catch (e) { console.warn('Could not persist active online game:', e); }
}
function clearActiveOnlineGame() {
  try { localStorage.removeItem('chessActiveOnlineGame'); } catch (e) {}
}
async function ensureFirebaseUser() {
  if (!firebaseReady || !auth) throw new Error('Firebase не инициализирован');
  await authStatePromise;
  let user = auth.currentUser;
  if (!user) {
    const credential = await auth.signInAnonymously();
    user = credential.user;
  }
  if (!user || !user.uid) throw new Error('Firebase не выдал идентификатор пользователя');
  syncFirebaseUser(user);
  return user;
}
async function handleAuthenticatedSession() {
  if (sessionFlowPromise) return sessionFlowPromise;
  sessionFlowPromise = (async () => {
    if (!auth || !auth.currentUser) return;
    if (pendingInviteCode) {
      await tryJoinInvite();
      return;
    }
    await resumeLastOnlineGame();
  })().catch(error => {
    console.error('Authenticated session setup failed:', error);
    showToast('Не удалось восстановить онлайн-сессию: ' + error.message, 5000);
  }).finally(() => { sessionFlowPromise = null; });
  return sessionFlowPromise;
}
function showRoomWaiting(ref, code) {
  currentCode = code;
  myColor = 'w';
  isOnline = true;
  onlineGameRef = ref;
  saveActiveOnlineGame(code, 'w');
  document.getElementById('wr-code').textContent = code;
  const status = document.getElementById('wr-status');
  if (status) status.textContent = '● Ожидаем подключения соперника…';
  showScreen('waitroom');
  ref.off('value');
  ref.on('value', snap => {
    const data = snap.val();
    if (!data) {
      showToast('Комната удалена или больше недоступна.', 4500);
      isOnline = false;
      clearActiveOnlineGame();
      return;
    }
    if (data.status === 'playing' && data.guestUid && data.guest) {
      ref.off('value');
      startOnlineGame('w', data.guest, data);
    } else if (data.status === 'finished') {
      showToast('Партия завершена.', 3500);
    }
  }, error => {
    console.error('Waiting room listener error:', error);
    showToast('Потерян доступ к комнате: ' + error.message, 5500);
  });
}
async function resumeLastOnlineGame() {
  if (!firebaseReady || !auth || !auth.currentUser || isOnline || isResumingOnlineGame || pendingInviteCode) return;
  isResumingOnlineGame = true;
  try {
    let saved;
    try { saved = JSON.parse(localStorage.getItem('chessActiveOnlineGame') || 'null'); }
    catch (e) { clearActiveOnlineGame(); return; }
    if (!saved || !saved.code) return;
    const code = normalizeRoomCode(saved.code);
    const ref = db.ref('games/' + code);
    const snap = await ref.get();
    const data = snap.val();
    const uid = auth.currentUser.uid;
    if (!data || (data.hostUid !== uid && data.guestUid !== uid)) {
      clearActiveOnlineGame();
      return;
    }
    if (data.status === 'finished') {
      clearActiveOnlineGame();
      showToast('Сохранённая партия уже завершена.', 3500);
      return;
    }
    const color = data.hostUid === uid ? 'w' : 'b';
    currentCode = code;
    myColor = color;
    isOnline = true;
    onlineGameRef = ref;
    if (data.status === 'waiting' && color === 'w') {
      showRoomWaiting(ref, code);
      showToast('Комната ожидания восстановлена.', 3000);
    } else if (data.status === 'playing') {
      const opponent = color === 'w' ? (data.guest || 'Соперник') : (data.host || 'Хост');
      startOnlineGame(color, opponent, data);
      showToast('Партия восстановлена.', 3000);
    } else {
      isOnline = false;
      onlineGameRef = null;
      clearActiveOnlineGame();
    }
  } catch (e) {
    console.error('Resume online game failed:', e);
    showToast('Не удалось восстановить партию: ' + (e.code || e.message), 5000);
  } finally {
    isResumingOnlineGame = false;
  }
}
async function createOnlineGame() {
  try {
    const user = await ensureFirebaseUser();
    if (joinInProgress) return;
    const hostName = user.displayName || 'Гость';
    const clientId = getOnlineClientId();
    const candidate = genCode();
    const ref = db.ref('games/' + candidate);
    await ref.set({
      host: hostName,
      hostUid: user.uid,
      hostClientId: clientId,
      status: 'waiting',
      turn: 'w',
      moveNo: 0,
      moves: {},
      ts: Date.now(),
      updatedAt: Date.now()
    });
    const verify = await ref.get();
    const created = verify.val();
    if (!created || created.hostUid !== user.uid || created.status !== 'waiting') {
      throw new Error('Firebase не подтвердил создание комнаты');
    }
    showRoomWaiting(ref, candidate);
  } catch (e) {
    console.error('Firebase create room failed:', e);
    showToast('Не удалось создать комнату: ' + (e.code || e.message), 6000);
  }
}
async function joinGame(codeOverride) {
  if (joinInProgress) return false;
  const code = normalizeRoomCode(codeOverride || document.getElementById('join-input').value);
  if (!code) { showToast('Введите код комнаты.', 3000); return false; }
  if (pendingInviteCode && code !== pendingInviteCode) {
    pendingInviteCode = '';
    const cleanUrl = new URL(window.location.href);
    cleanUrl.searchParams.delete('room');
    if (cleanUrl.hash.indexOf('#room=') === 0) cleanUrl.hash = '';
    if (window.history && window.history.replaceState) window.history.replaceState({}, '', cleanUrl.toString());
  }
  if (!/^[A-Z0-9-]{4,40}$/.test(code)) {
    showToast('Проверьте код: допустимы только латинские буквы, цифры и дефис.', 4500);
    return false;
  }
  joinInProgress = true;
  try {
    const user = await ensureFirebaseUser();
    const uid = user.uid;
    const ref = db.ref('games/' + code);
    let snap = await ref.get();
    if (!snap.exists()) {
      showToast('Комната не найдена. Проверьте код или попросите создать новую.', 5000);
      return false;
    }
    let data = snap.val();
    if (!data || !data.hostUid || !data.status) {
      showToast('Комната повреждена или создана старой несовместимой версией.', 5000);
      return false;
    }

    // Автор комнаты, открывший собственную ссылку, возвращается в комнату ожидания.
    if (data.hostUid === uid && data.status === 'waiting') {
      showRoomWaiting(ref, code);
      return true;
    }

    // Повторный вход того же гостя не занимает второе место.
    if (data.guestUid === uid && data.status === 'playing') {
      const opponent = data.host || 'Хост';
      currentCode = code; myColor = 'b'; isOnline = true; onlineGameRef = ref;
      saveActiveOnlineGame(code, 'b');
      startOnlineGame('b', opponent, data);
      return true;
    }

    if (data.status === 'waiting') {
      if (data.guestUid && data.guestUid !== uid) {
        showToast('В этой комнате уже есть соперник. Попросите новую ссылку.', 5000);
        return false;
      }
      const guestName = (user.displayName || 'Гость').trim().slice(0, 24) || 'Гость';
      try {
        await ref.update({
          status: 'playing',
          guest: guestName,
          guestUid: uid,
          guestClientId: getOnlineClientId(),
          updatedAt: Date.now()
        });
      } catch (writeError) {
        // Если два гостя вошли одновременно, проверяем, не выиграл ли гонку этот же UID.
        console.warn('Room claim update rejected:', writeError);
        const afterRace = await ref.get();
        const raced = afterRace.val();
        if (!raced || raced.guestUid !== uid || raced.status !== 'playing') throw writeError;
      }
      snap = await ref.get();
      data = snap.val();
      if (!data || data.guestUid !== uid || data.status !== 'playing') {
        showToast('Не удалось занять свободное место. Возможно, соперник подключился раньше.', 5500);
        return false;
      }
    } else if (data.status === 'playing') {
      if (data.hostUid !== uid && data.guestUid !== uid) {
        showToast('Партия уже занята двумя игроками.', 5000);
        return false;
      }
    } else {
      showToast('Эта партия уже завершена или недоступна.', 4500);
      return false;
    }

    const color = data.hostUid === uid ? 'w' : 'b';
    const opponentName = color === 'w' ? (data.guest || 'Соперник') : (data.host || 'Хост');
    currentCode = code;
    myColor = color;
    isOnline = true;
    onlineGameRef = ref;
    saveActiveOnlineGame(code, color);
    startOnlineGame(color, opponentName, data);
    return true;
  } catch (e) {
    console.error('Firebase join room failed:', { code, error: e });
    const errorCode = e && e.code ? e.code : '';
    if (errorCode === 'PERMISSION_DENIED' || errorCode === 'database/permission-denied') {
      showToast('Firebase запретил подключение (PERMISSION_DENIED). Проверьте опубликованные Rules в Realtime Database.', 7000);
    } else if (errorCode === 'NETWORK_ERROR' || errorCode === 'database/connection') {
      showToast('Нет связи с Firebase. Проверьте интернет и попробуйте ещё раз.', 5500);
    } else {
      showToast('Ошибка подключения: ' + (errorCode || e.message || 'неизвестная ошибка'), 6000);
    }
    return false;
  } finally {
    joinInProgress = false;
  }
}
async function tryJoinInvite() {
  if (!pendingInviteCode || inviteJoinStarted || !firebaseReady || !auth || !auth.currentUser) return false;
  inviteJoinStarted = true;
  const inviteCode = pendingInviteCode;
  const input = document.getElementById('join-input');
  if (input) input.value = inviteCode;
  showScreen('lobby');
  const joined = await joinGame(inviteCode);
  if (joined) {
    pendingInviteCode = '';
    const cleanUrl = new URL(window.location.href);
    cleanUrl.searchParams.delete('room');
    if (cleanUrl.hash.indexOf('#room=') === 0) cleanUrl.hash = '';
    if (window.history && window.history.replaceState) window.history.replaceState({}, '', cleanUrl.toString());
    showToast('Вы подключились по приглашению.', 3000);
  } else {
    showJoin();
    showToast('Не удалось открыть приглашение. Код оставлен в поле ввода.', 5000);
  }
  inviteJoinStarted = false;
  return joined;
}

function applyOnlineSnapshot(data, replaying) {
  if (!data) return;
  const moves = data.moves && typeof data.moves === 'object' ? data.moves : {};
  const entries = Object.keys(moves).map(key => moves[key]).filter(Boolean)
    .sort((a, b) => (Number(a.seq) || 0) - (Number(b.seq) || 0));
  // Поддержка комнат, созданных старой версией клиента.
  if (!entries.length && data.lastMove && Number(data.lastMove.seq) > 0) entries.push(data.lastMove);
  let changed = false;
  let invalidSequence = false;
  const previousAnimation = animEnabled;
  if (replaying) animEnabled = false;
  try {
    entries.forEach(lm => {
      if (invalidSequence) return;
      const seq = Number(lm.seq) || 0;
      if (!seq || seq <= lastAppliedOnlineSeq) return;
      if (!replaying && lm.by === myColor) {
        lastAppliedOnlineSeq = seq;
        return;
      }
      if (seq !== lastAppliedOnlineSeq + 1 || lm.by !== turn ||
          !getLegal(lm.fr, lm.fc, board, turn).some(m => m[0] === lm.tr && m[1] === lm.tc)) {
        invalidSequence = true;
        showToast('Не удалось восстановить партию: обнаружена ошибка последовательности ходов.', 5000);
        return;
      }
      doMove(lm.fr, lm.fc, lm.tr, lm.tc, true);
      lastAppliedOnlineSeq = seq;
      changed = true;
    });
  } finally {
    if (replaying) animEnabled = previousAnimation;
  }
  if (changed) {
    renderBoard(); updateStatus(); updateEval(); updatePlayerBanners();
    renderReviewCaptures(); renderReviewPosition();
  }
}
function startOnlineGame(myCol, opponentName, initialData) {
  myColor = myCol;
  const myName = currentUser ? currentUser.displayName : 'Вы';
  document.getElementById('pname-white').textContent = myCol === 'w' ? myName : opponentName;
  document.getElementById('pname-black').textContent = myCol === 'b' ? myName : opponentName;
  document.getElementById('code-area').style.display = 'block';
  document.getElementById('game-code-badge').textContent = currentCode;
  mode = 'pvp';
  showScreen('game');
  initGame();
  onlineConnected = false;
  lastAppliedOnlineSeq = 0;
  applyOnlineSnapshot(initialData || {}, true);
  if (onlineGameRef) {
    onlineGameRef.off('value');
    onlineGameRef.on('value', snap => {
      const data = snap.val();
      if (!data) {
        showToast('Комната удалена или больше недоступна.', 4500);
        return;
      }
      if (data.status === 'finished') {
        showToast('Партия завершена.', 3500);
        return;
      }
      applyOnlineSnapshot(data, false);
    }, error => {
      console.error('Online room listener error:', error);
      showToast('Ошибка синхронизации: ' + error.message, 5000);
    });
  }
  if (onlineConnectionRef) onlineConnectionRef.off();
  onlineConnectionRef = db.ref('.info/connected');
  onlineConnectionRef.on('value', snap => {
    const connected = snap.val() === true;
    onlineConnected = connected;
    const status = document.getElementById('stext');
    if (!connected) {
      if (status) status.textContent = 'Нет соединения — ожидаем переподключения…';
      showToast('Соединение потеряно. Партия сохранена, ждём переподключения…', 5000);
    } else {
      if (status && isOnline) status.textContent = turn === myColor ? 'Ваш ход. Выберите фигуру.' : 'Ход соперника. Ожидайте.';
    }
  });
}
function restoreOnlinePosition(data) {
  if (!data) return;
  stopClock();
  initGame();
  lastAppliedOnlineSeq = 0;
  applyOnlineSnapshot(data, true);
}
function pushMoveOnline(fr, fc, tr, tc) {
  if (!isOnline || !onlineGameRef) return;
  onlineGameRef.transaction(data => {
    if (!data || data.status !== 'playing' || data.turn !== myColor) return;
    const seq = (Number(data.moveNo) || 0) + 1;
    const move = { fr, fc, tr, tc, by: myColor, seq, ts: Date.now() };
    data.moves = data.moves || {};
    data.moves[seq] = move;
    data.lastMove = move;
    data.moveNo = seq;
    data.turn = myColor === 'w' ? 'b' : 'w';
    data.updatedAt = Date.now();
    return data;
  }, (error, committed, snapshot) => {
    if (error || !committed) {
      showToast(error ? 'Не удалось отправить ход: ' + error.message : 'Ход не принят сервером. Позиция синхронизируется.', 4500);
      const latest = snapshot && snapshot.val();
      if (latest) restoreOnlinePosition(latest);
      else onlineGameRef.get().then(s => restoreOnlinePosition(s.val())).catch(() => {
        showToast('Не удалось восстановить позицию. Переподключитесь к партии по коду.', 5000);
      });
    } else {
      lastAppliedOnlineSeq = Math.max(lastAppliedOnlineSeq, history.length);
    }
  }, false);
}
async function cancelOnlineGame() {
  try {
    if (onlineGameRef) {
      onlineGameRef.off();
      await onlineGameRef.remove();
      onlineGameRef = null;
    }
    if (onlineConnectionRef) { onlineConnectionRef.off(); onlineConnectionRef = null; }
    isOnline = false; currentCode = null; myColor = null;
    clearActiveOnlineGame();
    showScreen('lobby');
  } catch (e) {
    console.error('Could not cancel waiting room:', e);
    showToast('Не удалось удалить комнату: ' + (e.code || e.message), 5000);
  }
}
async function copyTextToClipboard(value) {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(value);
      return true;
    }
  } catch (e) { console.warn('Clipboard API failed:', e); }
  try {
    const field = document.createElement('textarea');
    field.value = value;
    field.setAttribute('readonly', '');
    field.style.position = 'fixed';
    field.style.opacity = '0';
    document.body.appendChild(field);
    field.select();
    const copied = document.execCommand('copy');
    field.remove();
    return copied;
  } catch (e) { return false; }
}
async function copyCode() {
  const code = document.getElementById('wr-code').textContent;
  if (await copyTextToClipboard(code)) showToast('Код скопирован.');
  else showToast('Не удалось скопировать код. Выделите его и скопируйте вручную.', 5000);
}
async function copyInviteLink() {
  if (!currentCode) { showToast('Сначала создайте комнату.', 3000); return; }
  const link = getInviteLink(currentCode);
  if (await copyTextToClipboard(link)) showToast('Ссылка-приглашение скопирована.');
  else showToast('Не удалось скопировать ссылку: ' + link, 6500);
}
function showScreen(id) {
  document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
  const next = document.getElementById(id);
  next.classList.remove('active');
  void next.offsetWidth;
  next.classList.add('active');
  if (id === 'profile') loadProfile();
  if (id === 'lobby') updateUserHeader();
}
function showJoin() { document.getElementById('join-row').classList.add('visible'); document.getElementById('join-input').focus(); }
function hideJoin() { document.getElementById('join-row').classList.remove('visible'); }
function startLocal(m) {
  isOnline = false;
  if (onlineGameRef) { onlineGameRef.off(); onlineGameRef = null; }
  document.getElementById('code-area').style.display = 'none';
  document.getElementById('pname-white').textContent = m === 'pvp' ? 'Игрок 1' : 'Вы (Белые)';
  document.getElementById('pname-black').textContent = m === 'pvp' ? 'Игрок 2' : (m === 'easy' ? 'ИИ (Новичок)' : 'ИИ (Сложный)');
  mode = m; showScreen('game'); initGame();
}
function resetAndLobby() {
  stopClock();
  if (onlineGameRef) onlineGameRef.off();
  if (onlineConnectionRef) { onlineConnectionRef.off(); onlineConnectionRef = null; }
  isOnline = false; showScreen('lobby');
}
let toastTimer = null;
function showToast(msg, duration) {
  duration = duration || 2500;
  const el = document.getElementById('toast');
  el.textContent = msg; el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), duration);
}

const PIECE_URLS = {
  wK: "https://upload.wikimedia.org/wikipedia/commons/4/42/Chess_klt45.svg",
  wQ: "https://upload.wikimedia.org/wikipedia/commons/1/15/Chess_qlt45.svg",
  wR: "https://upload.wikimedia.org/wikipedia/commons/7/72/Chess_rlt45.svg",
  wB: "https://upload.wikimedia.org/wikipedia/commons/b/b1/Chess_blt45.svg",
  wN: "https://upload.wikimedia.org/wikipedia/commons/7/70/Chess_nlt45.svg",
  wP: "https://upload.wikimedia.org/wikipedia/commons/4/45/Chess_plt45.svg",
  bK: "https://upload.wikimedia.org/wikipedia/commons/f/f0/Chess_kdt45.svg",
  bQ: "https://upload.wikimedia.org/wikipedia/commons/4/47/Chess_qdt45.svg",
  bR: "https://upload.wikimedia.org/wikipedia/commons/f/ff/Chess_rdt45.svg",
  bB: "https://upload.wikimedia.org/wikipedia/commons/9/98/Chess_bdt45.svg",
  bN: "https://upload.wikimedia.org/wikipedia/commons/e/ef/Chess_ndt45.svg",
  bP: "https://upload.wikimedia.org/wikipedia/commons/c/c7/Chess_pdt45.svg"
};
function svgPiece(code) {
  const url = PIECE_URLS[code];
  if (!url) return '';
  return '<img src="' + url + '" alt="' + code + '" draggable="false" style="width:90%;height:90%;object-fit:contain;pointer-events:none;">';
}
const PIECE_NAMES = { K:'Король', Q:'Ферзь', R:'Ладья', B:'Слон', N:'Конь', P:'Пешка' };
const PIECE_MOVES = { K:'на 1 клетку', Q:'любое направление', R:'горизонт/вертикаль', B:'диагональ', N:'буквой Г', P:'вперёд, бьёт по диагонали' };
function buildPieceGuide() {
  const el = document.getElementById('piece-guide');
  if (!el) return;
  el.innerHTML = '';
  ['wK','wQ','wR','wB','wN','wP'].forEach(code => {
    const type = code[1];
    const row = document.createElement('div');
    row.className = 'pg-row';
    row.innerHTML = svgPiece(code) + '<div class="pg-info"><b>' + PIECE_NAMES[type] + '</b><span>' + PIECE_MOVES[type] + '</span></div>';
    el.appendChild(row);
  });
}
const INIT_BOARD = [
  ['bR','bN','bB','bQ','bK','bB','bN','bR'],
  ['bP','bP','bP','bP','bP','bP','bP','bP'],
  [null,null,null,null,null,null,null,null],
  [null,null,null,null,null,null,null,null],
  [null,null,null,null,null,null,null,null],
  [null,null,null,null,null,null,null,null],
  ['wP','wP','wP','wP','wP','wP','wP','wP'],
  ['wR','wN','wB','wQ','wK','wB','wN','wR']
];
const PIECE_VALUES = { P:1, N:3, B:3, R:5, Q:9, K:100 };

let animEnabled = localStorage.getItem('chessAnim') !== '0';
let trainingEnabled = localStorage.getItem('chessTraining') === '1';
let animating = false;
function toggleAnim() { setAnimationSetting(!animEnabled); }
function setAnimationSetting(enabled) {
  animEnabled = !!enabled;
  localStorage.setItem('chessAnim', animEnabled ? '1' : '0');
  const input = document.getElementById('setting-animation');
  if (input) input.checked = animEnabled;
  showToast(animEnabled ? 'Анимация ходов включена' : 'Анимация ходов выключена');
}
function setTrainingSetting(enabled) {
  trainingEnabled = !!enabled;
  localStorage.setItem('chessTraining', trainingEnabled ? '1' : '0');
  const input = document.getElementById('setting-training');
  const panel = document.getElementById('training-panel');
  if (input) input.checked = trainingEnabled;
  if (panel) panel.classList.toggle('hidden', !trainingEnabled);
  if (trainingEnabled) buildPieceGuide();
}
function openSettings() {
  const modal = document.getElementById('settings-modal');
  if (!modal) return;
  document.getElementById('setting-animation').checked = animEnabled;
  document.getElementById('setting-training').checked = trainingEnabled;
  document.getElementById('training-panel').classList.toggle('hidden', !trainingEnabled);
  modal.classList.add('show');
}
function closeSettings() { document.getElementById('settings-modal').classList.remove('show'); }
function updateAnimBtn() {
  const input = document.getElementById('setting-animation');
  if (input) input.checked = animEnabled;
}
function getSquareEl(r, c) {
  const boardEl = document.getElementById('board');
  if (!boardEl) return null;
  const vr = flipped ? 7 - r : r;
  const vc = flipped ? 7 - c : c;
  return boardEl.children[vr * 8 + vc] || null;
}
function animatePieceMove(fr, fc, tr, tc, pieceCode, onDone) {
  const safeDone = (function() {
    let called = false;
    return function() {
      if (called) return;
      called = true;
      animating = false;
      try { onDone(); } catch (e) { console.error(e); }
    };
  })();

  if (!animEnabled || animating || !pieceCode) { safeDone(); return; }
  const fromEl = getSquareEl(fr, fc);
  const toEl = getSquareEl(tr, tc);
  if (!fromEl || !toEl) { safeDone(); return; }

  animating = true;
  const fromRect = fromEl.getBoundingClientRect();
  const toRect = toEl.getBoundingClientRect();
  const fromImg = fromEl.querySelector('img');
  if (fromImg) fromImg.style.opacity = '0';

  const flyer = document.createElement('div');
  flyer.className = 'piece-flyer';
  flyer.innerHTML = svgPiece(pieceCode);
  flyer.style.cssText = 'position:fixed;left:' + fromRect.left + 'px;top:' + fromRect.top +
    'px;width:' + fromRect.width + 'px;height:' + fromRect.height +
    'px;display:flex;align-items:center;justify-content:center;z-index:150;pointer-events:none;' +
    'transition:transform .22s ease-out;will-change:transform;';
  document.body.appendChild(flyer);
  flyer.offsetHeight;
  flyer.style.transform = 'translate(' + (toRect.left - fromRect.left) + 'px,' + (toRect.top - fromRect.top) + 'px)';

  const cleanup = function(e) {
    if (e && e.target !== flyer) return;
    if (e && e.propertyName && e.propertyName !== 'transform') return;
    flyer.removeEventListener('transitionend', cleanup);
    if (flyer.parentNode) flyer.parentNode.removeChild(flyer);
    safeDone();
  };
  flyer.addEventListener('transitionend', cleanup);
  setTimeout(function() { cleanup(null); }, 300);
}

function playMove(fr, fc, tr, tc, options) {
  options = options || {};
  if (reviewIndex !== null && !options.remote) return false;
  if (animating) return false;
  const piece = board[fr] && board[fr][fc];
  if (!piece) return false;

  animatePieceMove(fr, fc, tr, tc, piece, function() {
    doMove(fr, fc, tr, tc, options.remote);
    if (clockEnabled && !gameOver) renderClocks();
    if (!options.remote && isOnline) pushMoveOnline(fr, fc, tr, tc);
    renderBoard();
    updateStatus();
    updateEval();
    updatePlayerBanners();
    if (typeof options.after === 'function') options.after();
  });
  return true;
}

let board, turn, sel, poss, history, capW, capB, flipped, mode, gameOver, lastMv;
let clockEnabled = false, clockInitial = 600, clockRemaining = { w: 600, b: 600 }, clockInterval = null, reviewIndex = null;
function initGame() {
  stopClock();
  reviewIndex = null;
  clockRemaining = { w: clockInitial, b: clockInitial };
  board = INIT_BOARD.map(r => r.slice());
  turn = 'w'; sel = null; poss = []; history = []; capW = []; capB = [];
  flipped = isOnline && myColor === 'b'; gameOver = false; lastMv = null; animating = false;
  document.getElementById('moves-list').innerHTML = '';
  document.getElementById('cap-w').innerHTML = '';
  document.getElementById('cap-b').innerHTML = '';
  renderBoard(); updateStatus(); updateEval(); updatePlayerBanners(); updateAnimBtn();
  renderReviewPosition(); renderClocks();
  if (clockEnabled) startClock();
}
function resetGame() { initGame(); }
function renderBoard() {
  const el = document.getElementById('board');
  el.innerHTML = '';
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const dr = flipped ? 7-r : r;
      const dc = flipped ? 7-c : c;
      const sq = document.createElement('div');
      sq.className = 'sq ' + ((dr+dc)%2===0 ? 'light' : 'dark');
      if (lastMv && ((dr===lastMv.fr && dc===lastMv.fc) || (dr===lastMv.tr && dc===lastMv.tc))) sq.classList.add('lastmv');
      if (sel && dr===sel[0] && dc===sel[1]) sq.classList.add('sel');
      if (poss.some(p => p[0]===dr && p[1]===dc)) {
        sq.classList.add('poss');
        if (board[dr][dc]) sq.classList.add('hap');
      }
      if (!gameOver && board[dr][dc] === turn+'K' && isInCheck(turn, board)) sq.classList.add('inchk');
      if (board[dr][dc]) sq.innerHTML = svgPiece(board[dr][dc]);
      sq.addEventListener('click', () => onSqClick(dr, dc));
      el.appendChild(sq);
    }
  }
  const rcol = document.getElementById('rcol');
  rcol.innerHTML = '';
  (flipped ? [1,2,3,4,5,6,7,8] : [8,7,6,5,4,3,2,1]).forEach(n => {
    const s = document.createElement('span'); s.textContent = n; rcol.appendChild(s);
  });
  const fileRow = document.querySelector('.file-row');
  if (fileRow) fileRow.innerHTML = (flipped ? ['h','g','f','e','d','c','b','a'] : ['a','b','c','d','e','f','g','h']).map(file => '<span>' + file + '</span>').join('');
  const sideLabels = document.querySelectorAll('.board-area .side-label');
  if (sideLabels.length >= 2) {
    sideLabels[0].textContent = flipped ? 'Белые' : 'Чёрные';
    sideLabels[1].textContent = flipped ? 'Чёрные' : 'Белые';
  }
}
function onSqClick(r, c) {
  if (gameOver || animating || reviewIndex !== null) return;
  if (isOnline && !onlineConnected) { showToast('Нет соединения. Дождитесь переподключения.'); return; }
  if (isOnline && turn !== myColor) return;
  const piece = board[r][c];
  if (sel) {
    const mv = poss.find(m => m[0]===r && m[1]===c);
    if (mv) {
      const fr = sel[0], fc = sel[1];
      sel = null; poss = [];
      playMove(fr, fc, r, c, {
        after: function() {
          if (!gameOver && mode !== 'pvp' && !isOnline) setTimeout(aiMove, 120);
        }
      });
      return;
    }
    sel = null; poss = [];
  }
  if (piece && piece[0] === turn) {
    sel = [r, c];
    poss = getLegal(r, c, board, turn);
  }
  renderBoard();
}
function doMove(fr, fc, tr, tc, remote) {
  const piece = board[fr][fc];
  if (!piece) return;
  const target = board[tr][tc];
  if (target) {
    const capEl = document.getElementById(turn === 'w' ? 'cap-w' : 'cap-b');
    const div = document.createElement('div');
    div.innerHTML = svgPiece(target);
    capEl.appendChild(div);
    if (turn === 'w') capW.push(target); else capB.push(target);
  }
  const snapshot = board.map(r => r.slice());
  board[tr][tc] = piece;
  board[fr][fc] = null;
  if (piece === 'wP' && tr === 0) board[tr][tc] = 'wQ';
  if (piece === 'bP' && tr === 7) board[tr][tc] = 'bQ';
  if (piece === 'wK' && fc === 4 && tc === 6) { board[7][5] = 'wR'; board[7][7] = null; }
  if (piece === 'wK' && fc === 4 && tc === 2) { board[7][3] = 'wR'; board[7][0] = null; }
  if (piece === 'bK' && fc === 4 && tc === 6) { board[0][5] = 'bR'; board[0][7] = null; }
  if (piece === 'bK' && fc === 4 && tc === 2) { board[0][3] = 'bR'; board[0][0] = null; }
  lastMv = { fr, fc, tr, tc };
  const note = algebraic(piece, fr, fc, tr, tc, target);
  history.push({ from:[fr,fc], to:[tr,tc], note, snapshot, piece, target });
  appendMoveToList(note);
  const opp = turn === 'w' ? 'b' : 'w';
  turn = opp;
  if (clockEnabled && !remote) { renderClocks(); }
  const inChk = isInCheck(opp, board);
  const hasLgl = hasAnyLegal(opp, board);
  if (!hasLgl) {
    gameOver = true; stopClock();
    setTimeout(() => {
      if (inChk) {
        showModal('Шах и мат!', 'Победили ' + (opp === 'w' ? 'Чёрные' : 'Белые') + '!');
        if (isOnline && onlineGameRef) onlineGameRef.update({ status: 'finished' });
      } else {
        showModal('Пат!', 'Ничья!');
      }
    }, 150);
  }
}
function algebraic(piece, fr, fc, tr, tc, captured) {
  const files = 'abcdefgh', ranks = '87654321';
  const pnames = { P:'', R:'Л', N:'К', B:'С', Q:'Ф', K:'Кр' };
  return pnames[piece[1]] + (piece[1]==='P' && captured ? files[fc] : '') + (captured ? 'x' : '') + files[tc] + ranks[tr];
}
function appendMoveToList(note) {
  const list = document.getElementById('moves-list');
  const num = Math.ceil(history.length / 2);
  if (history.length % 2 === 1) {
    const row = document.createElement('div');
    row.className = 'move-row';
    row.id = 'mr' + num;
    row.innerHTML = '<span class="mn">' + num + '.</span><button class="mb" type="button" onclick="reviewMove(' + history.length + ')">' + note + '</button>';
    list.appendChild(row);
  } else {
    const row = document.getElementById('mr' + num);
    if (row) {
      const b = document.createElement('button');
      b.className = 'mb'; b.textContent = note; b.type = 'button'; b.onclick = () => reviewMove(history.length); row.appendChild(b);
    }
  }
  list.scrollTop = list.scrollHeight;
  renderReviewPosition();
}
function undoMove() {
  if (reviewIndex !== null) { showToast('Сначала вернитесь к текущей партии'); return; }
  if (!history.length || isOnline || animating) { if (isOnline) showToast('Отмена недоступна онлайн'); return; }
  const last = history.pop();
  board = last.snapshot; turn = last.piece[0]; gameOver = false;
  lastMv = history.length ? { fr: history[history.length-1].from[0], fc: history[history.length-1].from[1], tr: history[history.length-1].to[0], tc: history[history.length-1].to[1] } : null;
  if (last.target) {
    const capEl = document.getElementById(turn === 'w' ? 'cap-w' : 'cap-b');
    if (capEl.lastChild) capEl.removeChild(capEl.lastChild);
    if (turn === 'w') capW.pop(); else capB.pop();
  }
  const list = document.getElementById('moves-list');
  const rows = list.querySelectorAll('.move-row');
  if (rows.length) {
    const lr = rows[rows.length-1];
    const bs = lr.querySelectorAll('.mb');
    if (bs.length > 1) bs[bs.length-1].remove(); else lr.remove();
  }
  sel = null; poss = [];
  renderBoard(); updateStatus(); updateEval(); updatePlayerBanners();
}
function getRaw(r, c, bd) {
  const piece = bd[r][c];
  if (!piece) return [];
  const t = piece[0], type = piece[1], opp = t === 'w' ? 'b' : 'w';
  const moves = [];
  const add = (nr, nc) => { if (nr>=0 && nr<8 && nc>=0 && nc<8) moves.push([nr,nc]); };
  const slide = (dr, dc) => {
    let nr = r+dr, nc = c+dc;
    while (nr>=0 && nr<8 && nc>=0 && nc<8) {
      if (bd[nr][nc]) { if (bd[nr][nc][0]===opp) moves.push([nr,nc]); break; }
      moves.push([nr,nc]); nr += dr; nc += dc;
    }
  };
  if (type === 'P') {
    const dir = t === 'w' ? -1 : 1;
    const start = t === 'w' ? 6 : 1;
    if (r+dir>=0 && r+dir<8 && !bd[r+dir][c]) {
      moves.push([r+dir, c]);
      if (r === start && !bd[r+2*dir][c]) moves.push([r+2*dir, c]);
    }
    [[r+dir,c-1],[r+dir,c+1]].forEach(([nr,nc]) => {
      if (nr>=0 && nr<8 && nc>=0 && nc<8 && bd[nr][nc] && bd[nr][nc][0]===opp) moves.push([nr,nc]);
    });
  }
  if (type === 'R' || type === 'Q') [[1,0],[-1,0],[0,1],[0,-1]].forEach(([dr,dc]) => slide(dr,dc));
  if (type === 'B' || type === 'Q') [[1,1],[1,-1],[-1,1],[-1,-1]].forEach(([dr,dc]) => slide(dr,dc));
  if (type === 'N') [[-2,-1],[-2,1],[-1,-2],[-1,2],[1,-2],[1,2],[2,-1],[2,1]].forEach(([dr,dc]) => add(r+dr,c+dc));
  if (type === 'K') {
    [[-1,-1],[-1,0],[-1,1],[0,-1],[0,1],[1,-1],[1,0],[1,1]].forEach(([dr,dc]) => add(r+dr,c+dc));
    const rk = t === 'w' ? 7 : 0;
    if (r === rk && c === 4) {
      if (!bd[rk][5] && !bd[rk][6] && bd[rk][7] && bd[rk][7][0]===t) moves.push([rk,6]);
      if (!bd[rk][3] && !bd[rk][2] && !bd[rk][1] && bd[rk][0] && bd[rk][0][0]===t) moves.push([rk,2]);
    }
  }
  return moves.filter(([nr,nc]) => !bd[nr][nc] || bd[nr][nc][0]===opp);
}
function findKing(t, bd) {
  for (let r=0;r<8;r++) for (let c=0;c<8;c++) if (bd[r][c]===t+'K') return [r,c];
  return null;
}
function isInCheck(t, bd) {
  const k = findKing(t, bd);
  if (!k) return false;
  const opp = t === 'w' ? 'b' : 'w';
  for (let r=0;r<8;r++) for (let c=0;c<8;c++)
    if (bd[r][c] && bd[r][c][0]===opp && getRaw(r,c,bd).some(([nr,nc]) => nr===k[0] && nc===k[1])) return true;
  return false;
}
function getLegal(r, c, bd, t) {
  return getRaw(r, c, bd).filter(([tr, tc]) => {
    const nb = bd.map(row => row.slice());
    nb[tr][tc] = nb[r][c]; nb[r][c] = null;
    return !isInCheck(t, nb);
  });
}
function hasAnyLegal(t, bd) {
  for (let r=0;r<8;r++) for (let c=0;c<8;c++)
    if (bd[r][c] && bd[r][c][0]===t && getLegal(r,c,bd,t).length) return true;
  return false;
}
function aiMove() {
  if (gameOver || turn !== 'b' || animating) return;
  const moves = [];
  for (let r=0;r<8;r++) for (let c=0;c<8;c++)
    if (board[r][c] && board[r][c][0]==='b')
      getLegal(r,c,board,'b').forEach(([tr,tc]) => moves.push({fr:r,fc:c,tr,tc}));
  if (!moves.length) return;
  let best = null, bestScore = -Infinity;
  moves.forEach(m => {
    let score = (board[m.tr][m.tc] ? PIECE_VALUES[board[m.tr][m.tc][1]] : 0) * 2;
    if (mode === 'hard') {
      const nb = board.map(r => r.slice());
      nb[m.tr][m.tc] = nb[m.fr][m.fc]; nb[m.fr][m.fc] = null;
      if (isInCheck('w', nb)) score += 5;
    }
    score += Math.random() * 0.5;
    if (score > bestScore) { bestScore = score; best = m; }
  });
  playMove(best.fr, best.fc, best.tr, best.tc);
}
function updateStatus() {
  const sdot = document.getElementById('sdot');
  const stext = document.getElementById('stext');
  if (gameOver) { stext.textContent = 'Игра окончена'; return; }
  const inChk = isInCheck(turn, board);
  sdot.className = 'sdot ' + (turn === 'w' ? 'w' : 'b');
  if (isOnline && turn !== myColor) {
    stext.innerHTML = 'Ход ' + (turn==='w'?'белых':'чёрных') + '. <strong>Ожидайте...</strong>';
  } else {
    stext.innerHTML = inChk ? '<strong>Шах!</strong> Ход ' + (turn==='w'?'белых':'чёрных') + '.' : 'Ход ' + (turn==='w'?'белых':'чёрных') + '. Выберите фигуру.';
  }
}
function updatePlayerBanners() {
  ['white','black'].forEach(color => {
    const isActive = (color==='white' ? turn==='w' : turn==='b') && !gameOver;
    document.getElementById('pb-' + color).classList.toggle('active-turn', isActive);
  });
}
function updateEval() {
  let score = 0;
  for (let r=0;r<8;r++) for (let c=0;c<8;c++) {
    const p = board[r][c];
    if (p) score += (p[0]==='w'?1:-1) * (PIECE_VALUES[p[1]]||0);
  }
  document.getElementById('eval-fill').style.height = Math.max(5, Math.min(95, 50 + score*4)) + '%';
}

function formatClock(seconds) {
  const s = Math.max(0, Math.ceil(seconds));
  return Math.floor(s/60) + ':' + String(s%60).padStart(2,'0');
}
function renderClocks() {
  ['w','b'].forEach(color => {
    const box = document.getElementById(color==='w'?'clock-white':'clock-black');
    const value = document.getElementById(color==='w'?'clock-white-time':'clock-black-time');
    if (!box || !value) return;
    value.textContent = formatClock(clockRemaining[color]);
    box.classList.toggle('active', !gameOver && turn===color && clockEnabled);
    box.classList.toggle('low', clockRemaining[color] <= 20);
  });
  const panel = document.getElementById('clock-panel');
  if (panel) panel.style.display = 'flex';
}
function stopClock() { if (clockInterval) clearInterval(clockInterval); clockInterval = null; }
function startClock() {
  stopClock();
  if (!clockEnabled || gameOver || reviewIndex !== null) return;
  let last = Date.now();
  clockInterval = setInterval(() => {
    const now = Date.now(), elapsed = (now-last)/1000; last=now;
    if (gameOver || reviewIndex !== null) return;
    clockRemaining[turn] = Math.max(0, clockRemaining[turn]-elapsed);
    renderClocks();
    if (clockRemaining[turn] <= 0) {
      stopClock(); gameOver = true; updateStatus(); updatePlayerBanners();
      showModal('Время вышло!', 'Победили ' + (turn==='w'?'Чёрные':'Белые') + '!');
    }
  }, 200);
}
function configureClock() {
  const answer = prompt('Контроль времени в минутах (например, 3, 5, 10 или 15):', String(Math.round(clockInitial/60)));
  if (answer === null) return;
  const minutes = Number(answer);
  if (!Number.isFinite(minutes) || minutes < 1 || minutes > 180) { showToast('Введите число от 1 до 180'); return; }
  clockInitial = Math.round(minutes*60); clockEnabled = true;
  if (board) { clockRemaining={w:clockInitial,b:clockInitial}; renderClocks(); startClock(); }
  showToast('Таймер установлен: '+minutes+' мин. на игрока');
}
function reviewMove(ply) {
  if (!history.length) return;
  reviewIndex = Math.max(0,Math.min(history.length,ply));
  stopClock();
  const liveTurn = turn;
  board = reviewIndex===0 ? INIT_BOARD.map(r=>r.slice()) :
    (reviewIndex<history.length ? history[reviewIndex].snapshot.map(r=>r.slice()) : board.map(r=>r.slice()));
  if (reviewIndex===history.length) board = history[history.length-1].snapshot.map(r=>r.slice()), applyHistoryMoveToBoard(board, history[history.length-1]);
  turn = reviewIndex%2===0 ? 'w' : 'b';
  gameOver = false; sel=null; poss=[];
  lastMv = reviewIndex ? {fr:history[reviewIndex-1].from[0],fc:history[reviewIndex-1].from[1],tr:history[reviewIndex-1].to[0],tc:history[reviewIndex-1].to[1]} : null;
  renderBoard(); updateStatus(); updatePlayerBanners(); updateEval(); renderReviewCaptures(); renderReviewPosition();
}
function applyHistoryMoveToBoard(target, entry) {
  const [fr,fc]=entry.from, [tr,tc]=entry.to;
  target[tr][tc]=entry.piece; target[fr][fc]=null;
  if (entry.piece==='wP' && tr===0) target[tr][tc]='wQ';
  if (entry.piece==='bP' && tr===7) target[tr][tc]='bQ';
  if (entry.piece==='wK' && fc===4 && tc===6) { target[7][5]='wR'; target[7][7]=null; }
  if (entry.piece==='wK' && fc===4 && tc===2) { target[7][3]='wR'; target[7][0]=null; }
  if (entry.piece==='bK' && fc===4 && tc===6) { target[0][5]='bR'; target[0][7]=null; }
  if (entry.piece==='bK' && fc===4 && tc===2) { target[0][3]='bR'; target[0][0]=null; }
}
function reviewStep(delta) {
  const current = reviewIndex===null ? history.length : reviewIndex;
  reviewMove(current+delta);
}
function returnToLive() {
  if (reviewIndex===null) return;
  reviewIndex=null;
  if (history.length) {
    const last=history[history.length-1];
    board=last.snapshot.map(r=>r.slice()); applyHistoryMoveToBoard(board,last);
    turn=last.piece[0]==='w'?'b':'w';
    lastMv={fr:last.from[0],fc:last.from[1],tr:last.to[0],tc:last.to[1]};
  } else { board=INIT_BOARD.map(r=>r.slice()); turn='w'; lastMv=null; }
  gameOver=false; renderBoard(); updateStatus(); updatePlayerBanners(); updateEval(); renderReviewCaptures(); renderReviewPosition();
  if (clockEnabled) startClock();
}
function renderReviewCaptures() {
  const white=document.getElementById('cap-w'), black=document.getElementById('cap-b');
  if (!white || !black) return;
  white.innerHTML=''; black.innerHTML=''; capW=[]; capB=[];
  const count=reviewIndex===null?history.length:reviewIndex;
  history.slice(0,count).forEach(entry=>{
    if (!entry.target) return;
    const capturer=entry.piece[0];
    const holder=capturer==='w'?white:black;
    const item=document.createElement('span'); item.innerHTML=svgPiece(entry.target); holder.appendChild(item);
    (capturer==='w'?capW:capB).push(entry.target);
  });
}
function renderReviewPosition() {
  const label=document.getElementById('review-position');
  if (label) label.textContent=(reviewIndex===null?history.length:reviewIndex)+' / '+history.length;
  document.querySelectorAll('#moves-list .mb').forEach((button,index)=>button.classList.toggle('active',
    reviewIndex!==null && index===reviewIndex-1));
}

function flipBoard() { if (animating) return; flipped = !flipped; renderBoard(); }
function showModal(title, msg) {
  document.getElementById('m-title').textContent = title;
  document.getElementById('m-msg').textContent = msg;
  document.getElementById('modal').classList.add('show');
}
function closeModal() { document.getElementById('modal').classList.remove('show'); }
const TIPS = [
  'Контролируйте центр — e4, d4, e5, d5 дают больше пространства.',
  'Развивайте фигуры в начале: сначала кони и слоны, потом ладьи.',
  'Сделайте рокировку до 10-го хода, чтобы защитить короля.',
  'Конь на краю — плохая позиция. Держите его ближе к центру.',
  'Перед каждым ходом проверьте: что задумал соперник?',
  'Ладьи сильны на открытых линиях и 7-й горизонтали.',
  'В эндшпиле король — активная фигура. Не бойтесь его использовать.',
  'Ищите тактические мотивы: вилку, связку, двойной удар.'
];
let tipIdx = 0;
function nextTip() {
  tipIdx = (tipIdx + 1) % TIPS.length;
  const el = document.getElementById('tip-text');
  if (el) el.textContent = TIPS[tipIdx];
}
buildPieceGuide();
updateAnimBtn();
