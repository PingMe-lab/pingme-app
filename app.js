// ============================================================
// LOGIKA UTAMA APLIKASI PINGME + SUPABASE CLOUD (app.js)
// Mendukung Floating Call Banner, Notifikasi Latar Belakang & App Badge
// ============================================================

function createRandomPin() {
  const c = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let a = '', b = '';
  for (let i = 0; i < 4; i++) {
    a += c[Math.floor(Math.random() * c.length)];
    b += c[Math.floor(Math.random() * c.length)];
  }
  return `${a}-${b}`;
}

const isNewDevice = !localStorage.getItem('pingme_user_pin');
let savedPin = localStorage.getItem('pingme_user_pin') || createRandomPin();
let savedName = localStorage.getItem('pingme_user_name') || 'Pengguna PingMe';
let savedPhoto = localStorage.getItem('pingme_user_photo') || null;
let savedBio = localStorage.getItem('pingme_user_bio') || 'Online tanpa nomor HP • Privasi aktif';
let savedChats = JSON.parse(localStorage.getItem('pingme_saved_chats') || '[]');
let savedStatuses = JSON.parse(localStorage.getItem('pingme_saved_statuses') || '[]');
let savedSounds = JSON.parse(localStorage.getItem('pingme_sound_prefs') || '{"msg":"crystal","voice":"classic","video":"harmony"}');
let secretTapCount = 0;

const DAY_MS = 86400000;
savedStatuses = savedStatuses.filter(s => !s.createdAt || (Date.now() - s.createdAt) < DAY_MS);

const state = {
  activePin: savedPin,
  burnerPin: null,
  myName: savedName,
  myPhoto: savedPhoto,
  activeChatId: null,
  activeStatusId: null,
  selfDestructSec: 0,
  adSlots: 0,
  soundPrefs: savedSounds,
  vnInterval: null, vnSeconds: 0, vnRecorder: null, vnChunks: [], vnStream: null,
  camStream: null, camFacingMode: 'environment', camSnapshotData: null,
  pendingVideoFile: null, pendingVideoPreviewUrl: null,
  callState: {
    active: false, connected: false, peerPin: null, peerName: '', mode: 'Suara',
    timerInterval: null, ringInterval: null, fallbackTimer: null, relayLoop: null, videoFrameLoop: null,
    seconds: 0, localStream: null, remoteStream: null, pc: null,
    pendingOffer: null, pendingCandidates: [],
    micMuted: false, camOff: false, loudspeaker: true, usingRelay: false,
    audioQueue: [], isPlayingChunk: false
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

function persistChats() {
  try { localStorage.setItem('pingme_saved_chats', JSON.stringify(state.chats)); } catch (e) {}
  updateAppBadgeCount();
}
function persistStatuses() { try { localStorage.setItem('pingme_saved_statuses', JSON.stringify(state.statuses)); } catch (e) {} }

// ============================================================
// LENCANA ANGKA ICON APLIKASI (APP BADGE) & FLOATING CALL BANNER
// ============================================================
function updateAppBadgeCount() {
  const totalUnread = state.chats.reduce((acc, c) => acc + (!c.muted ? (c.unread || 0) : 0), 0);
  document.title = totalUnread > 0 ? `(${totalUnread}) PingMe — Komunikasi PIN` : 'PingMe — Komunikasi PIN Tanpa Nomor HP';
  if ('setAppBadge' in navigator) {
    if (totalUnread > 0) navigator.setAppBadge(totalUnread).catch(() => {});
    else if ('clearAppBadge' in navigator) navigator.clearAppBadge().catch(() => {});
  }
}

function showFloatingCallBanner(mode, callerName, callerPin) {
  const banner = document.getElementById('floating-call-banner');
  if (!banner) return;
  document.getElementById('fcb-icon').textContent = mode === 'Video' ? '📹' : '📞';
  document.getElementById('fcb-title').textContent = `${mode === 'Video' ? 'Video Call' : 'Panggilan'} — ${callerName}`;
  document.getElementById('fcb-sub').textContent = `PIN: ${callerPin} • Ketuk Terima`;
  banner.classList.remove('hidden');
}

function hideFloatingCallBanner() {
  document.getElementById('floating-call-banner')?.classList.add('hidden');
}

function initNotificationSoundPrefsUI() {
  const m = document.getElementById('sound-msg-select');
  const v = document.getElementById('sound-voice-select');
  const vid = document.getElementById('sound-video-select');
  if (m) m.value = state.soundPrefs.msg || 'crystal';
  if (v) v.value = state.soundPrefs.voice || 'classic';
  if (vid) vid.value = state.soundPrefs.video || 'harmony';

  const btn = document.getElementById('btn-enable-sys-notif');
  if (btn && 'Notification' in window) {
    if (Notification.permission === 'granted') {
      btn.textContent = '✓ Notifikasi Aktif';
      btn.className = 'bg-emerald-500/20 border border-emerald-500/40 text-emerald-300 text-[10px] font-bold px-2.5 py-1 rounded-lg';
    }
  }
}

function saveNotificationSoundPrefs() {
  state.soundPrefs = {
    msg: document.getElementById('sound-msg-select')?.value || 'crystal',
    voice: document.getElementById('sound-voice-select')?.value || 'classic',
    video: document.getElementById('sound-video-select')?.value || 'harmony'
  };
  try { localStorage.setItem('pingme_sound_prefs', JSON.stringify(state.soundPrefs)); } catch (e) {}
  toast('Pengaturan suara notifikasi disimpan!');
}

async function requestSystemNotifPermission() {
  if (!('Notification' in window)) return toast('Browser ini tidak mendukung Notifikasi Sistem.');
  const perm = await Notification.requestPermission();
  initNotificationSoundPrefsUI();
  if (perm === 'granted') {
    toast('✅ Notifikasi sistem latar belakang diaktifkan!');
    triggerSystemNotification('PingMe Siap', 'Banner panggilan masuk & lencana jumlah pesan kini aktif.', 'pingme-test');
  } else {
    toast('⚠️ Izin notifikasi ditolak browser.');
  }
}

async function triggerSystemNotification(title, body, tag, isCall = false, callData = {}) {
  if (!('Notification' in window) || Notification.permission !== 'granted') return;
  const options = {
    body,
    icon: 'icon-192.svg',
    badge: 'icon-192.svg',
    tag: tag || ('pingme-' + Date.now()),
    renotify: true,
    requireInteraction: isCall,
    vibrate: isCall ? [500, 200, 500, 200, 500] : [180, 90, 180],
    data: callData,
    actions: isCall ? [
      { action: 'accept_call', title: '✓ Terima' },
      { action: 'reject_call', title: '✕ Tolak' }
    ] : []
  };

  try {
    if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.ready;
      if (reg && reg.showNotification) {
        await reg.showNotification(title, options);
        return;
      }
    }
    const n = new Notification(title, options);
    n.onclick = () => { window.focus(); n.close(); };
  } catch (e) {}
}

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.addEventListener('message', (event) => {
    if (event.data?.type === 'PINGME_NOTIF_ACTION') {
      if (event.data.action === 'accept_call' && state.callState.active) acceptIncomingCall();
      else if (event.data.action === 'reject_call' && state.callState.active) rejectIncomingCall();
      else if (event.data.action === 'focus_call' && state.callState.active) {
        openModal('call-modal');
        showFloatingCallBanner(state.callState.mode, state.callState.peerName, state.callState.peerPin);
      }
    }
  });
}

// Mesin Generator Nada Dering Terpisah (Web Audio API)
function playToneSequence(freqs, dur = 0.14, gap = 0.11, wave = 'sine', vol = 0.25) {
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    if (ctx.state === 'suspended') ctx.resume();
    freqs.forEach((f, idx) => {
      const start = ctx.currentTime + idx * (dur + gap);
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = wave;
      osc.frequency.setValueAtTime(f, start);
      gain.gain.setValueAtTime(vol, start);
      gain.gain.exponentialRampToValueAtTime(0.001, start + dur);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + dur);
    });
  } catch (e) {}
}

function playMessageNotificationSound(isPing = false) {
  const style = state.soundPrefs.msg || 'crystal';
  if (style === 'silent') return;
  if (isPing) {
    playToneSequence([880, 1174.66, 880, 1318.51], 0.1, 0.06, 'triangle', 0.32);
    return;
  }
  if (style === 'crystal') playToneSequence([783.99, 1046.5], 0.14, 0.08, 'sine', 0.24);
  else if (style === 'pop') playToneSequence([523.25, 659.25], 0.09, 0.05, 'triangle', 0.24);
  else if (style === 'chime') playToneSequence([587.33, 739.99, 880], 0.13, 0.07, 'sine', 0.24);
}

function playSingleCallRingPattern(mode) {
  const style = mode === 'Video' ? (state.soundPrefs.video || 'harmony') : (state.soundPrefs.voice || 'classic');
  if (style === 'silent') return;
  if (style === 'classic') playToneSequence([440, 480, 440, 480], 0.14, 0.07, 'sine', 0.28);
  else if (style === 'digital') playToneSequence([587.33, 783.99, 987.77, 783.99], 0.12, 0.06, 'triangle', 0.28);
  else if (style === 'pulse') playToneSequence([523.25, 523.25], 0.18, 0.14, 'sine', 0.26);
  else if (style === 'harmony') playToneSequence([523.25, 659.25, 783.99, 1046.5], 0.14, 0.06, 'sine', 0.28);
}

function previewNotificationSound(category) {
  saveNotificationSoundPrefs();
  if (category === 'msg') {
    playMessageNotificationSound(false);
    toast('Memutar nada pesan teks...');
  } else if (category === 'voice') {
    playSingleCallRingPattern('Suara');
    toast('Memutar nada dering Voice Call...');
  } else if (category === 'video') {
    playSingleCallRingPattern('Video');
    toast('Memutar nada dering Video Call...');
  }
}

function toast(msg) {
  const el = document.getElementById('toast');
  if (!el) return;
  el.textContent = msg;
  el.classList.remove('hidden');
  clearTimeout(el._t);
  el._t = setTimeout(() => el.classList.add('hidden'), 2800);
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

function downloadChatMedia(btnEl, selector, filename) {
  const box = btnEl.closest('div');
  const media = box ? box.querySelector(selector) : null;
  if (!media || !media.src) return toast('Media tidak ditemukan!');
  const a = document.createElement('a');
  a.href = media.src;
  a.target = '_blank';
  a.download = filename || `PingMe-${Date.now()}`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  toast('Mengunduh media ke perangkat...');
}
function downloadChatImage(btnEl, filename) { downloadChatMedia(btnEl, 'img', filename || `PingMe-Img-${Date.now()}.jpg`); }

function compressImageFile(file, maxDim, quality, cb) {
  if (!file) return cb(null);
  const reader = new FileReader();
  reader.onload = ev => {
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      const scale = Math.min(maxDim / img.width, maxDim / img.height, 1);
      canvas.width = img.width * scale;
      canvas.height = img.height * scale;
      canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
      cb(canvas.toDataURL('image/jpeg', quality));
    };
    img.src = ev.target.result;
  };
  reader.readAsDataURL(file);
}

// --- ONBOARDING & ADMIN RAHASIA ---
function initIdentityUI() {
  document.getElementById('header-pin').textContent = state.activePin;
  document.getElementById('qr-pin-display').textContent = state.activePin;
  const secPin = document.getElementById('sec-main-pin');
  if (secPin) secPin.textContent = state.activePin;
  document.getElementById('header-name').textContent = state.myName;
  document.getElementById('header-bio').value = savedBio;

  const avBox = document.getElementById('header-avatar');
  if (state.myPhoto) avBox.innerHTML = `<img src="${state.myPhoto}" class="w-full h-full object-cover" />`;
  else avBox.textContent = state.myName.slice(0, 2).toUpperCase();

  if (state.activePin === 'EMVD-DJLN' || state.activePin === 'ADMN-0001') {
    document.getElementById('btn-admin-server')?.classList.remove('hidden');
  }
  if (isNewDevice) {
    document.getElementById('ob-pin-preview').textContent = state.activePin;
    openModal('onboarding-modal');
  } else if ('Notification' in window && Notification.permission === 'default') {
    setTimeout(() => {
      Notification.requestPermission().then(() => initNotificationSoundPrefsUI()).catch(() => {});
    }, 1500);
  }
}

function completeOnboarding(e) {
  e.preventDefault();
  const nameVal = document.getElementById('ob-name-in').value.trim();
  if (!nameVal) return;
  state.myName = nameVal;
  localStorage.setItem('pingme_user_pin', state.activePin);
  localStorage.setItem('pingme_user_name', state.myName);
  const ob = document.getElementById('onboarding-modal');
  if (ob) { ob.classList.add('hidden'); ob.style.display = 'none'; }
  initIdentityUI();
  renderStatuses();
  if ('Notification' in window && Notification.permission === 'default') {
    Notification.requestPermission().then(() => initNotificationSoundPrefsUI()).catch(() => {});
  }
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

// --- PROFIL ---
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

window.applyRemoteProfile = function(senderPin, senderName, photoDataUrl) {
  const c = state.chats.find(x => x.pin === senderPin);
  if (c) {
    if (senderName) { c.name = senderName; c.avatar = senderName.slice(0, 2).toUpperCase(); }
    if (photoDataUrl && photoDataUrl.startsWith('data:image')) c.photo = photoDataUrl;
    if (state.activeChatId === c.id) {
      document.getElementById('room-name').textContent = c.name;
      updateRoomHeaderAvatar(c);
    }
  }
  state.chats.filter(g => g.type === 'group' && Array.isArray(g.members)).forEach(g => {
    const m = g.members.find(mem => mem.pin === senderPin);
    if (m) {
      if (senderName) m.name = senderName;
      if (photoDataUrl && photoDataUrl.startsWith('data:image')) m.photo = photoDataUrl;
    }
  });
  persistChats();
  renderContacts();
  if (state.activeChatId) renderMessages();
};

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
    compressImageFile(fileInput.files[0], 140, 0.72, (dataUrl) => {
      state.myPhoto = dataUrl;
      try { localStorage.setItem('pingme_user_photo', state.myPhoto); } catch (err) {}
      avBox.innerHTML = `<img src="${state.myPhoto}" class="w-full h-full object-cover" />`;
      syncMyProfileToAllContacts();
    });
  } else {
    if (!state.myPhoto) avBox.textContent = state.myName.slice(0, 2).toUpperCase();
    syncMyProfileToAllContacts();
  }
  closeModal('profile-modal');
  toast('Profil tersimpan & disinkronkan!');
}

// --- STATUS 24 JAM ---
function formatStatusTime(createdAt) {
  if (!createdAt) return 'Baru saja';
  const m = Math.floor((Date.now() - createdAt) / 60000);
  if (m < 1) return 'Baru saja';
  if (m < 60) return `${m} mnt lalu`;
  return `${Math.floor(m / 60)} jam lalu`;
}

function renderStatuses() {
  const bar = document.getElementById('status-bar');
  if (!bar) return;
  bar.innerHTML = `
    <button onclick="openModal('status-modal')" class="flex flex-col items-center gap-1 shrink-0">
      <div class="w-12 h-12 rounded-2xl bg-slate-800 border-2 border-dashed border-emerald-500 flex items-center justify-center text-emerald-400 font-bold text-lg">+</div>
      <span class="text-[10px] text-slate-300">Tambah</span>
    </button>
  `;
  state.statuses.forEach(st => {
    const isUnseen = !st.isMine && !st.seen;
    const ring = st.isMine ? 'p-0.5 bg-gradient-to-tr from-teal-500 to-emerald-500'
      : isUnseen ? 'p-[2.5px] bg-gradient-to-tr from-emerald-400 via-teal-300 to-cyan-400 ring-2 ring-emerald-400/50'
      : 'p-0.5 bg-slate-700 opacity-75';
    const lbl = isUnseen ? 'text-[10px] font-bold text-emerald-300 truncate w-full text-center' : 'text-[10px] text-slate-400 truncate w-full text-center';
    const dot = isUnseen ? `<span class="absolute -top-0.5 -right-0.5 w-3 h-3 rounded-full bg-emerald-400 border-2 border-slate-900"></span>` : '';
    const thumb = st.photo ? `<img src="${st.photo}" class="w-full h-full object-cover" />` : `<span class="text-xs font-bold text-white">${st.author.slice(0, 2).toUpperCase()}</span>`;
    const del = st.isMine ? `<span onclick="event.stopPropagation(); deleteStatusById('${st.id}')" class="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-rose-600 text-white text-[10px] font-bold flex items-center justify-center shadow z-10">×</span>` : '';

    bar.innerHTML += `
      <div onclick="viewStatus('${st.id}')" class="relative flex flex-col items-center gap-1 shrink-0 max-w-[62px] cursor-pointer">
        ${del}${dot}
        <div class="w-12 h-12 rounded-2xl ${ring}">
          <div class="w-full h-full rounded-[13px] bg-gradient-to-br ${st.bg} flex items-center justify-center overflow-hidden">${thumb}</div>
        </div>
        <span class="${lbl}">${st.isMine ? 'Statusku' : st.author}</span>
      </div>
    `;
  });
}

function deleteStatusById(id) {
  state.statuses = state.statuses.filter(s => s.id !== id);
  persistStatuses();
  renderStatuses();
  if (window.PingMeCloud) {
    window.PingMeCloud.broadcastDeleteStatus(state.chats.filter(c => c.type === 'direct').map(c => c.pin), id);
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
    const newSt = { id: 'st-' + Date.now(), author: state.myName, pin: state.activePin, text, photo: photoData, bg, privacy, createdAt: Date.now(), isMine: true, seen: true };
    state.statuses.unshift(newSt);
    persistStatuses();
    document.getElementById('status-text-in').value = '';
    fileIn.value = '';
    closeModal('status-modal');
    renderStatuses();
    if (window.PingMeCloud) {
      window.PingMeCloud.broadcastStatusToContacts(state.chats.filter(c => c.type === 'direct' && !c.blocked).map(c => c.pin), newSt);
    }
    toast('Status 24 jam diposting!');
  };
  if (fileIn.files && fileIn.files[0]) compressImageFile(fileIn.files[0], 600, 0.75, finalize);
  else finalize(null);
}

window.receiveRemoteStatus = function(senderPin, senderName, payloadJson) {
  const contact = state.chats.find(c => c.pin === senderPin);
  if (!contact || contact.blocked) return;
  try {
    const d = JSON.parse(payloadJson);
    state.statuses = state.statuses.filter(s => s.id !== d.id);
    state.statuses.unshift({ id: d.id, author: contact.name || senderName, pin: senderPin, text: d.text, photo: d.photo || null, bg: d.bg || 'from-indigo-600 to-purple-800', privacy: d.privacy || 'Kontak PIN', createdAt: d.createdAt || Date.now(), isMine: false, seen: false });
    persistStatuses();
    renderStatuses();
    if (!contact.muted) {
      playMessageNotificationSound(false);
      toast(`⭕ Status baru dari ${contact.name}`);
    }
  } catch (e) {}
};

window.deleteRemoteStatus = function(senderPin, statusId) {
  state.statuses = state.statuses.filter(s => !(s.pin === senderPin && s.id === statusId));
  persistStatuses();
  renderStatuses();
};

function viewStatus(id) {
  const st = state.statuses.find(s => s.id === id);
  if (!st) return;
  state.activeStatusId = id;
  if (!st.seen) { st.seen = true; persistStatuses(); renderStatuses(); }
  document.getElementById('sv-author').textContent = `${st.author} (${st.pin})`;
  document.getElementById('sv-meta').textContent = `${formatStatusTime(st.createdAt)} • ${st.privacy}`;
  const box = document.getElementById('sv-content');
  box.className = `my-auto rounded-2xl p-5 text-center flex flex-col items-center justify-center min-h-[260px] bg-gradient-to-br ${st.bg} shadow-xl space-y-3`;
  box.innerHTML = `${st.photo ? `<img src="${st.photo}" class="max-h-44 rounded-xl object-contain shadow" />` : ''}<p class="text-sm font-bold text-white leading-relaxed">${st.text}</p>`;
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
  }
  openChatRoom(chat.id);
  const quoteHtml = `<div class="mt-1.5 p-2 rounded-xl bg-black/25 border-l-4 border-emerald-300 text-[11px] space-y-1.5"><div class="text-[9px] font-bold uppercase text-emerald-200">⭕ Mengomentari Status ${st.author}</div>${st.photo ? `<img src="${st.photo}" class="max-h-28 rounded-lg object-cover shadow" />` : ''}<div class="italic text-white/90">"${st.text}"</div></div>`;
  pushMessage({ text: replyTxt, extraHtml: quoteHtml });
}

// --- KONTAK & GRUP ---
function renderContacts() {
  const q = document.getElementById('search-contact').value.toLowerCase();
  const box = document.getElementById('contacts-container');
  const badge = document.getElementById('backup-count-badge');
  if (badge) badge.textContent = `${state.chats.length} Kontak`;
  box.innerHTML = '';

  const filtered = state.chats.filter(c => c.name.toLowerCase().includes(q) || c.pin.toLowerCase().includes(q));
  if (filtered.length === 0) {
    box.innerHTML = `<div class="text-center py-8 px-4 bg-slate-950/60 border border-dashed border-slate-800 rounded-2xl space-y-2"><div class="text-2xl">🔐</div><div class="text-xs font-bold text-slate-300">Belum Ada Kontak PIN</div><p class="text-[11px] text-slate-500">Bagikan PIN (<span class="font-mono text-emerald-400">${state.activePin}</span>) atau tekan <strong>+ PIN</strong>.</p></div>`;
    return;
  }

  filtered.forEach(c => {
    const last = c.messages[c.messages.length - 1];
    const lock = c.type === 'group' && c.password ? '🔐 ' : '';
    const icons = `${c.muted ? '🔕 ' : ''}${c.blocked ? '🚫 ' : ''}`;
    const av = c.photo && !c.blocked ? `<img src="${c.photo}" class="w-full h-full object-cover" />` : c.avatar;
    const d = document.createElement('div');
    d.onclick = () => openChatRoom(c.id);
    d.className = 'flex items-center justify-between p-2.5 rounded-2xl bg-slate-950 border border-slate-800 hover:border-emerald-500/50 cursor-pointer';
    d.innerHTML = `
      <div class="flex items-center gap-2.5 min-w-0">
        <div class="w-10 h-10 rounded-xl ${c.blocked ? 'bg-slate-700' : c.color} flex items-center justify-center font-bold text-xs shrink-0 text-white overflow-hidden">${av}</div>
        <div class="min-w-0">
          <div class="flex items-center gap-1.5">
            <span class="text-xs font-bold text-white truncate">${icons}${lock}${c.name}</span>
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
        <button onclick="event.stopPropagation(); quickDeleteContact('${c.id}')" class="text-slate-500 hover:text-rose-400 px-1.5 py-1 text-xs">🗑️</button>
      </div>
    `;
    box.appendChild(d);
  });
}

window.receiveCloudMessage = function(row) {
  let c = state.chats.find(x => x.pin === row.sender_pin);
  if (!c) {
    c = { id: 'c' + Date.now(), type: 'direct', name: row.sender_name || row.sender_pin, pin: row.sender_pin, avatar: (row.sender_name || row.sender_pin).slice(0, 2).toUpperCase(), color: 'bg-indigo-600', sub: 'Terkoneksi Cloud', unread: 0, muted: false, blocked: false, messages: [] };
    state.chats.unshift(c);
  }
  if (c.blocked) return;
  const t = new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
  c.messages.push({ id: 'm-' + row.id, sender: 'them', text: row.text, isPing: row.is_ping, extraHtml: row.extra_html || '', time: t, receipt: 'R' });

  if (!c.muted) {
    playMessageNotificationSound(!!row.is_ping);
    if (document.hidden || state.activeChatId !== c.id) {
      triggerSystemNotification(
        row.is_ping ? `📳 PING!!! dari ${c.name}` : `💬 ${c.name} (${c.pin})`,
        row.text,
        'pingme-msg-' + c.pin,
        false
      );
    }
  }

  if (row.is_ping && !c.muted) {
    const sh = document.getElementById('app-shell');
    sh.classList.remove('animate-ping-shake'); void sh.offsetWidth; sh.classList.add('animate-ping-shake');
    toast(`📳 PING!!! dari ${c.name}`);
  } else if (state.activeChatId !== c.id && !c.muted) {
    toast(`💬 Pesan baru dari ${c.name}`);
  }
  if (state.activeChatId === c.id) renderMessages();
  else { c.unread = (c.unread || 0) + 1; renderContacts(); }
  persistChats();
};

window.receiveRemoteGroupSync = function(senderPin, payloadJson) {
  try {
    const d = JSON.parse(payloadJson);
    const me = d.members?.find(m => m.pin === state.activePin);
    if (!me) return;
    let grp = state.chats.find(c => c.type === 'group' && c.pin === d.pin);
    const isNew = !grp;
    if (!grp) {
      grp = { id: 'g-' + d.pin + '-' + Date.now(), type: 'group', pin: d.pin, avatar: 'GR', unread: 1, muted: false, blocked: false, messages: [] };
      state.chats.unshift(grp);
    }
    grp.name = d.name;
    if (d.photo !== undefined) grp.photo = d.photo;
    grp.inviteCode = d.inviteCode || grp.inviteCode;
    grp.color = d.color || 'bg-indigo-600';
    grp.password = d.password || '';
    grp.onlyAdminAdd = !!d.onlyAdminAdd;
    grp.onlyAdminMsg = !!d.onlyAdminMsg;
    grp.members = d.members;
    grp.iAmAdmin = !!me.isAdmin;
    grp.sub = `${grp.members.length} Anggota • ${grp.password ? 'Terkunci Sandi' : 'Grup Terbuka'}`;
    persistChats();
    renderContacts();
    if (state.activeChatId === grp.id) {
      document.getElementById('room-name').textContent = grp.name;
      document.getElementById('room-sub').textContent = grp.sub;
      updateRoomHeaderAvatar(grp);
      applyGroupPermissionsUI(grp);
    } else if (isNew) {
      playMessageNotificationSound(false);
      toast(`👥 Anda ditambahkan ke ${grp.name}!`);
    }
  } catch (e) {}
};

window.receiveRemoteGroupMessage = function(senderPin, payloadJson) {
  try {
    const d = JSON.parse(payloadJson);
    let grp = state.chats.find(c => c.type === 'group' && c.pin === d.groupPin);
    if (!grp) {
      grp = { id: 'g-' + d.groupPin + '-' + Date.now(), type: 'group', name: d.groupName || `Grup (${d.groupPin})`, pin: d.groupPin, photo: d.groupPhoto || null, avatar: 'GR', color: 'bg-indigo-600', sub: 'Grup Terhubung', unread: 0, muted: false, blocked: false, password: '', onlyAdminAdd: false, onlyAdminMsg: false, iAmAdmin: false, members: [{ pin: senderPin, name: d.senderName || senderPin, photo: d.senderPhoto || null, isAdmin: true }, { pin: state.activePin, name: state.myName, photo: state.myPhoto || null, isAdmin: false }], messages: [] };
      state.chats.unshift(grp);
    }
    if (grp.blocked) return;
    const t = new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
    grp.messages.push({ id: 'gm-' + Date.now(), sender: 'them', senderPin, senderName: d.senderName || senderPin, senderPhoto: d.senderPhoto || null, text: d.text, extraHtml: d.extraHtml || '', time: t, receipt: 'R' });

    if (!grp.muted) {
      playMessageNotificationSound(false);
      if (document.hidden || state.activeChatId !== grp.id) {
        triggerSystemNotification(`👥 ${grp.name}`, `${d.senderName}: ${d.text}`, 'pingme-grp-' + grp.pin, false);
      }
    }

    if (state.activeChatId === grp.id) renderMessages();
    else { grp.unread = (grp.unread || 0) + 1; renderContacts(); }
    persistChats();
  } catch (e) {}
};

function quickDeleteContact(id) {
  const c = state.chats.find(x => x.id === id);
  if (c && confirm(`Hapus "${c.name}" (${c.pin})?`)) {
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
  c.muted = !c.muted; persistChats();
  document.getElementById('btn-room-mute').textContent = c.muted ? '🔔 Bunyikan Notifikasi' : '🔕 Bisukan Notifikasi';
  toggleRoomContactMenu();
  toast(c.muted ? 'Notifikasi dibisukan' : 'Notifikasi dibunyikan');
}
function toggleBlockActiveContact() {
  const c = state.chats.find(x => x.id === state.activeChatId);
  if (!c) return;
  c.blocked = !c.blocked; persistChats();
  document.getElementById('btn-room-block').textContent = c.blocked ? '✅ Buka Blokir PIN' : '🚫 Blokir PIN Ini';
  document.getElementById('room-contact-menu')?.classList.add('hidden');
  applyGroupPermissionsUI(c);
  toast(c.blocked ? 'PIN diblokir' : 'Blokir dibuka');
}
function deleteActiveContact() {
  const id = state.activeChatId;
  document.getElementById('room-contact-menu')?.classList.add('hidden');
  closeChatRoom();
  quickDeleteContact(id);
}

function updateRoomHeaderAvatar(c) {
  const box = document.getElementById('room-header-avatar');
  if (!box) return;
  box.className = `w-8 h-8 rounded-xl ${c.color || 'bg-indigo-600'} flex items-center justify-center font-bold text-xs text-white shrink-0 overflow-hidden`;
  box.innerHTML = c.photo ? `<img src="${c.photo}" class="w-full h-full object-cover" />` : c.avatar;
}

function openChatRoom(id) {
  const c = state.chats.find(x => x.id === id);
  if (!c) return;
  if (c.type === 'group' && c.password) {
    if (prompt(`Masukkan kata sandi grup "${c.name}":`) !== c.password) return toast('Kata sandi salah!');
  }
  state.activeChatId = id;
  c.unread = 0; persistChats();
  document.getElementById('chat-list-view').classList.add('hidden');
  document.getElementById('chat-room-view').classList.remove('hidden');
  document.getElementById('room-name').textContent = c.name;
  document.getElementById('room-pin').textContent = c.pin;
  document.getElementById('room-sub').textContent = c.sub;
  document.getElementById('room-contact-menu').classList.add('hidden');
  updateRoomHeaderAvatar(c);

  const act = document.getElementById('room-actions');
  if (c.type === 'group') {
    act.innerHTML = `<button onclick="openGroupAdmin()" class="bg-slate-800 border border-slate-700 text-emerald-300 text-[10px] font-bold px-2 py-1 rounded-lg">👥 Kelola</button>`;
  } else {
    document.getElementById('btn-room-mute').textContent = c.muted ? '🔔 Bunyikan Notifikasi' : '🔕 Bisukan Notifikasi';
    document.getElementById('btn-room-block').textContent = c.blocked ? '✅ Buka Blokir PIN' : '🚫 Blokir PIN Ini';
    act.innerHTML = `
      <button onclick="sendPing()" class="bg-rose-500/20 border border-rose-500 text-rose-400 text-[10px] font-extrabold px-2 py-1 rounded-lg">PING!!!</button>
      <button onclick="startCall('Suara')" class="bg-slate-800 hover:bg-slate-700 px-2 py-1 rounded-lg text-xs">📞</button>
      <button onclick="startCall('Video')" class="bg-slate-800 hover:bg-slate-700 px-2 py-1 rounded-lg text-xs">📹</button>
      <button onclick="toggleRoomContactMenu()" class="bg-slate-800 px-2 py-1 rounded-lg text-xs font-bold">⋮</button>
    `;
  }
  applyGroupPermissionsUI(c);
  renderMessages();
}

function closeChatRoom() {
  state.activeChatId = null;
  document.getElementById('chat-room-view').classList.add('hidden');
  document.getElementById('chat-list-view').classList.remove('hidden');
  document.getElementById('attach-drawer').classList.add('hidden');
  renderContacts();
}

// ============================================================
// MESIN SUARA & VIDEO CALL (WEBRTC + TURN + VIDEO & AUDIO RELAY)
// ============================================================
const RTC_CONFIG = {
  iceCandidatePoolSize: 6,
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
    { urls: 'turn:global.relay.metered.ca:80', username: 'e8dd65b92f6dde431f822591', credential: 'uWdWNmkhvyqTEAcO' },
    { urls: 'turn:global.relay.metered.ca:443?transport=tcp', username: 'e8dd65b92f6dde431f822591', credential: 'uWdWNmkhvyqTEAcO' }
  ]
};

function playSpeakerTestTone() {
  unlockCallAudioElement();
  playToneSequence([523.25, 659.25], 0.14, 0.08, 'triangle', 0.3);
  toast('🔔 Speaker aktif!');
}

async function retryCallMicPermission() {
  const stream = await prepareLocalCallMedia(state.callState.mode);
  if (stream) {
    document.getElementById('call-perm-banner')?.classList.add('hidden');
    toast('✅ Izin Mikrofon/Kamera aktif!');
    if (state.callState.pc) stream.getTracks().forEach(t => state.callState.pc.addTrack(t, stream));
    if (state.callState.connected && !state.callState.usingRelay) startAudioRelayFallback();
  }
}

function unlockCallAudioElement() {
  const aud = document.getElementById('call-remote-audio');
  if (aud) { aud.muted = false; aud.volume = state.callState.loudspeaker ? 1.0 : 0.45; }
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    if (ctx.state === 'suspended') ctx.resume();
  } catch (e) {}
}

function startRingTone(isIncoming, mode = 'Suara') {
  stopRingTone();
  if (isIncoming) {
    playSingleCallRingPattern(mode);
    state.callState.ringInterval = setInterval(() => playSingleCallRingPattern(mode), 1600);
  } else {
    playToneSequence([440], 0.35, 0, 'sine', 0.16);
    state.callState.ringInterval = setInterval(() => playToneSequence([440], 0.35, 0, 'sine', 0.16), 2100);
  }
}

function stopRingTone() {
  if (state.callState.ringInterval) { clearInterval(state.callState.ringInterval); state.callState.ringInterval = null; }
}

function startCallTimer() {
  stopRingTone();
  hideFloatingCallBanner();
  clearInterval(state.callState.timerInterval);
  state.callState.seconds = 0;
  document.getElementById('call-timer-display').textContent = '00:00';
  state.callState.timerInterval = setInterval(() => {
    state.callState.seconds++;
    const m = String(Math.floor(state.callState.seconds / 60)).padStart(2, '0');
    const s = String(state.callState.seconds % 60).padStart(2, '0');
    document.getElementById('call-timer-display').textContent = `${m}:${s}`;
  }, 1000);
}

function showRemoteVideoFrameFallback(frameDataUrl) {
  const stage = document.getElementById('call-video-stage');
  if (!stage) return;
  stage.classList.remove('hidden');
  document.getElementById('call-voice-avatar')?.classList.add('hidden');
  const remoteVid = document.getElementById('call-remote-video');
  if (remoteVid) remoteVid.classList.add('hidden');

  let imgFallback = document.getElementById('call-remote-frame-img');
  if (!imgFallback) {
    imgFallback = document.createElement('img');
    imgFallback.id = 'call-remote-frame-img';
    imgFallback.className = 'absolute inset-0 w-full h-full object-cover z-0';
    stage.insertBefore(imgFallback, stage.firstChild);
  }
  imgFallback.classList.remove('hidden');
  imgFallback.src = frameDataUrl;
}

function startVideoFrameFallbackLoop() {
  clearInterval(state.callState.videoFrameLoop);
  if (state.callState.mode !== 'Video') return;
  const localVid = document.getElementById('call-local-video');
  const canvas = document.createElement('canvas');
  canvas.width = 240; canvas.height = 320;
  const ctx = canvas.getContext('2d');

  const sendOneFrame = () => {
    if (!state.callState.active || state.callState.mode !== 'Video' || state.callState.camOff) return;
    if (localVid && localVid.readyState >= 2 && localVid.videoWidth > 0 && window.PingMeCloud) {
      ctx.drawImage(localVid, 0, 0, canvas.width, canvas.height);
      window.PingMeCloud.sendCallSignal(state.callState.peerPin, 'video_frame', 'Video', { frame: canvas.toDataURL('image/jpeg', 0.45) });
    }
  };
  sendOneFrame();
  state.callState.videoFrameLoop = setInterval(sendOneFrame, 550);
}

function startAudioRelayFallback() {
  if (state.callState.usingRelay || !state.callState.active) return;
  if (!state.callState.localStream) { document.getElementById('call-perm-banner')?.classList.remove('hidden'); return; }
  state.callState.usingRelay = true;
  document.getElementById('call-status-badge').textContent = `🟢 Terhubung (${state.callState.mode} Relay)`;
  if (state.callState.mode === 'Video') startVideoFrameFallbackLoop();

  const tracks = state.callState.localStream.getAudioTracks();
  if (!tracks.length) return;
  const audioStream = new MediaStream(tracks);

  const slice = () => {
    if (!state.callState.active || !state.callState.usingRelay) return;
    if (state.callState.micMuted) { state.callState.relayLoop = setTimeout(slice, 400); return; }
    try {
      const rec = new MediaRecorder(audioStream, { audioBitsPerSecond: 14000 });
      const chunks = [];
      rec.ondataavailable = ev => { if (ev.data?.size > 0) chunks.push(ev.data); };
      rec.onstop = () => {
        if (chunks.length > 0 && state.callState.active && window.PingMeCloud) {
          const reader = new FileReader();
          reader.onloadend = () => window.PingMeCloud.sendCallSignal(state.callState.peerPin, 'audio_chunk', state.callState.mode, { audio: reader.result });
          reader.readAsDataURL(new Blob(chunks, { type: rec.mimeType || 'audio/webm' }));
        }
        if (state.callState.active) state.callState.relayLoop = setTimeout(slice, 10);
      };
      rec.start();
      setTimeout(() => { if (rec.state !== 'inactive') rec.stop(); }, 420);
    } catch (e) {}
  };
  slice();
}

function processIncomingAudioQueue() {
  if (state.callState.isPlayingChunk || !state.callState.active || state.callState.audioQueue.length === 0) return;
  if (state.callState.audioQueue.length > 2) state.callState.audioQueue.splice(0, state.callState.audioQueue.length - 1);
  const url = state.callState.audioQueue.shift();
  state.callState.isPlayingChunk = true;
  const aud = new Audio(url);
  aud.volume = state.callState.loudspeaker ? 1.0 : 0.45;
  aud.onended = aud.onerror = () => { state.callState.isPlayingChunk = false; processIncomingAudioQueue(); };
  aud.play().catch(() => { state.callState.isPlayingChunk = false; });
}

function playIncomingAudioChunk(dataUrl) {
  if (!dataUrl || !state.callState.active) return;
  state.callState.audioQueue.push(dataUrl);
  processIncomingAudioQueue();
}

function cleanupWebRTC() {
  stopRingTone();
  hideFloatingCallBanner();
  clearTimeout(state.callState.fallbackTimer);
  clearTimeout(state.callState.relayLoop);
  clearInterval(state.callState.videoFrameLoop);
  state.callState.usingRelay = false;
  state.callState.connected = false;
  state.callState.audioQueue = [];
  state.callState.isPlayingChunk = false;
  document.getElementById('call-perm-banner')?.classList.add('hidden');
  const imgFallback = document.getElementById('call-remote-frame-img');
  if (imgFallback) { imgFallback.classList.add('hidden'); imgFallback.src = ''; }
  const remoteVid = document.getElementById('call-remote-video');
  if (remoteVid) remoteVid.classList.remove('hidden');
  if (state.callState.pc) { try { state.callState.pc.close(); } catch (e) {} state.callState.pc = null; }
  if (state.callState.localStream) { state.callState.localStream.getTracks().forEach(t => t.stop()); state.callState.localStream = null; }
  state.callState.remoteStream = null;
  state.callState.pendingOffer = null;
  state.callState.pendingCandidates = [];
  ['call-local-video', 'call-remote-video', 'call-remote-audio'].forEach(id => { const el = document.getElementById(id); if (el) el.srcObject = null; });
}

async function applyLoudspeakerOutput() {
  const aud = document.getElementById('call-remote-audio');
  const vid = document.getElementById('call-remote-video');
  const loud = state.callState.loudspeaker;
  const vol = loud ? 1.0 : 0.45;
  if (aud) { aud.volume = vol; aud.muted = false; aud.play().catch(() => {}); }
  if (vid) { vid.volume = vol; vid.muted = false; vid.play().catch(() => {}); }
  const btn = document.getElementById('btn-call-speaker');
  if (btn) {
    btn.className = loud ? 'px-3 py-2.5 rounded-2xl bg-emerald-500/20 border border-emerald-500 text-xs font-bold text-emerald-300 flex items-center gap-1' : 'px-3 py-2.5 rounded-2xl bg-slate-800 border border-slate-700 text-xs font-bold text-slate-300 flex items-center gap-1';
    btn.innerHTML = loud ? '🔊<span>Loudspeaker</span>' : '🔈<span>Earpiece</span>';
  }
}

async function toggleCallLoudspeaker() {
  state.callState.loudspeaker = !state.callState.loudspeaker;
  await applyLoudspeakerOutput();
  toast(state.callState.loudspeaker ? '🔊 Loudspeaker Aktif' : '🔈 Mode Earpiece');
}

async function prepareLocalCallMedia(mode) {
  const av = document.getElementById('call-voice-avatar');
  const stage = document.getElementById('call-video-stage');
  const camBtn = document.getElementById('btn-call-cam');
  const banner = document.getElementById('call-perm-banner');
  if (!navigator.mediaDevices?.getUserMedia) { banner?.classList.remove('hidden'); return null; }

  if (mode === 'Video') {
    av.classList.add('hidden');
    stage.classList.remove('hidden');
    camBtn.classList.remove('hidden');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user' }, audio: { echoCancellation: true, noiseSuppression: true } });
      state.callState.localStream = stream;
      const localVid = document.getElementById('call-local-video');
      localVid.className = 'w-24 h-32 object-cover rounded-xl border-2 border-emerald-400 shadow-lg bg-black absolute bottom-2.5 right-2.5 z-10';
      localVid.srcObject = stream;
      localVid.play().catch(() => {});
      banner?.classList.add('hidden');
      return stream;
    } catch (e) { banner?.classList.remove('hidden'); toast('⚠️ Izin Kamera/Mic ditolak!'); return null; }
  } else {
    stage.classList.add('hidden');
    camBtn.classList.add('hidden');
    av.classList.remove('hidden');
    av.textContent = '📞';
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true }, video: false });
      state.callState.localStream = stream;
      banner?.classList.add('hidden');
      return stream;
    } catch (e) { banner?.classList.remove('hidden'); toast('⚠️ Izin Mikrofon ditolak!'); return null; }
  }
}

function createPeerConnection(peerPin, mode) {
  const pc = new RTCPeerConnection(RTC_CONFIG);
  state.callState.pc = pc;
  if (state.callState.localStream) state.callState.localStream.getTracks().forEach(t => pc.addTrack(t, state.callState.localStream));

  pc.ontrack = (ev) => {
    const [remoteStream] = ev.streams;
    if (!remoteStream) return;
    state.callState.remoteStream = remoteStream;
    state.callState.connected = true;
    clearTimeout(state.callState.fallbackTimer);
    clearInterval(state.callState.videoFrameLoop);
    document.getElementById('call-remote-frame-img')?.classList.add('hidden');

    const aud = document.getElementById('call-remote-audio');
    if (aud) { aud.srcObject = remoteStream; aud.play().catch(() => {}); }
    if (mode === 'Video') {
      document.getElementById('call-voice-avatar')?.classList.add('hidden');
      document.getElementById('call-video-stage')?.classList.remove('hidden');
      const vid = document.getElementById('call-remote-video');
      if (vid) { vid.classList.remove('hidden'); vid.srcObject = remoteStream; vid.play().catch(() => {}); }
    }
    document.getElementById('call-status-badge').textContent = `🟢 Terhubung Langsung (WebRTC P2P)`;
    applyLoudspeakerOutput();
  };

  pc.onicecandidate = (ev) => {
    if (ev.candidate && window.PingMeCloud) window.PingMeCloud.sendCallSignal(peerPin, 'ice', mode, { candidate: ev.candidate });
  };

  pc.onconnectionstatechange = () => {
    if (pc.connectionState === 'connected') {
      state.callState.connected = true;
      clearTimeout(state.callState.fallbackTimer);
      document.getElementById('call-status-badge').textContent = `🟢 Terhubung Langsung (WebRTC P2P)`;
      applyLoudspeakerOutput();
    } else if (pc.connectionState === 'failed' || pc.connectionState === 'disconnected') {
      startAudioRelayFallback();
    }
  };
  return pc;
}

async function startCall(mode) {
  const c = state.chats.find(x => x.id === state.activeChatId);
  if (!c || c.type !== 'direct') return;
  if (c.blocked) return toast('Buka blokir kontak ini dahulu.');

  cleanupWebRTC();
  unlockCallAudioElement();
  state.callState.active = true;
  state.callState.peerPin = c.pin;
  state.callState.peerName = c.name;
  state.callState.mode = mode;
  state.callState.micMuted = false;
  state.callState.camOff = false;
  state.callState.loudspeaker = true;

  document.getElementById('call-status-badge').textContent = 'Memanggil...';
  document.getElementById('call-target-name').textContent = `${c.name} (${c.pin})`;
  document.getElementById('call-type-label').textContent = `${mode} Call Terenkripsi • Real-Time`;
  document.getElementById('call-timer-display').textContent = 'Berdering...';
  document.getElementById('call-controls-outgoing').classList.remove('hidden');
  document.getElementById('call-controls-incoming').classList.add('hidden');
  applyLoudspeakerOutput();

  openModal('call-modal');
  startRingTone(false, mode);

  await prepareLocalCallMedia(mode);
  const pc = createPeerConnection(c.pin, mode);
  const offer = await pc.createOffer({ offerToReceiveAudio: true, offerToReceiveVideo: mode === 'Video' });
  await pc.setLocalDescription(offer);

  if (window.PingMeCloud) window.PingMeCloud.sendCallSignal(c.pin, 'ring', mode, { sdp: pc.localDescription });
}

window.receiveRemoteCallSignal = async function(senderPin, senderName, payloadJson) {
  try {
    const data = JSON.parse(payloadJson);
    const contact = state.chats.find(c => c.pin === senderPin);
    if (contact && contact.blocked) return;
    const displayName = contact ? contact.name : (senderName || senderPin);

    if (data.action === 'ring') {
      cleanupWebRTC();
      state.callState.active = true;
      state.callState.peerPin = senderPin;
      state.callState.peerName = displayName;
      state.callState.mode = data.mode || 'Suara';
      state.callState.pendingOffer = data.sdp || null;
      state.callState.loudspeaker = true;

      document.getElementById('call-status-badge').textContent = `📲 Panggilan ${state.callState.mode} Masuk`;
      document.getElementById('call-target-name').textContent = `${displayName} (${senderPin})`;
      document.getElementById('call-type-label').textContent = `Ketuk Terima untuk berbicara (${state.callState.mode} Call)`;
      document.getElementById('call-timer-display').textContent = 'Berdering...';
      document.getElementById('call-voice-avatar').classList.remove('hidden');
      document.getElementById('call-voice-avatar').textContent = state.callState.mode === 'Video' ? '📹' : '📞';
      document.getElementById('call-video-stage').classList.add('hidden');
      document.getElementById('call-controls-outgoing').classList.add('hidden');
      document.getElementById('call-controls-incoming').classList.remove('hidden');
      openModal('call-modal');
      showFloatingCallBanner(state.callState.mode, displayName, senderPin);

      if (!contact?.muted) {
        startRingTone(true, state.callState.mode);
        triggerSystemNotification(
          state.callState.mode === 'Video' ? `📹 Video Call Masuk — ${displayName}` : `📞 Panggilan Masuk — ${displayName}`,
          `Ketuk untuk mengangkat atau menolak panggilan dari PIN ${senderPin}`,
          'pingme-call-' + senderPin,
          true,
          { peerPin: senderPin, mode: state.callState.mode }
        );
      }
      toast(`📲 Panggilan ${state.callState.mode} masuk dari ${displayName}!`);
    } else if (data.action === 'accept') {
      if (state.callState.active && state.callState.peerPin === senderPin && state.callState.pc) {
        if (data.sdp) {
          await state.callState.pc.setRemoteDescription(new RTCSessionDescription(data.sdp));
          for (const cand of state.callState.pendingCandidates) await state.callState.pc.addIceCandidate(new RTCIceCandidate(cand)).catch(() => {});
          state.callState.pendingCandidates = [];
        }
        document.getElementById('call-status-badge').textContent = `🟢 Terhubung (${state.callState.mode})`;
        document.getElementById('call-type-label').textContent = `${state.callState.mode} Call Aktif • Real-Time`;
        startCallTimer();
        applyLoudspeakerOutput();
        if (state.callState.mode === 'Video') startVideoFrameFallbackLoop();
        state.callState.fallbackTimer = setTimeout(() => { if (!state.callState.connected) startAudioRelayFallback(); }, 1800);
      }
    } else if (data.action === 'ice') {
      if (state.callState.active && state.callState.peerPin === senderPin && data.candidate) {
        if (state.callState.pc && state.callState.pc.remoteDescription) await state.callState.pc.addIceCandidate(new RTCIceCandidate(data.candidate)).catch(() => {});
        else state.callState.pendingCandidates.push(data.candidate);
      }
    } else if (data.action === 'audio_chunk') {
      if (state.callState.active && state.callState.peerPin === senderPin && data.audio) playIncomingAudioChunk(data.audio);
    } else if (data.action === 'video_frame') {
      if (state.callState.active && state.callState.peerPin === senderPin && data.frame && !state.callState.connected) {
        showRemoteVideoFrameFallback(data.frame);
      }
    } else if (data.action === 'reject') {
      if (state.callState.active && state.callState.peerPin === senderPin) { toast(`${displayName} menolak panggilan.`); endActiveCall(false); }
    } else if (data.action === 'end') {
      if (state.callState.active && state.callState.peerPin === senderPin) { toast(`Panggilan berakhir.`); endActiveCall(false); }
    }
  } catch (e) {}
};

async function acceptIncomingCall() {
  stopRingTone();
  hideFloatingCallBanner();
  unlockCallAudioElement();
  const peerPin = state.callState.peerPin;
  const mode = state.callState.mode;
  const offerSdp = state.callState.pendingOffer;

  openModal('call-modal');
  document.getElementById('call-status-badge').textContent = `🟢 Menyambungkan...`;
  document.getElementById('call-type-label').textContent = `${mode} Call Aktif • Real-Time`;
  document.getElementById('call-controls-incoming').classList.add('hidden');
  document.getElementById('call-controls-outgoing').classList.remove('hidden');
  applyLoudspeakerOutput();

  await prepareLocalCallMedia(mode);
  const pc = createPeerConnection(peerPin, mode);

  if (offerSdp) {
    await pc.setRemoteDescription(new RTCSessionDescription(offerSdp));
    for (const cand of state.callState.pendingCandidates) await pc.addIceCandidate(new RTCIceCandidate(cand)).catch(() => {});
    state.callState.pendingCandidates = [];
    const answer = await pc.createAnswer();
    await pc.setLocalDescription(answer);
    if (window.PingMeCloud) window.PingMeCloud.sendCallSignal(peerPin, 'accept', mode, { sdp: pc.localDescription });
  } else if (window.PingMeCloud) {
    window.PingMeCloud.sendCallSignal(peerPin, 'accept', mode);
  }

  startCallTimer();
  if (mode === 'Video') startVideoFrameFallbackLoop();
  state.callState.fallbackTimer = setTimeout(() => { if (!state.callState.connected) startAudioRelayFallback(); }, 1800);
}

function rejectIncomingCall() {
  hideFloatingCallBanner();
  if (window.PingMeCloud && state.callState.peerPin) window.PingMeCloud.sendCallSignal(state.callState.peerPin, 'reject', state.callState.mode);
  endActiveCall(false);
}

function endActiveCall(notifyPeer) {
  const peerPin = state.callState.peerPin;
  const mode = state.callState.mode;
  const dur = document.getElementById('call-timer-display').textContent;
  clearInterval(state.callState.timerInterval);
  cleanupWebRTC();
  state.callState.active = false;
  state.callState.peerPin = null;
  closeModal('call-modal');

  if (notifyPeer && peerPin && window.PingMeCloud) window.PingMeCloud.sendCallSignal(peerPin, 'end', mode);
  const c = state.chats.find(x => x.pin === peerPin);
  if (c && notifyPeer) {
    const t = new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
    c.messages.push({ id: 'm-call-' + Date.now(), sender: 'me', text: `${mode === 'Video' ? '📹' : '📞'} Panggilan ${mode} (${dur.includes(':') ? dur : 'Selesai'})`, time: t, receipt: 'R' });
    persistChats();
    if (state.activeChatId === c.id) renderMessages();
  }
}

function toggleCallMicMute() {
  state.callState.micMuted = !state.callState.micMuted;
  if (state.callState.localStream) state.callState.localStream.getAudioTracks().forEach(t => { t.enabled = !state.callState.micMuted; });
  const btn = document.getElementById('btn-call-mute');
  if (btn) btn.innerHTML = state.callState.micMuted ? '🔇<span>Muted</span>' : '🎙️<span>Mic</span>';
}

function toggleCallCam() {
  state.callState.camOff = !state.callState.camOff;
  if (state.callState.localStream) state.callState.localStream.getVideoTracks().forEach(t => { t.enabled = !state.callState.camOff; });
  const btn = document.getElementById('btn-call-cam');
  if (btn) btn.innerHTML = state.callState.camOff ? '🚫<span>Cam Off</span>' : '📷<span>Kamera</span>';
}

// --- KAMERA LANGSUNG & VOICE NOTE ---
async function openCameraTool() {
  document.getElementById('attach-drawer').classList.add('hidden');
  state.camSnapshotData = null;
  document.getElementById('camera-caption-in').value = '';
  document.getElementById('camera-video').classList.remove('hidden');
  document.getElementById('camera-preview-img').classList.add('hidden');
  document.getElementById('camera-controls-live').classList.remove('hidden');
  document.getElementById('camera-controls-confirm').classList.add('hidden');
  openModal('camera-modal');
  await startCameraPreview();
}

async function startCameraPreview() {
  stopCameraStream();
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: state.camFacingMode }, audio: false });
    state.camStream = stream;
    document.getElementById('camera-video').srcObject = stream;
  } catch (e) { toast('Gunakan tombol "Kamera Bawaan HP".'); }
}

function stopCameraStream() {
  if (state.camStream) { state.camStream.getTracks().forEach(t => t.stop()); state.camStream = null; }
}
async function switchCameraFacing() { state.camFacingMode = state.camFacingMode === 'environment' ? 'user' : 'environment'; await startCameraPreview(); }

function captureCameraSnapshot() {
  const vid = document.getElementById('camera-video'), canvas = document.getElementById('camera-canvas');
  if (!vid || !vid.videoWidth) return toast('Kamera belum siap.');
  const scale = Math.min(800 / vid.videoWidth, 800 / vid.videoHeight, 1);
  canvas.width = vid.videoWidth * scale; canvas.height = vid.videoHeight * scale;
  canvas.getContext('2d').drawImage(vid, 0, 0, canvas.width, canvas.height);
  state.camSnapshotData = canvas.toDataURL('image/jpeg', 0.8);
  const prev = document.getElementById('camera-preview-img');
  prev.src = state.camSnapshotData;
  vid.classList.add('hidden'); prev.classList.remove('hidden');
  document.getElementById('camera-controls-live').classList.add('hidden');
  document.getElementById('camera-controls-confirm').classList.remove('hidden');
}

function handleNativeCameraCapture(e) {
  const file = e.target.files[0];
  if (!file) return;
  compressImageFile(file, 800, 0.8, (dataUrl) => {
    state.camSnapshotData = dataUrl;
    const prev = document.getElementById('camera-preview-img');
    prev.src = dataUrl;
    document.getElementById('camera-video').classList.add('hidden'); prev.classList.remove('hidden');
    document.getElementById('camera-controls-live').classList.add('hidden');
    document.getElementById('camera-controls-confirm').classList.remove('hidden');
  });
  e.target.value = '';
}

function retakeCameraSnapshot() {
  state.camSnapshotData = null;
  document.getElementById('camera-preview-img').classList.add('hidden');
  document.getElementById('camera-video').classList.remove('hidden');
  document.getElementById('camera-controls-confirm').classList.add('hidden');
  document.getElementById('camera-controls-live').classList.remove('hidden');
}

function sendCameraSnapshot() {
  if (!state.camSnapshotData) return;
  const cap = document.getElementById('camera-caption-in').value.trim() || 'Foto Kamera Langsung';
  const fname = `PingMe-Cam-${Date.now()}.jpg`;
  const imgData = state.camSnapshotData;
  closeCameraTool();
  pushMessage({
    text: `📸 ${cap}`,
    extraHtml: `<img src="${imgData}" onclick="downloadChatImage(this, '${fname}')" class="mt-1.5 rounded-xl max-h-48 object-cover cursor-pointer" /><button onclick="downloadChatImage(this, '${fname}')" class="mt-1.5 w-full bg-black/30 px-2.5 py-1 rounded-lg text-[10px] font-bold">⬇ Simpan Gambar</button>`
  });
}
function closeCameraTool() { stopCameraStream(); closeModal('camera-modal'); }

async function startVoiceNote() {
  state.vnSeconds = 0; state.vnChunks = [];
  document.getElementById('vn-timer').textContent = '00:00';
  document.getElementById('vn-bar').classList.remove('hidden');
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    state.vnStream = stream;
    const rec = new MediaRecorder(stream);
    state.vnRecorder = rec;
    rec.ondataavailable = ev => { if (ev.data?.size > 0) state.vnChunks.push(ev.data); };
    rec.start();
  } catch (e) { state.vnRecorder = null; }
  state.vnInterval = setInterval(() => {
    state.vnSeconds++;
    document.getElementById('vn-timer').textContent = `${String(Math.floor(state.vnSeconds / 60)).padStart(2, '0')}:${String(state.vnSeconds % 60).padStart(2, '0')}`;
  }, 1000);
}

function stopVoiceNote(send) {
  clearInterval(state.vnInterval);
  document.getElementById('vn-bar').classList.add('hidden');
  const dur = document.getElementById('vn-timer').textContent;
  if (state.vnRecorder && state.vnRecorder.state !== 'inactive') {
    state.vnRecorder.onstop = () => {
      if (state.vnStream) { state.vnStream.getTracks().forEach(t => t.stop()); state.vnStream = null; }
      if (!send) return;
      const reader = new FileReader();
      reader.onloadend = () => pushMessage({ text: `🎙️ Pesan Suara (${dur})`, extraHtml: `<audio controls src="${reader.result}" class="mt-1.5 w-full h-8 rounded-lg"></audio>` });
      reader.readAsDataURL(new Blob(state.vnChunks, { type: 'audio/webm' }));
    };
    state.vnRecorder.stop();
  } else if (send) {
    pushMessage({ text: `🎙️ Pesan Suara (${dur})` });
  }
}

// --- RENDER PESAN ---
function resolveGroupSenderPhoto(c, m) {
  if (m.senderPhoto) return m.senderPhoto;
  if (m.senderPin) {
    const mem = c.members?.find(x => x.pin === m.senderPin);
    if (mem?.photo) return mem.photo;
    const ct = state.chats.find(x => x.pin === m.senderPin);
    if (ct?.photo) return ct.photo;
  }
  return c.members?.find(x => x.name === m.senderName)?.photo || null;
}

function renderMessages() {
  const c = state.chats.find(x => x.id === state.activeChatId);
  const box = document.getElementById('messages-container');
  if (!c || !box) return;
  box.innerHTML = '';

  c.messages.forEach(m => {
    const me = m.sender === 'me';
    const row = document.createElement('div');
    row.className = 'flex items-end gap-2 ' + (me ? 'justify-end' : 'justify-start');

    if (m.isPing) {
      row.innerHTML = `<span class="px-3 py-1 rounded-xl bg-rose-500/20 border border-rose-500 text-rose-400 font-extrabold text-xs">PING!!! • ${m.time}</span>`;
    } else if (m.deleted) {
      row.innerHTML = `<span class="px-3 py-1.5 rounded-xl bg-slate-900 border border-slate-800 text-slate-500 italic text-xs">🚫 Pesan dihapus</span>`;
    } else {
      let avHtml = '';
      if (!me) {
        const photo = c.type === 'group' ? resolveGroupSenderPhoto(c, m) : c.photo;
        const init = (c.type === 'group' ? (m.senderName || 'AG') : (c.avatar || c.name || 'PM')).slice(0, 2).toUpperCase();
        avHtml = `<div class="w-7 h-7 rounded-xl ${c.type === 'group' ? 'bg-indigo-600' : (c.color || 'bg-emerald-600')} flex items-center justify-center font-bold text-[10px] text-white shrink-0 overflow-hidden">${photo ? `<img src="${photo}" class="w-full h-full object-cover" />` : init}</div>`;
      }
      const tag = !me ? `<div class="text-[10px] font-bold ${c.type === 'group' ? 'text-amber-300' : 'text-emerald-300'} mb-0.5">${c.type === 'group' ? (m.senderName || 'Anggota') : c.name}</div>` : '';
      let extra = m.extraHtml || '';
      if (extra.includes('<img') && !extra.includes('downloadChatImage') && !extra.includes('Mengomentari Status')) {
        extra += `<button onclick="downloadChatImage(this, 'PingMe-Img-${m.id}.jpg')" class="mt-1.5 w-full bg-black/30 px-2.5 py-1 rounded-lg text-[10px] font-bold">⬇ Simpan Gambar</button>`;
      }
      row.innerHTML = `
        ${avHtml}
        <div class="relative group max-w-[78%] px-3 py-2 rounded-2xl text-xs ${me ? 'bg-emerald-600 text-white' : 'bg-slate-800 text-slate-100'}">
          <button onclick="toggleMsgMenu('${m.id}')" class="float-right ml-2 text-[10px] opacity-75 font-bold">▾</button>
          ${tag}
          <div>${m.text} ${m.edited ? '<span class="text-[9px] opacity-75">(diedit)</span>' : ''}</div>
          ${extra}
          <div class="text-[9px] opacity-75 text-right mt-1">${m.time} ${me ? `[${m.receipt || 'R'}]` : ''}</div>
          <div id="menu-${m.id}" class="hidden absolute right-2 top-6 z-30 bg-slate-950 border border-slate-700 rounded-xl shadow-xl py-1 w-36 text-[11px] text-slate-200">
            ${me ? `<button onclick="editMessage('${m.id}')" class="w-full text-left px-3 py-1 hover:bg-slate-800">✏️ Edit</button>` : ''}
            <button onclick="copyMessage('${m.id}')" class="w-full text-left px-3 py-1 hover:bg-slate-800">📋 Copy</button>
            <button onclick="deleteMsgForMe('${m.id}')" class="w-full text-left px-3 py-1 hover:bg-slate-800 text-amber-300">🗑️ Hapus u/ saya</button>
            ${me ? `<button onclick="deleteMsgForAll('${m.id}')" class="w-full text-left px-3 py-1 hover:bg-slate-800 text-rose-400">🚫 Hapus u/ semua</button>` : ''}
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
  const c = state.chats.find(x => x.id === state.activeChatId), m = c?.messages.find(x => x.id === id);
  const baru = m ? prompt('Edit pesan:', m.text) : null;
  if (baru && baru.trim()) { m.text = baru.trim(); m.edited = true; persistChats(); renderMessages(); }
}
function copyMessage(id) {
  const m = state.chats.find(x => x.id === state.activeChatId)?.messages.find(x => x.id === id);
  if (m) copyTextValue(m.text);
  toggleMsgMenu(id);
}
function deleteMsgForMe(id) {
  const c = state.chats.find(x => x.id === state.activeChatId);
  if (c) { c.messages = c.messages.filter(x => x.id !== id); persistChats(); renderMessages(); }
}
function deleteMsgForAll(id) {
  const m = state.chats.find(x => x.id === state.activeChatId)?.messages.find(x => x.id === id);
  if (m) { m.deleted = true; persistChats(); renderMessages(); }
}

async function pushMessage(msgObj) {
  const c = state.chats.find(x => x.id === state.activeChatId);
  if (!c || c.blocked) return;
  const t = new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
  const msg = { id: 'm' + Date.now(), sender: 'me', time: t, receipt: '⏳', ...msgObj };
  c.messages.push(msg);
  persistChats();
  renderMessages();

  if (c.type === 'direct' && window.PingMeCloud) {
    const ok = await window.PingMeCloud.sendMessage(c.pin, state.myName, msg.text, !!msg.isPing, msg.extraHtml || '');
    msg.receipt = ok ? 'R' : '⚠️';
    persistChats();
    renderMessages();
    if (ok && state.myPhoto && !c.photoSynced) {
      c.photoSynced = true;
      window.PingMeCloud.sendMessage(c.pin, state.myName, '__PROFILE_SYNC__', false, state.myPhoto);
    }
  } else if (c.type === 'group' && window.PingMeCloud) {
    await window.PingMeCloud.sendGroupMessage(c, msg);
    msg.receipt = 'R';
    persistChats();
    renderMessages();
  }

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
  sh.classList.remove('animate-ping-shake'); void sh.offsetWidth; sh.classList.add('animate-ping-shake');
  pushMessage({ isPing: true, text: 'PING!!!' });
}
function toggleSelfDestruct() {
  state.selfDestructSec = state.selfDestructSec === 0 ? 10 : 0;
  document.getElementById('timer-label').textContent = state.selfDestructSec ? '10 Detik' : 'Mati';
}

// --- LAMPIRAN & KIRIM VIDEO BESAR (SUPABASE STORAGE HINGGA 50 MB) ---
function toggleAttachDrawer() { document.getElementById('attach-drawer').classList.toggle('hidden'); }

function openAttachTool(type) {
  toggleAttachDrawer();
  const title = document.getElementById('attach-tool-title');
  const body = document.getElementById('attach-tool-body');
  if (type === 'image') {
    title.textContent = '🖼️ Pilih Gambar dari Galeri';
    body.innerHTML = `<input type="file" id="att-img-file" accept="image/*" class="w-full bg-slate-950 border border-slate-700 rounded-xl p-2" /><input type="text" id="att-img-cap" placeholder="Keterangan..." class="w-full bg-slate-950 border border-slate-700 rounded-xl p-2 text-white" /><button onclick="sendAttachImage()" class="w-full bg-emerald-500 text-slate-950 font-bold py-2 rounded-xl">Kirim Gambar</button>`;
  } else if (type === 'video') {
    state.pendingVideoFile = null;
    if (state.pendingVideoPreviewUrl) { URL.revokeObjectURL(state.pendingVideoPreviewUrl); state.pendingVideoPreviewUrl = null; }
    title.textContent = '🎬 Kirim Pesan Video (Maks 50 MB)';
    body.innerHTML = `
      <div id="vid-picker-step" class="space-y-2">
        <label class="block w-full bg-rose-500/20 border border-rose-500/40 text-rose-300 font-bold py-2.5 rounded-xl text-center cursor-pointer">
          📹 Rekam Video Kamera HP
          <input type="file" id="att-vid-cam" accept="video/*" capture="environment" onchange="handleVideoSelected(event)" class="hidden" />
        </label>
        <label class="block w-full bg-slate-800 hover:bg-slate-700 text-white font-bold py-2.5 rounded-xl text-center cursor-pointer">
          📁 Pilih Video dari Galeri (Hingga 50 MB)
          <input type="file" id="att-vid-file" accept="video/*" onchange="handleVideoSelected(event)" class="hidden" />
        </label>
      </div>
      <div id="vid-preview-step" class="hidden space-y-2">
        <video id="att-vid-preview-player" controls playsinline class="w-full max-h-48 rounded-xl bg-black border border-slate-700"></video>
        <div id="att-vid-info" class="text-[10px] text-emerald-300 font-mono text-center"></div>
        <input type="text" id="att-vid-cap" placeholder="Tulis keterangan video..." class="w-full bg-slate-950 border border-slate-700 rounded-xl p-2 text-white" />
        <div class="flex gap-2">
          <button type="button" onclick="resetPendingVideo()" class="flex-1 bg-slate-800 text-slate-300 font-bold py-2 rounded-xl">↺ Ganti Video</button>
          <button type="button" id="btn-confirm-send-vid" onclick="confirmSendVideo()" class="flex-1 bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold py-2 rounded-xl">➤ Kirim Video</button>
        </div>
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

function handleVideoSelected(e) {
  const file = e.target.files[0];
  if (!file) return;
  if (file.size > 50 * 1024 * 1024) return toast('Ukuran video maksimal 50 MB.');
  state.pendingVideoFile = file;
  if (state.pendingVideoPreviewUrl) URL.revokeObjectURL(state.pendingVideoPreviewUrl);
  state.pendingVideoPreviewUrl = URL.createObjectURL(file);

  const sizeMb = (file.size / (1024 * 1024)).toFixed(2);
  document.getElementById('vid-picker-step')?.classList.add('hidden');
  document.getElementById('vid-preview-step')?.classList.remove('hidden');
  const player = document.getElementById('att-vid-preview-player');
  if (player) player.src = state.pendingVideoPreviewUrl;
  const info = document.getElementById('att-vid-info');
  if (info) info.textContent = `${file.name || 'Video.mp4'} (${sizeMb} MB) • Siap dikirim`;
}

function resetPendingVideo() {
  state.pendingVideoFile = null;
  if (state.pendingVideoPreviewUrl) { URL.revokeObjectURL(state.pendingVideoPreviewUrl); state.pendingVideoPreviewUrl = null; }
  document.getElementById('vid-preview-step')?.classList.add('hidden');
  document.getElementById('vid-picker-step')?.classList.remove('hidden');
}

async function confirmSendVideo() {
  const file = state.pendingVideoFile;
  if (!file) return toast('Pilih video terlebih dahulu!');
  const cap = document.getElementById('att-vid-cap')?.value.trim() || file.name || 'Pesan Video Terenkripsi';
  const fname = `PingMe-Vid-${Date.now()}.mp4`;
  const btn = document.getElementById('btn-confirm-send-vid');
  if (btn) { btn.disabled = true; btn.textContent = '⏳ Mengunggah...'; }

  toast('⏳ Mengunggah video ke server Cloud...');
  let publicVideoUrl = null;
  if (window.PingMeCloud && window.PingMeCloud.uploadMediaFile) {
    publicVideoUrl = await window.PingMeCloud.uploadMediaFile(file);
  }

  state.pendingVideoFile = null;
  closeModal('attach-tool-modal');

  if (publicVideoUrl) {
    pushMessage({
      text: `🎬 ${cap}`,
      extraHtml: `<video controls playsinline preload="metadata" src="${publicVideoUrl}" class="mt-1.5 rounded-xl max-h-60 w-full bg-black"></video><button onclick="downloadChatMedia(this, 'video', '${fname}')" class="mt-1.5 w-full bg-black/30 px-2.5 py-1 rounded-lg text-[10px] font-bold">⬇ Simpan Video</button>`
    });
  } else {
    toast('⚠️ Bucket Storage pingme-media belum siap!');
  }
}

function sendAttachImage() {
  const f = document.getElementById('att-img-file').files[0];
  const cap = document.getElementById('att-img-cap').value.trim() || 'Gambar Terenkripsi';
  closeModal('attach-tool-modal');
  if (f) {
    compressImageFile(f, 800, 0.78, (url) => {
      const fname = `PingMe-Img-${Date.now()}.jpg`;
      pushMessage({ text: `🖼️ ${cap}`, extraHtml: `<img src="${url}" onclick="downloadChatImage(this, '${fname}')" class="mt-1.5 rounded-xl max-h-48 object-cover cursor-pointer" /><button onclick="downloadChatImage(this, '${fname}')" class="mt-1.5 w-full bg-black/30 px-2.5 py-1 rounded-lg text-[10px] font-bold">⬇ Simpan Gambar</button>` });
    });
  } else pushMessage({ text: `🖼️ ${cap}` });
}
function sendAttachDoc() {
  const f = document.getElementById('att-doc-file').files[0];
  closeModal('attach-tool-modal');
  pushMessage({ text: `📄 Dokumen: ${f ? f.name : 'Dokumen_PingMe.pdf'}` });
}
function sendAttachLoc() {
  const loc = document.getElementById('att-loc-name').value;
  closeModal('attach-tool-modal');
  pushMessage({ text: `📍 Lokasi: ${loc}` });
}
function sendAttachPin() {
  const p = document.getElementById('att-pin-val').value.toUpperCase(), n = document.getElementById('att-pin-name').value;
  closeModal('attach-tool-modal');
  pushMessage({ text: `👤 Kontak PIN: ${n} (${p})`, extraHtml: `<button onclick="copyTextValue('${p}')" class="mt-1 bg-black/25 px-2.5 py-1 rounded-lg text-[10px] font-bold">Salin PIN ${p}</button>` });
}
function sendAttachAIImg() {
  const pr = document.getElementById('att-ai-prompt').value.trim() || 'Ilustrasi AI';
  closeModal('attach-tool-modal');
  pushMessage({ text: `🎨 Gambar AI: "${pr}"` });
}
function sendAttachEvent() {
  const t = document.getElementById('att-ev-title').value.trim() || 'Rapat PIN', w = document.getElementById('att-ev-time').value;
  closeModal('attach-tool-modal');
  pushMessage({ text: `📅 Undangan: ${t} (${w})`, extraHtml: `<div class="mt-1.5 flex gap-1.5"><button onclick="toast('Hadir')" class="flex-1 bg-emerald-400 text-slate-950 font-bold py-1 rounded-lg text-[10px]">✓ Hadir</button><button onclick="toast('Tolak')" class="flex-1 bg-black/30 py-1 rounded-lg text-[10px]">✕ Tolak</button></div>` });
}

// --- TAMBAH KONTAK, BACKUP & GRUP ---
function switchAddMode(mode) {
  document.getElementById('form-add-manual').classList.toggle('hidden', mode !== 'manual');
  document.getElementById('box-add-scan').classList.toggle('hidden', mode !== 'scan');
  document.getElementById('btn-mode-manual').className = mode === 'manual' ? 'py-1 rounded-lg bg-emerald-500 text-slate-950 text-xs font-bold' : 'py-1 rounded-lg text-slate-400 text-xs font-bold';
  document.getElementById('btn-mode-scan').className = mode === 'scan' ? 'py-1 rounded-lg bg-emerald-500 text-slate-950 text-xs font-bold' : 'py-1 rounded-lg text-slate-400 text-xs font-bold';
}
function simulateScanQR() { switchAddMode('manual'); document.getElementById('new-pin-input').value = '88QR-55TX'; document.getElementById('new-name-input').value = 'Kontak Scan QR'; }
function handleAddContact(e) {
  e.preventDefault();
  const pin = document.getElementById('new-pin-input').value.trim().toUpperCase(), name = document.getElementById('new-name-input').value.trim();
  if (pin === state.activePin) return toast('Tidak bisa menambahkan PIN sendiri!');
  if (state.chats.some(c => c.pin === pin)) return toast('PIN sudah ada!');
  state.chats.unshift({ id: 'c' + Date.now(), type: 'direct', name, pin, avatar: name.slice(0, 2).toUpperCase(), color: 'bg-emerald-600', sub: 'Terhubung via PIN', unread: 0, muted: false, blocked: false, messages: [] });
  persistChats();
  if (window.PingMeCloud) {
    if (state.myPhoto) window.PingMeCloud.sendMessage(pin, state.myName, '__PROFILE_SYNC__', false, state.myPhoto);
    const st = state.statuses.find(s => s.isMine);
    if (st) window.PingMeCloud.broadcastStatusToContacts([pin], st);
  }
  document.getElementById('new-pin-input').value = ''; document.getElementById('new-name-input').value = '';
  closeModal('add-pin-modal'); renderContacts();
  toast(`PIN ${pin} ditambahkan!`);
}

function exportContactsBackup() {
  const blob = new Blob([JSON.stringify({ app: 'PingMe', ownerPin: state.activePin, ownerName: state.myName, chats: state.chats }, null, 2)], { type: 'application/json' });
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `PingMe-Backup-${state.activePin}.json`; a.click();
  toast('File backup diunduh!');
}
function importContactsBackup(e) {
  const file = e.target.files[0]; if (!file) return;
  const r = new FileReader();
  r.onload = ev => {
    try {
      const data = JSON.parse(ev.target.result);
      let added = 0;
      (data.chats || []).forEach(it => { if (it.pin && !state.chats.some(c => c.pin === it.pin)) { state.chats.push(it); added++; } });
      persistChats(); renderContacts(); toast(`Dipulihkan ${added} kontak/grup!`);
    } catch (err) { toast('File backup tidak valid!'); }
  };
  r.readAsText(file); e.target.value = '';
}
function copyContactsBackupCode() { copyTextValue(btoa(unescape(encodeURIComponent(JSON.stringify(state.chats))))); }

function makeInviteUrl(code) { return `https://pingme-app.vercel.app/join/${code}`; }
function handleCreateGroup(e) {
  e.preventDefault();
  const name = document.getElementById('group-name-input').value.trim();
  const useLock = document.getElementById('group-lock-check').checked;
  const pass = useLock ? document.getElementById('group-pass-input').value.trim() : '';
  const logoIn = document.getElementById('group-logo-input');
  const grpPin = 'GRP-' + Math.floor(1000 + Math.random() * 9000);
  const invCode = Math.random().toString(36).substring(2, 8).toUpperCase();

  const done = (logoData) => {
    state.chats.unshift({ id: 'g' + Date.now(), type: 'group', name: 'Grup: ' + name, pin: grpPin, inviteCode: invCode, photo: logoData, avatar: name.slice(0, 2).toUpperCase(), color: 'bg-indigo-600', sub: useLock ? '1 Anggota • Terkunci Sandi' : '1 Anggota • Grup Terbuka', unread: 0, muted: false, blocked: false, password: pass, onlyAdminAdd: false, onlyAdminMsg: false, iAmAdmin: true, members: [{ pin: state.activePin, name: state.myName + ' (Anda)', photo: state.myPhoto || null, isAdmin: true }], messages: [] });
    persistChats();
    document.getElementById('group-name-input').value = ''; document.getElementById('group-pass-input').value = '';
    document.getElementById('group-lock-check').checked = false; document.getElementById('group-pass-input').classList.add('hidden');
    if (logoIn) logoIn.value = '';
    closeModal('group-modal'); renderContacts();
    toast('Grup dibuat! Klik 👥 Kelola di dalam grup untuk tambah anggota.');
  };
  if (logoIn?.files?.[0]) compressImageFile(logoIn.files[0], 140, 0.75, done);
  else done(null);
}

function changeGroupLogo(e) {
  const file = e.target.files[0], g = state.chats.find(x => x.id === state.activeChatId);
  if (!file || !g) return;
  compressImageFile(file, 140, 0.75, (logo) => {
    g.photo = logo; persistChats(); renderContacts(); updateRoomHeaderAvatar(g);
    const prev = document.getElementById('adm-group-logo-preview');
    if (prev) prev.innerHTML = `<img src="${logo}" class="w-full h-full object-cover" />`;
    if (window.PingMeCloud) window.PingMeCloud.syncGroupToMembers(g);
    toast('Logo grup diperbarui!');
  });
  e.target.value = '';
}

function openGroupAdmin() {
  const g = state.chats.find(x => x.id === state.activeChatId);
  if (!g || g.type !== 'group') return;
  if (!g.inviteCode) g.inviteCode = Math.random().toString(36).substring(2, 8).toUpperCase();
  document.getElementById('cfg-only-admin-add').checked = g.onlyAdminAdd;
  document.getElementById('cfg-only-admin-msg').checked = g.onlyAdminMsg;
  document.getElementById('btn-toggle-role').textContent = g.iAmAdmin ? 'Saya = Admin' : 'Saya = Anggota';
  document.getElementById('group-invite-link').value = makeInviteUrl(g.inviteCode);
  document.getElementById('group-logo-edit-box')?.classList.toggle('hidden', !g.iAmAdmin);
  const prev = document.getElementById('adm-group-logo-preview');
  if (prev) prev.innerHTML = g.photo ? `<img src="${g.photo}" class="w-full h-full object-cover" />` : g.avatar;
  const sel = document.getElementById('select-contact-member');
  if (sel) {
    sel.innerHTML = '<option value="">-- Pilih dari Kontak PIN --</option>';
    state.chats.filter(c => c.type === 'direct').forEach(c => { if (!g.members.some(m => m.pin === c.pin)) sel.innerHTML += `<option value="${c.pin}|${c.name}">${c.name} (${c.pin})</option>`; });
  }
  renderGroupMembers(g);
  openModal('group-admin-modal');
}

function addMemberFromContact() {
  const g = state.chats.find(x => x.id === state.activeChatId), val = document.getElementById('select-contact-member').value;
  if (!g || !val) return toast('Pilih kontak dahulu!');
  const [pin, name] = val.split('|'), ct = state.chats.find(c => c.pin === pin);
  g.members.push({ pin, name, photo: ct?.photo || null, isAdmin: false });
  g.sub = `${g.members.length} Anggota`;
  document.getElementById('room-sub').textContent = g.sub;
  persistChats(); openGroupAdmin();
  if (window.PingMeCloud) window.PingMeCloud.syncGroupToMembers(g);
  toast(`${name} ditambahkan!`);
}

function copyGroupInviteLink() { copyTextValue(document.getElementById('group-invite-link').value); }
function resetGroupInviteLink() {
  const g = state.chats.find(x => x.id === state.activeChatId); if (!g) return;
  g.inviteCode = Math.random().toString(36).substring(2, 8).toUpperCase();
  document.getElementById('group-invite-link').value = makeInviteUrl(g.inviteCode);
  persistChats(); if (window.PingMeCloud) window.PingMeCloud.syncGroupToMembers(g);
}
function simulateJoinViaLink() {
  const g = state.chats.find(x => x.id === state.activeChatId); if (!g) return;
  const rnd = createRandomPin();
  g.members.push({ pin: rnd, name: 'Anggota Tautan #' + g.members.length, photo: null, isAdmin: false });
  g.sub = `${g.members.length} Anggota`; document.getElementById('room-sub').textContent = g.sub;
  persistChats(); renderGroupMembers(g);
}
function joinGroupByPromptLink() {
  const link = prompt('Tempelkan Tautan Undangan Grup:'); if (!link?.trim()) return;
  const code = link.trim().split('/').pop().toUpperCase();
  const existing = state.chats.find(c => c.type === 'group' && c.inviteCode === code);
  if (existing) return openChatRoom(existing.id);
  const newGrp = { id: 'g' + Date.now(), type: 'group', name: `Grup Undangan (${code})`, pin: 'GRP-' + code.slice(0, 4), inviteCode: code, photo: null, avatar: 'GR', color: 'bg-teal-600', sub: 'Bergabung via Tautan', unread: 0, muted: false, blocked: false, password: '', onlyAdminAdd: false, onlyAdminMsg: false, iAmAdmin: false, members: [{ pin: 'ADMN-GRUP', name: 'Pembuat Grup', photo: null, isAdmin: true }, { pin: state.activePin, name: state.myName + ' (Anda)', photo: state.myPhoto || null, isAdmin: false }], messages: [] };
  state.chats.unshift(newGrp); persistChats(); renderContacts(); openChatRoom(newGrp.id);
}
function updateGroupPerms() {
  const g = state.chats.find(x => x.id === state.activeChatId); if (!g) return;
  g.onlyAdminAdd = document.getElementById('cfg-only-admin-add').checked;
  g.onlyAdminMsg = document.getElementById('cfg-only-admin-msg').checked;
  persistChats(); applyGroupPermissionsUI(g); renderGroupMembers(g);
  if (window.PingMeCloud) window.PingMeCloud.syncGroupToMembers(g);
}
function toggleMyGroupRole() {
  const g = state.chats.find(x => x.id === state.activeChatId); if (!g) return;
  g.iAmAdmin = !g.iAmAdmin;
  document.getElementById('btn-toggle-role').textContent = g.iAmAdmin ? 'Saya = Admin' : 'Saya = Anggota';
  applyGroupPermissionsUI(g); renderGroupMembers(g);
}
function applyGroupPermissionsUI(c) {
  const isBlocked = !!c.blocked, blockMsg = !isBlocked && c.type === 'group' && c.onlyAdminMsg && !c.iAmAdmin;
  document.getElementById('chat-input-form').classList.toggle('hidden', isBlocked || blockMsg);
  document.getElementById('readonly-notice').classList.toggle('hidden', !blockMsg);
  document.getElementById('blocked-notice').classList.toggle('hidden', !isBlocked);
}
function renderGroupMembers(g) {
  document.getElementById('group-add-member-section')?.classList.toggle('hidden', g.onlyAdminAdd && !g.iAmAdmin);
  const box = document.getElementById('group-members-list'); box.innerHTML = '';
  g.members.forEach((m, idx) => {
    const ct = state.chats.find(c => c.pin === m.pin);
    const mPhoto = m.pin === state.activePin ? state.myPhoto : (m.photo || ct?.photo);
    const av = mPhoto ? `<img src="${mPhoto}" class="w-full h-full object-cover" />` : (m.name || 'AG').slice(0, 2).toUpperCase();
    box.innerHTML += `<div class="flex items-center justify-between bg-slate-950 p-2 rounded-xl border border-slate-800 text-[11px]"><div class="flex items-center gap-2 min-w-0"><div class="w-7 h-7 rounded-lg bg-slate-800 flex items-center justify-center font-bold text-[10px] text-emerald-300 shrink-0 overflow-hidden">${av}</div><div class="truncate"><span class="font-bold text-white">${m.name}</span> <span class="font-mono text-[10px] text-emerald-400">${m.pin}</span> ${m.isAdmin ? '<span class="px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 text-[9px] font-bold">ADMIN</span>' : ''}</div></div>${g.iAmAdmin && m.pin !== state.activePin ? `<button onclick="toggleMemberAdmin(${idx})" class="text-[10px] bg-slate-800 px-2 py-1 rounded text-indigo-300 font-bold shrink-0">${m.isAdmin ? 'Turunkan' : 'Jadikan Admin'}</button>` : ''}</div>`;
  });
}
function addGroupMember(e) {
  e.preventDefault();
  const g = state.chats.find(x => x.id === state.activeChatId); if (!g) return;
  const pin = document.getElementById('member-pin-in').value.trim().toUpperCase(), name = document.getElementById('member-name-in').value.trim();
  if (g.members.some(m => m.pin === pin)) return toast('PIN sudah ada di grup!');
  const ct = state.chats.find(c => c.pin === pin);
  g.members.push({ pin, name, photo: ct?.photo || null, isAdmin: false });
  g.sub = `${g.members.length} Anggota`; document.getElementById('room-sub').textContent = g.sub;
  document.getElementById('member-pin-in').value = ''; document.getElementById('member-name-in').value = '';
  persistChats(); renderGroupMembers(g);
  if (window.PingMeCloud) window.PingMeCloud.syncGroupToMembers(g);
  toast(`${name} ditambahkan!`);
}
function toggleMemberAdmin(idx) {
  const g = state.chats.find(x => x.id === state.activeChatId); if (!g) return;
  g.members[idx].isAdmin = !g.members[idx].isAdmin;
  persistChats(); renderGroupMembers(g);
  if (window.PingMeCloud) window.PingMeCloud.syncGroupToMembers(g);
}

// --- ETALASE, ADMIN SERVER, KANAL, BOT, BRANKAS, AI & PRIVASI ---
function renderEtalase() {
  document.getElementById('space-quota-txt').textContent = `${state.adSlots} Slot`;
  const box = document.getElementById('etalase-list'); box.innerHTML = '';
  if (state.etalase.length === 0) { box.innerHTML = `<div class="text-center py-8 px-4 bg-slate-950/60 border border-dashed border-slate-800 rounded-2xl text-xs text-slate-400">Belum ada produk tayang.</div>`; return; }
  state.etalase.forEach(p => {
    box.innerHTML += `<div class="p-3 rounded-2xl bg-slate-950 border border-slate-800 space-y-2">${p.photo ? `<img src="${p.photo}" class="w-full h-32 object-cover rounded-xl" />` : ''}<div class="flex justify-between items-start gap-2"><div><span class="text-[9px] px-1.5 py-0.5 rounded bg-slate-800 text-slate-300">${p.cat || 'Produk'}</span><h3 class="text-xs font-bold text-white mt-1">${p.title}</h3><p class="text-[11px] text-slate-400 mt-0.5">${p.desc || ''}</p><div class="text-[10px] font-mono text-emerald-400 mt-1">${p.sellerName} (${p.sellerPin})</div></div><span class="text-xs font-extrabold text-amber-300 shrink-0">${p.price}</span></div><button onclick="chatProductSeller('${p.id}')" class="w-full bg-emerald-500/20 border border-emerald-500/40 text-emerald-300 font-bold text-xs py-1.5 rounded-xl">💬 Chat Penjual PIN</button></div>`;
  });
}
function chatProductSeller(id) {
  const p = state.etalase.find(x => x.id === id); if (!p) return;
  switchTab('chats');
  let c = state.chats.find(x => x.pin === p.sellerPin);
  if (!c) { c = { id: 'c' + Date.now(), type: 'direct', name: p.sellerName, pin: p.sellerPin, avatar: p.sellerName.slice(0, 2).toUpperCase(), color: 'bg-amber-600', sub: 'Penjual', unread: 0, muted: false, blocked: false, messages: [] }; state.chats.unshift(c); persistChats(); }
  openChatRoom(c.id);
  pushMessage({ text: `Halo, saya tertarik dengan "${p.title}" (${p.price}) di Etalase.` });
}
function openProductInput() {
  if (state.adSlots <= 0) { toast('Kuota Space 0! Silakan sewa Space Iklan dahulu.'); openSpaceModal(); return; }
  openModal('product-input-modal');
}
function publishProduct(e) {
  e.preventDefault(); if (state.adSlots <= 0) return;
  const title = document.getElementById('prod-title').value.trim(), price = document.getElementById('prod-price').value.trim(), cat = document.getElementById('prod-cat').value, desc = document.getElementById('prod-desc').value.trim(), f = document.getElementById('prod-photo');
  const done = (photo) => { state.adSlots--; state.etalase.unshift({ id: 'p' + Date.now(), title, price, cat, desc, photo, sellerName: state.myName, sellerPin: state.activePin }); document.getElementById('prod-title').value = ''; document.getElementById('prod-price').value = ''; document.getElementById('prod-desc').value = ''; f.value = ''; closeModal('product-input-modal'); renderEtalase(); toast('Produk tayang!'); };
  if (f.files?.[0]) compressImageFile(f.files[0], 600, 0.78, done); else done(null);
}
function openSpaceModal() { renderPaymentMethodsForUser(); openModal('space-modal'); }
function renderPaymentMethodsForUser() {
  const box = document.getElementById('user-payment-accounts'); if (!box || !window.PingMeAdmin) return; box.innerHTML = '';
  window.PingMeAdmin.paymentAccounts.filter(a => a.active).forEach(acc => { box.innerHTML += `<div class="bg-slate-950 border border-slate-800 rounded-xl p-2 flex items-center justify-between"><div><div class="font-bold text-emerald-400 text-[11px]">${acc.type}</div><div class="font-mono text-white text-xs">${acc.number}</div><div class="text-[10px] text-slate-400">a.n. ${acc.holder}</div></div><button type="button" onclick="copyTextValue('${acc.number}')" class="bg-slate-800 px-2 py-1 rounded-lg text-[10px] font-bold">Salin</button></div>`; });
}
function submitSpacePayment() {
  const [s, amt, pkg] = document.getElementById('space-pkg').value.split('|');
  const proof = document.getElementById('space-proof-in').value.trim(), acc = window.PingMeAdmin.paymentAccounts.find(a => a.active);
  const ord = window.PingMeAdmin.submitUserOrder(state.activePin, state.myName, pkg, parseInt(s, 10), amt, acc ? `${acc.type} (${acc.number})` : 'Transfer', proof);
  document.getElementById('space-proof-in').value = ''; closeModal('space-modal'); toast(`Konfirmasi ${ord.id} terkirim!`);
}
function deliverAdminApprovalMessage(ord) {
  let adm = state.chats.find(c => c.pin === 'ADMN-0001');
  if (!adm) { adm = { id: 'c-admin', type: 'direct', name: 'Admin Server PingMe', pin: 'ADMN-0001', avatar: 'ADM', color: 'bg-rose-600', sub: 'Official Server', unread: 0, muted: false, blocked: false, messages: [] }; state.chats.unshift(adm); }
  adm.messages.push({ id: 'm' + Date.now(), sender: 'them', text: `✅ Pembayaran ${ord.id} (${ord.pkgName}) diverifikasi! +${ord.slots} Slot aktif.`, extraHtml: `<button onclick="switchTab('market'); openProductInput();" class="mt-1.5 w-full bg-emerald-400 text-slate-950 font-bold py-1 rounded-lg text-[10px]">📝 Input Produk →</button>`, time: 'Baru saja', receipt: 'R' });
  adm.unread = (adm.unread || 0) + 1; persistChats(); renderContacts();
}

function renderChannels() {
  const box = document.getElementById('channel-list'); box.innerHTML = '';
  state.channels.forEach(ch => { box.innerHTML += `<div onclick="document.getElementById('active-ch-title').textContent='${ch.name}'" class="p-2.5 rounded-xl bg-slate-950 border border-slate-800 cursor-pointer"><div class="flex justify-between text-xs font-bold text-indigo-300"><span>${ch.name}</span><span class="text-[10px] text-slate-400">${ch.members}</span></div><p class="text-[11px] text-slate-400 mt-0.5">${ch.desc}</p></div>`; });
  const pBox = document.getElementById('channel-posts'); pBox.innerHTML = '';
  state.channelPosts.forEach(p => { pBox.innerHTML += `<div class="bg-slate-900 p-2 rounded-lg"><span class="font-bold text-emerald-400">${p.author}:</span> ${p.text}</div>`; });
}
function postChannelMsg(e) { e.preventDefault(); const inp = document.getElementById('channel-msg-in'); if (!inp.value.trim()) return; state.channelPosts.push({ author: 'Anon_Node88', text: inp.value.trim() }); inp.value = ''; renderChannels(); }
function runBotCmd(cmd) { const log = document.getElementById('bot-log'); log.innerHTML += `<div class="text-emerald-300 font-mono">&gt; ${cmd}</div><div>${cmd === '/status-server' ? '🟢 Cloud Supabase & E2EE: ONLINE.' : `📢 Kuota Space: ${state.adSlots} Slot.`}</div>`; }
function renderVault() {
  const box = document.getElementById('vault-list'); box.innerHTML = '';
  if (state.vault.length === 0) { box.innerHTML = `<div class="text-center py-6 text-xs text-slate-500">Brankas kosong.</div>`; return; }
  state.vault.forEach(v => { box.innerHTML += `<div class="p-3 rounded-xl bg-slate-950 border border-slate-800 flex items-center justify-between gap-2"><div class="min-w-0"><div class="text-xs font-bold text-white">${v.title}</div><div class="font-mono text-[11px] text-emerald-400 truncate mt-0.5">${v.unlocked ? v.secret : '•••••••••••••••• (AES-256)'}</div></div><button onclick="toggleVaultItem('${v.id}')" class="bg-slate-800 px-2.5 py-1 rounded-lg text-[10px] font-bold text-amber-300">${v.unlocked ? 'Kunci' : 'Buka'}</button></div>`; });
}
function toggleVaultItem(id) { const v = state.vault.find(x => x.id === id); if (v) { v.unlocked = !v.unlocked; renderVault(); } }
function addVaultNote(e) { e.preventDefault(); state.vault.unshift({ id: 'v' + Date.now(), title: document.getElementById('vault-title-in').value.trim(), secret: document.getElementById('vault-input').value.trim(), unlocked: false }); document.getElementById('vault-title-in').value = ''; document.getElementById('vault-input').value = ''; renderVault(); }
function openAIModal() { openModal('ai-modal'); if (window.PingMeAI) window.PingMeAI.render(); }
function handleAskAI(e) { e.preventDefault(); const inp = document.getElementById('ai-question-input'); if (window.PingMeAI && inp.value.trim()) { window.PingMeAI.ask(inp.value); inp.value = ''; } }
function generateBurnerPin() { const p = createRandomPin(); state.burnerPin = p; document.getElementById('burner-display').textContent = p; switchActivePin(p); toast(`Burner PIN ${p} aktif!`); }
function switchActivePin(pin) { state.activePin = pin; document.getElementById('header-pin').textContent = pin; document.getElementById('qr-pin-display').textContent = pin; }
function toggleSeed() { const b = document.getElementById('seed-box'), h = b.classList.toggle('blur-sm'); document.getElementById('seed-btn').textContent = h ? 'Tampilkan' : 'Sembunyikan'; }

// INISIALISASI AWAL
initIdentityUI();
initNotificationSoundPrefsUI();
updateAppBadgeCount();
renderStatuses();
renderContacts();
renderEtalase();
renderChannels();
renderVault();
