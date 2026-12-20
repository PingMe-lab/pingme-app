// ============================================================
// LOGIKA UTAMA APLIKASI PINGME + SUPABASE CLOUD (app.js)
// Mendukung Pesan Video Terverifikasi Server, WebRTC TURN + Frame/Audio Relay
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
let savedStatuses = JSON.parse(localStorage.getItem('pingme_saved_statuses') || '[]');
let secretTapCount = 0;

const DAY_MS = 24 * 60 * 60 * 1000;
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
  // Voice Note state
  vnInterval: null,
  vnSeconds: 0,
  vnRecorder: null,
  vnChunks: [],
  vnStream: null,
  // Camera state
  camStream: null,
  camFacingMode: 'environment',
  camSnapshotData: null,
  // Pending Video Attachment state
  pendingVideoDataUrl: null,
  pendingVideoName: null,
  // Call & Video Call state
  callState: {
    active: false,
    connected: false,
    peerPin: null,
    peerName: '',
    mode: 'Suara',
    timerInterval: null,
    ringInterval: null,
    fallbackTimer: null,
    relayLoop: null,
    videoFrameLoop: null,
    seconds: 0,
    localStream: null,
    remoteStream: null,
    pc: null,
    pendingOffer: null,
    pendingCandidates: [],
    micMuted: false,
    camOff: false,
    loudspeaker: true,
    usingRelay: false,
    audioQueue: [],
    isPlayingChunk: false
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
}

function persistStatuses() {
  try { localStorage.setItem('pingme_saved_statuses', JSON.stringify(state.statuses)); } catch (e) {}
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
  const container = btnEl.closest('div');
  const media = container ? container.querySelector(selector) : null;
  if (!media || !media.src) return toast('File media tidak ditemukan!');
  const a = document.createElement('a');
  a.href = media.src;
  a.download = filename || `PingMe-Media-${Date.now()}`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  toast('Media berhasil disimpan ke perangkat!');
}

function downloadChatImage(btnEl, filename) {
  downloadChatMedia(btnEl, 'img', filename || `PingMe-Img-${Date.now()}.jpg`);
}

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
  const obModal = document.getElementById('onboarding-modal');
  if (obModal) {
    obModal.classList.add('hidden');
    obModal.style.display = 'none';
  }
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

// --- PROFIL & SINKRONISASI FOTO PROFIL KE KONTAK ---
function openProfileModal() {
  document.getElementById('edit-name-in').value = state.myName;
  document.getElementById('edit-bio-in').value = document.getElementById('header-bio').value;
  openModal('profile-modal');
}

function saveBioPreference() {
  const bio = document.getElementById('header-bio').value;
  localStorage.setItem('pingme_user_bio', bio);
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
    if (senderName) {
      c.name = senderName;
      c.avatar = senderName.slice(0, 2).toUpperCase();
    }
    if (photoDataUrl && photoDataUrl.startsWith('data:image')) {
      c.photo = photoDataUrl;
    }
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
  toast('Profil tersimpan & disinkronkan ke kontak!');
}

// --- STATUS 24 JAM ---
function formatStatusTime(createdAt) {
  if (!createdAt) return 'Baru saja';
  const diffMin = Math.floor((Date.now() - createdAt) / 60000);
  if (diffMin < 1) return 'Baru saja';
  if (diffMin < 60) return `${diffMin} mnt lalu`;
  const diffHr = Math.floor(diffMin / 60);
  return `${diffHr} jam lalu`;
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
    const ringStyle = st.isMine
      ? 'p-0.5 bg-gradient-to-tr from-teal-500 to-emerald-500'
      : isUnseen
      ? 'p-[2.5px] bg-gradient-to-tr from-emerald-400 via-teal-300 to-cyan-400 ring-2 ring-emerald-400/50 shadow-md shadow-emerald-500/20'
      : 'p-0.5 bg-slate-700 opacity-75';

    const labelStyle = isUnseen
      ? 'text-[10px] font-bold text-emerald-300 truncate w-full text-center'
      : 'text-[10px] text-slate-400 truncate w-full text-center';

    const unseenDot = isUnseen
      ? `<span class="absolute -top-0.5 -right-0.5 w-3 h-3 rounded-full bg-emerald-400 border-2 border-slate-900"></span>`
      : '';

    const thumb = st.photo
      ? `<img src="${st.photo}" class="w-full h-full object-cover" />`
      : `<span class="text-xs font-bold text-white">${st.author.slice(0, 2).toUpperCase()}</span>`;

    const delBadge = st.isMine
      ? `<span onclick="event.stopPropagation(); deleteStatusById('${st.id}')" title="Hapus Status" class="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-rose-600 text-white text-[10px] font-bold flex items-center justify-center shadow z-10">×</span>`
      : '';

    bar.innerHTML += `
      <div onclick="viewStatus('${st.id}')" class="relative flex flex-col items-center gap-1 shrink-0 max-w-[62px] cursor-pointer">
        ${delBadge}
        ${unseenDot}
        <div class="w-12 h-12 rounded-2xl ${ringStyle} transition-all">
          <div class="w-full h-full rounded-[13px] bg-gradient-to-br ${st.bg} flex items-center justify-center overflow-hidden">${thumb}</div>
        </div>
        <span class="${labelStyle}">${st.isMine ? 'Statusku' : st.author}</span>
      </div>
    `;
  });
}

function deleteStatusById(id) {
  state.statuses = state.statuses.filter(s => s.id !== id);
  persistStatuses();
  renderStatuses();
  if (window.PingMeCloud) {
    const contactPins = state.chats.filter(c => c.type === 'direct').map(c => c.pin);
    window.PingMeCloud.broadcastDeleteStatus(contactPins, id);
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
    const newStatus = {
      id: 'st-' + Date.now(), author: state.myName, pin: state.activePin, text, photo: photoData, bg, privacy, createdAt: Date.now(), isMine: true, seen: true, views: 1
    };
    state.statuses.unshift(newStatus);
    persistStatuses();
    document.getElementById('status-text-in').value = '';
    fileIn.value = '';
    closeModal('status-modal');
    renderStatuses();

    if (window.PingMeCloud) {
      const contactPins = state.chats.filter(c => c.type === 'direct' && !c.blocked).map(c => c.pin);
      window.PingMeCloud.broadcastStatusToContacts(contactPins, newStatus);
    }
    toast('Status 24 jam diposting & dibagikan ke kontak!');
  };

  if (fileIn.files && fileIn.files[0]) {
    compressImageFile(fileIn.files[0], 600, 0.75, finalize);
  } else {
    finalize(null);
  }
}

window.receiveRemoteStatus = function(senderPin, senderName, payloadJson) {
  const contact = state.chats.find(c => c.pin === senderPin);
  if (!contact || contact.blocked) return;

  try {
    const data = JSON.parse(payloadJson);
    if (!data || !data.id) return;
    state.statuses = state.statuses.filter(s => s.id !== data.id);
    state.statuses.unshift({
      id: data.id,
      author: contact.name || senderName || senderPin,
      pin: senderPin,
      text: data.text,
      photo: data.photo || null,
      bg: data.bg || 'from-indigo-600 to-purple-800',
      privacy: data.privacy || 'Kontak PIN',
      createdAt: data.createdAt || Date.now(),
      isMine: false,
      seen: false,
      views: 1
    });
    persistStatuses();
    renderStatuses();
    if (!contact.muted) toast(`⭕ Status baru dari ${contact.name}`);
  } catch (err) {
    console.error('Gagal memproses status masuk:', err);
  }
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

  if (!st.seen) {
    st.seen = true;
    persistStatuses();
    renderStatuses();
  }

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

  const quoteCardHtml = `
    <div class="mt-1.5 p-2 rounded-xl bg-black/25 border-l-4 border-emerald-300 text-[11px] space-y-1.5">
      <div class="text-[9px] font-bold uppercase tracking-wider text-emerald-200">⭕ Mengomentari Status ${st.author}</div>
      ${st.photo ? `<img src="${st.photo}" class="max-h-28 rounded-lg object-cover shadow" />` : ''}
      <div class="italic text-white/90">"${st.text}"</div>
    </div>
  `;

  pushMessage({ text: replyTxt, extraHtml: quoteCardHtml });
}

// --- KONTAK, GRUP & TERIMA PESAN REAL-TIME SUPABASE ---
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
    return;
  }

  filtered.forEach(c => {
    const last = c.messages[c.messages.length - 1];
    const lockBadge = c.type === 'group' && c.password ? '🔐 ' : '';
    const statusIcons = `${c.muted ? '🔕 ' : ''}${c.blocked ? '🚫 ' : ''}`;
    const avatarInner = c.photo && !c.blocked
      ? `<img src="${c.photo}" class="w-full h-full object-cover" />`
      : c.avatar;
    const d = document.createElement('div');
    d.onclick = () => openChatRoom(c.id);
    d.className = 'flex items-center justify-between p-2.5 rounded-2xl bg-slate-950 border border-slate-800 hover:border-emerald-500/50 cursor-pointer';
    d.innerHTML = `
      <div class="flex items-center gap-2.5 min-w-0">
        <div class="w-10 h-10 rounded-xl ${c.blocked ? 'bg-slate-700' : c.color} flex items-center justify-center font-bold text-xs shrink-0 text-white overflow-hidden">${avatarInner}</div>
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
  c.messages.push({
    id: 'm-' + row.id,
    sender: 'them',
    text: row.text,
    isPing: row.is_ping,
    extraHtml: row.extra_html || '',
    time: t,
    receipt: 'R'
  });

  if (row.is_ping && !c.muted) {
    const sh = document.getElementById('app-shell');
    sh.classList.remove('animate-ping-shake');
    void sh.offsetWidth;
    sh.classList.add('animate-ping-shake');
    toast(`📳 PING!!! dari ${c.name} (${c.pin})`);
  } else if (state.activeChatId !== c.id && !c.muted) {
    toast(`💬 Pesan baru dari ${c.name}`);
  }

  if (state.activeChatId === c.id) {
    renderMessages();
  } else {
    c.unread = (c.unread || 0) + 1;
    renderContacts();
  }
  persistChats();
};

// --- SINKRONISASI GRUP MASUK & PESAN GRUP REAL-TIME ---
window.receiveRemoteGroupSync = function(senderPin, payloadJson) {
  try {
    const data = JSON.parse(payloadJson);
    if (!data || !data.pin || !Array.isArray(data.members)) return;
    const myPin = state.activePin;
    const myMemberEntry = data.members.find(m => m.pin === myPin);
    if (!myMemberEntry) return;

    let grp = state.chats.find(c => c.type === 'group' && c.pin === data.pin);
    const isNewGroupForMe = !grp;

    if (!grp) {
      grp = {
        id: 'g-' + data.pin + '-' + Date.now(),
        type: 'group',
        pin: data.pin,
        avatar: 'GR',
        unread: 1,
        muted: false,
        blocked: false,
        messages: [
          {
            id: 'm-sys-' + Date.now(),
            sender: 'them',
            senderName: 'Sistem Grup',
            text: `Anda ditambahkan ke "${data.name}" (${data.members.length} anggota).`,
            time: new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }),
            receipt: 'R'
          }
        ]
      };
      state.chats.unshift(grp);
    }

    grp.name = data.name;
    if (data.photo !== undefined) grp.photo = data.photo;
    grp.inviteCode = data.inviteCode || grp.inviteCode;
    grp.color = data.color || 'bg-indigo-600';
    grp.password = data.password || '';
    grp.onlyAdminAdd = !!data.onlyAdminAdd;
    grp.onlyAdminMsg = !!data.onlyAdminMsg;
    grp.members = data.members;
    grp.iAmAdmin = !!myMemberEntry.isAdmin;
    grp.sub = `${grp.members.length} Anggota • ${grp.password ? 'Terkunci Sandi' : 'Grup Terbuka'}`;

    persistChats();
    renderContacts();

    if (state.activeChatId === grp.id) {
      document.getElementById('room-name').textContent = grp.name;
      document.getElementById('room-sub').textContent = grp.sub;
      updateRoomHeaderAvatar(grp);
      applyGroupPermissionsUI(grp);
    } else if (isNewGroupForMe) {
      toast(`👥 Anda ditambahkan ke ${grp.name}!`);
    }
  } catch (err) {
    console.error('Gagal sinkronisasi grup masuk:', err);
  }
};

window.receiveRemoteGroupMessage = function(senderPin, payloadJson) {
  try {
    const data = JSON.parse(payloadJson);
    if (!data || !data.groupPin) return;
    let grp = state.chats.find(c => c.type === 'group' && c.pin === data.groupPin);
    if (!grp) {
      grp = {
        id: 'g-' + data.groupPin + '-' + Date.now(),
        type: 'group',
        name: data.groupName || `Grup (${data.groupPin})`,
        pin: data.groupPin,
        photo: data.groupPhoto || null,
        avatar: 'GR',
        color: 'bg-indigo-600',
        sub: 'Grup Terhubung',
        unread: 0,
        muted: false,
        blocked: false,
        password: '',
        onlyAdminAdd: false,
        onlyAdminMsg: false,
        iAmAdmin: false,
        members: [{ pin: senderPin, name: data.senderName || senderPin, photo: data.senderPhoto || null, isAdmin: true }, { pin: state.activePin, name: state.myName, photo: state.myPhoto || null, isAdmin: false }],
        messages: []
      };
      state.chats.unshift(grp);
    }
    if (grp.blocked) return;

    if (data.senderPhoto && Array.isArray(grp.members)) {
      const mem = grp.members.find(m => m.pin === senderPin);
      if (mem) {
        mem.photo = data.senderPhoto;
        if (data.senderName) mem.name = data.senderName;
      }
    }

    const t = new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
    grp.messages.push({
      id: 'gm-' + Date.now(),
      sender: 'them',
      senderPin: senderPin,
      senderName: data.senderName || senderPin,
      senderPhoto: data.senderPhoto || null,
      text: data.text,
      extraHtml: data.extraHtml || '',
      time: t,
      receipt: 'R'
    });

    if (state.activeChatId === grp.id) {
      renderMessages();
    } else {
      grp.unread = (grp.unread || 0) + 1;
      renderContacts();
      if (!grp.muted) toast(`👥 ${grp.name}: ${data.senderName}`);
    }
    persistChats();
  } catch (err) {
    console.error('Gagal menerima pesan grup:', err);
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
    const pass = prompt(`Grup "${c.name}" dikunci sandi. Masukkan kata sandi:`);
    if (pass !== c.password) return toast('Kata sandi grup salah!');
  }

  state.activeChatId = id;
  c.unread = 0;
  persistChats();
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
      <button onclick="startCall('Suara')" class="bg-slate-800 hover:bg-slate-700 px-2 py-1 rounded-lg text-xs" title="Panggilan Suara">📞</button>
      <button onclick="startCall('Video')" class="bg-slate-800 hover:bg-slate-700 px-2 py-1 rounded-lg text-xs" title="Video Call">📹</button>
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
// MESIN SUARA & VIDEO CALL (WEBRTC TURN + FAST AUDIO & VIDEO FRAME RELAY)
// ============================================================
const RTC_CONFIG = {
  iceCandidatePoolSize: 6,
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
    { urls: 'stun:stun.relay.metered.ca:80' },
    {
      urls: 'turn:global.relay.metered.ca:80',
      username: 'e8dd65b92f62d3e365b807c9',
      credential: '3k88n288+B2tC8/S'
    },
    {
      urls: 'turn:global.relay.metered.ca:80?transport=tcp',
      username: 'e8dd65b92f62d3e365b807c9',
      credential: '3k88n288+B2tC8/S'
    },
    {
      urls: 'turn:global.relay.metered.ca:443',
      username: 'e8dd65b92f62d3e365b807c9',
      credential: '3k88n288+B2tC8/S'
    }
  ]
};

function playSpeakerTestTone() {
  unlockCallAudioElement();
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    const ctx = new AudioCtx();
    if (ctx.state === 'suspended') ctx.resume();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(523.25, ctx.currentTime);
    osc.frequency.setValueAtTime(659.25, ctx.currentTime + 0.12);
    gain.gain.setValueAtTime(0.3, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.35);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.35);
    toast('🔔 Speaker HP aktif!');
  } catch (e) {
    toast('Gagal memutar nada uji speaker.');
  }
}

async function retryCallMicPermission() {
  const banner = document.getElementById('call-perm-banner');
  const stream = await prepareLocalCallMedia(state.callState.mode);
  if (stream) {
    if (banner) banner.classList.add('hidden');
    toast('✅ Izin Mikrofon/Kamera aktif!');
    if (state.callState.pc) {
      stream.getTracks().forEach(t => state.callState.pc.addTrack(t, stream));
    }
    if (state.callState.connected && !state.callState.usingRelay) {
      startAudioRelayFallback();
    }
  }
}

function unlockCallAudioElement() {
  const remoteAud = document.getElementById('call-remote-audio');
  if (!remoteAud) return;
  remoteAud.muted = false;
  remoteAud.volume = state.callState.loudspeaker ? 1.0 : 0.45;
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    const ctx = new AudioCtx();
    if (ctx.state === 'suspended') ctx.resume();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    gain.gain.value = 0.001;
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.04);
  } catch (e) {}
}

function startRingTone(isIncoming) {
  stopRingTone();
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    const ctx = new AudioCtx();
    state.callState.ringInterval = setInterval(() => {
      if (ctx.state === 'suspended') ctx.resume();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(isIncoming ? 587.33 : 440, ctx.currentTime);
      gain.gain.setValueAtTime(0.14, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.4);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.4);
    }, isIncoming ? 1300 : 2000);
  } catch (e) {}
}

function stopRingTone() {
  if (state.callState.ringInterval) {
    clearInterval(state.callState.ringInterval);
    state.callState.ringInterval = null;
  }
}

function startCallTimer() {
  stopRingTone();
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

// Jalur Cadangan Otomatis: Suara Cepat (350ms) + Frame Video Lawan Bicara
function startAudioRelayFallback() {
  if (state.callState.usingRelay || !state.callState.active) return;
  if (!state.callState.localStream) {
    document.getElementById('call-perm-banner')?.classList.remove('hidden');
    return;
  }
  state.callState.usingRelay = true;
  document.getElementById('call-status-badge').textContent = `🟢 Terhubung (Cloud Stream)`;

  const audioTracks = state.callState.localStream.getAudioTracks();
  if (audioTracks.length > 0) {
    const audioOnlyStream = new MediaStream(audioTracks);
    const recordSlice = () => {
      if (!state.callState.active || !state.callState.usingRelay) return;
      if (state.callState.micMuted) {
        state.callState.relayLoop = setTimeout(recordSlice, 350);
        return;
      }
      try {
        const options = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
          ? { mimeType: 'audio/webm;codecs=opus', audioBitsPerSecond: 14000 }
          : { audioBitsPerSecond: 14000 };
        const rec = new MediaRecorder(audioOnlyStream, options);
        const chunks = [];
        rec.ondataavailable = ev => { if (ev.data && ev.data.size > 0) chunks.push(ev.data); };
        rec.onstop = () => {
          if (chunks.length > 0 && state.callState.active && window.PingMeCloud) {
            const blob = new Blob(chunks, { type: rec.mimeType || 'audio/webm' });
            const reader = new FileReader();
            reader.onloadend = () => {
              window.PingMeCloud.sendCallSignal(state.callState.peerPin, 'audio_chunk', state.callState.mode, { audio: reader.result });
            };
            reader.readAsDataURL(blob);
          }
          if (state.callState.active && state.callState.usingRelay) {
            state.callState.relayLoop = setTimeout(recordSlice, 15);
          }
        };
        rec.start();
        setTimeout(() => { if (rec.state !== 'inactive') rec.stop(); }, 350);
      } catch (e) {}
    };
    recordSlice();
  }

  // Jika mode Video Call & P2P terblokir, kirimkan cuplikan video lawan bicara tiap 650ms
  if (state.callState.mode === 'Video') {
    const localVid = document.getElementById('call-local-video');
    const frameCanvas = document.createElement('canvas');
    frameCanvas.width = 240;
    frameCanvas.height = 180;
    const fCtx = frameCanvas.getContext('2d');

    state.callState.videoFrameLoop = setInterval(() => {
      if (!state.callState.active || !state.callState.usingRelay || state.callState.camOff) return;
      if (localVid && localVid.videoWidth > 0 && window.PingMeCloud) {
        fCtx.drawImage(localVid, 0, 0, 240, 180);
        const frameJpeg = frameCanvas.toDataURL('image/jpeg', 0.45);
        window.PingMeCloud.sendCallSignal(state.callState.peerPin, 'video_frame', 'Video', { frame: frameJpeg });
      }
    }, 650);
  }
}

function renderIncomingVideoFrame(frameDataUrl) {
  const stage = document.getElementById('call-video-stage');
  if (!stage || !frameDataUrl) return;
  let fallbackImg = document.getElementById('call-remote-fallback-img');
  if (!fallbackImg) {
    fallbackImg = document.createElement('img');
    fallbackImg.id = 'call-remote-fallback-img';
    fallbackImg.className = 'w-full h-full object-cover';
    stage.insertBefore(fallbackImg, stage.firstChild);
  }
  document.getElementById('call-remote-video')?.classList.add('hidden');
  fallbackImg.src = frameDataUrl;
}

function processIncomingAudioQueue() {
  if (state.callState.isPlayingChunk || !state.callState.active) return;
  if (state.callState.audioQueue.length === 0) return;
  if (state.callState.audioQueue.length > 2) {
    state.callState.audioQueue.splice(0, state.callState.audioQueue.length - 1);
  }
  const nextDataUrl = state.callState.audioQueue.shift();
  state.callState.isPlayingChunk = true;
  const aud = new Audio(nextDataUrl);
  aud.volume = state.callState.loudspeaker ? 1.0 : 0.45;
  aud.onended = () => {
    state.callState.isPlayingChunk = false;
    processIncomingAudioQueue();
  };
  aud.onerror = () => {
    state.callState.isPlayingChunk = false;
    processIncomingAudioQueue();
  };
  aud.play().catch(() => {
    state.callState.isPlayingChunk = false;
  });
}

function playIncomingAudioChunk(dataUrl) {
  if (!dataUrl || !state.callState.active) return;
  state.callState.audioQueue.push(dataUrl);
  processIncomingAudioQueue();
}

function cleanupWebRTC() {
  stopRingTone();
  clearTimeout(state.callState.fallbackTimer);
  clearTimeout(state.callState.relayLoop);
  clearInterval(state.callState.videoFrameLoop);
  state.callState.usingRelay = false;
  state.callState.connected = false;
  state.callState.audioQueue = [];
  state.callState.isPlayingChunk = false;
  document.getElementById('call-perm-banner')?.classList.add('hidden');
  document.getElementById('call-remote-fallback-img')?.remove();
  document.getElementById('call-remote-video')?.classList.remove('hidden');

  if (state.callState.pc) {
    try { state.callState.pc.close(); } catch (e) {}
    state.callState.pc = null;
  }
  if (state.callState.localStream) {
    state.callState.localStream.getTracks().forEach(t => t.stop());
    state.callState.localStream = null;
  }
  state.callState.remoteStream = null;
  state.callState.pendingOffer = null;
  state.callState.pendingCandidates = [];

  const localVid = document.getElementById('call-local-video');
  const remoteVid = document.getElementById('call-remote-video');
  const remoteAud = document.getElementById('call-remote-audio');
  if (localVid) localVid.srcObject = null;
  if (remoteVid) remoteVid.srcObject = null;
  if (remoteAud) remoteAud.srcObject = null;
}

async function applyLoudspeakerOutput() {
  const remoteAud = document.getElementById('call-remote-audio');
  const remoteVid = document.getElementById('call-remote-video');
  const isLoud = state.callState.loudspeaker;
  const vol = isLoud ? 1.0 : 0.45;

  if (remoteAud) {
    remoteAud.volume = vol;
    remoteAud.muted = false;
    remoteAud.play().catch(() => {});
  }
  if (remoteVid) {
    remoteVid.volume = vol;
    remoteVid.muted = false;
    remoteVid.play().catch(() => {});
  }

  if (isLoud && navigator.mediaDevices && navigator.mediaDevices.enumerateDevices && remoteAud && typeof remoteAud.setSinkId === 'function') {
    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      const speaker = devices.find(d => d.kind === 'audiooutput' && /speaker|loudspeaker|default/i.test(d.label));
      if (speaker) {
        await remoteAud.setSinkId(speaker.deviceId);
        if (remoteVid && typeof remoteVid.setSinkId === 'function') {
          await remoteVid.setSinkId(speaker.deviceId);
        }
      }
    } catch (e) {}
  }

  const btn = document.getElementById('btn-call-speaker');
  if (btn) {
    btn.className = isLoud
      ? 'px-3 py-2.5 rounded-2xl bg-emerald-500/20 border border-emerald-500 text-xs font-bold text-emerald-300 flex items-center gap-1'
      : 'px-3 py-2.5 rounded-2xl bg-slate-800 border border-slate-700 text-xs font-bold text-slate-300 flex items-center gap-1';
    btn.innerHTML = isLoud ? '🔊<span>Loudspeaker</span>' : '🔈<span>Earpiece</span>';
  }
}

async function toggleCallLoudspeaker() {
  state.callState.loudspeaker = !state.callState.loudspeaker;
  await applyLoudspeakerOutput();
  toast(state.callState.loudspeaker ? '🔊 Mode Loudspeaker Aktif (Volume 100%)' : '🔈 Mode Earpiece (Volume Normal)');
}

async function prepareLocalCallMedia(mode) {
  const avatarBox = document.getElementById('call-voice-avatar');
  const videoStage = document.getElementById('call-video-stage');
  const camBtn = document.getElementById('btn-call-cam');
  const permBanner = document.getElementById('call-perm-banner');

  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    if (permBanner) permBanner.classList.remove('hidden');
    toast('Browser ini tidak mendukung akses mikrofon langsung.');
    return null;
  }

  if (mode === 'Video') {
    avatarBox.classList.add('hidden');
    videoStage.classList.remove('hidden');
    camBtn.classList.remove('hidden');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user', width: { ideal: 480 }, height: { ideal: 360 } },
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true }
      });
      state.callState.localStream = stream;
      document.getElementById('call-local-video').srcObject = stream;
      if (permBanner) permBanner.classList.add('hidden');
      return stream;
    } catch (err) {
      if (permBanner) permBanner.classList.remove('hidden');
      toast('⚠️ Izin Kamera/Mic ditolak oleh browser HP!');
      return null;
    }
  } else {
    videoStage.classList.add('hidden');
    camBtn.classList.add('hidden');
    avatarBox.classList.remove('hidden');
    avatarBox.textContent = '📞';
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
        video: false
      });
      state.callState.localStream = stream;
      if (permBanner) permBanner.classList.add('hidden');
      return stream;
    } catch (err) {
      if (permBanner) permBanner.classList.remove('hidden');
      toast('⚠️ Izin Mikrofon ditolak oleh browser HP!');
      return null;
    }
  }
}

function createPeerConnection(peerPin, mode) {
  const pc = new RTCPeerConnection(RTC_CONFIG);
  state.callState.pc = pc;

  if (state.callState.localStream) {
    state.callState.localStream.getTracks().forEach(track => {
      pc.addTrack(track, state.callState.localStream);
    });
  }

  pc.ontrack = (event) => {
    const [remoteStream] = event.streams;
    if (!remoteStream) return;
    state.callState.remoteStream = remoteStream;
    state.callState.connected = true;
    clearTimeout(state.callState.fallbackTimer);
    clearInterval(state.callState.videoFrameLoop);
    state.callState.usingRelay = false;

    const remoteAud = document.getElementById('call-remote-audio');
    if (remoteAud) {
      remoteAud.srcObject = remoteStream;
      remoteAud.play().catch(() => {});
    }

    if (mode === 'Video') {
      document.getElementById('call-voice-avatar')?.classList.add('hidden');
      document.getElementById('call-video-stage')?.classList.remove('hidden');
      document.getElementById('call-remote-fallback-img')?.remove();
      const remoteVid = document.getElementById('call-remote-video');
      if (remoteVid) {
        remoteVid.classList.remove('hidden');
        remoteVid.srcObject = remoteStream;
        remoteVid.play().catch(() => {});
      }
    }
    document.getElementById('call-status-badge').textContent = `🟢 P2P Direct Terhubung`;
    applyLoudspeakerOutput();
  };

  pc.onicecandidate = (event) => {
    if (event.candidate && window.PingMeCloud) {
      window.PingMeCloud.sendCallSignal(peerPin, 'ice', mode, { candidate: event.candidate });
    }
  };

  pc.onconnectionstatechange = () => {
    if (pc.connectionState === 'connected') {
      state.callState.connected = true;
      clearTimeout(state.callState.fallbackTimer);
      document.getElementById('call-status-badge').textContent = `🟢 P2P Direct Terhubung`;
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
  if (c.blocked) return toast('Buka blokir kontak ini terlebih dahulu.');

  cleanupWebRTC();
  unlockCallAudioElement();
  state.callState.active = true;
  state.callState.peerPin = c.pin;
  state.callState.peerName = c.name;
  state.callState.mode = mode;
  state.callState.micMuted = false;
  state.callState.camOff = false;
  state.callState.loudspeaker = true;

  document.getElementById('call-status-badge').textContent = 'Memanggil Perangkat Lawan...';
  document.getElementById('call-target-name').textContent = `${c.name} (${c.pin})`;
  document.getElementById('call-type-label').textContent = `WebRTC ${mode} Call • TURN + E2EE`;
  document.getElementById('call-timer-display').textContent = 'Berdering...';
  document.getElementById('call-controls-outgoing').classList.remove('hidden');
  document.getElementById('call-controls-incoming').classList.add('hidden');
  applyLoudspeakerOutput();

  openModal('call-modal');
  startRingTone(false);

  await prepareLocalCallMedia(mode);
  const pc = createPeerConnection(c.pin, mode);
  const offer = await pc.createOffer({ offerToReceiveAudio: true, offerToReceiveVideo: mode === 'Video' });
  await pc.setLocalDescription(offer);

  if (window.PingMeCloud) {
    window.PingMeCloud.sendCallSignal(c.pin, 'ring', mode, { sdp: pc.localDescription });
  }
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
      startRingTone(true);
      toast(`📲 Panggilan ${state.callState.mode} masuk dari ${displayName}!`);
    } else if (data.action === 'accept') {
      if (state.callState.active && state.callState.peerPin === senderPin && state.callState.pc) {
        if (data.sdp) {
          await state.callState.pc.setRemoteDescription(new RTCSessionDescription(data.sdp));
          for (const cand of state.callState.pendingCandidates) {
            await state.callState.pc.addIceCandidate(new RTCIceCandidate(cand)).catch(() => {});
          }
          state.callState.pendingCandidates = [];
        }
        document.getElementById('call-status-badge').textContent = `🟢 Menyambungkan ${state.callState.mode}...`;
        startCallTimer();
        applyLoudspeakerOutput();
        state.callState.fallbackTimer = setTimeout(() => {
          if (!state.callState.connected) startAudioRelayFallback();
        }, 2500);
        toast(`${displayName} menerima panggilan!`);
      }
    } else if (data.action === 'ice') {
      if (state.callState.active && state.callState.peerPin === senderPin && data.candidate) {
        if (state.callState.pc && state.callState.pc.remoteDescription) {
          await state.callState.pc.addIceCandidate(new RTCIceCandidate(data.candidate)).catch(() => {});
        } else {
          state.callState.pendingCandidates.push(data.candidate);
        }
      }
    } else if (data.action === 'audio_chunk') {
      if (state.callState.active && state.callState.peerPin === senderPin && data.audio) {
        playIncomingAudioChunk(data.audio);
      }
    } else if (data.action === 'video_frame') {
      if (state.callState.active && state.callState.peerPin === senderPin && data.frame) {
        renderIncomingVideoFrame(data.frame);
      }
    } else if (data.action === 'reject') {
      if (state.callState.active && state.callState.peerPin === senderPin) {
        toast(`${displayName} menolak panggilan.`);
        endActiveCall(false);
      }
    } else if (data.action === 'end') {
      if (state.callState.active && state.callState.peerPin === senderPin) {
        toast(`Panggilan dengan ${displayName} berakhir.`);
        endActiveCall(false);
      }
    }
  } catch (err) {
    console.error('Call signal error:', err);
  }
};

async function acceptIncomingCall() {
  stopRingTone();
  unlockCallAudioElement();
  const peerPin = state.callState.peerPin;
  const mode = state.callState.mode;
  const offerSdp = state.callState.pendingOffer;

  document.getElementById('call-status-badge').textContent = `🟢 Menyambungkan ${mode}...`;
  document.getElementById('call-controls-incoming').classList.add('hidden');
  document.getElementById('call-controls-outgoing').classList.remove('hidden');
  applyLoudspeakerOutput();

  await prepareLocalCallMedia(mode);
  const pc = createPeerConnection(peerPin, mode);

  if (offerSdp) {
    await pc.setRemoteDescription(new RTCSessionDescription(offerSdp));
    for (const cand of state.callState.pendingCandidates) {
      await pc.addIceCandidate(new RTCIceCandidate(cand)).catch(() => {});
    }
    state.callState.pendingCandidates = [];

    const answer = await pc.createAnswer();
    await pc.setLocalDescription(answer);

    if (window.PingMeCloud) {
      window.PingMeCloud.sendCallSignal(peerPin, 'accept', mode, { sdp: pc.localDescription });
    }
  } else if (window.PingMeCloud) {
    window.PingMeCloud.sendCallSignal(peerPin, 'accept', mode);
  }

  startCallTimer();
  state.callState.fallbackTimer = setTimeout(() => {
    if (!state.callState.connected) startAudioRelayFallback();
  }, 2500);
}

function rejectIncomingCall() {
  if (window.PingMeCloud && state.callState.peerPin) {
    window.PingMeCloud.sendCallSignal(state.callState.peerPin, 'reject', state.callState.mode);
  }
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

  if (notifyPeer && peerPin && window.PingMeCloud) {
    window.PingMeCloud.sendCallSignal(peerPin, 'end', mode);
  }

  const c = state.chats.find(x => x.pin === peerPin);
  if (c && notifyPeer) {
    const t = new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
    c.messages.push({
      id: 'm-call-' + Date.now(),
      sender: 'me',
      text: `${mode === 'Video' ? '📹' : '📞'} Panggilan ${mode} (${dur.includes(':') ? dur : 'Selesai'})`,
      time: t,
      receipt: 'R'
    });
    persistChats();
    if (state.activeChatId === c.id) renderMessages();
  }
}

function toggleCallMicMute() {
  state.callState.micMuted = !state.callState.micMuted;
  if (state.callState.localStream) {
    state.callState.localStream.getAudioTracks().forEach(t => { t.enabled = !state.callState.micMuted; });
  }
  const btn = document.getElementById('btn-call-mute');
  if (btn) btn.innerHTML = state.callState.micMuted ? '🔇<span>Muted</span>' : '🎙️<span>Mic</span>';
  toast(state.callState.micMuted ? 'Mikrofon dibisukan' : 'Mikrofon aktif');
}

function toggleCallCam() {
  state.callState.camOff = !state.callState.camOff;
  if (state.callState.localStream) {
    state.callState.localStream.getVideoTracks().forEach(t => { t.enabled = !state.callState.camOff; });
  }
  const btn = document.getElementById('btn-call-cam');
  if (btn) btn.innerHTML = state.callState.camOff ? '🚫<span>Cam Off</span>' : '📷<span>Kamera</span>';
  toast(state.callState.camOff ? 'Kamera dimatikan' : 'Kamera diaktifkan');
}

// --- KAMERA LANGSUNG ---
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
    const stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: state.camFacingMode },
      audio: false
    });
    state.camStream = stream;
    const vid = document.getElementById('camera-video');
    vid.srcObject = stream;
  } catch (err) {
    toast('Kamera browser diblokir — silakan gunakan tombol "Kamera Bawaan HP".');
  }
}

function stopCameraStream() {
  if (state.camStream) {
    state.camStream.getTracks().forEach(t => t.stop());
    state.camStream = null;
  }
}

async function switchCameraFacing() {
  state.camFacingMode = state.camFacingMode === 'environment' ? 'user' : 'environment';
  await startCameraPreview();
}

function captureCameraSnapshot() {
  const vid = document.getElementById('camera-video');
  const canvas = document.getElementById('camera-canvas');
  if (!vid || !vid.videoWidth) {
    return toast('Kamera belum siap, coba tombol "Kamera Bawaan HP".');
  }
  const maxDim = 800;
  const scale = Math.min(maxDim / vid.videoWidth, maxDim / vid.videoHeight, 1);
  canvas.width = vid.videoWidth * scale;
  canvas.height = vid.videoHeight * scale;
  canvas.getContext('2d').drawImage(vid, 0, 0, canvas.width, canvas.height);

  state.camSnapshotData = canvas.toDataURL('image/jpeg', 0.8);
  const prev = document.getElementById('camera-preview-img');
  prev.src = state.camSnapshotData;
  vid.classList.add('hidden');
  prev.classList.remove('hidden');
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
    document.getElementById('camera-video').classList.add('hidden');
    prev.classList.remove('hidden');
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
    extraHtml: `<img src="${imgData}" onclick="downloadChatImage(this, '${fname}')" title="Klik untuk simpan foto" class="mt-1.5 rounded-xl max-h-48 object-cover cursor-pointer" /><button onclick="downloadChatImage(this, '${fname}')" class="mt-1.5 w-full bg-black/30 hover:bg-black/50 px-2.5 py-1 rounded-lg text-[10px] font-bold flex items-center justify-center gap-1">⬇ Simpan Gambar</button>`
  });
}

function closeCameraTool() {
  stopCameraStream();
  closeModal('camera-modal');
}

// --- VOICE NOTE AUDIO ASLI ---
async function startVoiceNote() {
  state.vnSeconds = 0;
  state.vnChunks = [];
  document.getElementById('vn-timer').textContent = '00:00';
  document.getElementById('vn-bar').classList.remove('hidden');

  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    state.vnStream = stream;
    const recorder = new MediaRecorder(stream);
    state.vnRecorder = recorder;
    recorder.ondataavailable = (ev) => {
      if (ev.data && ev.data.size > 0) state.vnChunks.push(ev.data);
    };
    recorder.start();
  } catch (err) {
    state.vnRecorder = null;
    toast('Izin mikrofon diblokir — merekam mode simulasi.');
  }

  state.vnInterval = setInterval(() => {
    state.vnSeconds++;
    const s = String(state.vnSeconds % 60).padStart(2, '0');
    const m = String(Math.floor(state.vnSeconds / 60)).padStart(2, '0');
    document.getElementById('vn-timer').textContent = `${m}:${s}`;
  }, 1000);
}

function stopVoiceNote(send) {
  clearInterval(state.vnInterval);
  document.getElementById('vn-bar').classList.add('hidden');
  const dur = document.getElementById('vn-timer').textContent;

  if (state.vnRecorder && state.vnRecorder.state !== 'inactive') {
    state.vnRecorder.onstop = () => {
      if (state.vnStream) {
        state.vnStream.getTracks().forEach(t => t.stop());
        state.vnStream = null;
      }
      if (!send) return;
      const blob = new Blob(state.vnChunks, { type: 'audio/webm' });
      const reader = new FileReader();
      reader.onloadend = () => {
        const audioDataUrl = reader.result;
        pushMessage({
          text: `🎙️ Pesan Suara (${dur})`,
          extraHtml: `<audio controls src="${audioDataUrl}" class="mt-1.5 w-full h-8 rounded-lg"></audio>`
        });
      };
      reader.readAsDataURL(blob);
    };
    state.vnRecorder.stop();
  } else if (send) {
    pushMessage({
      text: `🎙️ Pesan Suara (${dur})`,
      extraHtml: `<button onclick="toast('Memutar Voice Note (${dur})...')" class="mt-1.5 w-full bg-black/25 px-2.5 py-1 rounded-lg text-[10px] font-bold flex items-center justify-between"><span>▶ Putar Audio</span><span>${dur}</span></button>`
    });
  }
}

// --- RENDER PESAN ---
function resolveGroupSenderPhoto(c, m) {
  if (m.senderPhoto) return m.senderPhoto;
  if (m.senderPin) {
    const mem = c.members?.find(x => x.pin === m.senderPin);
    if (mem && mem.photo) return mem.photo;
    const contact = state.chats.find(x => x.pin === m.senderPin);
    if (contact && contact.photo) return contact.photo;
  }
  const byName = c.members?.find(x => x.name === m.senderName);
  return byName ? byName.photo : null;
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
      let incomingAvatarHtml = '';
      if (!me) {
        if (c.type === 'group') {
          const sPhoto = resolveGroupSenderPhoto(c, m);
          const initials = (m.senderName || 'AG').slice(0, 2).toUpperCase();
          incomingAvatarHtml = `
            <div class="w-7 h-7 rounded-xl bg-indigo-600 flex items-center justify-center font-bold text-[10px] text-white shrink-0 overflow-hidden shadow">
              ${sPhoto ? `<img src="${sPhoto}" class="w-full h-full object-cover" />` : initials}
            </div>
          `;
        } else {
          const dPhoto = c.photo;
          const dInitials = (c.avatar || c.name || 'PM').slice(0, 2).toUpperCase();
          incomingAvatarHtml = `
            <div class="w-7 h-7 rounded-xl ${c.color || 'bg-emerald-600'} flex items-center justify-center font-bold text-[10px] text-white shrink-0 overflow-hidden shadow">
              ${dPhoto ? `<img src="${dPhoto}" class="w-full h-full object-cover" />` : dInitials}
            </div>
          `;
        }
      }

      const senderTag = !me
        ? `<div class="text-[10px] font-bold ${c.type === 'group' ? 'text-amber-300' : 'text-emerald-300'} mb-0.5">${c.type === 'group' ? (m.senderName || 'Anggota') : c.name}</div>`
        : '';

      let extra = m.extraHtml || '';
      if (extra.includes('<img') && !extra.includes('downloadChatImage') && !extra.includes('Mengomentari Status')) {
        extra += `<button onclick="downloadChatImage(this, 'PingMe-Img-${m.id}.jpg')" class="mt-1.5 w-full bg-black/30 hover:bg-black/50 px-2.5 py-1 rounded-lg text-[10px] font-bold flex items-center justify-center gap-1">⬇ Simpan Gambar</button>`;
      }
      row.innerHTML = `
        ${incomingAvatarHtml}
        <div class="relative group max-w-[78%] px-3 py-2 rounded-2xl text-xs ${me ? 'bg-emerald-600 text-white' : 'bg-slate-800 text-slate-100'}">
          <button onclick="toggleMsgMenu('${m.id}')" class="float-right ml-2 text-[10px] opacity-75 hover:opacity-100 font-bold">▾</button>
          ${senderTag}
          <div>${m.text} ${m.edited ? '<span class="text-[9px] opacity-75">(diedit)</span>' : ''}</div>
          ${extra}
          <div class="text-[9px] opacity-75 text-right mt-1">${m.time} ${me ? `[${m.receipt || 'D'}]` : ''}</div>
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
    msg.receipt = ok ? 'R' : '⚠️ Gagal';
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
  } else {
    msg.receipt = 'R';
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

function toggleAttachDrawer() { document.getElementById('attach-drawer').classList.toggle('hidden'); }

function openAttachTool(type) {
  toggleAttachDrawer();
  const title = document.getElementById('attach-tool-title');
  const body = document.getElementById('attach-tool-body');
  if (type === 'image') {
    title.textContent = '🖼️ Pilih Gambar dari Galeri';
    body.innerHTML = `<input type="file" id="att-img-file" accept="image/*" class="w-full bg-slate-950 border border-slate-700 rounded-xl p-2" /><input type="text" id="att-img-cap" placeholder="Keterangan..." class="w-full bg-slate-950 border border-slate-700 rounded-xl p-2 text-white" /><button onclick="sendAttachImage()" class="w-full bg-emerald-500 text-slate-950 font-bold py-2 rounded-xl">Kirim Gambar</button>`;
  } else if (type === 'video') {
    state.pendingVideoDataUrl = null;
    state.pendingVideoName = null;
    title.textContent = '🎬 Kirim Pesan Video';
    body.innerHTML = `
      <div id="vid-picker-step" class="space-y-2">
        <label class="block w-full bg-rose-500/20 border border-rose-500/40 text-rose-300 font-bold py-2.5 rounded-xl text-center cursor-pointer">
          📹 Rekam Video Singkat Kamera HP
          <input type="file" id="att-vid-cam" accept="video/*" capture="environment" onchange="handleVideoSelected(event)" class="hidden" />
        </label>
        <label class="block w-full bg-slate-800 hover:bg-slate-700 text-white font-bold py-2.5 rounded-xl text-center cursor-pointer">
          📁 Pilih Video dari Galeri (Maks 2.5 MB)
          <input type="file" id="att-vid-file" accept="video/*" onchange="handleVideoSelected(event)" class="hidden" />
        </label>
      </div>
      <div id="vid-preview-step" class="hidden space-y-2">
        <video id="att-vid-preview-player" controls playsinline class="w-full max-h-48 rounded-xl bg-black border border-slate-700"></video>
        <div id="att-vid-info" class="text-[10px] text-emerald-300 font-mono text-center"></div>
        <input type="text" id="att-vid-cap" placeholder="Tulis keterangan video..." class="w-full bg-slate-950 border border-slate-700 rounded-xl p-2 text-white" />
        <div class="flex gap-2">
          <button type="button" onclick="resetPendingVideo()" class="flex-1 bg-slate-800 text-slate-300 font-bold py-2 rounded-xl">↺ Ganti Video</button>
          <button type="button" onclick="confirmSendVideo()" class="flex-1 bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold py-2 rounded-xl">➤ Kirim Video</button>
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
  if (file.size > 2.5 * 1024 * 1024) {
    return toast('⚠️ Ukuran video terlalu besar! Maksimal 2.5 MB (sekitar 5-8 detik) agar sampai ke penerima.');
  }
  const sizeMb = (file.size / (1024 * 1024)).toFixed(2);
  const reader = new FileReader();
  reader.onload = ev => {
    state.pendingVideoDataUrl = ev.target.result;
    state.pendingVideoName = file.name || `PingMe-Vid-${Date.now()}.mp4`;

    document.getElementById('vid-picker-step')?.classList.add('hidden');
    document.getElementById('vid-preview-step')?.classList.remove('hidden');
    const player = document.getElementById('att-vid-preview-player');
    if (player) player.src = state.pendingVideoDataUrl;
    const info = document.getElementById('att-vid-info');
    if (info) info.textContent = `${state.pendingVideoName} (${sizeMb} MB) • Siap dikirim`;
  };
  reader.readAsDataURL(file);
}

function resetPendingVideo() {
  state.pendingVideoDataUrl = null;
  state.pendingVideoName = null;
  document.getElementById('vid-preview-step')?.classList.add('hidden');
  document.getElementById('vid-picker-step')?.classList.remove('hidden');
}

async function confirmSendVideo() {
  if (!state.pendingVideoDataUrl) return toast('Pilih video terlebih dahulu!');
  const cap = document.getElementById('att-vid-cap')?.value.trim() || state.pendingVideoName || 'Pesan Video Terenkripsi';
  const fname = `PingMe-Vid-${Date.now()}.mp4`;
  const vidUrl = state.pendingVideoDataUrl;

  state.pendingVideoDataUrl = null;
  closeModal('attach-tool-modal');
  toast('⏳ Mengunggah pesan video ke server...');

  await pushMessage({
    text: `🎬 ${cap}`,
    extraHtml: `<video controls playsinline src="${vidUrl}" class="mt-1.5 rounded-xl max-h-56 w-full bg-black"></video><button onclick="downloadChatMedia(this, 'video', '${fname}')" class="mt-1.5 w-full bg-black/30 hover:bg-black/50 px-2.5 py-1 rounded-lg text-[10px] font-bold flex items-center justify-center gap-1">⬇ Simpan Video</button>`
  });
}

function sendAttachImage() {
  const f = document.getElementById('att-img-file').files[0];
  const cap = document.getElementById('att-img-cap').value.trim() || 'Gambar Terenkripsi';
  closeModal('attach-tool-modal');
  if (f) {
    compressImageFile(f, 800, 0.78, (compressedDataUrl) => {
      const fname = f.name ? f.name.replace(/\.[^/.]+$/, '.jpg') : `PingMe-Img-${Date.now()}.jpg`;
      pushMessage({
        text: `🖼️ ${cap}`,
        extraHtml: `<img src="${compressedDataUrl}" onclick="downloadChatImage(this, '${fname}')" title="Klik untuk simpan gambar" class="mt-1.5 rounded-xl max-h-48 object-cover cursor-pointer" /><button onclick="downloadChatImage(this, '${fname}')" class="mt-1.5 w-full bg-black/30 hover:bg-black/50 px-2.5 py-1 rounded-lg text-[10px] font-bold flex items-center justify-center gap-1">⬇ Simpan Gambar</button>`
      });
    });
  } else {
    pushMessage({ text: `🖼️ ${cap}` });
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
  if (window.PingMeCloud) {
    if (state.myPhoto) window.PingMeCloud.sendMessage(pin, state.myName, '__PROFILE_SYNC__', false, state.myPhoto);
    const myLatestStatus = state.statuses.find(s => s.isMine);
    if (myLatestStatus) window.PingMeCloud.broadcastStatusToContacts([pin], myLatestStatus);
  }
  document.getElementById('new-pin-input').value = '';
  document.getElementById('new-name-input').value = '';
  closeModal('add-pin-modal');
  renderContacts();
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

// --- GRUP, LOGO GRUP & PENGATURAN ADMIN GRUP ---
function makeInviteUrl(code) { return `https://pingme-app.vercel.app/join/${code}`; }

function handleCreateGroup(e) {
  e.preventDefault();
  const name = document.getElementById('group-name-input').value.trim();
  const useLock = document.getElementById('group-lock-check').checked;
  const pass = useLock ? document.getElementById('group-pass-input').value.trim() : '';
  const logoIn = document.getElementById('group-logo-input');
  const grpPin = 'GRP-' + Math.floor(1000 + Math.random() * 9000);
  const invCode = Math.random().toString(36).substring(2, 8).toUpperCase();

  const finalizeGroup = (logoData) => {
    state.chats.unshift({
      id: 'g' + Date.now(), type: 'group', name: 'Grup: ' + name, pin: grpPin, inviteCode: invCode,
      photo: logoData, avatar: name.slice(0, 2).toUpperCase(), color: 'bg-indigo-600',
      sub: useLock ? '1 Anggota • Terkunci Sandi' : '1 Anggota • Grup Terbuka',
      unread: 0, muted: false, blocked: false, password: pass, onlyAdminAdd: false, onlyAdminMsg: false, iAmAdmin: true,
      members: [{ pin: state.activePin, name: state.myName + ' (Anda)', photo: state.myPhoto || null, isAdmin: true }], messages: []
    });
    persistChats();
    document.getElementById('group-name-input').value = '';
    document.getElementById('group-pass-input').value = '';
    document.getElementById('group-lock-check').checked = false;
    document.getElementById('group-pass-input').classList.add('hidden');
    if (logoIn) logoIn.value = '';
    closeModal('group-modal');
    renderContacts();
    toast('Grup dibuat! Klik 👥 Kelola di dalam grup untuk tambah anggota.');
  };

  if (logoIn && logoIn.files && logoIn.files[0]) {
    compressImageFile(logoIn.files[0], 140, 0.75, finalizeGroup);
  } else {
    finalizeGroup(null);
  }
}

function changeGroupLogo(e) {
  const file = e.target.files[0];
  const g = state.chats.find(x => x.id === state.activeChatId);
  if (!file || !g) return;
  compressImageFile(file, 140, 0.75, (logoData) => {
    g.photo = logoData;
    persistChats();
    renderContacts();
    updateRoomHeaderAvatar(g);
    updateAdminGroupLogoPreview(g);
    if (window.PingMeCloud) window.PingMeCloud.syncGroupToMembers(g);
    toast('Logo grup diperbarui & dikirim ke anggota!');
  });
  e.target.value = '';
}

function updateAdminGroupLogoPreview(g) {
  const prev = document.getElementById('adm-group-logo-preview');
  if (!prev) return;
  prev.innerHTML = g.photo ? `<img src="${g.photo}" class="w-full h-full object-cover" />` : g.avatar;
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
  updateAdminGroupLogoPreview(g);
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
  g.sub = `${g.members.length} Anggota • ${g.password ? 'Terkunci Sandi' : 'Grup Terbuka'}`;
  document.getElementById('room-sub').textContent = g.sub;
  persistChats();
  populateContactDropdownForGroup(g);
  renderGroupMembers(g);
  if (window.PingMeCloud) window.PingMeCloud.syncGroupToMembers(g);
  toast(`${name} ditambahkan & disinkronkan ke HP anggota!`);
}

function copyGroupInviteLink() { copyTextValue(document.getElementById('group-invite-link').value); }

function resetGroupInviteLink() {
  const g = state.chats.find(x => x.id === state.activeChatId);
  if (!g) return;
  g.inviteCode = Math.random().toString(36).substring(2, 8).toUpperCase();
  document.getElementById('group-invite-link').value = makeInviteUrl(g.inviteCode);
  persistChats();
  if (window.PingMeCloud) window.PingMeCloud.syncGroupToMembers(g);
  toast('Tautan undangan grup diperbarui!');
}

function simulateJoinViaLink() {
  const g = state.chats.find(x => x.id === state.activeChatId);
  if (!g) return;
  const rndPin = createRandomPin();
  g.members.push({ pin: rndPin, name: 'Anggota Tautan #' + g.members.length, photo: null, isAdmin: false });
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
    photo: null, avatar: 'GR', color: 'bg-teal-600', sub: 'Bergabung via Tautan', unread: 0, muted: false, blocked: false,
    password: '', onlyAdminAdd: false, onlyAdminMsg: false, iAmAdmin: false,
    members: [{ pin: 'ADMN-GRUP', name: 'Pembuat Grup', photo: null, isAdmin: true }, { pin: state.activePin, name: state.myName + ' (Anda)', photo: state.myPhoto || null, isAdmin: false }],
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
    const contactMatch = state.chats.find(c => c.pin === m.pin);
    const mPhoto = m.pin === state.activePin ? state.myPhoto : (m.photo || contactMatch?.photo);
    const avHtml = mPhoto
      ? `<img src="${mPhoto}" class="w-full h-full object-cover" />`
      : (m.name || 'AG').slice(0, 2).toUpperCase();

    box.innerHTML += `
      <div class="flex items-center justify-between bg-slate-950 p-2 rounded-xl border border-slate-800 text-[11px]">
        <div class="flex items-center gap-2 min-w-0">
          <div class="w-7 h-7 rounded-lg bg-slate-800 flex items-center justify-center font-bold text-[10px] text-emerald-300 shrink-0 overflow-hidden">${avHtml}</div>
          <div class="truncate">
            <span class="font-bold text-white">${m.name}</span>
            <span class="font-mono text-[10px] text-emerald-400 ml-1">${m.pin}</span>
            ${m.isAdmin ? '<span class="ml-1 px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 text-[9px] font-bold">ADMIN</span>' : ''}
          </div>
        </div>
        ${g.iAmAdmin && m.pin !== state.activePin ? `<button onclick="toggleMemberAdmin(${idx})" class="text-[10px] bg-slate-800 px-2 py-1 rounded text-indigo-300 font-bold shrink-0">${m.isAdmin ? 'Turunkan' : 'Jadikan Admin'}</button>` : ''}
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
  if (g.members.some(m => m.pin === pin)) return toast('PIN sudah tergabung di grup ini!');
  const contactObj = state.chats.find(c => c.pin === pin);
  g.members.push({ pin, name, photo: contactObj?.photo || null, isAdmin: false });
  g.sub = `${g.members.length} Anggota • ${g.password ? 'Terkunci Sandi' : 'Grup Terbuka'}`;
  document.getElementById('room-sub').textContent = g.sub;
  document.getElementById('member-pin-in').value = '';
  document.getElementById('member-name-in').value = '';
  persistChats();
  renderGroupMembers(g);
  if (window.PingMeCloud) window.PingMeCloud.syncGroupToMembers(g);
  toast(`${name} ditambahkan & disinkronkan ke HP anggota!`);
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
    compressImageFile(fileIn.files[0], 600, 0.78, done);
  } else {
    done(null);
  }
}

function openSpaceModal() { renderPaymentMethodsForUser(); openModal('space-modal'); }

function renderPaymentMethodsForUser() {
  const box = document.getElementById('user-payment-accounts');
  if (!box || !window.PingMeAdmin) return;
  box.innerHTML = '';
  window.PingMeAdmin.paymentAccounts.filter(a => a.active).forEach(acc => {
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
// ============================================================
// LOGIKA UTAMA APLIKASI PINGME + SUPABASE CLOUD (app.js)
// Mendukung Video Call Real-Time (STUN+TURN + Video/Audio Relay) & Kirim Video Terverifikasi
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
let savedStatuses = JSON.parse(localStorage.getItem('pingme_saved_statuses') || '[]');
let secretTapCount = 0;

const DAY_MS = 24 * 60 * 60 * 1000;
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
  // Voice Note state
  vnInterval: null,
  vnSeconds: 0,
  vnRecorder: null,
  vnChunks: [],
  vnStream: null,
  // Camera state
  camStream: null,
  camFacingMode: 'environment',
  camSnapshotData: null,
  // Pending Video Attachment state
  pendingVideoDataUrl: null,
  pendingVideoName: null,
  // Call & Video Call state
  callState: {
    active: false,
    connected: false,
    peerPin: null,
    peerName: '',
    mode: 'Suara',
    timerInterval: null,
    ringInterval: null,
    fallbackTimer: null,
    relayLoop: null,
    videoRelayLoop: null,
    seconds: 0,
    localStream: null,
    remoteStream: null,
    pc: null,
    pendingOffer: null,
    pendingCandidates: [],
    micMuted: false,
    camOff: false,
    loudspeaker: true,
    usingRelay: false,
    audioQueue: [],
    isPlayingChunk: false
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
}

function persistStatuses() {
  try { localStorage.setItem('pingme_saved_statuses', JSON.stringify(state.statuses)); } catch (e) {}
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
  const container = btnEl.closest('div');
  const media = container ? container.querySelector(selector) : null;
  if (!media || !media.src) return toast('File media tidak ditemukan!');
  const a = document.createElement('a');
  a.href = media.src;
  a.download = filename || `PingMe-Media-${Date.now()}`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  toast('Media berhasil disimpan ke perangkat!');
}

function downloadChatImage(btnEl, filename) {
  downloadChatMedia(btnEl, 'img', filename || `PingMe-Img-${Date.now()}.jpg`);
}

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
  const obModal = document.getElementById('onboarding-modal');
  if (obModal) {
    obModal.classList.add('hidden');
    obModal.style.display = 'none';
  }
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

// --- PROFIL & SINKRONISASI FOTO PROFIL KE KONTAK ---
function openProfileModal() {
  document.getElementById('edit-name-in').value = state.myName;
  document.getElementById('edit-bio-in').value = document.getElementById('header-bio').value;
  openModal('profile-modal');
}

function saveBioPreference() {
  const bio = document.getElementById('header-bio').value;
  localStorage.setItem('pingme_user_bio', bio);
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
    if (senderName) {
      c.name = senderName;
      c.avatar = senderName.slice(0, 2).toUpperCase();
    }
    if (photoDataUrl && photoDataUrl.startsWith('data:image')) {
      c.photo = photoDataUrl;
    }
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
  toast('Profil tersimpan & disinkronkan ke kontak!');
}

// --- STATUS 24 JAM ---
function formatStatusTime(createdAt) {
  if (!createdAt) return 'Baru saja';
  const diffMin = Math.floor((Date.now() - createdAt) / 60000);
  if (diffMin < 1) return 'Baru saja';
  if (diffMin < 60) return `${diffMin} mnt lalu`;
  const diffHr = Math.floor(diffMin / 60);
  return `${diffHr} jam lalu`;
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
    const ringStyle = st.isMine
      ? 'p-0.5 bg-gradient-to-tr from-teal-500 to-emerald-500'
      : isUnseen
      ? 'p-[2.5px] bg-gradient-to-tr from-emerald-400 via-teal-300 to-cyan-400 ring-2 ring-emerald-400/50 shadow-md shadow-emerald-500/20'
      : 'p-0.5 bg-slate-700 opacity-75';

    const labelStyle = isUnseen
      ? 'text-[10px] font-bold text-emerald-300 truncate w-full text-center'
      : 'text-[10px] text-slate-400 truncate w-full text-center';

    const unseenDot = isUnseen
      ? `<span class="absolute -top-0.5 -right-0.5 w-3 h-3 rounded-full bg-emerald-400 border-2 border-slate-900"></span>`
      : '';

    const thumb = st.photo
      ? `<img src="${st.photo}" class="w-full h-full object-cover" />`
      : `<span class="text-xs font-bold text-white">${st.author.slice(0, 2).toUpperCase()}</span>`;

    const delBadge = st.isMine
      ? `<span onclick="event.stopPropagation(); deleteStatusById('${st.id}')" title="Hapus Status" class="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-rose-600 text-white text-[10px] font-bold flex items-center justify-center shadow z-10">×</span>`
      : '';

    bar.innerHTML += `
      <div onclick="viewStatus('${st.id}')" class="relative flex flex-col items-center gap-1 shrink-0 max-w-[62px] cursor-pointer">
        ${delBadge}
        ${unseenDot}
        <div class="w-12 h-12 rounded-2xl ${ringStyle} transition-all">
          <div class="w-full h-full rounded-[13px] bg-gradient-to-br ${st.bg} flex items-center justify-center overflow-hidden">${thumb}</div>
        </div>
        <span class="${labelStyle}">${st.isMine ? 'Statusku' : st.author}</span>
      </div>
    `;
  });
}

function deleteStatusById(id) {
  state.statuses = state.statuses.filter(s => s.id !== id);
  persistStatuses();
  renderStatuses();
  if (window.PingMeCloud) {
    const contactPins = state.chats.filter(c => c.type === 'direct').map(c => c.pin);
    window.PingMeCloud.broadcastDeleteStatus(contactPins, id);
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
    const newStatus = {
      id: 'st-' + Date.now(), author: state.myName, pin: state.activePin, text, photo: photoData, bg, privacy, createdAt: Date.now(), isMine: true, seen: true, views: 1
    };
    state.statuses.unshift(newStatus);
    persistStatuses();
    document.getElementById('status-text-in').value = '';
    fileIn.value = '';
    closeModal('status-modal');
    renderStatuses();

    if (window.PingMeCloud) {
      const contactPins = state.chats.filter(c => c.type === 'direct' && !c.blocked).map(c => c.pin);
      window.PingMeCloud.broadcastStatusToContacts(contactPins, newStatus);
    }
    toast('Status 24 jam diposting & dibagikan ke kontak!');
  };

  if (fileIn.files && fileIn.files[0]) {
    compressImageFile(fileIn.files[0], 600, 0.75, finalize);
  } else {
    finalize(null);
  }
}

window.receiveRemoteStatus = function(senderPin, senderName, payloadJson) {
  const contact = state.chats.find(c => c.pin === senderPin);
  if (!contact || contact.blocked) return;

  try {
    const data = JSON.parse(payloadJson);
    if (!data || !data.id) return;
    state.statuses = state.statuses.filter(s => s.id !== data.id);
    state.statuses.unshift({
      id: data.id,
      author: contact.name || senderName || senderPin,
      pin: senderPin,
      text: data.text,
      photo: data.photo || null,
      bg: data.bg || 'from-indigo-600 to-purple-800',
      privacy: data.privacy || 'Kontak PIN',
      createdAt: data.createdAt || Date.now(),
      isMine: false,
      seen: false,
      views: 1
    });
    persistStatuses();
    renderStatuses();
    if (!contact.muted) toast(`⭕ Status baru dari ${contact.name}`);
  } catch (err) {
    console.error('Gagal memproses status masuk:', err);
  }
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

  if (!st.seen) {
    st.seen = true;
    persistStatuses();
    renderStatuses();
  }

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

  const quoteCardHtml = `
    <div class="mt-1.5 p-2 rounded-xl bg-black/25 border-l-4 border-emerald-300 text-[11px] space-y-1.5">
      <div class="text-[9px] font-bold uppercase tracking-wider text-emerald-200">⭕ Mengomentari Status ${st.author}</div>
      ${st.photo ? `<img src="${st.photo}" class="max-h-28 rounded-lg object-cover shadow" />` : ''}
      <div class="italic text-white/90">"${st.text}"</div>
    </div>
  `;

  pushMessage({ text: replyTxt, extraHtml: quoteCardHtml });
}

// --- KONTAK, GRUP & TERIMA PESAN REAL-TIME SUPABASE ---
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
    return;
  }

  filtered.forEach(c => {
    const last = c.messages[c.messages.length - 1];
    const lockBadge = c.type === 'group' && c.password ? '🔐 ' : '';
    const statusIcons = `${c.muted ? '🔕 ' : ''}${c.blocked ? '🚫 ' : ''}`;
    const avatarInner = c.photo && !c.blocked
      ? `<img src="${c.photo}" class="w-full h-full object-cover" />`
      : c.avatar;
    const d = document.createElement('div');
    d.onclick = () => openChatRoom(c.id);
    d.className = 'flex items-center justify-between p-2.5 rounded-2xl bg-slate-950 border border-slate-800 hover:border-emerald-500/50 cursor-pointer';
    d.innerHTML = `
      <div class="flex items-center gap-2.5 min-w-0">
        <div class="w-10 h-10 rounded-xl ${c.blocked ? 'bg-slate-700' : c.color} flex items-center justify-center font-bold text-xs shrink-0 text-white overflow-hidden">${avatarInner}</div>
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
  c.messages.push({
    id: 'm-' + row.id,
    sender: 'them',
    text: row.text,
    isPing: row.is_ping,
    extraHtml: row.extra_html || '',
    time: t,
    receipt: 'R'
  });

  if (row.is_ping && !c.muted) {
    const sh = document.getElementById('app-shell');
    sh.classList.remove('animate-ping-shake');
    void sh.offsetWidth;
    sh.classList.add('animate-ping-shake');
    toast(`📳 PING!!! dari ${c.name} (${c.pin})`);
  } else if (state.activeChatId !== c.id && !c.muted) {
    toast(`💬 Pesan baru dari ${c.name}`);
  }

  if (state.activeChatId === c.id) {
    renderMessages();
  } else {
    c.unread = (c.unread || 0) + 1;
    renderContacts();
  }
  persistChats();
};

// --- SINKRONISASI GRUP MASUK & PESAN GRUP REAL-TIME ---
window.receiveRemoteGroupSync = function(senderPin, payloadJson) {
  try {
    const data = JSON.parse(payloadJson);
    if (!data || !data.pin || !Array.isArray(data.members)) return;
    const myPin = state.activePin;
    const myMemberEntry = data.members.find(m => m.pin === myPin);
    if (!myMemberEntry) return;

    let grp = state.chats.find(c => c.type === 'group' && c.pin === data.pin);
    const isNewGroupForMe = !grp;

    if (!grp) {
      grp = {
        id: 'g-' + data.pin + '-' + Date.now(),
        type: 'group',
        pin: data.pin,
        avatar: 'GR',
        unread: 1,
        muted: false,
        blocked: false,
        messages: [
          {
            id: 'm-sys-' + Date.now(),
            sender: 'them',
            senderName: 'Sistem Grup',
            text: `Anda ditambahkan ke "${data.name}" (${data.members.length} anggota).`,
            time: new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }),
            receipt: 'R'
          }
        ]
      };
      state.chats.unshift(grp);
    }

    grp.name = data.name;
    if (data.photo !== undefined) grp.photo = data.photo;
    grp.inviteCode = data.inviteCode || grp.inviteCode;
    grp.color = data.color || 'bg-indigo-600';
    grp.password = data.password || '';
    grp.onlyAdminAdd = !!data.onlyAdminAdd;
    grp.onlyAdminMsg = !!data.onlyAdminMsg;
    grp.members = data.members;
    grp.iAmAdmin = !!myMemberEntry.isAdmin;
    grp.sub = `${grp.members.length} Anggota • ${grp.password ? 'Terkunci Sandi' : 'Grup Terbuka'}`;

    persistChats();
    renderContacts();

    if (state.activeChatId === grp.id) {
      document.getElementById('room-name').textContent = grp.name;
      document.getElementById('room-sub').textContent = grp.sub;
      updateRoomHeaderAvatar(grp);
      applyGroupPermissionsUI(grp);
    } else if (isNewGroupForMe) {
      toast(`👥 Anda ditambahkan ke ${grp.name}!`);
    }
  } catch (err) {
    console.error('Gagal sinkronisasi grup masuk:', err);
  }
};

window.receiveRemoteGroupMessage = function(senderPin, payloadJson) {
  try {
    const data = JSON.parse(payloadJson);
    if (!data || !data.groupPin) return;
    let grp = state.chats.find(c => c.type === 'group' && c.pin === data.groupPin);
    if (!grp) {
      grp = {
        id: 'g-' + data.groupPin + '-' + Date.now(),
        type: 'group',
        name: data.groupName || `Grup (${data.groupPin})`,
        pin: data.groupPin,
        photo: data.groupPhoto || null,
        avatar: 'GR',
        color: 'bg-indigo-600',
        sub: 'Grup Terhubung',
        unread: 0,
        muted: false,
        blocked: false,
        password: '',
        onlyAdminAdd: false,
        onlyAdminMsg: false,
        iAmAdmin: false,
        members: [{ pin: senderPin, name: data.senderName || senderPin, photo: data.senderPhoto || null, isAdmin: true }, { pin: state.activePin, name: state.myName, photo: state.myPhoto || null, isAdmin: false }],
        messages: []
      };
      state.chats.unshift(grp);
    }
    if (grp.blocked) return;

    if (data.senderPhoto && Array.isArray(grp.members)) {
      const mem = grp.members.find(m => m.pin === senderPin);
      if (mem) {
        mem.photo = data.senderPhoto;
        if (data.senderName) mem.name = data.senderName;
      }
    }

    const t = new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
    grp.messages.push({
      id: 'gm-' + Date.now(),
      sender: 'them',
      senderPin: senderPin,
      senderName: data.senderName || senderPin,
      senderPhoto: data.senderPhoto || null,
      text: data.text,
      extraHtml: data.extraHtml || '',
      time: t,
      receipt: 'R'
    });

    if (state.activeChatId === grp.id) {
      renderMessages();
    } else {
      grp.unread = (grp.unread || 0) + 1;
      renderContacts();
      if (!grp.muted) toast(`👥 ${grp.name}: ${data.senderName}`);
    }
    persistChats();
  } catch (err) {
    console.error('Gagal menerima pesan grup:', err);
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
    const pass = prompt(`Grup "${c.name}" dikunci sandi. Masukkan kata sandi:`);
    if (pass !== c.password) return toast('Kata sandi grup salah!');
  }

  state.activeChatId = id;
  c.unread = 0;
  persistChats();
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
      <button onclick="startCall('Suara')" class="bg-slate-800 hover:bg-slate-700 px-2 py-1 rounded-lg text-xs" title="Panggilan Suara">📞</button>
      <button onclick="startCall('Video')" class="bg-slate-800 hover:bg-slate-700 px-2 py-1 rounded-lg text-xs" title="Video Call">📹</button>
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
// MESIN SUARA & VIDEO CALL (STUN + TURN SERVER + VIDEO/AUDIO RELAY)
// ============================================================
const RTC_CONFIG = {
  iceCandidatePoolSize: 6,
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
    {
      urls: 'turn:openrelay.metered.ca:80',
      username: 'openrelayproject',
      credential: 'openrelayproject'
    },
    {
      urls: 'turn:openrelay.metered.ca:443',
      username: 'openrelayproject',
      credential: 'openrelayproject'
    },
    {
      urls: 'turn:openrelay.metered.ca:443?transport=tcp',
      username: 'openrelayproject',
      credential: 'openrelayproject'
    }
  ]
};

function playSpeakerTestTone() {
  unlockCallAudioElement();
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    const ctx = new AudioCtx();
    if (ctx.state === 'suspended') ctx.resume();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(523.25, ctx.currentTime);
    osc.frequency.setValueAtTime(659.25, ctx.currentTime + 0.12);
    gain.gain.setValueAtTime(0.3, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.35);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.35);
    toast('🔔 Speaker HP aktif!');
  } catch (e) {
    toast('Gagal memutar nada uji speaker.');
  }
}

async function retryCallMicPermission() {
  const banner = document.getElementById('call-perm-banner');
  const stream = await prepareLocalCallMedia(state.callState.mode);
  if (stream) {
    if (banner) banner.classList.add('hidden');
    toast('✅ Izin Mikrofon/Kamera aktif!');
    if (state.callState.pc) {
      stream.getTracks().forEach(t => state.callState.pc.addTrack(t, stream));
    }
    if (state.callState.connected && !state.callState.usingRelay) {
      startMediaRelayFallback();
    }
  }
}

function unlockCallAudioElement() {
  const remoteAud = document.getElementById('call-remote-audio');
  if (!remoteAud) return;
  remoteAud.muted = false;
  remoteAud.volume = state.callState.loudspeaker ? 1.0 : 0.45;
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    const ctx = new AudioCtx();
    if (ctx.state === 'suspended') ctx.resume();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    gain.gain.value = 0.001;
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.04);
  } catch (e) {}
}

function startRingTone(isIncoming) {
  stopRingTone();
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    const ctx = new AudioCtx();
    state.callState.ringInterval = setInterval(() => {
      if (ctx.state === 'suspended') ctx.resume();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(isIncoming ? 587.33 : 440, ctx.currentTime);
      gain.gain.setValueAtTime(0.14, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.4);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.4);
    }, isIncoming ? 1300 : 2000);
  } catch (e) {}
}

function stopRingTone() {
  if (state.callState.ringInterval) {
    clearInterval(state.callState.ringInterval);
    state.callState.ringInterval = null;
  }
}

function startCallTimer() {
  stopRingTone();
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

// Jalur Cadangan Otomatis (Audio + Frame Video) jika WebRTC P2P diblokir jaringan
function startMediaRelayFallback() {
  if (state.callState.usingRelay || !state.callState.active) return;
  if (!state.callState.localStream) {
    document.getElementById('call-perm-banner')?.classList.remove('hidden');
    return;
  }
  state.callState.usingRelay = true;
  document.getElementById('call-status-badge').textContent = `🟢 Terhubung (Cloud Media Relay)`;

  // 1. Streaming Audio Cepat (400ms)
  const audioTracks = state.callState.localStream.getAudioTracks();
  if (audioTracks.length > 0) {
    const audioOnlyStream = new MediaStream(audioTracks);
    const recordSlice = () => {
      if (!state.callState.active || !state.callState.usingRelay) return;
      if (state.callState.micMuted) {
        state.callState.relayLoop = setTimeout(recordSlice, 400);
        return;
      }
      try {
        const options = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
          ? { mimeType: 'audio/webm;codecs=opus', audioBitsPerSecond: 16000 }
          : { audioBitsPerSecond: 16000 };
        const rec = new MediaRecorder(audioOnlyStream, options);
        const chunks = [];
        rec.ondataavailable = ev => { if (ev.data && ev.data.size > 0) chunks.push(ev.data); };
        rec.onstop = () => {
          if (chunks.length > 0 && state.callState.active && window.PingMeCloud) {
            const blob = new Blob(chunks, { type: rec.mimeType || 'audio/webm' });
            const reader = new FileReader();
            reader.onloadend = () => {
              window.PingMeCloud.sendCallSignal(state.callState.peerPin, 'audio_chunk', state.callState.mode, { audio: reader.result });
            };
            reader.readAsDataURL(blob);
          }
          if (state.callState.active) {
            state.callState.relayLoop = setTimeout(recordSlice, 15);
          }
        };
        rec.start();
        setTimeout(() => { if (rec.state !== 'inactive') rec.stop(); }, 400);
      } catch (e) {}
    };
    recordSlice();
  }

  // 2. Streaming Frame Video Lawan Bicara (jika mode Video Call dan P2P gagal)
  if (state.callState.mode === 'Video') {
    const localVid = document.getElementById('call-local-video');
    const snapCanvas = document.createElement('canvas');
    snapCanvas.width = 240;
    snapCanvas.height = 180;
    const snapCtx = snapCanvas.getContext('2d');

    state.callState.videoRelayLoop = setInterval(() => {
      if (!state.callState.active || !state.callState.usingRelay || state.callState.camOff) return;
      if (localVid && localVid.videoWidth > 0 && window.PingMeCloud) {
        snapCtx.drawImage(localVid, 0, 0, snapCanvas.width, snapCanvas.height);
        const frameData = snapCanvas.toDataURL('image/jpeg', 0.45);
        window.PingMeCloud.sendCallSignal(state.callState.peerPin, 'video_frame', 'Video', { frame: frameData });
      }
    }, 650);
  }
}

function renderIncomingRelayVideoFrame(frameUrl) {
  const stage = document.getElementById('call-video-stage');
  if (!stage || !frameUrl) return;
  let relayImg = document.getElementById('call-remote-relay-img');
  if (!relayImg) {
    relayImg = document.createElement('img');
    relayImg.id = 'call-remote-relay-img';
    relayImg.className = 'w-full h-full object-cover';
    stage.insertBefore(relayImg, stage.firstChild);
    document.getElementById('call-remote-video')?.classList.add('hidden');
  }
  relayImg.src = frameUrl;
}

function processIncomingAudioQueue() {
  if (state.callState.isPlayingChunk || !state.callState.active) return;
  if (state.callState.audioQueue.length === 0) return;
  if (state.callState.audioQueue.length > 2) {
    state.callState.audioQueue.splice(0, state.callState.audioQueue.length - 1);
  }
  const nextDataUrl = state.callState.audioQueue.shift();
  state.callState.isPlayingChunk = true;
  const aud = new Audio(nextDataUrl);
  aud.volume = state.callState.loudspeaker ? 1.0 : 0.45;
  aud.onended = () => {
    state.callState.isPlayingChunk = false;
    processIncomingAudioQueue();
  };
  aud.onerror = () => {
    state.callState.isPlayingChunk = false;
    processIncomingAudioQueue();
  };
  aud.play().catch(() => {
    state.callState.isPlayingChunk = false;
  });
}

function playIncomingAudioChunk(dataUrl) {
  if (!dataUrl || !state.callState.active) return;
  state.callState.audioQueue.push(dataUrl);
  processIncomingAudioQueue();
}

function cleanupWebRTC() {
  stopRingTone();
  clearTimeout(state.callState.fallbackTimer);
  clearTimeout(state.callState.relayLoop);
  clearInterval(state.callState.videoRelayLoop);
  state.callState.usingRelay = false;
  state.callState.connected = false;
  state.callState.audioQueue = [];
  state.callState.isPlayingChunk = false;
  document.getElementById('call-perm-banner')?.classList.add('hidden');

  const relayImg = document.getElementById('call-remote-relay-img');
  if (relayImg) relayImg.remove();
  document.getElementById('call-remote-video')?.classList.remove('hidden');

  if (state.callState.pc) {
    try { state.callState.pc.close(); } catch (e) {}
    state.callState.pc = null;
  }
  if (state.callState.localStream) {
    state.callState.localStream.getTracks().forEach(t => t.stop());
    state.callState.localStream = null;
  }
  state.callState.remoteStream = null;
  state.callState.pendingOffer = null;
  state.callState.pendingCandidates = [];

  const localVid = document.getElementById('call-local-video');
  const remoteVid = document.getElementById('call-remote-video');
  const remoteAud = document.getElementById('call-remote-audio');
  if (localVid) localVid.srcObject = null;
  if (remoteVid) remoteVid.srcObject = null;
  if (remoteAud) remoteAud.srcObject = null;
}

async function applyLoudspeakerOutput() {
  const remoteAud = document.getElementById('call-remote-audio');
  const remoteVid = document.getElementById('call-remote-video');
  const isLoud = state.callState.loudspeaker;
  const vol = isLoud ? 1.0 : 0.45;

  if (remoteAud) {
    remoteAud.volume = vol;
    remoteAud.muted = false;
    remoteAud.play().catch(() => {});
  }
  if (remoteVid) {
    remoteVid.volume = vol;
    remoteVid.muted = false;
    remoteVid.play().catch(() => {});
  }

  if (isLoud && navigator.mediaDevices && navigator.mediaDevices.enumerateDevices && remoteAud && typeof remoteAud.setSinkId === 'function') {
    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      const speaker = devices.find(d => d.kind === 'audiooutput' && /speaker|loudspeaker|default/i.test(d.label));
      if (speaker) {
        await remoteAud.setSinkId(speaker.deviceId);
        if (remoteVid && typeof remoteVid.setSinkId === 'function') {
          await remoteVid.setSinkId(speaker.deviceId);
        }
      }
    } catch (e) {}
  }

  const btn = document.getElementById('btn-call-speaker');
  if (btn) {
    btn.className = isLoud
      ? 'px-3 py-2.5 rounded-2xl bg-emerald-500/20 border border-emerald-500 text-xs font-bold text-emerald-300 flex items-center gap-1'
      : 'px-3 py-2.5 rounded-2xl bg-slate-800 border border-slate-700 text-xs font-bold text-slate-300 flex items-center gap-1';
    btn.innerHTML = isLoud ? '🔊<span>Loudspeaker</span>' : '🔈<span>Earpiece</span>';
  }
}

async function toggleCallLoudspeaker() {
  state.callState.loudspeaker = !state.callState.loudspeaker;
  await applyLoudspeakerOutput();
  toast(state.callState.loudspeaker ? '🔊 Mode Loudspeaker Aktif (Volume 100%)' : '🔈 Mode Earpiece (Volume Normal)');
}

async function prepareLocalCallMedia(mode) {
  const avatarBox = document.getElementById('call-voice-avatar');
  const videoStage = document.getElementById('call-video-stage');
  const camBtn = document.getElementById('btn-call-cam');
  const permBanner = document.getElementById('call-perm-banner');

  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    if (permBanner) permBanner.classList.remove('hidden');
    toast('Browser ini tidak mendukung akses mikrofon langsung.');
    return null;
  }

  if (mode === 'Video') {
    avatarBox.classList.add('hidden');
    videoStage.classList.remove('hidden');
    camBtn.classList.remove('hidden');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user', width: { ideal: 480 }, height: { ideal: 360 } },
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true }
      });
      state.callState.localStream = stream;
      document.getElementById('call-local-video').srcObject = stream;
      if (permBanner) permBanner.classList.add('hidden');
      return stream;
    } catch (err) {
      if (permBanner) permBanner.classList.remove('hidden');
      toast('⚠️ Izin Kamera/Mic ditolak oleh browser HP!');
      return null;
    }
  } else {
    videoStage.classList.add('hidden');
    camBtn.classList.add('hidden');
    avatarBox.classList.remove('hidden');
    avatarBox.textContent = '📞';
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
        video: false
      });
      state.callState.localStream = stream;
      if (permBanner) permBanner.classList.add('hidden');
      return stream;
    } catch (err) {
      if (permBanner) permBanner.classList.remove('hidden');
      toast('⚠️ Izin Mikrofon ditolak oleh browser HP!');
      return null;
    }
  }
}

function createPeerConnection(peerPin, mode) {
  const pc = new RTCPeerConnection(RTC_CONFIG);
  state.callState.pc = pc;

  if (state.callState.localStream) {
    state.callState.localStream.getTracks().forEach(track => {
      pc.addTrack(track, state.callState.localStream);
    });
  }

  pc.ontrack = (event) => {
    const [remoteStream] = event.streams;
    if (!remoteStream) return;
    state.callState.remoteStream = remoteStream;
    state.callState.connected = true;
    clearTimeout(state.callState.fallbackTimer);

    const remoteAud = document.getElementById('call-remote-audio');
    if (remoteAud) {
      remoteAud.srcObject = remoteStream;
      remoteAud.play().catch(() => {});
    }

    if (mode === 'Video') {
      document.getElementById('call-voice-avatar')?.classList.add('hidden');
      document.getElementById('call-video-stage')?.classList.remove('hidden');
      const remoteVid = document.getElementById('call-remote-video');
      if (remoteVid) {
        remoteVid.srcObject = remoteStream;
        remoteVid.play().catch(() => {});
      }
    }
    document.getElementById('call-status-badge').textContent = `🟢 Terhubung Langsung (WebRTC P2P)`;
    applyLoudspeakerOutput();
  };

  pc.onicecandidate = (event) => {
    if (event.candidate && window.PingMeCloud) {
      window.PingMeCloud.sendCallSignal(peerPin, 'ice', mode, { candidate: event.candidate });
    }
  };

  pc.onconnectionstatechange = () => {
    if (pc.connectionState === 'connected') {
      state.callState.connected = true;
      clearTimeout(state.callState.fallbackTimer);
      document.getElementById('call-status-badge').textContent = `🟢 Terhubung Langsung (WebRTC P2P)`;
      applyLoudspeakerOutput();
    } else if (pc.connectionState === 'failed' || pc.connectionState === 'disconnected') {
      startMediaRelayFallback();
    }
  };

  return pc;
}

async function startCall(mode) {
  const c = state.chats.find(x => x.id === state.activeChatId);
  if (!c || c.type !== 'direct') return;
  if (c.blocked) return toast('Buka blokir kontak ini terlebih dahulu.');

  cleanupWebRTC();
  unlockCallAudioElement();
  state.callState.active = true;
  state.callState.peerPin = c.pin;
  state.callState.peerName = c.name;
  state.callState.mode = mode;
  state.callState.micMuted = false;
  state.callState.camOff = false;
  state.callState.loudspeaker = true;

  document.getElementById('call-status-badge').textContent = 'Memanggil Perangkat Lawan...';
  document.getElementById('call-target-name').textContent = `${c.name} (${c.pin})`;
  document.getElementById('call-type-label').textContent = `WebRTC ${mode} Call • Audio/Video Real-Time`;
  document.getElementById('call-timer-display').textContent = 'Berdering...';
  document.getElementById('call-controls-outgoing').classList.remove('hidden');
  document.getElementById('call-controls-incoming').classList.add('hidden');
  applyLoudspeakerOutput();

  openModal('call-modal');
  startRingTone(false);

  await prepareLocalCallMedia(mode);
  const pc = createPeerConnection(c.pin, mode);
  const offer = await pc.createOffer({ offerToReceiveAudio: true, offerToReceiveVideo: mode === 'Video' });
  await pc.setLocalDescription(offer);

  if (window.PingMeCloud) {
    window.PingMeCloud.sendCallSignal(c.pin, 'ring', mode, { sdp: pc.localDescription });
  }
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
      startRingTone(true);
      toast(`📲 Panggilan ${state.callState.mode} masuk dari ${displayName}!`);
    } else if (data.action === 'accept') {
      if (state.callState.active && state.callState.peerPin === senderPin && state.callState.pc) {
        if (data.sdp) {
          await state.callState.pc.setRemoteDescription(new RTCSessionDescription(data.sdp));
          for (const cand of state.callState.pendingCandidates) {
            await state.callState.pc.addIceCandidate(new RTCIceCandidate(cand)).catch(() => {});
          }
          state.callState.pendingCandidates = [];
        }
        document.getElementById('call-status-badge').textContent = `🟢 Terhubung (${state.callState.mode} Call)`;
        startCallTimer();
        applyLoudspeakerOutput();
        state.callState.fallbackTimer = setTimeout(() => {
          if (!state.callState.connected) startMediaRelayFallback();
        }, 2500);
        toast(`${displayName} menerima panggilan!`);
      }
    } else if (data.action === 'ice') {
      if (state.callState.active && state.callState.peerPin === senderPin && data.candidate) {
        if (state.callState.pc && state.callState.pc.remoteDescription) {
          await state.callState.pc.addIceCandidate(new RTCIceCandidate(data.candidate)).catch(() => {});
        } else {
          state.callState.pendingCandidates.push(data.candidate);
        }
      }
    } else if (data.action === 'audio_chunk') {
      if (state.callState.active && state.callState.peerPin === senderPin && data.audio) {
        playIncomingAudioChunk(data.audio);
      }
    } else if (data.action === 'video_frame') {
      if (state.callState.active && state.callState.peerPin === senderPin && data.frame) {
        renderIncomingRelayVideoFrame(data.frame);
      }
    } else if (data.action === 'reject') {
      if (state.callState.active && state.callState.peerPin === senderPin) {
        toast(`${displayName} menolak panggilan.`);
        endActiveCall(false);
      }
    } else if (data.action === 'end') {
      if (state.callState.active && state.callState.peerPin === senderPin) {
        toast(`Panggilan dengan ${displayName} berakhir.`);
        endActiveCall(false);
      }
    }
  } catch (err) {
    console.error('Call signal error:', err);
  }
};

async function acceptIncomingCall() {
  stopRingTone();
  unlockCallAudioElement();
  const peerPin = state.callState.peerPin;
  const mode = state.callState.mode;
  const offerSdp = state.callState.pendingOffer;

  document.getElementById('call-status-badge').textContent = `🟢 Menyambungkan ${mode}...`;
  document.getElementById('call-controls-incoming').classList.add('hidden');
  document.getElementById('call-controls-outgoing').classList.remove('hidden');
  applyLoudspeakerOutput();

  await prepareLocalCallMedia(mode);
  const pc = createPeerConnection(peerPin, mode);

  if (offerSdp) {
    await pc.setRemoteDescription(new RTCSessionDescription(offerSdp));
    for (const cand of state.callState.pendingCandidates) {
      await pc.addIceCandidate(new RTCIceCandidate(cand)).catch(() => {});
    }
    state.callState.pendingCandidates = [];

    const answer = await pc.createAnswer();
    await pc.setLocalDescription(answer);

    if (window.PingMeCloud) {
      window.PingMeCloud.sendCallSignal(peerPin, 'accept', mode, { sdp: pc.localDescription });
    }
  } else if (window.PingMeCloud) {
    window.PingMeCloud.sendCallSignal(peerPin, 'accept', mode);
  }

  startCallTimer();
  state.callState.fallbackTimer = setTimeout(() => {
    if (!state.callState.connected) startMediaRelayFallback();
  }, 2500);
}

function rejectIncomingCall() {
  if (window.PingMeCloud && state.callState.peerPin) {
    window.PingMeCloud.sendCallSignal(state.callState.peerPin, 'reject', state.callState.mode);
  }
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

  if (notifyPeer && peerPin && window.PingMeCloud) {
    window.PingMeCloud.sendCallSignal(peerPin, 'end', mode);
  }

  const c = state.chats.find(x => x.pin === peerPin);
  if (c && notifyPeer) {
    const t = new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
    c.messages.push({
      id: 'm-call-' + Date.now(),
      sender: 'me',
      text: `${mode === 'Video' ? '📹' : '📞'} Panggilan ${mode} (${dur.includes(':') ? dur : 'Selesai'})`,
      time: t,
      receipt: 'R'
    });
    persistChats();
    if (state.activeChatId === c.id) renderMessages();
  }
}

function toggleCallMicMute() {
  state.callState.micMuted = !state.callState.micMuted;
  if (state.callState.localStream) {
    state.callState.localStream.getAudioTracks().forEach(t => { t.enabled = !state.callState.micMuted; });
  }
  const btn = document.getElementById('btn-call-mute');
  if (btn) btn.innerHTML = state.callState.micMuted ? '🔇<span>Muted</span>' : '🎙️<span>Mic</span>';
  toast(state.callState.micMuted ? 'Mikrofon dibisukan' : 'Mikrofon aktif');
}

function toggleCallCam() {
  state.callState.camOff = !state.callState.camOff;
  if (state.callState.localStream) {
    state.callState.localStream.getVideoTracks().forEach(t => { t.enabled = !state.callState.camOff; });
  }
  const btn = document.getElementById('btn-call-cam');
  if (btn) btn.innerHTML = state.callState.camOff ? '🚫<span>Cam Off</span>' : '📷<span>Kamera</span>';
  toast(state.callState.camOff ? 'Kamera dimatikan' : 'Kamera diaktifkan');
}

// --- KAMERA LANGSUNG ---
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
    const stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: state.camFacingMode },
      audio: false
    });
    state.camStream = stream;
    const vid = document.getElementById('camera-video');
    vid.srcObject = stream;
  } catch (err) {
    toast('Kamera browser diblokir — silakan gunakan tombol "Kamera Bawaan HP".');
  }
}

function stopCameraStream() {
  if (state.camStream) {
    state.camStream.getTracks().forEach(t => t.stop());
    state.camStream = null;
  }
}

async function switchCameraFacing() {
  state.camFacingMode = state.camFacingMode === 'environment' ? 'user' : 'environment';
  await startCameraPreview();
}

function captureCameraSnapshot() {
  const vid = document.getElementById('camera-video');
  const canvas = document.getElementById('camera-canvas');
  if (!vid || !vid.videoWidth) {
    return toast('Kamera belum siap, coba tombol "Kamera Bawaan HP".');
  }
  const maxDim = 800;
  const scale = Math.min(maxDim / vid.videoWidth, maxDim / vid.videoHeight, 1);
  canvas.width = vid.videoWidth * scale;
  canvas.height = vid.videoHeight * scale;
  canvas.getContext('2d').drawImage(vid, 0, 0, canvas.width, canvas.height);

  state.camSnapshotData = canvas.toDataURL('image/jpeg', 0.8);
  const prev = document.getElementById('camera-preview-img');
  prev.src = state.camSnapshotData;
  vid.classList.add('hidden');
  prev.classList.remove('hidden');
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
    document.getElementById('camera-video').classList.add('hidden');
    prev.classList.remove('hidden');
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
    extraHtml: `<img src="${imgData}" onclick="downloadChatImage(this, '${fname}')" title="Klik untuk simpan foto" class="mt-1.5 rounded-xl max-h-48 object-cover cursor-pointer" /><button onclick="downloadChatImage(this, '${fname}')" class="mt-1.5 w-full bg-black/30 hover:bg-black/50 px-2.5 py-1 rounded-lg text-[10px] font-bold flex items-center justify-center gap-1">⬇ Simpan Gambar</button>`
  });
}

function closeCameraTool() {
  stopCameraStream();
  closeModal('camera-modal');
}

// --- VOICE NOTE AUDIO ASLI ---
async function startVoiceNote() {
  state.vnSeconds = 0;
  state.vnChunks = [];
  document.getElementById('vn-timer').textContent = '00:00';
  document.getElementById('vn-bar').classList.remove('hidden');

  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    state.vnStream = stream;
    const recorder = new MediaRecorder(stream);
    state.vnRecorder = recorder;
    recorder.ondataavailable = (ev) => {
      if (ev.data && ev.data.size > 0) state.vnChunks.push(ev.data);
    };
    recorder.start();
  } catch (err) {
    state.vnRecorder = null;
    toast('Izin mikrofon diblokir — merekam mode simulasi.');
  }

  state.vnInterval = setInterval(() => {
    state.vnSeconds++;
    const s = String(state.vnSeconds % 60).padStart(2, '0');
    const m = String(Math.floor(state.vnSeconds / 60)).padStart(2, '0');
    document.getElementById('vn-timer').textContent = `${m}:${s}`;
  }, 1000);
}

function stopVoiceNote(send) {
  clearInterval(state.vnInterval);
  document.getElementById('vn-bar').classList.add('hidden');
  const dur = document.getElementById('vn-timer').textContent;

  if (state.vnRecorder && state.vnRecorder.state !== 'inactive') {
    state.vnRecorder.onstop = () => {
      if (state.vnStream) {
        state.vnStream.getTracks().forEach(t => t.stop());
        state.vnStream = null;
      }
      if (!send) return;
      const blob = new Blob(state.vnChunks, { type: 'audio/webm' });
      const reader = new FileReader();
      reader.onloadend = () => {
        const audioDataUrl = reader.result;
        pushMessage({
          text: `🎙️ Pesan Suara (${dur})`,
          extraHtml: `<audio controls src="${audioDataUrl}" class="mt-1.5 w-full h-8 rounded-lg"></audio>`
        });
      };
      reader.readAsDataURL(blob);
    };
    state.vnRecorder.stop();
  } else if (send) {
    pushMessage({
      text: `🎙️ Pesan Suara (${dur})`,
      extraHtml: `<button onclick="toast('Memutar Voice Note (${dur})...')" class="mt-1.5 w-full bg-black/25 px-2.5 py-1 rounded-lg text-[10px] font-bold flex items-center justify-between"><span>▶ Putar Audio</span><span>${dur}</span></button>`
    });
  }
}

// --- RENDER PESAN ---
function resolveGroupSenderPhoto(c, m) {
  if (m.senderPhoto) return m.senderPhoto;
  if (m.senderPin) {
    const mem = c.members?.find(x => x.pin === m.senderPin);
    if (mem && mem.photo) return mem.photo;
    const contact = state.chats.find(x => x.pin === m.senderPin);
    if (contact && contact.photo) return contact.photo;
  }
  const byName = c.members?.find(x => x.name === m.senderName);
  return byName ? byName.photo : null;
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
      let incomingAvatarHtml = '';
      if (!me) {
        if (c.type === 'group') {
          const sPhoto = resolveGroupSenderPhoto(c, m);
          const initials = (m.senderName || 'AG').slice(0, 2).toUpperCase();
          incomingAvatarHtml = `
            <div class="w-7 h-7 rounded-xl bg-indigo-600 flex items-center justify-center font-bold text-[10px] text-white shrink-0 overflow-hidden shadow">
              ${sPhoto ? `<img src="${sPhoto}" class="w-full h-full object-cover" />` : initials}
            </div>
          `;
        } else {
          const dPhoto = c.photo;
          const dInitials = (c.avatar || c.name || 'PM').slice(0, 2).toUpperCase();
          incomingAvatarHtml = `
            <div class="w-7 h-7 rounded-xl ${c.color || 'bg-emerald-600'} flex items-center justify-center font-bold text-[10px] text-white shrink-0 overflow-hidden shadow">
              ${dPhoto ? `<img src="${dPhoto}" class="w-full h-full object-cover" />` : dInitials}
            </div>
          `;
        }
      }

      const senderTag = !me
        ? `<div class="text-[10px] font-bold ${c.type === 'group' ? 'text-amber-300' : 'text-emerald-300'} mb-0.5">${c.type === 'group' ? (m.senderName || 'Anggota') : c.name}</div>`
        : '';

      let extra = m.extraHtml || '';
      if (extra.includes('<img') && !extra.includes('downloadChatImage') && !extra.includes('Mengomentari Status')) {
        extra += `<button onclick="downloadChatImage(this, 'PingMe-Img-${m.id}.jpg')" class="mt-1.5 w-full bg-black/30 hover:bg-black/50 px-2.5 py-1 rounded-lg text-[10px] font-bold flex items-center justify-center gap-1">⬇ Simpan Gambar</button>`;
      }
      row.innerHTML = `
        ${incomingAvatarHtml}
        <div class="relative group max-w-[78%] px-3 py-2 rounded-2xl text-xs ${me ? 'bg-emerald-600 text-white' : 'bg-slate-800 text-slate-100'}">
          <button onclick="toggleMsgMenu('${m.id}')" class="float-right ml-2 text-[10px] opacity-75 hover:opacity-100 font-bold">▾</button>
          ${senderTag}
          <div>${m.text} ${m.edited ? '<span class="text-[9px] opacity-75">(diedit)</span>' : ''}</div>
          ${extra}
          <div class="text-[9px] opacity-75 text-right mt-1">${m.time} ${me ? `[${m.receipt || 'D'}]` : ''}</div>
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

async function pushMessage(msgObj) {
  const c = state.chats.find(x => x.id === state.activeChatId);
  if (!c || c.blocked) return false;
  const t = new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
  const msg = { id: 'm' + Date.now(), sender: 'me', time: t, receipt: '⏳', ...msgObj };
  c.messages.push(msg);
  persistChats();
  renderMessages();

  let delivered = true;
  if (c.type === 'direct' && window.PingMeCloud) {
    delivered = await window.PingMeCloud.sendMessage(c.pin, state.myName, msg.text, !!msg.isPing, msg.extraHtml || '');
    if (delivered && state.myPhoto && !c.photoSynced) {
      c.photoSynced = true;
      window.PingMeCloud.sendMessage(c.pin, state.myName, '__PROFILE_SYNC__', false, state.myPhoto);
    }
  } else if (c.type === 'group' && window.PingMeCloud) {
    await window.PingMeCloud.sendGroupMessage(c, msg);
  }

  msg.receipt = delivered ? 'R' : '!';
  persistChats();
  renderMessages();

  if (state.selfDestructSec > 0) {
    setTimeout(() => { c.messages = c.messages.filter(x => x.id !== msg.id); persistChats(); renderMessages(); toast('Pesan terhapus otomatis'); }, state.selfDestructSec * 1000);
  }
  return delivered;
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

function toggleAttachDrawer() { document.getElementById('attach-drawer').classList.toggle('hidden'); }

function openAttachTool(type) {
  toggleAttachDrawer();
  const title = document.getElementById('attach-tool-title');
  const body = document.getElementById('attach-tool-body');
  if (type === 'image') {
    title.textContent = '🖼️ Pilih Gambar dari Galeri';
    body.innerHTML = `<input type="file" id="att-img-file" accept="image/*" class="w-full bg-slate-950 border border-slate-700 rounded-xl p-2" /><input type="text" id="att-img-cap" placeholder="Keterangan..." class="w-full bg-slate-950 border border-slate-700 rounded-xl p-2 text-white" /><button onclick="sendAttachImage()" class="w-full bg-emerald-500 text-slate-950 font-bold py-2 rounded-xl">Kirim Gambar</button>`;
  } else if (type === 'video') {
    state.pendingVideoDataUrl = null;
    state.pendingVideoName = null;
    title.textContent = '🎬 Kirim Pesan Video';
    body.innerHTML = `
      <div id="vid-picker-step" class="space-y-2">
        <label class="block w-full bg-rose-500/20 border border-rose-500/40 text-rose-300 font-bold py-2.5 rounded-xl text-center cursor-pointer">
          📹 Rekam Video Kamera HP
          <input type="file" id="att-vid-cam" accept="video/*" capture="environment" onchange="handleVideoSelected(event)" class="hidden" />
        </label>
        <label class="block w-full bg-slate-800 hover:bg-slate-700 text-white font-bold py-2.5 rounded-xl text-center cursor-pointer">
          📁 Pilih Video dari Galeri (Maks 2.5 MB)
          <input type="file" id="att-vid-file" accept="video/*" onchange="handleVideoSelected(event)" class="hidden" />
        </label>
        <p class="text-[10px] text-slate-400 text-center">Gunakan video pendek (maks 2.5 MB) agar cepat terkirim lewat jaringan seluler.</p>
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
  if (file.size > 2.5 * 1024 * 1024) {
    return toast('⚠️ Ukuran video terlalu besar! Pilih video di bawah 2.5 MB agar terkirim ke server.');
  }
  const sizeMb = (file.size / (1024 * 1024)).toFixed(2);
  const reader = new FileReader();
  reader.onload = ev => {
    state.pendingVideoDataUrl = ev.target.result;
    state.pendingVideoName = file.name || `PingMe-Vid-${Date.now()}.mp4`;

    document.getElementById('vid-picker-step')?.classList.add('hidden');
    document.getElementById('vid-preview-step')?.classList.remove('hidden');
    const player = document.getElementById('att-vid-preview-player');
    if (player) player.src = state.pendingVideoDataUrl;
    const info = document.getElementById('att-vid-info');
    if (info) info.textContent = `${state.pendingVideoName} (${sizeMb} MB)`;
  };
  reader.readAsDataURL(file);
}

function resetPendingVideo() {
  state.pendingVideoDataUrl = null;
  state.pendingVideoName = null;
  document.getElementById('vid-preview-step')?.classList.add('hidden');
  document.getElementById('vid-picker-step')?.classList.remove('hidden');
}

async function confirmSendVideo() {
  if (!state.pendingVideoDataUrl) return toast('Pilih video terlebih dahulu!');
  const sendBtn = document.getElementById('btn-confirm-send-vid');
  if (sendBtn) {
    sendBtn.disabled = true;
    sendBtn.textContent = '⏳ Mengunggah...';
  }

  const cap = document.getElementById('att-vid-cap')?.value.trim() || state.pendingVideoName || 'Pesan Video Terenkripsi';
  const fname = `PingMe-Vid-${Date.now()}.mp4`;
  const vidUrl = state.pendingVideoDataUrl;

  state.pendingVideoDataUrl = null;
  closeModal('attach-tool-modal');
  toast('⏳ Mengirim video ke Cloud Supabase...');
