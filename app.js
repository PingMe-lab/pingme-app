// ============================================================
// LOGIKA UTAMA APLIKASI PINGME + CLOUD SYNC + STIKER & CALL (app.js)
// ============================================================

function createRandomPin() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let p1 = '', p2 = '';
  for (let i = 0; i < 4; i++) {
    p1 += chars.charAt(Math.floor(Math.random() * chars.length));
    p2 += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return `${p1}-${p2}`;
}

const isNewDevice = !localStorage.getItem('pingme_user_pin');
let savedPin = localStorage.getItem('pingme_user_pin') || createRandomPin();
let savedName = localStorage.getItem('pingme_user_name') || 'Pengguna PingMe';
let savedPhoto = localStorage.getItem('pingme_user_photo') || null;
let savedBio = localStorage.getItem('pingme_user_bio') || 'Online tanpa nomor HP • Privasi aktif';
let savedChats = JSON.parse(localStorage.getItem('pingme_saved_chats') || '[]');
let savedStatuses = JSON.parse(localStorage.getItem('pingme_saved_statuses') || 'null');
let savedSoundPrefs = JSON.parse(localStorage.getItem('pingme_sound_prefs') || '{"msg":"ting","call":"classic","vcall":"crystal"}');
let secretTapCount = 0;

const DAY_MS = 24 * 60 * 60 * 1000;
const nowTs = Date.now();
if (!Array.isArray(savedStatuses)) {
  savedStatuses = [
    { id: 'st-me', author: savedName, pin: savedPin, text: 'Online di PingMe tanpa nomor HP!', photo: null, bg: 'from-emerald-600 to-teal-800', privacy: 'Semua Kontak PIN', time: 'Baru saja', createdAt: nowTs, isMine: true, seen: true, views: 0 }
  ];
} else {
  savedStatuses = savedStatuses.filter(s => !s.createdAt || (nowTs - s.createdAt) < DAY_MS);
}

const state = {
  activePin: savedPin,
  burnerPin: null,
  myName: savedName,
  myPhoto: savedPhoto,
  activeChatId: null,
  activeStatusId: null,
  replyingTo: null,
  pendingVideoFile: null,
  pendingVideoPreviewUrl: null,
  selfDestructSec: 0,
  adSlots: 0,
  vnInterval: null,
  vnSeconds: 0,
  mediaRecorder: null,
  audioChunks: [],
  camStream: null,
  camFacingMode: 'environment',
  soundPrefs: savedSoundPrefs,
  ringInterval: null,
  call: {
    active: false,
    incoming: false,
    direction: null,
    mode: 'Suara',
    peerPin: null,
    peerName: '',
    peerPhoto: null,
    stream: null,
    remoteStream: null,
    pc: null,
    pendingOffer: null,
    pendingCandidates: [],
    relayRec: null,
    relayTimer: null,
    audioQueue: [],
    isPlayingQueue: false,
    micMuted: false,
    camOff: false,
    loudspeaker: true,
    timerInt: null,
    seconds: 0
  },
  statuses: savedStatuses,
  chats: savedChats,
  etalase: [],
  channels: [
    { id: 'ch1', name: '#CyberSec-Nusantara', members: '1', desc: 'Diskusi keamanan siber & privasi digital tanpa nomor HP.' },
    { id: 'ch2', name: '#Bisnis-Digital-ID', members: '1', desc: 'Berbagi peluang usaha & kolaborasi antar-founder.' }
  ],
  channelPosts: [],
  vault: []
};
window.state = state;

// --- PAKET 12 STIKER KARAKTER EKSKLUSIF PINGME (PINGBOT / SI PIN) ---
const PINGME_STICKERS = [
  { id: 'stk-ping', label: 'PING!!!', bg: '#be123c', visor: '#fecdd3', eyes: '⚡ ⚡', mouth: 'O', badge: 'PING!!!' },
  { id: 'stk-halo', label: 'Halo PIN!', bg: '#059669', visor: '#d1fae5', eyes: '◠ ◠', mouth: '◡', badge: 'HALO PIN!' },
  { id: 'stk-siap', label: 'Siap Bos!', bg: '#0284c7', visor: '#e0f2fe', eyes: '★ ★', mouth: 'D', badge: 'SIAP BOS!' },
  { id: 'stk-otw', label: 'OTW Nih!', bg: '#d97706', visor: '#fef3c7', eyes: '▶ ▶', mouth: '▽', badge: 'OTW NIH!' },
  { id: 'stk-deal', label: 'Deal PIN!', bg: '#7c3aed', visor: '#ede9fe', eyes: '💎 💎', mouth: '◡', badge: 'DEAL PIN!' },
  { id: 'stk-wkwk', label: 'Wkwkwk!', bg: '#ea580c', visor: '#ffedd5', eyes: '> <', mouth: 'D', badge: 'WKWKWK!' },
  { id: 'stk-mantap', label: 'Mantap!', bg: '#0d9488', visor: '#ccfbf1', eyes: '👍 👍', mouth: '◡', badge: 'MANTAP!' },
  { id: 'stk-kopi', label: 'Ngopi Dulu', bg: '#78350f', visor: '#fef3c7', eyes: '☕ ☕', mouth: '◡', badge: 'NGOPI YUK' },
  { id: 'stk-sibuk', label: 'Lagi Sibuk', bg: '#475569', visor: '#f1f5f9', eyes: '• •', mouth: '—', badge: 'LAGI SIBUK' },
  { id: 'stk-makasih', label: 'Makasih Ya', bg: '#db2777', visor: '#fce7f3', eyes: '♥ ♥', mouth: '◡', badge: 'MAKASIH!' },
  { id: 'stk-aman', label: 'Rahasia Aman', bg: '#1e293b', visor: '#a7f3d0', eyes: '🔐 🔐', mouth: '◡', badge: 'E2EE AMAN' },
  { id: 'stk-gas', label: 'Gas Terus!', bg: '#16a34a', visor: '#dcfce7', eyes: '🔥 🔥', mouth: 'D', badge: 'GAS TERUS!' }
];

function buildPingMeStickerSvg(stk) {
  return `
    <svg viewBox="0 0 120 120" class="w-24 h-24 mx-auto drop-shadow-lg select-none" xmlns="http://www.w3.org/2000/svg">
      <line x1="60" y1="8" x2="60" y2="24" stroke="#34d399" stroke-width="5" stroke-linecap="round"/>
      <circle cx="60" cy="8" r="6" fill="#fbbf24"/>
      <rect x="20" y="24" width="80" height="66" rx="22" fill="${stk.bg}" stroke="#34d399" stroke-width="3"/>
      <rect x="12" y="44" width="8" height="24" rx="4" fill="#10b981"/>
      <rect x="100" y="44" width="8" height="24" rx="4" fill="#10b981"/>
      <rect x="30" y="36" width="60" height="36" rx="12" fill="#0f172a"/>
      <text x="60" y="54" text-anchor="middle" fill="${stk.visor}" font-family="sans-serif" font-size="13" font-weight="bold">${stk.eyes}</text>
      <text x="60" y="67" text-anchor="middle" fill="#34d399" font-family="monospace" font-size="11" font-weight="bold">${stk.mouth}</text>
      <rect x="16" y="88" width="88" height="24" rx="12" fill="#020617" stroke="#34d399" stroke-width="2.5"/>
      <text x="60" y="104" text-anchor="middle" fill="#ffffff" font-family="sans-serif" font-size="11" font-weight="900" letter-spacing="0.5">${stk.badge}</text>
    </svg>
  `;
}

function renderStickerDrawer() {
  const grid = document.getElementById('sticker-grid');
  if (!grid) return;
  grid.innerHTML = '';
  PINGME_STICKERS.forEach(stk => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.onclick = () => sendPingMeSticker(stk.id);
    btn.className = 'p-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-800 hover:border-emerald-500/50 flex flex-col items-center gap-1 transition';
    btn.innerHTML = `
      <div class="w-12 h-12 flex items-center justify-center">${buildPingMeStickerSvg(stk).replace('w-24 h-24', 'w-12 h-12')}</div>
      <span class="text-[9px] font-bold text-slate-300 truncate w-full text-center">${stk.label}</span>
    `;
    grid.appendChild(btn);
  });
}

function toggleStickerDrawer() {
  document.getElementById('attach-drawer')?.classList.add('hidden');
  const drawer = document.getElementById('sticker-drawer');
  if (!drawer) return;
  const willOpen = drawer.classList.contains('hidden');
  if (willOpen) renderStickerDrawer();
  drawer.classList.toggle('hidden');
}

function sendPingMeSticker(stkId) {
  const stk = PINGME_STICKERS.find(s => s.id === stkId);
  if (!stk) return;
  document.getElementById('sticker-drawer')?.classList.add('hidden');
  pushMessage({
    text: `[Stiker PingMe: ${stk.label}]`,
    isSticker: true,
    extraHtml: `<div class="py-1">${buildPingMeStickerSvg(stk)}</div>`
  });
}

function persistChats() {
  try { localStorage.setItem('pingme_saved_chats', JSON.stringify(state.chats)); } catch (e) {}
  updateAppBadge();
}

function persistStatuses() {
  try { localStorage.setItem('pingme_saved_statuses', JSON.stringify(state.statuses)); } catch (e) {}
}

function persistSoundPrefs() {
  try { localStorage.setItem('pingme_sound_prefs', JSON.stringify(state.soundPrefs)); } catch (e) {}
}

function toast(msg) {
  const el = document.getElementById('toast');
  if (!el) return;
  el.textContent = msg;
  el.classList.remove('hidden');
  clearTimeout(el._t);
  el._t = setTimeout(() => el.classList.add('hidden'), 2600);
}

function openModal(id) { document.getElementById(id)?.classList.remove('hidden'); }
function closeModal(id) { document.getElementById(id)?.classList.add('hidden'); }

function copyTextValue(val) {
  const inp = document.createElement('input');
  inp.value = val;
  document.body.appendChild(inp);
  inp.select();
  document.execCommand('copy');
  document.body.removeChild(inp);
  toast(`Disalin: ${val}`);
}

function copyActivePin() { copyTextValue(state.activePin); }

// --- APP BADGE & PEMBERSIH NOTIFIKASI OTOMATIS ---
function clearServiceWorkerBadge() {
  try {
    if (navigator.clearAppBadge) navigator.clearAppBadge().catch(() => {});
    else if (navigator.setAppBadge) navigator.setAppBadge(0).catch(() => {});
    if ('serviceWorker' in navigator && navigator.serviceWorker.controller) {
      navigator.serviceWorker.controller.postMessage({ type: 'CLEAR_BADGE_AND_NOTIFS' });
    }
  } catch (e) {}
}

function updateAppBadge() {
  const totalUnread = state.chats.reduce((sum, c) => sum + (!c.muted && !c.blocked ? (c.unread || 0) : 0), 0);
  document.title = totalUnread > 0 ? `(${totalUnread}) PingMe` : 'PingMe — Komunikasi Berbasis PIN';
  try {
    if (totalUnread > 0 && document.hidden) {
      if (navigator.setAppBadge) navigator.setAppBadge(totalUnread).catch(() => {});
    } else {
      clearServiceWorkerBadge();
    }
  } catch (e) {}
}

function requestSystemNotificationPermission() {
  if (!('Notification' in window)) return toast('Browser tidak mendukung notifikasi sistem.');
  Notification.requestPermission().then(perm => {
    updateNotifStatusUI();
    if (perm === 'granted') {
      clearServiceWorkerBadge();
      toast('Notifikasi latar belakang aktif!');
    } else {
      toast('Izin notifikasi ditolak browser.');
    }
  });
}

function updateNotifStatusUI() {
  const btn = document.getElementById('btn-enable-notif');
  if (!btn || !('Notification' in window)) return;
  if (Notification.permission === 'granted') {
    btn.textContent = '✓ Notifikasi Aktif';
    btn.className = 'bg-emerald-500/20 border border-emerald-500/40 text-emerald-300 font-bold text-[10px] px-2.5 py-1.5 rounded-xl shrink-0';
  } else {
    btn.textContent = 'Aktifkan Notifikasi';
  }
}

function triggerSystemNotification(title, body, tag, dataPayload = {}, withCallButtons = false) {
  if (!('Notification' in window) || Notification.permission !== 'granted') return;
  const opts = {
    body,
    icon: 'icon-192.svg',
    badge: 'icon-192.svg',
    tag,
    renotify: true,
    requireInteraction: withCallButtons,
    vibrate: withCallButtons ? [400, 200, 400, 200, 400] : [180, 90, 180],
    data: dataPayload
  };
  if (withCallButtons) {
    opts.actions = [
      { action: 'accept', title: '✓ Terima' },
      { action: 'reject', title: '✕ Tolak' }
    ];
  }
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.ready.then(reg => {
      reg.showNotification(title, opts).catch(() => new Notification(title, opts));
    }).catch(() => new Notification(title, opts));
  } else {
    new Notification(title, opts);
  }
}

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.addEventListener('message', ev => {
    if (ev.data && ev.data.type === 'PINGME_NOTIF_ACTION') {
      clearServiceWorkerBadge();
      if (ev.data.action === 'accept' && state.call.incoming) acceptIncomingCall();
      else if (ev.data.action === 'reject' && state.call.incoming) endCall(true);
    }
  });
}

window.addEventListener('focus', () => {
  if (state.activeChatId) {
    const active = state.chats.find(x => x.id === state.activeChatId);
    if (active && active.unread > 0) { active.unread = 0; persistChats(); }
  }
  clearServiceWorkerBadge();
  updateAppBadge();
});

document.addEventListener('visibilitychange', () => {
  if (!document.hidden) {
    clearServiceWorkerBadge();
    updateAppBadge();
  }
});

// --- PENGATURAN NADA SUARA TERPISAH ---
function initSoundPrefsUI() {
  const m = document.getElementById('snd-pref-msg');
  const c = document.getElementById('snd-pref-call');
  const v = document.getElementById('snd-pref-vcall');
  if (m) m.value = state.soundPrefs.msg || 'ting';
  if (c) c.value = state.soundPrefs.call || 'classic';
  if (v) v.value = state.soundPrefs.vcall || 'crystal';
}

function saveSoundPreference(kind) {
  const el = document.getElementById('snd-pref-' + kind);
  if (!el) return;
  state.soundPrefs[kind] = el.value;
  persistSoundPrefs();
  previewSoundPref(kind);
  toast('Nada notifikasi disimpan!');
}

function previewSoundPref(kind) {
  const tone = state.soundPrefs[kind] || 'ting';
  playTonePattern(tone);
}

function playTonePattern(tone) {
  if (!tone || tone === 'silent') return;
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    const notes = tone === 'ting' ? [[987, 0, 0.14], [1318, 0.12, 0.28]]
      : tone === 'beep' ? [[784, 0, 0.16]]
      : tone === 'chime' ? [[523, 0, 0.15], [659, 0.14, 0.18], [784, 0.28, 0.32]]
      : tone === 'classic' ? [[440, 0, 0.18], [554, 0.2, 0.25], [659, 0.45, 0.35]]
      : tone === 'digital' ? [[880, 0, 0.12], [1174, 0.15, 0.12], [880, 0.3, 0.12], [1174, 0.45, 0.22]]
      : tone === 'pulse' ? [[587, 0, 0.22], [587, 0.3, 0.22]]
      : [[659, 0, 0.18], [880, 0.18, 0.2], [1174, 0.38, 0.32]];

    notes.forEach(([freq, delay, dur]) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, ctx.currentTime + delay);
      gain.gain.setValueAtTime(0.18, ctx.currentTime + delay);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + delay + dur);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(ctx.currentTime + delay);
      osc.stop(ctx.currentTime + delay + dur);
    });
  } catch (e) {}
}

function startRingtone(isVideo) {
  stopRingtone();
  const kind = isVideo ? 'vcall' : 'call';
  const tone = state.soundPrefs[kind] || (isVideo ? 'crystal' : 'classic');
  playTonePattern(tone);
  state.ringInterval = setInterval(() => playTonePattern(tone), 2200);
}

function stopRingtone() {
  if (state.ringInterval) { clearInterval(state.ringInterval); state.ringInterval = null; }
}

// --- ONBOARDING & AKSES ADMIN RAHASIA ---
function initIdentityUI() {
  document.getElementById('header-pin').textContent = state.activePin;
  document.getElementById('qr-pin-display').textContent = state.activePin;
  const secPin = document.getElementById('sec-main-pin');
  if (secPin) secPin.textContent = state.activePin;
  document.getElementById('header-name').textContent = state.myName;
  document.getElementById('header-bio').value = savedBio;

  const avBox = document.getElementById('header-avatar');
  if (state.myPhoto) {
    avBox.innerHTML = `<img src="${state.myPhoto}" class="w-full h-full object-cover" />`;
  } else {
    avBox.textContent = state.myName.slice(0, 2).toUpperCase();
  }

  if (state.activePin === 'EMVD-DJLN' || state.activePin === 'ADMN-0001') {
    document.getElementById('btn-admin-server')?.classList.remove('hidden');
  }

  if (isNewDevice) {
    document.getElementById('ob-pin-preview').textContent = state.activePin;
    openModal('onboarding-modal');
  }
}

function completeOnboarding(e) {
  e.preventDefault();
  const nameVal = document.getElementById('ob-name-in').value.trim();
  if (!nameVal) return;
  state.myName = nameVal;
  localStorage.setItem('pingme_user_pin', state.activePin);
  localStorage.setItem('pingme_user_name', state.myName);
  state.statuses[0].author = state.myName;
  persistStatuses();
  const ob = document.getElementById('onboarding-modal');
  if (ob) { ob.classList.add('hidden'); ob.style.display = 'none'; }
  initIdentityUI();
  renderStatuses();
  toast(`Selamat datang, ${state.myName}! PIN ${state.activePin} aktif.`);
}

function handleSecretOwnerTap() {
  secretTapCount++;
  if (secretTapCount >= 5) {
    secretTapCount = 0;
    document.getElementById('btn-admin-server')?.classList.remove('hidden');
    toast('Mode Pemilik Server dibuka!');
  }
}

function switchTab(tab) {
  ['chats', 'market', 'community', 'vault', 'security'].forEach(t => {
    document.getElementById('tab-' + t).classList.add('hidden');
    document.getElementById('nav-' + t).className = 'py-1 rounded-xl text-slate-400 flex flex-col items-center text-[10px] font-semibold';
  });
  document.getElementById('tab-' + tab).classList.remove('hidden');
  document.getElementById('nav-' + tab).className = 'py-1 rounded-xl text-emerald-400 bg-emerald-500/10 flex flex-col items-center text-[10px] font-bold';
}

// --- PROFIL & SINKRONISASI AVATAR ---
function openProfileModal() {
  document.getElementById('edit-name-in').value = state.myName;
  document.getElementById('edit-bio-in').value = document.getElementById('header-bio').value;
  openModal('profile-modal');
}

function saveBioPreference() {
  localStorage.setItem('pingme_user_bio', document.getElementById('header-bio').value);
  toast('Status bio tersimpan!');
}

function syncMyProfileToAllContacts() {
  if (!window.PingMeCloud) return;
  const pins = state.chats.filter(c => c.type === 'direct').map(c => c.pin);
  window.PingMeCloud.broadcastProfileToContacts(pins, state.myName, state.myPhoto);
}

function saveProfile(e) {
  e.preventDefault();
  state.myName = document.getElementById('edit-name-in').value.trim();
  const bio = document.getElementById('edit-bio-in').value.trim();
  localStorage.setItem('pingme_user_name', state.myName);
  localStorage.setItem('pingme_user_bio', bio);
  document.getElementById('header-name').textContent = state.myName;
  document.getElementById('header-bio').value = bio;

  const fileInput = document.getElementById('edit-photo-in');
  const avBox = document.getElementById('header-avatar');
  if (fileInput.files && fileInput.files[0]) {
    const reader = new FileReader();
    reader.onload = ev => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        const max = 140;
        const scale = Math.min(max / img.width, max / img.height, 1);
        canvas.width = img.width * scale;
        canvas.height = img.height * scale;
        canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
        state.myPhoto = canvas.toDataURL('image/jpeg', 0.78);
        try { localStorage.setItem('pingme_user_photo', state.myPhoto); } catch (err) {}
        avBox.innerHTML = `<img src="${state.myPhoto}" class="w-full h-full object-cover" />`;
        syncMyProfileToAllContacts();
      };
      img.src = ev.target.result;
    };
    reader.readAsDataURL(fileInput.files[0]);
  } else {
    if (!state.myPhoto) avBox.textContent = state.myName.slice(0, 2).toUpperCase();
    syncMyProfileToAllContacts();
  }
  closeModal('profile-modal');
  toast('Profil tersimpan & disinkronkan!');
}

window.applyRemoteProfile = function(senderPin, senderName, photoDataUrl) {
  const c = state.chats.find(x => x.pin === senderPin);
  if (!c) return;
  if (senderName) { c.name = senderName; c.avatar = senderName.slice(0, 2).toUpperCase(); }
  if (photoDataUrl && photoDataUrl.startsWith('data:image')) c.photo = photoDataUrl;
  persistChats();
  renderContacts();
  if (state.activeChatId === c.id) {
    renderRoomAvatar(c);
    renderMessages();
  }
};

function renderRoomAvatar(c) {
  const box = document.getElementById('room-avatar');
  if (!box) return;
  const pic = c.type === 'group' ? c.photo : c.photo;
  if (pic) {
    box.className = 'w-8 h-8 rounded-xl overflow-hidden shrink-0 bg-slate-800';
    box.innerHTML = `<img src="${pic}" class="w-full h-full object-cover" />`;
  } else {
    box.className = `w-8 h-8 rounded-xl ${c.color || 'bg-emerald-600'} flex items-center justify-center font-bold text-xs text-white shrink-0`;
    box.textContent = c.avatar || c.name.slice(0, 2).toUpperCase();
  }
}

// --- STATUS 24 JAM ---
function renderStatuses() {
  const now = Date.now();
  state.statuses = state.statuses.filter(s => !s.createdAt || (now - s.createdAt) < DAY_MS);
  const bar = document.getElementById('status-bar');
  bar.innerHTML = `
    <button onclick="openModal('status-modal')" class="flex flex-col items-center gap-1 shrink-0">
      <div class="w-12 h-12 rounded-2xl bg-slate-800 border-2 border-dashed border-emerald-500 flex items-center justify-center text-emerald-400 font-bold text-lg">+</div>
      <span class="text-[10px] text-slate-300">Tambah</span>
    </button>
  `;
  state.statuses.forEach(st => {
    const isUnseen = !st.isMine && !st.seen;
    const ringClass = isUnseen
      ? 'bg-gradient-to-tr from-emerald-400 via-teal-400 to-cyan-400 ring-2 ring-emerald-400/50'
      : 'bg-slate-700 opacity-80';
    const thumb = st.photo
      ? `<img src="${st.photo}" class="w-full h-full object-cover" />`
      : `<span class="text-xs font-bold text-white">${st.author.slice(0, 2).toUpperCase()}</span>`;
    const delBadge = st.isMine
      ? `<span onclick="event.stopPropagation(); deleteStatusById('${st.id}')" title="Hapus Status" class="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-rose-600 text-white text-[10px] font-bold flex items-center justify-center shadow z-10">×</span>`
      : (isUnseen ? `<span class="absolute -top-0.5 -right-0.5 w-3 h-3 rounded-full bg-emerald-400 border-2 border-slate-900 z-10"></span>` : '');
    bar.innerHTML += `
      <div onclick="viewStatus('${st.id}')" class="relative flex flex-col items-center gap-1 shrink-0 max-w-[60px] cursor-pointer">
        ${delBadge}
        <div class="w-12 h-12 rounded-2xl p-0.5 ${ringClass}">
          <div class="w-full h-full rounded-[14px] bg-gradient-to-br ${st.bg} flex items-center justify-center overflow-hidden">${thumb}</div>
        </div>
        <span class="text-[10px] ${isUnseen ? 'text-white font-bold' : 'text-slate-400'} truncate w-full text-center">${st.isMine ? 'Statusku' : st.author}</span>
      </div>
    `;
  });
}

function deleteStatusById(id) {
  state.statuses = state.statuses.filter(s => s.id !== id);
  persistStatuses();
  renderStatuses();
  if (window.PingMeCloud) {
    const pins = state.chats.filter(c => c.type === 'direct').map(c => c.pin);
    window.PingMeCloud.broadcastDeleteStatus(pins, id);
  }
  toast('Status dihapus!');
}

function deleteCurrentStatus() {
  if (!state.activeStatusId) return;
  deleteStatusById(state.activeStatusId);
  closeModal('status-viewer-modal');
}

function createStatus(e) {
  e.preventDefault();
  const text = document.getElementById('status-text-in').value.trim();
  const bg = document.getElementById('status-bg-in').value;
  const privacy = document.getElementById('status-privacy-in').value;
  const fileIn = document.getElementById('status-photo-in');

  const finalize = (photoData) => {
    const stObj = {
      id: 'st-' + Date.now(), author: state.myName, pin: state.activePin, text, photo: photoData, bg, privacy,
      time: new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }),
      createdAt: Date.now(), isMine: true, seen: true, views: 1
    };
    state.statuses.unshift(stObj);
    persistStatuses();
    document.getElementById('status-text-in').value = '';
    fileIn.value = '';
    closeModal('status-modal');
    renderStatuses();
    if (window.PingMeCloud) {
      const pins = state.chats.filter(c => c.type === 'direct').map(c => c.pin);
      window.PingMeCloud.broadcastStatusToContacts(pins, stObj);
    }
    toast('Status 24 jam diposting!');
  };

  if (fileIn.files && fileIn.files[0]) {
    const reader = new FileReader();
    reader.onload = ev => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        const max = 480;
        const scale = Math.min(max / img.width, max / img.height, 1);
        canvas.width = img.width * scale;
        canvas.height = img.height * scale;
        canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
        finalize(canvas.toDataURL('image/jpeg', 0.72));
      };
      img.src = ev.target.result;
    };
    reader.readAsDataURL(fileIn.files[0]);
  } else {
    finalize(null);
  }
}

window.receiveRemoteStatus = function(senderPin, senderName, payloadJson) {
  const c = state.chats.find(x => x.pin === senderPin);
  if (!c || c.blocked) return;
  try {
    const data = JSON.parse(payloadJson);
    state.statuses = state.statuses.filter(s => s.id !== data.id);
    state.statuses.unshift({
      id: data.id, author: c.name || senderName, pin: senderPin, text: data.text, photo: data.photo || null,
      bg: data.bg || 'from-emerald-600 to-teal-800', privacy: data.privacy || 'Kontak PIN',
      time: 'Baru saja', createdAt: data.createdAt || Date.now(), isMine: false, seen: false, views: 1
    });
    persistStatuses();
    renderStatuses();
  } catch (e) {}
};

window.deleteRemoteStatus = function(senderPin, statusId) {
  state.statuses = state.statuses.filter(s => s.id !== statusId);
  persistStatuses();
  renderStatuses();
};

function viewStatus(id) {
  const st = state.statuses.find(s => s.id === id);
  if (!st) return;
  state.activeStatusId = id;
  if (!st.isMine && !st.seen) {
    st.seen = true;
    persistStatuses();
    renderStatuses();
  }
  document.getElementById('sv-author').textContent = `${st.author} (${st.pin})`;
  document.getElementById('sv-meta').textContent = `${st.time} • ${st.privacy}`;
  const box = document.getElementById('sv-content');
  box.className = `my-auto rounded-2xl p-5 text-center flex flex-col items-center justify-center min-h-[260px] bg-gradient-to-br ${st.bg} shadow-xl space-y-3`;
  box.innerHTML = `${st.photo ? `<img src="${st.photo}" class="max-h-48 rounded-xl object-contain shadow" />` : ''}<p class="text-sm font-bold text-white leading-relaxed">${st.text}</p>`;
  document.getElementById('sv-reply-form').classList.toggle('hidden', st.isMine);
  document.getElementById('sv-delete-btn').classList.toggle('hidden', !st.isMine);
  openModal('status-viewer-modal');
}

function replyToStatus(e) {
  e.preventDefault();
  const replyTxt = document.getElementById('sv-reply-in').value.trim();
  const st = state.statuses.find(s => s.id === state.activeStatusId);
  if (!replyTxt || !st) return;
  closeModal('status-viewer-modal');
  document.getElementById('sv-reply-in').value = '';
  let chat = state.chats.find(c => c.pin === st.pin);
  if (!chat) {
    chat = { id: 'c' + Date.now(), type: 'direct', name: st.author, pin: st.pin, avatar: st.author.slice(0, 2).toUpperCase(), color: 'bg-teal-600', sub: 'Online', unread: 0, muted: false, blocked: false, messages: [] };
    state.chats.unshift(chat);
    persistChats();
  }
  openChatRoom(chat.id);
  const statusCard = `
    <div class="mt-1.5 bg-black/25 border-l-2 border-emerald-300 rounded-lg p-1.5 flex items-center gap-2">
      ${st.photo ? `<img src="${st.photo}" class="w-10 h-10 rounded object-cover shrink-0" />` : ''}
      <div class="min-w-0 text-[10px]">
        <div class="font-bold text-emerald-200">Status ${st.author}</div>
        <div class="truncate opacity-90">${st.text}</div>
      </div>
    </div>
  `;
  pushMessage({ text: replyTxt, extraHtml: statusCard });
}

// --- KONTAK, GRUP & PESAN MASUK ---
function renderContacts() {
  const q = document.getElementById('search-contact').value.toLowerCase();
  const box = document.getElementById('contacts-container');
  const badge = document.getElementById('backup-count-badge');
  if (badge) badge.textContent = `${state.chats.length} Kontak`;
  box.innerHTML = '';

  const filtered = state.chats.filter(c => c.name.toLowerCase().includes(q) || c.pin.toLowerCase().includes(q));
  if (filtered.length === 0) {
    box.innerHTML = `
      <div class="text-center py-8 px-4 bg-slate-950/60 border border-dashed border-slate-800 rounded-2xl space-y-2">
        <div class="text-2xl">🔐</div>
        <div class="text-xs font-bold text-slate-300">Belum Ada Kontak PIN</div>
        <p class="text-[11px] text-slate-500">Bagikan PIN Anda (<span class="font-mono text-emerald-400">${state.activePin}</span>) atau tekan <strong>+ PIN</strong> untuk mulai mengobrol lintas perangkat.</p>
      </div>
    `;
    updateAppBadge();
    return;
  }

  filtered.forEach(c => {
    const last = c.messages[c.messages.length - 1];
    const lockBadge = c.type === 'group' && c.password ? '🔐 ' : '';
    const statusIcons = `${c.muted ? '🔕 ' : ''}${c.blocked ? '🚫 ' : ''}`;
    const avatarInner = c.photo
      ? `<img src="${c.photo}" class="w-full h-full object-cover" />`
      : `${c.avatar || c.name.slice(0, 2).toUpperCase()}`;
    const d = document.createElement('div');
    d.onclick = () => openChatRoom(c.id);
    d.className = 'flex items-center justify-between p-2.5 rounded-2xl bg-slate-950 border border-slate-800 hover:border-emerald-500/50 cursor-pointer';
    d.innerHTML = `
      <div class="flex items-center gap-2.5 min-w-0">
        <div class="w-10 h-10 rounded-xl overflow-hidden ${c.blocked ? 'bg-slate-700' : (c.color || 'bg-emerald-600')} flex items-center justify-center font-bold text-xs shrink-0 text-white">${avatarInner}</div>
        <div class="min-w-0">
          <div class="flex items-center gap-1.5">
            <span class="text-xs font-bold text-white truncate">${statusIcons}${lockBadge}${c.name}</span>
            <span class="text-[10px] font-mono text-emerald-400 bg-slate-900 px-1 rounded shrink-0">${c.pin}</span>
          </div>
          <p class="text-[11px] text-slate-400 truncate">${c.blocked ? 'PIN diblokir' : (last ? (last.deleted ? '🚫 Pesan dihapus' : last.text) : c.sub)}</p>
        </div>
      </div>
      <div class="flex items-center gap-1.5 ml-2 shrink-0">
        <div class="flex flex-col items-end gap-1">
          <span class="text-[10px] text-slate-500">${last ? last.time : ''}</span>
          ${c.unread && !c.muted ? `<span class="w-4 h-4 rounded-full bg-emerald-500 text-slate-950 text-[10px] font-bold flex items-center justify-center">${c.unread}</span>` : ''}
        </div>
        <button onclick="event.stopPropagation(); quickDeleteContact('${c.id}')" title="Hapus Kontak" class="text-slate-500 hover:text-rose-400 px-1.5 py-1 text-xs">🗑️</button>
      </div>
    `;
    box.appendChild(d);
  });
  updateAppBadge();
}

window.receiveCloudMessage = function(row) {
  let c = state.chats.find(x => x.pin === row.sender_pin);
  if (!c) {
    c = {
      id: 'c' + Date.now(), type: 'direct', name: row.sender_name || row.sender_pin, pin: row.sender_pin,
      avatar: (row.sender_name || row.sender_pin).slice(0, 2).toUpperCase(), color: 'bg-indigo-600',
      sub: 'Terkoneksi Cloud', unread: 0, muted: false, blocked: false, messages: []
    };
    state.chats.unshift(c);
  }
  if (c.blocked) return;

  const t = new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
  const isStk = (row.text || '').startsWith('[Stiker PingMe:') || (row.extra_html || '').includes('<svg');
  c.messages.push({
    id: 'm-' + row.id,
    sender: 'them',
    senderName: c.name,
    senderPhoto: c.photo || null,
    text: row.text,
    isPing: row.is_ping,
    isSticker: isStk,
    extraHtml: row.extra_html || '',
    time: t,
    receipt: 'R'
  });

  const isViewingNow = state.activeChatId === c.id && !document.hidden;
  if (!c.muted) {
    if (row.is_ping) {
      const sh = document.getElementById('app-shell');
      sh.classList.remove('animate-ping-shake');
      void sh.offsetWidth;
      sh.classList.add('animate-ping-shake');
      playTonePattern(state.soundPrefs.msg || 'ting');
      toast(`📳 PING!!! dari ${c.name}`);
    } else if (!isViewingNow) {
      playTonePattern(state.soundPrefs.msg || 'ting');
      toast(`💬 ${c.name}: ${row.text}`);
    }
    if (document.hidden) {
      triggerSystemNotification(`PingMe • ${c.name}`, row.is_ping ? '📳 PING!!!' : row.text, 'pingme-msg-' + c.pin, { pin: c.pin }, false);
    }
  }

  if (isViewingNow) {
    c.unread = 0;
    renderMessages();
  } else {
    c.unread = (c.unread || 0) + 1;
    renderContacts();
  }
  persistChats();
  if (window.PingMeCloud && state.myPhoto) {
    window.PingMeCloud.broadcastProfileToContacts([row.sender_pin], state.myName, state.myPhoto);
  }
};

function quickDeleteContact(id) {
  const c = state.chats.find(x => x.id === id);
  if (!c) return;
  if (confirm(`Hapus kontak "${c.name}" (${c.pin}) beserta obrolannya?`)) {
    state.chats = state.chats.filter(x => x.id !== id);
    persistChats();
    renderContacts();
    toast('Kontak dihapus.');
  }
}

function toggleRoomContactMenu() { document.getElementById('room-contact-menu')?.classList.toggle('hidden'); }

function toggleMuteActiveContact() {
  const c = state.chats.find(x => x.id === state.activeChatId);
  if (!c) return;
  c.muted = !c.muted;
  persistChats();
  document.getElementById('btn-room-mute').textContent = c.muted ? '🔔 Bunyikan Notifikasi' : '🔕 Bisukan Notifikasi';
  toggleRoomContactMenu();
  toast(c.muted ? `Notifikasi ${c.name} dibisukan` : `Notifikasi ${c.name} dibunyikan`);
}

function toggleBlockActiveContact() {
  const c = state.chats.find(x => x.id === state.activeChatId);
  if (!c) return;
  c.blocked = !c.blocked;
  persistChats();
  document.getElementById('btn-room-block').textContent = c.blocked ? '✅ Buka Blokir PIN' : '🚫 Blokir PIN Ini';
  document.getElementById('room-contact-menu')?.classList.add('hidden');
  applyGroupPermissionsUI(c);
  toast(c.blocked ? `PIN ${c.pin} diblokir` : `Blokir PIN ${c.pin} dibuka`);
}

function deleteActiveContact() {
  const id = state.activeChatId;
  document.getElementById('room-contact-menu')?.classList.add('hidden');
  closeChatRoom();
  quickDeleteContact(id);
}

function openChatRoom(id) {
  const c = state.chats.find(x => x.id === id);
  if (!c) return;
  if (c.type === 'group' && c.password) {
    const pass = prompt(`Grup "${c.name}" dikunci sandi. Masukkan kata sandi:`);
    if (pass !== c.password) return toast('Kata sandi grup salah!');
  }

  state.activeChatId = id;
  c.unread = 0;
  cancelReplyMessage();
  persistChats();
  clearServiceWorkerBadge();
  document.getElementById('chat-list-view').classList.add('hidden');
  document.getElementById('chat-room-view').classList.remove('hidden');
  document.getElementById('room-name').textContent = c.name;
  document.getElementById('room-pin').textContent = c.pin;
  document.getElementById('room-sub').textContent = c.sub;
  document.getElementById('room-contact-menu').classList.add('hidden');
  document.getElementById('sticker-drawer')?.classList.add('hidden');
  renderRoomAvatar(c);

  const act = document.getElementById('room-actions');
  if (c.type === 'group') {
    act.innerHTML = `<button onclick="openGroupAdmin()" class="bg-slate-800 border border-slate-700 text-emerald-300 text-[10px] font-bold px-2 py-1 rounded-lg">👥 Kelola</button>`;
  } else {
    document.getElementById('btn-room-mute').textContent = c.muted ? '🔔 Bunyikan Notifikasi' : '🔕 Bisukan Notifikasi';
    document.getElementById('btn-room-block').textContent = c.blocked ? '✅ Buka Blokir PIN' : '🚫 Blokir PIN Ini';
    act.innerHTML = `
      <button onclick="sendPing()" class="bg-rose-500/20 border border-rose-500 text-rose-400 text-[10px] font-extrabold px-2 py-1 rounded-lg">PING!!!</button>
      <button onclick="startCall('Suara')" class="bg-slate-800 px-2 py-1 rounded-lg text-xs">📞</button>
      <button onclick="startCall('Video')" class="bg-slate-800 px-2 py-1 rounded-lg text-xs">📹</button>
      <button onclick="toggleRoomContactMenu()" class="bg-slate-800 px-2 py-1 rounded-lg text-xs font-bold">⋮</button>
    `;
  }
  applyGroupPermissionsUI(c);
  renderMessages();
}

function closeChatRoom() {
  state.activeChatId = null;
  cancelReplyMessage();
  document.getElementById('chat-room-view').classList.add('hidden');
  document.getElementById('chat-list-view').classList.remove('hidden');
  document.getElementById('attach-drawer').classList.add('hidden');
  document.getElementById('sticker-drawer')?.classList.add('hidden');
  renderContacts();
}

// --- BALAS / KOMEN / HAPUS PESAN DI GRUP & CHAT ---
function replyToMessage(id) {
  const c = state.chats.find(x => x.id === state.activeChatId);
  const m = c?.messages.find(x => x.id === id);
  if (!m) return;
  toggleMsgMenu(id);
  const author = m.sender === 'me' ? 'Anda' : (m.senderName || c.name);
  state.replyingTo = { id: m.id, author, text: m.text };
  document.getElementById('reply-preview-author').textContent = `Membalas ${author}`;
  document.getElementById('reply-preview-text').textContent = m.text;
  document.getElementById('reply-preview-bar').classList.remove('hidden');
  document.getElementById('msg-input').focus();
}

function cancelReplyMessage() {
  state.replyingTo = null;
  document.getElementById('reply-preview-bar')?.classList.add('hidden');
}

function handleBubbleClick(e, msgId) {
  const clickedImg = e.target.closest('img');
  if (clickedImg && clickedImg.src) {
    e.stopPropagation();
    openImageViewer(clickedImg.src, `PingMe_${msgId}.jpg`);
    return;
  }
  if (e.target.closest('video') || e.target.closest('audio') || e.target.closest('button')) {
    return;
  }
  toggleMsgMenu(msgId);
}

function renderMessages() {
  const c = state.chats.find(x => x.id === state.activeChatId);
  const box = document.getElementById('messages-container');
  if (!c || !box) return;
  box.innerHTML = '';

  c.messages.forEach(m => {
    const me = m.sender === 'me';
    const row = document.createElement('div');
    row.className = 'flex items-end gap-1.5 ' + (me ? 'justify-end' : 'justify-start');

    if (m.isPing) {
      row.innerHTML = `<span class="px-3 py-1 rounded-xl bg-rose-500/20 border border-rose-500 text-rose-400 font-extrabold text-xs">PING!!! • ${m.time}</span>`;
    } else if (m.deleted) {
      row.innerHTML = `<span class="px-3 py-1.5 rounded-xl bg-slate-900 border border-slate-800 text-slate-500 italic text-xs">🚫 Pesan dihapus</span>`;
    } else {
      const senderPhoto = m.senderPhoto || (c.type === 'direct' ? c.photo : null);
      const senderLabel = m.senderName || (c.type === 'direct' ? c.name : 'Anggota');
      const incomingAvatar = !me ? `
        <div class="w-7 h-7 rounded-full overflow-hidden bg-slate-700 flex items-center justify-center text-[10px] font-bold text-white shrink-0 mb-0.5">
          ${senderPhoto ? `<img src="${senderPhoto}" class="w-full h-full object-cover" />` : senderLabel.slice(0, 2).toUpperCase()}
        </div>
      ` : '';
      const senderTag = !me ? `<div class="text-[10px] font-bold ${c.type === 'group' ? 'text-amber-300' : 'text-emerald-300'} mb-0.5">${senderLabel}</div>` : '';
      const quoteBlock = m.replyQuote ? `
        <div class="mb-1.5 px-2 py-1 rounded-lg bg-black/25 border-l-2 border-emerald-300 text-[10px]">
          <div class="font-bold text-emerald-200">${m.replyQuote.author}</div>
          <div class="truncate opacity-85">${m.replyQuote.text}</div>
        </div>
      ` : '';
      const canDeleteAll = me || (c.type === 'group' && c.iAmAdmin);
      const cleanExtra = (m.extraHtml || '').replace(/<button[^>]*downloadMediaData[^>]*>[\s\S]*?<\/button>/gi, '');
      const isStickerMsg = !!m.isSticker || (m.text || '').startsWith('[Stiker PingMe:');
      const bubbleClass = isStickerMsg
        ? 'relative max-w-[78%] px-2.5 py-1.5 rounded-2xl text-xs cursor-pointer bg-slate-900/90 border border-emerald-500/30 text-slate-100'
        : `relative max-w-[78%] px-3 py-2 rounded-2xl text-xs cursor-pointer ${me ? 'bg-emerald-600 text-white' : 'bg-slate-800 text-slate-100'}`;
      row.innerHTML = `
        ${incomingAvatar}
        <div onclick="handleBubbleClick(event, '${m.id}')" class="${bubbleClass}">
          ${senderTag}
          ${quoteBlock}
          ${isStickerMsg ? '' : `<div>${m.text} ${m.edited ? '<span class="text-[9px] opacity-75">(diedit)</span>' : ''}</div>`}
          ${cleanExtra}
          <div class="text-[9px] opacity-75 text-right mt-1">${m.time} ${me ? `[${m.receipt || 'R'}]` : ''}</div>
          <div id="menu-${m.id}" onclick="event.stopPropagation()" class="hidden absolute ${me ? 'right-2' : 'left-2'} top-6 z-30 bg-slate-950 border border-slate-700 rounded-xl shadow-xl py-1 w-36 text-[11px] text-slate-200">
            <button onclick="replyToMessage('${m.id}')" class="w-full text-left px-3 py-1 hover:bg-slate-800 text-emerald-300 font-semibold">↩️ Balas / Komen</button>
            ${me && !isStickerMsg ? `<button onclick="editMessage('${m.id}')" class="w-full text-left px-3 py-1 hover:bg-slate-800">✏️ Edit</button>` : ''}
            <button onclick="copyMessage('${m.id}')" class="w-full text-left px-3 py-1 hover:bg-slate-800">📋 Copy</button>
            <button onclick="deleteMsgForMe('${m.id}')" class="w-full text-left px-3 py-1 hover:bg-slate-800 text-amber-300">🗑️ Hapus u/ saya</button>
            ${canDeleteAll ? `<button onclick="deleteMsgForAll('${m.id}')" class="w-full text-left px-3 py-1 hover:bg-slate-800 text-rose-400">🚫 Hapus Pesan</button>` : ''}
          </div>
        </div>
      `;
    }
    box.appendChild(row);
  });
  box.scrollTop = box.scrollHeight;
}

function toggleMsgMenu(id) {
  document.querySelectorAll('[id^="menu-"]').forEach(el => { if (el.id !== 'menu-' + id) el.classList.add('hidden'); });
  document.getElementById('menu-' + id)?.classList.toggle('hidden');
}

function editMessage(id) {
  const c = state.chats.find(x => x.id === state.activeChatId);
  const m = c?.messages.find(x => x.id === id);
  if (!m) return;
  const baru = prompt('Edit isi pesan:', m.text);
  if (baru && baru.trim()) { m.text = baru.trim(); m.edited = true; persistChats(); renderMessages(); }
}

function copyMessage(id) {
  const c = state.chats.find(x => x.id === state.activeChatId);
  const m = c?.messages.find(x => x.id === id);
  if (m) copyTextValue(m.text);
  toggleMsgMenu(id);
}

function deleteMsgForMe(id) {
  const c = state.chats.find(x => x.id === state.activeChatId);
  if (!c) return;
  c.messages = c.messages.filter(x => x.id !== id);
  persistChats();
  renderMessages();
}

function deleteMsgForAll(id) {
  const c = state.chats.find(x => x.id === state.activeChatId);
  const m = c?.messages.find(x => x.id === id);
  if (m) { m.deleted = true; persistChats(); renderMessages(); }
}

function pushMessage(msgObj) {
  const c = state.chats.find(x => x.id === state.activeChatId);
  if (!c || c.blocked) return;
  const t = new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
  let replyHtml = '';
  let replyQuote = null;
  if (state.replyingTo) {
    replyQuote = { ...state.replyingTo };
    replyHtml = `<div class="mt-1 px-2 py-1 rounded-lg bg-black/25 border-l-2 border-emerald-300 text-[10px]"><div class="font-bold text-emerald-200">${replyQuote.author}</div><div class="truncate opacity-85">${replyQuote.text}</div></div>`;
    cancelReplyMessage();
  }
  const combinedExtra = (replyHtml + (msgObj.extraHtml || '')).trim();
  const msg = { id: 'm' + Date.now(), sender: 'me', time: t, receipt: 'D', replyQuote, ...msgObj, extraHtml: combinedExtra };
  c.messages.push(msg);
  persistChats();
  renderMessages();

  if (window.PingMeCloud) {
    if (c.type === 'direct') {
      window.PingMeCloud.sendMessage(c.pin, state.myName, msg.text, !!msg.isPing, msg.extraHtml || '');
    } else if (c.type === 'group') {
      window.PingMeCloud.sendGroupMessage(c, msg);
    }
  }

  setTimeout(() => { msg.receipt = 'R'; renderMessages(); }, 600);
  if (state.selfDestructSec > 0) {
    setTimeout(() => { c.messages = c.messages.filter(x => x.id !== msg.id); persistChats(); renderMessages(); toast('Pesan terhapus otomatis'); }, state.selfDestructSec * 1000);
  }
}

function sendTextMessage(e) {
  e.preventDefault();
  const inp = document.getElementById('msg-input');
  if (!inp.value.trim()) return;
  pushMessage({ text: inp.value.trim() });
  inp.value = '';
}

function sendPing() {
  const sh = document.getElementById('app-shell');
  sh.classList.remove('animate-ping-shake');
  void sh.offsetWidth;
  sh.classList.add('animate-ping-shake');
  pushMessage({ isPing: true, text: 'PING!!!' });
  toast('PING!!! terkirim!');
}

function toggleSelfDestruct() {
  state.selfDestructSec = state.selfDestructSec === 0 ? 10 : 0;
  document.getElementById('timer-label').textContent = state.selfDestructSec ? '10 Detik' : 'Mati';
  toast(state.selfDestructSec ? 'Timer hapus 10 detik aktif' : 'Timer hapus dimatikan');
}

// --- VOICE CALL & VIDEO CALL ---
function startCall(mode) {
  const c = state.chats.find(x => x.id === state.activeChatId);
  if (!c) return;
  state.call = {
    active: true, incoming: false, direction: 'out', mode, peerPin: c.pin, peerName: c.name, peerPhoto: c.photo || null,
    stream: null, remoteStream: null, pc: null, pendingOffer: null, pendingCandidates: [], relayRec: null, relayTimer: null,
    audioQueue: [], isPlayingQueue: false, micMuted: false, camOff: false, loudspeaker: true, timerInt: null, seconds: 0
  };
  openCallModalUI(`Memanggil ${c.name}...`, `Panggilan ${mode} • Menunggu jawaban`);
  startRingtone(mode === 'Video');
  if (window.PingMeCloud) window.PingMeCloud.sendCallSignal(c.pin, 'invite', mode);
}

window.receiveRemoteCallSignal = async function(senderPin, senderName, payloadJson) {
  try {
    const data = JSON.parse(payloadJson);
    const c = state.chats.find(x => x.pin === senderPin);
    if (c && c.blocked) return;

    if (data.action === 'invite') {
      state.call = {
        active: true, incoming: true, direction: 'in', mode: data.mode || 'Suara', peerPin: senderPin,
        peerName: (c && c.name) || data.callerName || senderPin, peerPhoto: (c && c.photo) || data.callerPhoto || null,
        stream: null, remoteStream: null, pc: null, pendingOffer: null, pendingCandidates: [], relayRec: null, relayTimer: null,
        audioQueue: [], isPlayingQueue: false, micMuted: false, camOff: false, loudspeaker: true, timerInt: null, seconds: 0
      };
      showFloatingCallBanner(state.call.peerName, state.call.mode);
      openCallModalUI(`${state.call.peerName}`, `Panggilan ${state.call.mode} Masuk • PIN ${senderPin}`, true);
      startRingtone(state.call.mode === 'Video');
      triggerSystemNotification(`📞 Panggilan ${state.call.mode} Masuk`, `${state.call.peerName} (${senderPin}) memanggil Anda`, 'pingme-call-' + senderPin, { senderPin }, true);
    } else if (data.action === 'accept' && state.call.active && state.call.peerPin === senderPin) {
      stopRingtone();
      hideFloatingCallBanner();
      document.getElementById('call-status-label').textContent = 'Terhubung • Mengaktifkan audio & video...';
      await setupMediaAndRelay(true);
    } else if (data.action === 'relay_av' && state.call.active && state.call.peerPin === senderPin) {
      if (data.videoFrame) {
        const stage = document.getElementById('call-video-stage');
        const img = document.getElementById('call-remote-frame');
        const rVid = document.getElementById('call-remote-video');
        if (stage) stage.classList.remove('hidden');
        if (rVid) rVid.classList.add('hidden');
        if (img) { img.src = data.videoFrame; img.classList.remove('hidden'); }
      }
      if (data.audioB64) {
        state.call.audioQueue.push(data.audioB64);
        playNextAudioChunk();
      }
    } else if (data.action === 'end' && state.call.peerPin === senderPin) {
      toast('Panggilan diakhiri lawan bicara.');
      endCall(false);
    }
  } catch (e) {}
};

function showFloatingCallBanner(name, mode) {
  const b = document.getElementById('floating-call-banner');
  if (!b) return;
  document.getElementById('fcb-title').textContent = `Panggilan ${mode} Masuk`;
  document.getElementById('fcb-sub').textContent = `${name} memanggil Anda...`;
  b.classList.remove('hidden');
}

function hideFloatingCallBanner() {
  document.getElementById('floating-call-banner')?.classList.add('hidden');
}

function openCallModalUI(name, statusText, isIncoming = false) {
  document.getElementById('call-target-name').textContent = name;
  document.getElementById('call-status-label').textContent = statusText;
  document.getElementById('call-icon').textContent = state.call.mode === 'Video' ? '📹' : '📞';
  document.getElementById('call-incoming-actions').classList.toggle('hidden', !isIncoming);
  document.getElementById('call-active-actions').classList.toggle('hidden', isIncoming);
  document.getElementById('call-video-stage').classList.toggle('hidden', state.call.mode !== 'Video');
  document.getElementById('call-perm-alert').classList.add('hidden');
  openModal('call-modal');
}

async function acceptIncomingCall() {
  if (!state.call.active) return;
  state.call.incoming = false;
  stopRingtone();
  hideFloatingCallBanner();
  clearServiceWorkerBadge();
  document.getElementById('call-incoming-actions').classList.add('hidden');
  document.getElementById('call-active-actions').classList.remove('hidden');
  document.getElementById('call-status-label').textContent = 'Terhubung • Mengaktifkan mikrofon...';
  if (window.PingMeCloud) window.PingMeCloud.sendCallSignal(state.call.peerPin, 'accept', state.call.mode);
  await setupMediaAndRelay(false);
}

async function setupMediaAndRelay() {
  startCallTimer();
  const isVideo = state.call.mode === 'Video';
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: isVideo ? { facingMode: 'user', width: 320, height: 240 } : false });
    state.call.stream = stream;
    if (isVideo) {
      const lVid = document.getElementById('call-local-video');
      if (lVid) { lVid.srcObject = stream; lVid.classList.remove('hidden'); }
    }
    startAVRelayLoop(stream, isVideo);
  } catch (err) {
    document.getElementById('call-perm-alert')?.classList.remove('hidden');
  }
}

function retryCallMicPermission() { setupMediaAndRelay(); }

function playSpeakerTestTone() {
  playTonePattern('crystal');
  toast('Nada tes speaker diputar!');
}

function startAVRelayLoop(stream, isVideo) {
  const canvas = document.createElement('canvas');
  canvas.width = 240;
  canvas.height = 180;
  const ctx = canvas.getContext('2d');
  const lVid = document.getElementById('call-local-video');

  const recordSlice = () => {
    if (!state.call.active || !state.call.stream) return;
    let videoFrame = null;
    if (isVideo && !state.call.camOff && lVid && lVid.readyState >= 2) {
      ctx.drawImage(lVid, 0, 0, canvas.width, canvas.height);
      videoFrame = canvas.toDataURL('image/jpeg', 0.45);
    }
    if (state.call.micMuted) {
      if (videoFrame && window.PingMeCloud) {
        window.PingMeCloud.sendCallSignal(state.call.peerPin, 'relay_av', state.call.mode, { videoFrame });
      }
      state.call.relayTimer = setTimeout(recordSlice, 500);
      return;
    }
    try {
      const audioOnly = new MediaStream(stream.getAudioTracks());
      const rec = new MediaRecorder(audioOnly, { audioBitsPerSecond: 16000 });
      const chunks = [];
      rec.ondataavailable = e => { if (e.data.size > 0) chunks.push(e.data); };
      rec.onstop = () => {
        if (!state.call.active) return;
        const blob = new Blob(chunks, { type: rec.mimeType || 'audio/webm' });
        const reader = new FileReader();
        reader.onloadend = () => {
          if (state.call.active && window.PingMeCloud) {
            window.PingMeCloud.sendCallSignal(state.call.peerPin, 'relay_av', state.call.mode, {
              audioB64: reader.result,
              videoFrame
            });
          }
        };
        reader.readAsDataURL(blob);
        state.call.relayTimer = setTimeout(recordSlice, 80);
      };
      rec.start();
      setTimeout(() => { if (rec.state === 'recording') rec.stop(); }, 550);
    } catch (e) {}
  };
  recordSlice();
}

function playNextAudioChunk() {
  if (state.call.isPlayingQueue || state.call.audioQueue.length === 0) return;
  state.call.isPlayingQueue = true;
  const src = state.call.audioQueue.shift();
  const aud = document.getElementById('call-remote-audio') || new Audio();
  aud.volume = state.call.loudspeaker ? 1.0 : 0.45;
  aud.src = src;
  aud.onended = () => { state.call.isPlayingQueue = false; playNextAudioChunk(); };
  aud.onerror = () => { state.call.isPlayingQueue = false; playNextAudioChunk(); };
  aud.play().catch(() => { state.call.isPlayingQueue = false; });
}

function toggleCallMute() {
  state.call.micMuted = !state.call.micMuted;
  if (state.call.stream) state.call.stream.getAudioTracks().forEach(t => { t.enabled = !state.call.micMuted; });
  document.getElementById('btn-call-mute').textContent = state.call.micMuted ? '🔇 Unmute' : '🎙️ Mute';
}

function toggleCallLoudspeaker() {
  state.call.loudspeaker = !state.call.loudspeaker;
  const btn = document.getElementById('btn-call-speaker');
  if (btn) btn.textContent = state.call.loudspeaker ? '🔊 Loudspeaker' : '🔈 Earpiece';
  toast(state.call.loudspeaker ? 'Loudspeaker Aktif' : 'Mode Earpiece');
}

function toggleCallCamera() {
  state.call.camOff = !state.call.camOff;
  if (state.call.stream) state.call.stream.getVideoTracks().forEach(t => { t.enabled = !state.call.camOff; });
  document.getElementById('btn-call-cam').textContent = state.call.camOff ? '🚫 Kam Off' : '📷 Kamera';
}

function startCallTimer() {
  clearInterval(state.call.timerInt);
  state.call.seconds = 0;
  state.call.timerInt = setInterval(() => {
    state.call.seconds++;
    const m = String(Math.floor(state.call.seconds / 60)).padStart(2, '0');
    const s = String(state.call.seconds % 60).padStart(2, '0');
    document.getElementById('call-status-label').textContent = `Terhubung • ${m}:${s}`;
  }, 1000);
}

function endCall(notifyPeer = true) {
  stopRingtone();
  hideFloatingCallBanner();
  clearInterval(state.call.timerInt);
  clearTimeout(state.call.relayTimer);
  if (notifyPeer && state.call.peerPin && window.PingMeCloud) {
    window.PingMeCloud.sendCallSignal(state.call.peerPin, 'end', state.call.mode);
  }
  if (state.call.stream) state.call.stream.getTracks().forEach(t => t.stop());
  state.call.active = false;
  state.call.incoming = false;
  state.call.stream = null;
  closeModal('call-modal');
}

// --- VOICE NOTE & LAMPIRAN ---
async function startVoiceNote() {
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    state.audioChunks = [];
    state.mediaRecorder = new MediaRecorder(stream);
    state.mediaRecorder.ondataavailable = e => { if (e.data.size > 0) state.audioChunks.push(e.data); };
    state.mediaRecorder.start();
    state.vnSeconds = 0;
    document.getElementById('vn-timer').textContent = '00:00';
    document.getElementById('vn-bar').classList.remove('hidden');
    state.vnInterval = setInterval(() => {
      state.vnSeconds++;
      const s = String(state.vnSeconds % 60).padStart(2, '0');
      const m = String(Math.floor(state.vnSeconds / 60)).padStart(2, '0');
      document.getElementById('vn-timer').textContent = `${m}:${s}`;
    }, 1000);
  } catch (err) {
    toast('Izin mikrofon diperlukan untuk Voice Note!');
  }
}

function stopVoiceNote(send) {
  clearInterval(state.vnInterval);
  document.getElementById('vn-bar').classList.add('hidden');
  if (!state.mediaRecorder) return;
  const dur = document.getElementById('vn-timer').textContent;
  state.mediaRecorder.onstop = () => {
    state.mediaRecorder.stream.getTracks().forEach(t => t.stop());
    if (!send || state.audioChunks.length === 0) return;
    const blob = new Blob(state.audioChunks, { type: state.mediaRecorder.mimeType || 'audio/webm' });
    const reader = new FileReader();
    reader.onloadend = () => {
      pushMessage({
        text: `🎙️ Pesan Suara (${dur})`,
        extraHtml: `<audio controls src="${reader.result}" class="mt-1.5 w-full h-8 rounded-lg"></audio>`
      });
    };
    reader.readAsDataURL(blob);
  };
  if (state.mediaRecorder.state !== 'inactive') state.mediaRecorder.stop();
}

function toggleAttachDrawer() {
  document.getElementById('sticker-drawer')?.classList.add('hidden');
  document.getElementById('attach-drawer').classList.toggle('hidden');
}

// --- IMAGE LIGHTBOX VIEWER (KLIK GAMBAR = MENGEMBANG PENUH, SIMPAN OPSIONAL) ---
function openImageViewer(url, filename) {
  let modal = document.getElementById('pingme-image-lightbox');
  if (!modal) {
    modal = document.createElement('div');
    modal.id = 'pingme-image-lightbox';
    modal.className = 'fixed inset-0 z-50 bg-slate-950/95 backdrop-blur-md flex flex-col justify-between p-4';
    modal.onclick = (e) => { if (e.target === modal) modal.classList.add('hidden'); };
    modal.innerHTML = `
      <div class="flex items-center justify-between border-b border-slate-800 pb-2.5">
        <span id="lb-img-title" class="text-xs font-bold text-slate-200 truncate">Pratinjau Gambar</span>
        <div class="flex items-center gap-2">
          <button id="lb-download-btn" type="button" class="bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs px-3 py-1.5 rounded-xl">⬇ Simpan Gambar</button>
          <button type="button" onclick="document.getElementById('pingme-image-lightbox').classList.add('hidden')" class="bg-slate-800 hover:bg-slate-700 text-white font-bold text-xs px-3 py-1.5 rounded-xl">✕ Tutup</button>
        </div>
      </div>
      <div class="my-auto flex items-center justify-center overflow-auto py-3" onclick="document.getElementById('pingme-image-lightbox').classList.add('hidden')">
        <img id="lb-img-el" onclick="event.stopPropagation()" src="" class="max-h-[78vh] max-w-full rounded-2xl object-contain shadow-2xl" />
      </div>
      <div class="text-center text-[10px] text-slate-400">Ketuk area gelap untuk menutup • Tekan Simpan Gambar di atas jika ingin mengunduh</div>
    `;
    document.body.appendChild(modal);
  }
  const fname = filename || `PingMe_${Date.now()}.jpg`;
  document.getElementById('lb-img-title').textContent = fname;
  document.getElementById('lb-img-el').src = url;
  document.getElementById('lb-download-btn').onclick = (e) => {
    e.stopPropagation();
    downloadMediaData(url, fname);
  };
  modal.classList.remove('hidden');
}

function downloadMediaData(url, filename) {
  const a = document.createElement('a');
  a.href = url;
  a.download = filename || `PingMe_${Date.now()}`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  toast('Menyimpan media ke perangkat...');
}

function openDirectCamera() {
  document.getElementById('attach-drawer').classList.add('hidden');
  document.getElementById('sticker-drawer')?.classList.add('hidden');
  openModal('camera-modal');
  startCameraStream();
}

async function startCameraStream() {
  stopCameraStream();
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: state.camFacingMode }, audio: false });
    state.camStream = stream;
    const vid = document.getElementById('cam-preview');
    if (vid) vid.srcObject = stream;
  } catch (err) {
    toast('Gunakan tombol Pilih dari Galeri jika kamera web tidak tersedia.');
  }
}

function switchCameraFacing() {
  state.camFacingMode = state.camFacingMode === 'environment' ? 'user' : 'environment';
  startCameraStream();
}

function stopCameraStream() {
  if (state.camStream) { state.camStream.getTracks().forEach(t => t.stop()); state.camStream = null; }
}

function closeCameraModal() {
  stopCameraStream();
  closeModal('camera-modal');
}

function captureAndSendPhoto() {
  const vid = document.getElementById('cam-preview');
  const cap = document.getElementById('cam-caption-in').value.trim() || 'Foto Kamera';
  if (!vid || !vid.videoWidth) return toast('Kamera belum siap!');
  const canvas = document.createElement('canvas');
  const max = 720;
  const scale = Math.min(max / vid.videoWidth, max / vid.videoHeight, 1);
  canvas.width = vid.videoWidth * scale;
  canvas.height = vid.videoHeight * scale;
  canvas.getContext('2d').drawImage(vid, 0, 0, canvas.width, canvas.height);
  const dataUrl = canvas.toDataURL('image/jpeg', 0.8);
  document.getElementById('cam-caption-in').value = '';
  closeCameraModal();
  sendImageMessagePayload(dataUrl, cap);
}

function sendImageMessagePayload(dataUrl, cap) {
  pushMessage({
    text: `🖼️ ${cap}`,
    extraHtml: `<img src="${dataUrl}" class="mt-1.5 rounded-xl max-h-48 object-cover cursor-pointer hover:opacity-95 transition" title="Klik untuk memperbesar gambar" />`
  });
}

function openAttachTool(type) {
  toggleAttachDrawer();
  const title = document.getElementById('attach-tool-title');
  const body = document.getElementById('attach-tool-body');
  if (type === 'image') {
    title.textContent = '🖼️ Kirim Gambar';
    body.innerHTML = `<input type="file" id="att-img-file" accept="image/*" class="w-full bg-slate-950 border border-slate-700 rounded-xl p-2" /><input type="text" id="att-img-cap" placeholder="Keterangan..." class="w-full bg-slate-950 border border-slate-700 rounded-xl p-2 text-white" /><button onclick="sendAttachImage()" class="w-full bg-emerald-500 text-slate-950 font-bold py-2 rounded-xl">Kirim Gambar</button>`;
  } else if (type === 'video') {
    state.pendingVideoFile = null;
    title.textContent = '🎬 Kirim Video (Hingga 50 MB)';
    body.innerHTML = `
      <input type="file" id="att-vid-file" accept="video/*" onchange="previewSelectedVideo(event)" class="w-full bg-slate-950 border border-slate-700 rounded-xl p-2" />
      <div id="att-vid-preview-box" class="hidden space-y-2">
        <video id="att-vid-preview" controls class="w-full max-h-44 rounded-xl bg-black"></video>
        <div id="att-vid-info" class="text-[10px] text-emerald-400 font-mono"></div>
        <input type="text" id="att-vid-cap" placeholder="Keterangan video..." class="w-full bg-slate-950 border border-slate-700 rounded-xl p-2 text-white" />
        <button id="btn-send-video-now" type="button" onclick="sendAttachVideo()" class="w-full bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold py-2.5 rounded-xl">➤ Kirim Video</button>
      </div>
    `;
  } else if (type === 'doc') {
    title.textContent = '📄 Kirim Dokumen';
    body.innerHTML = `<input type="file" id="att-doc-file" class="w-full bg-slate-950 border border-slate-700 rounded-xl p-2" /><button onclick="sendAttachDoc()" class="w-full bg-emerald-500 text-slate-950 font-bold py-2 rounded-xl">Kirim Dokumen</button>`;
  } else if (type === 'loc') {
    title.textContent = '📍 Kirim Lokasi';
    body.innerHTML = `<input type="text" id="att-loc-name" value="Kabupaten Garut, Jawa Barat" class="w-full bg-slate-950 border border-slate-700 rounded-xl p-2 text-white" /><button onclick="sendAttachLoc()" class="w-full bg-emerald-500 text-slate-950 font-bold py-2 rounded-xl">Bagikan Lokasi</button>`;
  } else if (type === 'pin') {
    title.textContent = '👤 Bagikan Kontak PIN';
    body.innerHTML = `<input type="text" id="att-pin-val" placeholder="PIN (Misal: 9K2M-88PL)" class="w-full bg-slate-950 border border-slate-700 rounded-xl p-2 font-mono text-emerald-300 uppercase" /><input type="text" id="att-pin-name" placeholder="Nama Kontak" class="w-full bg-slate-950 border border-slate-700 rounded-xl p-2 text-white" /><button onclick="sendAttachPin()" class="w-full bg-emerald-500 text-slate-950 font-bold py-2 rounded-xl">Kirim Kartu PIN</button>`;
  } else if (type === 'ai_img') {
    title.textContent = '🎨 Gambar AI';
    body.innerHTML = `<input type="text" id="att-ai-prompt" placeholder="Deskripsi gambar AI..." class="w-full bg-slate-950 border border-slate-700 rounded-xl p-2 text-white" /><button onclick="sendAttachAIImg()" class="w-full bg-indigo-600 text-white font-bold py-2 rounded-xl">Buat & Kirim</button>`;
  } else if (type === 'event') {
    title.textContent = '📅 Acara & Undangan';
    body.innerHTML = `<input type="text" id="att-ev-title" placeholder="Judul Acara..." class="w-full bg-slate-950 border border-slate-700 rounded-xl p-2 text-white" /><input type="text" id="att-ev-time" value="Besok, 20:00 WIB" class="w-full bg-slate-950 border border-slate-700 rounded-xl p-2 text-white" /><button onclick="sendAttachEvent()" class="w-full bg-emerald-500 text-slate-950 font-bold py-2 rounded-xl">Kirim Undangan</button>`;
  }
  openModal('attach-tool-modal');
}

function previewSelectedVideo(e) {
  const f = e.target.files[0];
  if (!f) return;
  const mb = (f.size / (1024 * 1024)).toFixed(2);
  if (f.size > 50 * 1024 * 1024) return toast('Ukuran video maksimal 50 MB!');
  state.pendingVideoFile = f;
  const url = URL.createObjectURL(f);
  document.getElementById('att-vid-preview').src = url;
  document.getElementById('att-vid-info').textContent = `File: ${f.name} (${mb} MB)`;
  document.getElementById('att-vid-preview-box').classList.remove('hidden');
}

async function sendAttachVideo() {
  const f = state.pendingVideoFile;
  if (!f) return toast('Pilih video terlebih dahulu!');
  const cap = document.getElementById('att-vid-cap').value.trim() || f.name;
  const btn = document.getElementById('btn-send-video-now');
  if (btn) { btn.disabled = true; btn.textContent = '⏳ Mengunggah video ke Cloud...'; }

  let videoUrl = null;
  if (window.PingMeCloud && window.PingMeCloud.uploadMediaFile) {
    videoUrl = await window.PingMeCloud.uploadMediaFile(f);
  }
  if (!videoUrl) {
    if (btn) { btn.disabled = false; btn.textContent = '➤ Kirim Video'; }
    return;
  }

  closeModal('attach-tool-modal');
  const fname = `PingMe_${Date.now()}.mp4`;
  pushMessage({
    text: `🎬 ${cap}`,
    extraHtml: `
      <video controls playsinline src="${videoUrl}" class="mt-1.5 rounded-xl max-h-52 w-full bg-black"></video>
      <button type="button" onclick="downloadMediaData('${videoUrl}', '${fname}')" class="mt-1 w-full bg-black/25 hover:bg-black/40 py-1 rounded-lg text-[10px] font-bold">⬇ Simpan Video</button>
    `
  });
  toast('Video terkirim!');
}

function sendAttachImage() {
  const f = document.getElementById('att-img-file').files[0];
  const cap = document.getElementById('att-img-cap').value.trim() || 'Gambar Terenkripsi';
  closeModal('attach-tool-modal');
  if (f) {
    const r = new FileReader();
    r.onload = ev => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        const max = 720;
        const scale = Math.min(max / img.width, max / img.height, 1);
        canvas.width = img.width * scale;
        canvas.height = img.height * scale;
        canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
        sendImageMessagePayload(canvas.toDataURL('image/jpeg', 0.8), cap);
      };
      img.src = ev.target.result;
    };
    r.readAsDataURL(f);
  }
}

function sendAttachDoc() {
  const f = document.getElementById('att-doc-file').files[0];
  const fname = f ? f.name : 'Dokumen_PingMe.pdf';
  closeModal('attach-tool-modal');
  pushMessage({ text: `📄 Dokumen: ${fname}` });
}
function sendAttachLoc() {
  const loc = document.getElementById('att-loc-name').value;
  closeModal('attach-tool-modal');
  pushMessage({ text: `📍 Lokasi: ${loc}` });
}
function sendAttachPin() {
  const p = document.getElementById('att-pin-val').value.toUpperCase();
  const n = document.getElementById('att-pin-name').value;
  closeModal('attach-tool-modal');
  pushMessage({ text: `👤 Kontak PIN: ${n} (${p})`, extraHtml: `<button onclick="copyTextValue('${p}')" class="mt-1 bg-black/25 px-2.5 py-1 rounded-lg text-[10px] font-bold">Salin PIN ${p}</button>` });
}
function sendAttachAIImg() {
  const pr = document.getElementById('att-ai-prompt').value.trim() || 'Ilustrasi AI';
  closeModal('attach-tool-modal');
  pushMessage({ text: `🎨 Gambar AI: "${pr}"` });
}
function sendAttachEvent() {
  const t = document.getElementById('att-ev-title').value.trim() || 'Rapat PIN';
  const w = document.getElementById('att-ev-time').value;
  closeModal('attach-tool-modal');
  pushMessage({ text: `📅 Undangan: ${t} (${w})`, extraHtml: `<div class="mt-1.5 flex gap-1.5"><button onclick="toast('Hadir')" class="flex-1 bg-emerald-400 text-slate-950 font-bold py-1 rounded-lg text-[10px]">✓ Hadir</button><button onclick="toast('Tolak')" class="flex-1 bg-black/30 py-1 rounded-lg text-[10px]">✕ Tolak</button></div>` });
}

// --- TAMBAH KONTAK PIN & SCAN QR ---
function switchAddMode(mode) {
  document.getElementById('form-add-manual').classList.toggle('hidden', mode !== 'manual');
  document.getElementById('box-add-scan').classList.toggle('hidden', mode !== 'scan');
  document.getElementById('btn-mode-manual').className = mode === 'manual' ? 'py-1 rounded-lg bg-emerald-500 text-slate-950 text-xs font-bold' : 'py-1 rounded-lg text-slate-400 text-xs font-bold';
  document.getElementById('btn-mode-scan').className = mode === 'scan' ? 'py-1 rounded-lg bg-emerald-500 text-slate-950 text-xs font-bold' : 'py-1 rounded-lg text-slate-400 text-xs font-bold';
}

function simulateScanQR() {
  switchAddMode('manual');
  document.getElementById('new-pin-input').value = '88QR-55TX';
  document.getElementById('new-name-input').value = 'Kontak Hasil Scan QR';
  toast('Kode QR berhasil dipindai!');
}

function handleAddContact(e) {
  e.preventDefault();
  const pin = document.getElementById('new-pin-input').value.trim().toUpperCase();
  const name = document.getElementById('new-name-input').value.trim();
  if (pin === state.activePin) return toast('Tidak bisa menambahkan PIN Anda sendiri!');
  if (state.chats.some(c => c.pin === pin)) return toast('PIN sudah ada di daftar kontak!');
  state.chats.unshift({ id: 'c' + Date.now(), type: 'direct', name, pin, avatar: name.slice(0, 2).toUpperCase(), color: 'bg-emerald-600', sub: 'Terhubung via PIN', unread: 0, muted: false, blocked: false, messages: [] });
  persistChats();
  document.getElementById('new-pin-input').value = '';
  document.getElementById('new-name-input').value = '';
  closeModal('add-pin-modal');
  renderContacts();
  if (window.PingMeCloud && state.myPhoto) {
    window.PingMeCloud.broadcastProfileToContacts([pin], state.myName, state.myPhoto);
  }
  toast(`PIN ${pin} ditambahkan!`);
}

// --- BACKUP & PULIHKAN KONTAK PIN ---
function exportContactsBackup() {
  const payload = { app: 'PingMe', exportedAt: new Date().toISOString(), ownerPin: state.activePin, ownerName: state.myName, chats: state.chats };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `PingMe-Backup-${state.activePin}.json`;
  a.click();
  URL.revokeObjectURL(url);
  toast('File backup kontak berhasil diunduh!');
}

function importContactsBackup(e) {
  const file = e.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = ev => {
    try {
      const data = JSON.parse(ev.target.result);
      if (!data || !Array.isArray(data.chats)) return toast('Format file backup tidak valid!');
      let added = 0;
      data.chats.forEach(item => {
        if (item.pin && !state.chats.some(c => c.pin === item.pin)) { state.chats.push(item); added++; }
      });
      persistChats();
      renderContacts();
      toast(`Berhasil memulihkan ${added} kontak/grup!`);
    } catch (err) {
      toast('Gagal membaca file backup!');
    }
  };
  reader.readAsText(file);
  e.target.value = '';
}

function copyContactsBackupCode() {
  const code = btoa(unescape(encodeURIComponent(JSON.stringify(state.chats))));
  copyTextValue(code);
}

// --- GRUP, LOGO GRUP & SINKRONISASI CLOUD ---
function makeInviteUrl(code) { return `https://pingme-app.vercel.app/join/${code}`; }

function readResizedGroupLogo(file, cb) {
  if (!file) return cb(null);
  const reader = new FileReader();
  reader.onload = ev => {
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      const max = 140;
      const scale = Math.min(max / img.width, max / img.height, 1);
      canvas.width = img.width * scale;
      canvas.height = img.height * scale;
      canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
      cb(canvas.toDataURL('image/jpeg', 0.8));
    };
    img.src = ev.target.result;
  };
  reader.readAsDataURL(file);
}

function handleCreateGroup(e) {
  e.preventDefault();
  const name = document.getElementById('group-name-input').value.trim();
  const useLock = document.getElementById('group-lock-check').checked;
  const pass = useLock ? document.getElementById('group-pass-input').value.trim() : '';
  const logoFile = document.getElementById('group-logo-input')?.files[0];

  readResizedGroupLogo(logoFile, (photoData) => {
    const grpPin = 'GRP-' + Math.floor(1000 + Math.random() * 9000);
    const invCode = Math.random().toString(36).substring(2, 8).toUpperCase();
    state.chats.unshift({
      id: 'g' + Date.now(), type: 'group', name: 'Grup: ' + name, pin: grpPin, inviteCode: invCode, photo: photoData,
      avatar: 'GR', color: 'bg-indigo-600', sub: useLock ? '1 Anggota • Terkunci Sandi' : '1 Anggota • Grup Terbuka',
      unread: 0, muted: false, blocked: false, password: pass, onlyAdminAdd: false, onlyAdminMsg: false, iAmAdmin: true,
      members: [{ pin: state.activePin, name: state.myName, photo: state.myPhoto || null, isAdmin: true }], messages: []
    });
    persistChats();
    document.getElementById('group-name-input').value = '';
    document.getElementById('group-pass-input').value = '';
    if (document.getElementById('group-logo-input')) document.getElementById('group-logo-input').value = '';
    document.getElementById('group-lock-check').checked = false;
    document.getElementById('group-pass-input').classList.add('hidden');
    closeModal('group-modal');
    renderContacts();
    toast('Grup baru berhasil dibuat!');
  });
}

function updateGroupLogoFromAdmin(e) {
  const g = state.chats.find(x => x.id === state.activeChatId);
  const f = e.target.files[0];
  if (!g || !f) return;
  readResizedGroupLogo(f, (photoData) => {
    g.photo = photoData;
    persistChats();
    renderRoomAvatar(g);
    renderContacts();
    if (window.PingMeCloud) window.PingMeCloud.syncGroupToMembers(g);
    toast('Logo grup diperbarui!');
  });
}

window.receiveRemoteGroupSync = function(senderPin, payloadJson) {
  try {
    const data = JSON.parse(payloadJson);
    let g = state.chats.find(x => x.pin === data.pin);
    const amIAdmin = (data.members || []).some(m => m.pin === state.activePin && m.isAdmin);
    if (!g) {
      g = {
        id: 'g' + Date.now(), type: 'group', name: data.name, pin: data.pin, inviteCode: data.inviteCode, photo: data.photo || null,
        avatar: 'GR', color: data.color || 'bg-indigo-600', sub: `${data.members.length} Anggota`,
        unread: 1, muted: false, blocked: false, password: data.password || '',
        onlyAdminAdd: !!data.onlyAdminAdd, onlyAdminMsg: !!data.onlyAdminMsg, iAmAdmin: amIAdmin,
        members: data.members,
        messages: [{ id: 'm' + Date.now(), sender: 'them', senderName: 'Sistem', text: 'Anda ditambahkan ke grup ini.', time: 'Baru saja', receipt: 'R' }]
      };
      state.chats.unshift(g);
    } else {
      g.name = data.name;
      if (data.photo) g.photo = data.photo;
      g.members = data.members;
      g.onlyAdminAdd = !!data.onlyAdminAdd;
      g.onlyAdminMsg = !!data.onlyAdminMsg;
      g.iAmAdmin = amIAdmin;
      g.sub = `${data.members.length} Anggota`;
    }
    persistChats();
    renderContacts();
    if (state.activeChatId === g.id) { renderRoomAvatar(g); applyGroupPermissionsUI(g); }
  } catch (e) {}
};

window.receiveRemoteGroupMessage = function(senderPin, payloadJson) {
  try {
    const data = JSON.parse(payloadJson);
    let g = state.chats.find(x => x.pin === data.groupPin);
    if (!g) {
      g = {
        id: 'g' + Date.now(), type: 'group', name: data.groupName || 'Grup PingMe', pin: data.groupPin, photo: data.groupPhoto || null,
        avatar: 'GR', color: 'bg-indigo-600', sub: 'Grup Cloud', unread: 0, muted: false, blocked: false,
        password: '', onlyAdminAdd: false, onlyAdminMsg: false, iAmAdmin: false, members: [], messages: []
      };
      state.chats.unshift(g);
    }
    if (g.blocked) return;
    const t = new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
    const isStk = (data.text || '').startsWith('[Stiker PingMe:') || (data.extraHtml || '').includes('<svg');
    g.messages.push({
      id: data.msgId || ('m' + Date.now()), sender: 'them', senderName: data.senderName || senderPin,
      senderPhoto: data.senderPhoto || null, text: data.text, isSticker: isStk, extraHtml: data.extraHtml || '', time: t, receipt: 'R'
    });
    const isViewingNow = state.activeChatId === g.id && !document.hidden;
    if (!g.muted && !isViewingNow) {
      playTonePattern(state.soundPrefs.msg || 'ting');
      toast(`👥 ${g.name} • ${data.senderName}: ${data.text}`);
    }
    if (isViewingNow) { g.unread = 0; renderMessages(); }
    else { g.unread = (g.unread || 0) + 1; renderContacts(); }
    persistChats();
  } catch (e) {}
};

function openGroupAdmin() {
  const g = state.chats.find(x => x.id === state.activeChatId);
  if (!g || g.type !== 'group') return;
  if (!g.inviteCode) g.inviteCode = Math.random().toString(36).substring(2, 8).toUpperCase();
  document.getElementById('cfg-only-admin-add').checked = g.onlyAdminAdd;
  document.getElementById('cfg-only-admin-msg').checked = g.onlyAdminMsg;
  document.getElementById('btn-toggle-role').textContent = g.iAmAdmin ? 'Saya = Admin' : 'Saya = Anggota';
  document.getElementById('group-invite-link').value = makeInviteUrl(g.inviteCode);
  populateContactDropdownForGroup(g);
  renderGroupMembers(g);
  openModal('group-admin-modal');
}

function populateContactDropdownForGroup(g) {
  const sel = document.getElementById('select-contact-member');
  if (!sel) return;
  sel.innerHTML = '<option value="">-- Pilih dari Kontak PIN --</option>';
  state.chats.filter(c => c.type === 'direct').forEach(c => {
    if (!g.members.some(m => m.pin === c.pin)) {
      sel.innerHTML += `<option value="${c.pin}|${c.name}">${c.name} (${c.pin})</option>`;
    }
  });
}

function addMemberFromContact() {
  const g = state.chats.find(x => x.id === state.activeChatId);
  const val = document.getElementById('select-contact-member').value;
  if (!g || !val) return toast('Pilih kontak terlebih dahulu!');
  const [pin, name] = val.split('|');
  const contactObj = state.chats.find(c => c.pin === pin);
  g.members.push({ pin, name, photo: contactObj?.photo || null, isAdmin: false });
  g.sub = `${g.members.length} Anggota`;
  document.getElementById('room-sub').textContent = g.sub;
  persistChats();
  populateContactDropdownForGroup(g);
  renderGroupMembers(g);
  if (window.PingMeCloud) window.PingMeCloud.syncGroupToMembers(g);
  toast(`${name} ditambahkan & disinkronkan!`);
}

function copyGroupInviteLink() { copyTextValue(document.getElementById('group-invite-link').value); }

function resetGroupInviteLink() {
  const g = state.chats.find(x => x.id === state.activeChatId);
  if (!g) return;
  g.inviteCode = Math.random().toString(36).substring(2, 8).toUpperCase();
  document.getElementById('group-invite-link').value = makeInviteUrl(g.inviteCode);
  persistChats();
  toast('Tautan undangan grup diperbarui!');
}

function simulateJoinViaLink() {
  const g = state.chats.find(x => x.id === state.activeChatId);
  if (!g) return;
  const rndPin = createRandomPin();
  g.members.push({ pin: rndPin, name: 'Anggota Tautan #' + g.members.length, isAdmin: false });
  g.sub = `${g.members.length} Anggota`;
  document.getElementById('room-sub').textContent = g.sub;
  persistChats();
  renderGroupMembers(g);
  toast(`Anggota baru (${rndPin}) bergabung via tautan!`);
}

function joinGroupByPromptLink() {
  const link = prompt('Tempelkan Tautan Undangan Grup:');
  if (!link || !link.trim()) return;
  const code = link.trim().split('/').pop().toUpperCase();
  const existing = state.chats.find(c => c.type === 'group' && c.inviteCode === code);
  if (existing) { openChatRoom(existing.id); return; }
  const newGrp = {
    id: 'g' + Date.now(), type: 'group', name: `Grup Undangan (${code})`, pin: 'GRP-' + code.slice(0, 4), inviteCode: code,
    avatar: 'GR', color: 'bg-teal-600', sub: 'Bergabung via Tautan', unread: 0, muted: false, blocked: false,
    password: '', onlyAdminAdd: false, onlyAdminMsg: false, iAmAdmin: false,
    members: [{ pin: 'ADMN-GRUP', name: 'Pembuat Grup', isAdmin: true }, { pin: state.activePin, name: state.myName, isAdmin: false }],
    messages: [{ id: 'm' + Date.now(), sender: 'them', senderName: 'Sistem', text: 'Anda bergabung ke grup melalui tautan undangan.', time: 'Baru saja', receipt: 'R' }]
  };
  state.chats.unshift(newGrp);
  persistChats();
  renderContacts();
  openChatRoom(newGrp.id);
}

function updateGroupPerms() {
  const g = state.chats.find(x => x.id === state.activeChatId);
  if (!g) return;
  g.onlyAdminAdd = document.getElementById('cfg-only-admin-add').checked;
  g.onlyAdminMsg = document.getElementById('cfg-only-admin-msg').checked;
  persistChats();
  applyGroupPermissionsUI(g);
  renderGroupMembers(g);
  if (window.PingMeCloud) window.PingMeCloud.syncGroupToMembers(g);
}

function toggleMyGroupRole() {
  const g = state.chats.find(x => x.id === state.activeChatId);
  if (!g) return;
  g.iAmAdmin = !g.iAmAdmin;
  document.getElementById('btn-toggle-role').textContent = g.iAmAdmin ? 'Saya = Admin' : 'Saya = Anggota';
  applyGroupPermissionsUI(g);
  renderGroupMembers(g);
}

function applyGroupPermissionsUI(c) {
  const isBlocked = !!c.blocked;
  const blockMsg = !isBlocked && c.type === 'group' && c.onlyAdminMsg && !c.iAmAdmin;
  document.getElementById('chat-input-form').classList.toggle('hidden', isBlocked || blockMsg);
  document.getElementById('readonly-notice').classList.toggle('hidden', !blockMsg);
  document.getElementById('blocked-notice').classList.toggle('hidden', !isBlocked);
}

function renderGroupMembers(g) {
  const addSec = document.getElementById('group-add-member-section');
  if (addSec) addSec.classList.toggle('hidden', g.onlyAdminAdd && !g.iAmAdmin);
  const box = document.getElementById('group-members-list');
  box.innerHTML = '';
  g.members.forEach((m, idx) => {
    const contactRef = state.chats.find(c => c.pin === m.pin);
    const pic = m.pin === state.activePin ? state.myPhoto : (m.photo || contactRef?.photo);
    box.innerHTML += `
      <div class="flex items-center justify-between bg-slate-950 p-2 rounded-xl border border-slate-800 text-[11px]">
        <div class="flex items-center gap-2 min-w-0">
          <div class="w-6 h-6 rounded-full overflow-hidden bg-slate-800 flex items-center justify-center text-[9px] font-bold text-white shrink-0">
            ${pic ? `<img src="${pic}" class="w-full h-full object-cover" />` : m.name.slice(0, 2).toUpperCase()}
          </div>
          <div class="truncate">
            <span class="font-bold text-white">${m.name}</span>
            <span class="font-mono text-[10px] text-emerald-400 ml-1">${m.pin}</span>
            ${m.isAdmin ? '<span class="ml-1 px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 text-[9px] font-bold">ADMIN</span>' : ''}
          </div>
        </div>
        ${g.iAmAdmin && idx > 0 ? `<button onclick="toggleMemberAdmin(${idx})" class="text-[10px] bg-slate-800 px-2 py-1 rounded text-indigo-300 font-bold shrink-0">${m.isAdmin ? 'Turunkan' : 'Jadikan Admin'}</button>` : ''}
      </div>
    `;
  });
}

function addGroupMember(e) {
  e.preventDefault();
  const g = state.chats.find(x => x.id === state.activeChatId);
  if (!g) return;
  const pin = document.getElementById('member-pin-in').value.trim().toUpperCase();
  const name = document.getElementById('member-name-in').value.trim();
  g.members.push({ pin, name, isAdmin: false });
  g.sub = `${g.members.length} Anggota`;
  document.getElementById('room-sub').textContent = g.sub;
  document.getElementById('member-pin-in').value = '';
  document.getElementById('member-name-in').value = '';
  persistChats();
  renderGroupMembers(g);
  if (window.PingMeCloud) window.PingMeCloud.syncGroupToMembers(g);
  toast(`${name} ditambahkan & disinkronkan!`);
}

function toggleMemberAdmin(idx) {
  const g = state.chats.find(x => x.id === state.activeChatId);
  if (!g) return;
  g.members[idx].isAdmin = !g.members[idx].isAdmin;
  persistChats();
  renderGroupMembers(g);
  if (window.PingMeCloud) window.PingMeCloud.syncGroupToMembers(g);
}

// --- ETALASE PRODUK & ADMIN SERVER ---
function renderEtalase() {
  document.getElementById('space-quota-txt').textContent = `${state.adSlots} Slot`;
  const box = document.getElementById('etalase-list');
  box.innerHTML = '';
  if (state.etalase.length === 0) {
    box.innerHTML = `<div class="text-center py-8 px-4 bg-slate-950/60 border border-dashed border-slate-800 rounded-2xl text-xs text-slate-400">Belum ada produk tayang. Sewa Space Iklan untuk memajang produk Anda di Etalase.</div>`;
    return;
  }
  state.etalase.forEach(p => {
    box.innerHTML += `
      <div class="p-3 rounded-2xl bg-slate-950 border border-slate-800 space-y-2">
        ${p.photo ? `<img src="${p.photo}" class="w-full h-32 object-cover rounded-xl" />` : ''}
        <div class="flex justify-between items-start gap-2">
          <div>
            <span class="text-[9px] px-1.5 py-0.5 rounded bg-slate-800 text-slate-300">${p.cat || 'Produk'}</span>
            <h3 class="text-xs font-bold text-white mt-1">${p.title}</h3>
            <p class="text-[11px] text-slate-400 mt-0.5">${p.desc || ''}</p>
            <div class="text-[10px] font-mono text-emerald-400 mt-1">Penjual: ${p.sellerName} (${p.sellerPin})</div>
          </div>
          <span class="text-xs font-extrabold text-amber-300 shrink-0">${p.price}</span>
        </div>
        <button onclick="chatProductSeller('${p.id}')" class="w-full bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-500/40 text-emerald-300 font-bold text-xs py-1.5 rounded-xl">💬 Chat Penjual PIN</button>
      </div>
    `;
  });
}

function chatProductSeller(prodId) {
  const p = state.etalase.find(x => x.id === prodId);
  if (!p) return;
  switchTab('chats');
  let c = state.chats.find(x => x.pin === p.sellerPin);
  if (!c) {
    c = { id: 'c' + Date.now(), type: 'direct', name: p.sellerName, pin: p.sellerPin, avatar: p.sellerName.slice(0, 2).toUpperCase(), color: 'bg-amber-600', sub: 'Penjual Etalase', unread: 0, muted: false, blocked: false, messages: [] };
    state.chats.unshift(c);
    persistChats();
  }
  openChatRoom(c.id);
  pushMessage({ text: `Halo, saya tertarik dengan produk "${p.title}" (${p.price}) di Etalase PingMe.` });
}

function openProductInput() {
  if (state.adSlots <= 0) { toast('Kuota Space Anda 0! Silakan sewa Space Iklan dulu.'); openSpaceModal(); return; }
  openModal('product-input-modal');
}

function publishProduct(e) {
  e.preventDefault();
  if (state.adSlots <= 0) return;
  const title = document.getElementById('prod-title').value.trim();
  const price = document.getElementById('prod-price').value.trim();
  const cat = document.getElementById('prod-cat').value;
  const desc = document.getElementById('prod-desc').value.trim();
  const fileIn = document.getElementById('prod-photo');

  const done = (photoData) => {
    state.adSlots--;
    state.etalase.unshift({ id: 'p' + Date.now(), title, price, cat, desc, photo: photoData, sellerName: state.myName, sellerPin: state.activePin });
    document.getElementById('prod-title').value = '';
    document.getElementById('prod-price').value = '';
    document.getElementById('prod-desc').value = '';
    fileIn.value = '';
    closeModal('product-input-modal');
    renderEtalase();
    toast('Produk berhasil ditayangkan ke Etalase!');
  };

  if (fileIn.files && fileIn.files[0]) {
    const r = new FileReader();
    r.onload = ev => done(ev.target.result);
    r.readAsDataURL(fileIn.files[0]);
  } else {
    done(null);
  }
}

function openSpaceModal() {
  if (window.PingMeCloud && window.PingMeCloud.fetchLatestAdminAccounts) {
    window.PingMeCloud.fetchLatestAdminAccounts();
  }
  renderPaymentMethodsForUser();
  openModal('space-modal');
}

function renderPaymentMethodsForUser() {
  const box = document.getElementById('user-payment-accounts');
  if (!box || !window.PingMeAdmin) return;
  box.innerHTML = '';
  const activeAccounts = window.PingMeAdmin.paymentAccounts.filter(a => a.active);
  if (activeAccounts.length === 0) {
    box.innerHTML = '<div class="text-[11px] text-amber-300 bg-slate-950 border border-slate-800 rounded-xl p-2.5 text-center">Admin Server belum mengatur rekening pembayaran aktif.</div>';
    return;
  }
  activeAccounts.forEach(acc => {
    box.innerHTML += `
      <div class="bg-slate-950 border border-slate-800 rounded-xl p-2 flex items-center justify-between">
        <div>
          <div class="font-bold text-emerald-400 text-[11px]">${acc.type}</div>
          <div class="font-mono text-white text-xs">${acc.number}</div>
          <div class="text-[10px] text-slate-400">a.n. ${acc.holder}</div>
        </div>
        <button type="button" onclick="copyTextValue('${acc.number}')" class="bg-slate-800 px-2 py-1 rounded-lg text-[10px] font-bold text-slate-200">Salin</button>
      </div>
    `;
  });
}

function submitSpacePayment() {
  const rawPkg = document.getElementById('space-pkg').value.split('|');
  const slots = parseInt(rawPkg[0], 10);
  const amount = rawPkg[1];
  const pkgName = rawPkg[2];
  const proofNote = document.getElementById('space-proof-in').value.trim();
  const activeAcc = window.PingMeAdmin.paymentAccounts.find(a => a.active);
  const methodLabel = activeAcc ? `${activeAcc.type} (${activeAcc.number})` : 'Transfer Server';
  const order = window.PingMeAdmin.submitUserOrder(state.activePin, state.myName, pkgName, slots, amount, methodLabel, proofNote);
  document.getElementById('space-proof-in').value = '';
  closeModal('space-modal');
  toast(`Konfirmasi ${order.id} terkirim ke Admin Server!`);
}

function deliverAdminApprovalMessage(order) {
  let adminChat = state.chats.find(c => c.pin === 'ADMN-0001');
  if (!adminChat) {
    adminChat = { id: 'c-admin', type: 'direct', name: 'Admin Server PingMe', pin: 'ADMN-0001', avatar: 'ADM', color: 'bg-rose-600', sub: 'Official Server', unread: 0, muted: false, blocked: false, messages: [] };
    state.chats.unshift(adminChat);
  }
  const t = new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
  adminChat.messages.push({
    id: 'm' + Date.now(), sender: 'them',
    text: `✅ Pembayaran ${order.id} (${order.pkgName}) diverifikasi! Kuota +${order.slots} Slot Space aktif.`,
    extraHtml: `<button onclick="switchTab('market'); openProductInput();" class="mt-1.5 w-full bg-emerald-400 text-slate-950 font-bold py-1 rounded-lg text-[10px]">📝 Buka Halaman Input Produk →</button>`,
    time: t, receipt: 'R'
  });
  adminChat.unread = (adminChat.unread || 0) + 1;
  persistChats();
  renderContacts();
}

// --- KANAL, BOT, BRANKAS, AI & PRIVASI ---
function renderChannels() {
  const box = document.getElementById('channel-list');
  box.innerHTML = '';
  state.channels.forEach(ch => {
    box.innerHTML += `<div onclick="document.getElementById('active-ch-title').textContent='${ch.name}'; toast('Masuk ${ch.name}')" class="p-2.5 rounded-xl bg-slate-950 border border-slate-800 hover:border-indigo-500 cursor-pointer"><div class="flex justify-between text-xs font-bold text-indigo-300"><span>${ch.name}</span><span class="text-[10px] text-slate-400">${ch.members} Anggota</span></div><p class="text-[11px] text-slate-400 mt-0.5">${ch.desc}</p></div>`;
  });
  const pBox = document.getElementById('channel-posts');
  pBox.innerHTML = '';
  state.channelPosts.forEach(p => { pBox.innerHTML += `<div class="bg-slate-900 p-2 rounded-lg"><span class="font-bold text-emerald-400">${p.author}:</span> <span class="text-slate-200">${p.text}</span></div>`; });
}

function postChannelMsg(e) {
  e.preventDefault();
  const inp = document.getElementById('channel-msg-in');
  if (!inp.value.trim()) return;
  state.channelPosts.push({ author: 'Anon_Node88', text: inp.value.trim(), time: 'Baru saja' });
  inp.value = '';
  renderChannels();
}

function runBotCmd(cmd) {
  const log = document.getElementById('bot-log');
  const reply = cmd === '/status-server' ? '🟢 Server Cloud Supabase & E2EE: ONLINE.' : `📢 Kuota Space Iklan Aktif Anda: ${state.adSlots} Slot.`;
  log.innerHTML += `<div class="text-emerald-300 font-mono">&gt; ${cmd}</div><div>${reply}</div>`;
  log.scrollTop = log.scrollHeight;
}

function renderVault() {
  const box = document.getElementById('vault-list');
  box.innerHTML = '';
  if (state.vault.length === 0) {
    box.innerHTML = `<div class="text-center py-6 text-xs text-slate-500">Brankas kosong. Tambahkan catatan terenkripsi di atas.</div>`;
    return;
  }
  state.vault.forEach(v => {
    box.innerHTML += `
      <div class="p-3 rounded-xl bg-slate-950 border border-slate-800 flex items-center justify-between gap-2">
        <div class="min-w-0">
          <div class="text-xs font-bold text-white">${v.title}</div>
          <div class="font-mono text-[11px] text-emerald-400 truncate mt-0.5">${v.unlocked ? v.secret : '•••••••••••••••••••• (Terkunci AES-256)'}</div>
        </div>
        <button onclick="toggleVaultItem('${v.id}')" class="bg-slate-800 px-2.5 py-1 rounded-lg text-[10px] font-bold text-amber-300 shrink-0">${v.unlocked ? 'Kunci' : 'Buka'}</button>
      </div>
    `;
  });
}

function toggleVaultItem(id) {
  const v = state.vault.find(x => x.id === id);
  if (v) { v.unlocked = !v.unlocked; renderVault(); }
}

function addVaultNote(e) {
  e.preventDefault();
  const title = document.getElementById('vault-title-in').value.trim();
  const secret = document.getElementById('vault-input').value.trim();
  state.vault.unshift({ id: 'v' + Date.now(), title, secret, unlocked: false });
  document.getElementById('vault-title-in').value = '';
  document.getElementById('vault-input').value = '';
  renderVault();
  toast('Catatan dikunci di Brankas AES-256!');
}

function openAIModal() { openModal('ai-modal'); if (window.PingMeAI) window.PingMeAI.render(); }
function handleAskAI(e) {
  e.preventDefault();
  const inp = document.getElementById('ai-question-input');
  if (window.PingMeAI && inp.value.trim()) { window.PingMeAI.ask(inp.value); inp.value = ''; }
}

function generateBurnerPin() {
  const p = createRandomPin();
  state.burnerPin = p;
  document.getElementById('burner-display').textContent = p;
  switchActivePin(p);
  toast(`Burner PIN ${p} aktif!`);
}

function switchActivePin(pin) {
  state.activePin = pin;
  document.getElementById('header-pin').textContent = pin;
  document.getElementById('qr-pin-display').textContent = pin;
}

function toggleSeed() {
  const b = document.getElementById('seed-box');
  const hidden = b.classList.toggle('blur-sm');
  document.getElementById('seed-btn').textContent = hidden ? 'Tampilkan' : 'Sembunyikan';
}

// INISIALISASI AWAL
initIdentityUI();
initSoundPrefsUI();
updateNotifStatusUI();
renderStatuses();
renderContacts();
renderEtalase();
renderChannels();
renderVault();
clearServiceWorkerBadge();
