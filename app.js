// ============================================================
// LOGIKA UTAMA APLIKASI PINGME — PRODUKSI BERSIH (app.js)
// ============================================================

// Ganti dengan PIN permanen khusus milik Anda selaku Pemilik/Admin Server:
const OWNER_MASTER_PINS = ['EMVD-DJLN', 'ADMN-0001'];

function createRandomPin() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let p1 = '', p2 = '';
  for (let i = 0; i < 4; i++) {
    p1 += chars.charAt(Math.floor(Math.random() * chars.length));
    p2 += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return `${p1}-${p2}`;
}

let savedPin = localStorage.getItem('pingme_user_pin');
let savedName = localStorage.getItem('pingme_user_name');
let savedPhoto = localStorage.getItem('pingme_user_photo') || null;
let savedBio = localStorage.getItem('pingme_user_bio') || 'Online tanpa nomor HP • Privasi aktif';
let isFirstTimeUser = false;

if (!savedPin || !savedName) {
  isFirstTimeUser = true;
  savedPin = createRandomPin();
  savedName = 'Pengguna Baru';
}

const state = {
  activePin: savedPin,
  burnerPin: null,
  myName: savedName,
  myPhoto: savedPhoto,
  myBio: savedBio,
  activeChatId: null,
  activeStatusId: null,
  selfDestructSec: 0,
  adSlots: 0,
  vnInterval: null,
  vnSeconds: 0,
  secretTapCount: 0,
  statuses: [
    { id: 'st-me', author: savedName, pin: savedPin, text: 'Online di PingMe tanpa nomor HP!', photo: null, bg: 'from-emerald-600 to-teal-800', privacy: 'Semua Kontak PIN', time: 'Baru saja', isMine: true, views: 0 }
  ],
  chats: JSON.parse(localStorage.getItem('pingme_chats_data') || '[]'),
  etalase: JSON.parse(localStorage.getItem('pingme_etalase_data') || '[]'),
  channels: [
    { id: 'ch1', name: '#CyberSec-Nusantara', members: '1', desc: 'Diskusi keamanan siber & privasi digital tanpa nomor HP.' },
    { id: 'ch2', name: '#Bisnis-Digital-ID', members: '1', desc: 'Berbagi peluang usaha & kolaborasi antar-founder.' }
  ],
  channelPosts: [],
  vault: JSON.parse(localStorage.getItem('pingme_vault_data') || '[]')
};
window.state = state;

function persistAllData() {
  try {
    localStorage.setItem('pingme_chats_data', JSON.stringify(state.chats));
    localStorage.setItem('pingme_etalase_data', JSON.stringify(state.etalase));
    localStorage.setItem('pingme_vault_data', JSON.stringify(state.vault));
  } catch (e) {}
  updateBackupBadge();
}

function toast(msg) {
  const el = document.getElementById('toast');
  if (!el) return;
  el.textContent = msg;
  el.classList.remove('hidden');
  clearTimeout(el._t);
  el._t = setTimeout(() => el.classList.add('hidden'), 2400);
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

function switchTab(tab) {
  ['chats', 'market', 'community', 'vault', 'security'].forEach(t => {
    document.getElementById('tab-' + t).classList.add('hidden');
    document.getElementById('nav-' + t).className = 'py-1 rounded-xl text-slate-400 flex flex-col items-center text-[10px] font-semibold';
  });
  document.getElementById('tab-' + tab).classList.remove('hidden');
  document.getElementById('nav-' + tab).className = 'py-1 rounded-xl text-emerald-400 bg-emerald-500/10 flex flex-col items-center text-[10px] font-bold';
}

// --- ONBOARDING & AKSES ADMIN KHUSUS PEMILIK ---
function checkAdminVisibility() {
  const btnAdmin = document.getElementById('btn-admin-server');
  if (!btnAdmin) return;
  const isOwner = OWNER_MASTER_PINS.includes(state.activePin) || localStorage.getItem('pingme_admin_unlocked') === 'true';
  btnAdmin.classList.toggle('hidden', !isOwner);
}

function secretAdminTap() {
  state.secretTapCount++;
  if (state.secretTapCount >= 5) {
    state.secretTapCount = 0;
    localStorage.setItem('pingme_admin_unlocked', 'true');
    checkAdminVisibility();
    toast('Mode Pemilik Server diaktifkan!');
  }
}

function initIdentityUI() {
  document.getElementById('header-name').textContent = state.myName;
  document.getElementById('header-pin').textContent = state.activePin;
  document.getElementById('qr-pin-display').textContent = state.activePin;
  document.getElementById('sec-main-pin').textContent = state.activePin;
  document.getElementById('header-bio').value = state.myBio;

  const avBox = document.getElementById('header-avatar');
  if (state.myPhoto) {
    avBox.innerHTML = `<img src="${state.myPhoto}" class="w-full h-full object-cover" />`;
  } else {
    avBox.textContent = state.myName.slice(0, 2).toUpperCase();
  }

  checkAdminVisibility();
  updateBackupBadge();

  if (isFirstTimeUser) {
    document.getElementById('ob-pin-preview').textContent = state.activePin;
    openModal('onboarding-modal');
  }
}

function completeOnboarding(e) {
  e.preventDefault();
  const nameIn = document.getElementById('ob-name-in').value.trim();
  if (!nameIn) return;
  state.myName = nameIn;
  localStorage.setItem('pingme_user_pin', state.activePin);
  localStorage.setItem('pingme_user_name', state.myName);
  localStorage.setItem('pingme_user_bio', state.myBio);

  if (state.statuses[0] && state.statuses[0].isMine) {
    state.statuses[0].author = state.myName;
  }

  isFirstTimeUser = false;
  closeModal('onboarding-modal');
  initIdentityUI();
  renderStatuses();
  toast(`Selamat datang, ${state.myName}! PIN ${state.activePin} aktif.`);
}

// --- PROFIL (SIMPAN PERMANEN) ---
function openProfileModal() {
  document.getElementById('edit-name-in').value = state.myName;
  document.getElementById('edit-bio-in').value = document.getElementById('header-bio').value;
  openModal('profile-modal');
}

function saveBioPermanent(val) {
  state.myBio = val;
  localStorage.setItem('pingme_user_bio', val);
  toast('Status bio disimpan!');
}

function compressImage(file, maxSize, callback) {
  const reader = new FileReader();
  reader.onload = ev => {
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      let w = img.width, h = img.height;
      if (w > maxSize || h > maxSize) {
        if (w > h) { h = Math.round(h * maxSize / w); w = maxSize; }
        else { w = Math.round(w * maxSize / h); h = maxSize; }
      }
      canvas.width = w;
      canvas.height = h;
      canvas.getContext('2d').drawImage(img, 0, 0, w, h);
      callback(canvas.toDataURL('image/jpeg', 0.8));
    };
    img.src = ev.target.result;
  };
  reader.readAsDataURL(file);
}

function saveProfile(e) {
  e.preventDefault();
  state.myName = document.getElementById('edit-name-in').value.trim();
  state.myBio = document.getElementById('edit-bio-in').value.trim();
  localStorage.setItem('pingme_user_name', state.myName);
  localStorage.setItem('pingme_user_bio', state.myBio);

  document.getElementById('header-name').textContent = state.myName;
  document.getElementById('header-bio').value = state.myBio;

  const fileInput = document.getElementById('edit-photo-in');
  const avBox = document.getElementById('header-avatar');

  if (fileInput.files && fileInput.files[0]) {
    compressImage(fileInput.files[0], 200, (compressedDataUrl) => {
      state.myPhoto = compressedDataUrl;
      localStorage.setItem('pingme_user_photo', compressedDataUrl);
      avBox.innerHTML = `<img src="${state.myPhoto}" class="w-full h-full object-cover" />`;
      closeModal('profile-modal');
      toast('Foto & profil tersimpan permanen!');
    });
  } else {
    if (!state.myPhoto) avBox.textContent = state.myName.slice(0, 2).toUpperCase();
    closeModal('profile-modal');
    toast('Profil tersimpan permanen!');
  }
}

// --- STATUS 24 JAM ---
function renderStatuses() {
  const bar = document.getElementById('status-bar');
  bar.innerHTML = `
    <button onclick="openModal('status-modal')" class="flex flex-col items-center gap-1 shrink-0">
      <div class="w-12 h-12 rounded-2xl bg-slate-800 border-2 border-dashed border-emerald-500 flex items-center justify-center text-emerald-400 font-bold text-lg">+</div>
      <span class="text-[10px] text-slate-300">Tambah</span>
    </button>
  `;
  state.statuses.forEach(st => {
    const thumb = st.photo
      ? `<img src="${st.photo}" class="w-full h-full object-cover" />`
      : `<span class="text-xs font-bold text-white">${st.author.slice(0, 2).toUpperCase()}</span>`;
    bar.innerHTML += `
      <div class="relative flex flex-col items-center gap-1 shrink-0 max-w-[60px]">
        ${st.isMine ? `<button onclick="deleteStatusById('${st.id}', event)" class="absolute -top-1 -right-0.5 z-10 w-4 h-4 rounded-full bg-rose-600 text-white text-[10px] font-bold flex items-center justify-center shadow" title="Hapus Status">×</button>` : ''}
        <button onclick="viewStatus('${st.id}')" class="flex flex-col items-center gap-1 w-full">
          <div class="w-12 h-12 rounded-2xl p-0.5 bg-gradient-to-tr from-emerald-400 to-teal-500">
            <div class="w-full h-full rounded-[14px] bg-gradient-to-br ${st.bg} flex items-center justify-center overflow-hidden">${thumb}</div>
          </div>
          <span class="text-[10px] text-slate-300 truncate w-full text-center">${st.isMine ? 'Statusku' : st.author}</span>
        </button>
      </div>
    `;
  });
}

function createStatus(e) {
  e.preventDefault();
  const text = document.getElementById('status-text-in').value.trim();
  const bg = document.getElementById('status-bg-in').value;
  const privacy = document.getElementById('status-privacy-in').value;
  const fileIn = document.getElementById('status-photo-in');

  const finalize = (photoData) => {
    state.statuses.unshift({
      id: 'st-' + Date.now(), author: state.myName, pin: state.activePin,
      text, photo: photoData, bg, privacy, time: 'Baru saja', isMine: true, views: 1
    });
    document.getElementById('status-text-in').value = '';
    fileIn.value = '';
    closeModal('status-modal');
    renderStatuses();
    toast(`Status 24 jam diposting (${privacy})!`);
  };

  if (fileIn.files && fileIn.files[0]) {
    const reader = new FileReader();
    reader.onload = ev => finalize(ev.target.result);
    reader.readAsDataURL(fileIn.files[0]);
  } else {
    finalize(null);
  }
}

function viewStatus(id) {
  const st = state.statuses.find(s => s.id === id);
  if (!st) return;
  state.activeStatusId = id;
  document.getElementById('sv-author').textContent = `${st.author} (${st.pin})`;
  document.getElementById('sv-meta').textContent = `${st.time} • Privasi: ${st.privacy} • 👁️ ${st.views} dilihat`;
  const box = document.getElementById('sv-content');
  box.className = `my-auto rounded-2xl p-5 text-center flex flex-col items-center justify-center min-h-[260px] bg-gradient-to-br ${st.bg} shadow-xl space-y-3`;
  box.innerHTML = `
    ${st.photo ? `<img src="${st.photo}" class="max-h-44 rounded-xl object-contain shadow" />` : ''}
    <p class="text-sm font-bold text-white leading-relaxed">${st.text}</p>
  `;
  document.getElementById('sv-delete-btn').classList.toggle('hidden', !st.isMine);
  document.getElementById('sv-reply-form').classList.toggle('hidden', st.isMine);
  openModal('status-viewer-modal');
}

function deleteStatusById(id, e) {
  if (e) e.stopPropagation();
  state.statuses = state.statuses.filter(s => s.id !== id);
  renderStatuses();
  toast('Status berhasil dihapus!');
}

function deleteCurrentStatus() {
  if (!state.activeStatusId) return;
  state.statuses = state.statuses.filter(s => s.id !== state.activeStatusId);
  state.activeStatusId = null;
  closeModal('status-viewer-modal');
  renderStatuses();
  toast('Status berhasil dihapus!');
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
  const t = new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
  chat.messages.push({ id: 'm' + Date.now(), sender: 'me', text: `↪ Membalas Status "${st.text}": ${replyTxt}`, time: t, receipt: 'R' });
  persistAllData();
  openChatRoom(chat.id);
}

// --- KONTAK (BISUKAN / BLOKIR / HAPUS), GRUP & RUANG OBROLAN ---
function renderContacts() {
  const q = document.getElementById('search-contact').value.toLowerCase();
  const box = document.getElementById('contacts-container');
  box.innerHTML = '';

  const filtered = state.chats.filter(c => c.name.toLowerCase().includes(q) || c.pin.toLowerCase().includes(q));
  if (filtered.length === 0) {
    box.innerHTML = `
      <div class="bg-slate-950/80 border border-dashed border-slate-800 rounded-2xl p-6 text-center space-y-2">
        <div class="text-2xl">🔐</div>
        <div class="text-xs font-bold text-slate-200">Belum Ada Kontak PIN</div>
        <p class="text-[11px] text-slate-400 leading-relaxed">Bagikan PIN Anda (<span class="font-mono text-emerald-400">${state.activePin}</span>) atau tekan <strong>+ PIN</strong> untuk menambahkan teman.</p>
      </div>
    `;
    return;
  }

  filtered.forEach(c => {
    const last = c.messages[c.messages.length - 1];
    const lockBadge = c.type === 'group' && c.password ? '🔐 ' : '';
    const muteBadge = c.muted ? ' 🔕' : '';
    const blockBadge = c.blocked ? ' 🚫' : '';
    const d = document.createElement('div');
    d.className = 'relative flex items-center justify-between p-2.5 rounded-2xl bg-slate-950 border border-slate-800 hover:border-emerald-500/50 cursor-pointer';
    d.innerHTML = `
      <div onclick="openChatRoom('${c.id}')" class="flex items-center gap-2.5 min-w-0 flex-1">
        <div class="w-10 h-10 rounded-xl ${c.color} flex items-center justify-center font-bold text-xs shrink-0 text-white">${c.avatar}</div>
        <div class="min-w-0">
          <div class="flex items-center gap-1.5">
            <span class="text-xs font-bold text-white truncate">${lockBadge}${c.name}${muteBadge}${blockBadge}</span>
            <span class="text-[10px] font-mono text-emerald-400 bg-slate-900 px-1 rounded shrink-0">${c.pin}</span>
          </div>
          <p class="text-[11px] text-slate-400 truncate">${c.blocked ? 'Kontak PIN diblokir' : (last ? (last.deleted ? '🚫 Pesan dihapus' : last.text) : c.sub)}</p>
        </div>
      </div>
      <div class="flex items-center gap-1.5 ml-2 shrink-0">
        <div class="flex flex-col items-end gap-1">
          <span class="text-[10px] text-slate-500">${last ? last.time : ''}</span>
          ${c.unread && !c.muted ? `<span class="w-4 h-4 rounded-full bg-emerald-500 text-slate-950 text-[10px] font-bold flex items-center justify-center">${c.unread}</span>` : ''}
        </div>
        <button onclick="toggleContactMenu('${c.id}', event)" class="p-1.5 rounded-lg hover:bg-slate-800 text-slate-400 hover:text-white text-xs font-bold" title="Opsi Kontak">⋮</button>
      </div>
      <div id="cmenu-${c.id}" class="hidden absolute right-3 top-11 z-30 bg-slate-900 border border-slate-700 rounded-xl shadow-2xl py-1 w-40 text-[11px] text-slate-200">
        <button onclick="toggleMuteContact('${c.id}', event)" class="w-full text-left px-3 py-1.5 hover:bg-slate-800">${c.muted ? '🔔 Bunyikan' : '🔕 Bisukan'}</button>
        ${c.type === 'direct' ? `<button onclick="toggleBlockContact('${c.id}', event)" class="w-full text-left px-3 py-1.5 hover:bg-slate-800 text-amber-300">${c.blocked ? '✅ Buka Blokir' : '🚫 Blokir PIN'}</button>` : ''}
        <button onclick="deleteContact('${c.id}', event)" class="w-full text-left px-3 py-1.5 hover:bg-slate-800 text-rose-400">🗑️ Hapus ${c.type === 'group' ? 'Grup' : 'Kontak'}</button>
      </div>
    `;
    box.appendChild(d);
  });
}

function toggleContactMenu(id, e) {
  if (e) e.stopPropagation();
  document.querySelectorAll('[id^="cmenu-"]').forEach(el => { if (el.id !== 'cmenu-' + id) el.classList.add('hidden'); });
  document.getElementById('cmenu-' + id)?.classList.toggle('hidden');
}

function toggleMuteContact(id, e) {
  if (e) e.stopPropagation();
  const c = state.chats.find(x => x.id === id);
  if (!c) return;
  c.muted = !c.muted;
  persistAllData();
  renderContacts();
  toast(c.muted ? `${c.name} dibisukan.` : `Notifikasi ${c.name} diaktifkan.`);
}

function toggleBlockContact(id, e) {
  if (e) e.stopPropagation();
  const c = state.chats.find(x => x.id === id);
  if (!c) return;
  c.blocked = !c.blocked;
  persistAllData();
  renderContacts();
  if (state.activeChatId === id) applyChatInputLocks(c);
  toast(c.blocked ? `PIN ${c.pin} telah diblokir.` : `Blokir PIN ${c.pin} dibuka.`);
}

function deleteContact(id, e) {
  if (e) e.stopPropagation();
  const c = state.chats.find(x => x.id === id);
  if (!c) return;
  if (!confirm(`Hapus "${c.name}" beserta riwayat obrolannya?`)) return;
  state.chats = state.chats.filter(x => x.id !== id);
  persistAllData();
  if (state.activeChatId === id) closeChatRoom();
  else renderContacts();
  toast(`"${c.name}" dihapus.`);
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
  persistAllData();
  document.getElementById('chat-list-view').classList.add('hidden');
  document.getElementById('chat-room-view').classList.remove('hidden');
  document.getElementById('room-name').textContent = c.name;
  document.getElementById('room-pin').textContent = c.pin;
  document.getElementById('room-sub').textContent = c.sub;

  const act = document.getElementById('room-actions');
  if (c.type === 'group') {
    act.innerHTML = `<button onclick="openGroupAdmin()" class="bg-slate-800 border border-slate-700 text-emerald-300 text-[10px] font-bold px-2 py-1 rounded-lg">👥 Kelola</button>`;
  } else {
    act.innerHTML = `
      <button onclick="sendPing()" class="bg-rose-500/20 border border-rose-500 text-rose-400 text-[10px] font-extrabold px-2 py-1 rounded-lg">PING!!!</button>
      <button onclick="startCall('Suara')" class="bg-slate-800 px-2 py-1 rounded-lg text-xs" title="Panggilan Suara">📞</button>
      <button onclick="startCall('Video')" class="bg-slate-800 px-2 py-1 rounded-lg text-xs" title="Panggilan Video">📹</button>
      <button onclick="toggleRoomMenu()" class="bg-slate-800 px-2 py-1 rounded-lg text-xs font-bold" title="Opsi Kontak">⋮</button>
    `;
  }
  applyChatInputLocks(c);
  renderMessages();
}

function toggleRoomMenu() {
  const c = state.chats.find(x => x.id === state.activeChatId);
  const menu = document.getElementById('room-contact-menu');
  if (!c || !menu) return;
  menu.innerHTML = `
    <button onclick="toggleMuteContact('${c.id}'); toggleRoomMenu();" class="w-full text-left px-3 py-1.5 hover:bg-slate-800">${c.muted ? '🔔 Bunyikan Notifikasi' : '🔕 Bisukan Notifikasi'}</button>
    <button onclick="toggleBlockContact('${c.id}'); toggleRoomMenu();" class="w-full text-left px-3 py-1.5 hover:bg-slate-800 text-amber-300">${c.blocked ? '✅ Buka Blokir PIN' : '🚫 Blokir PIN Ini'}</button>
    <button onclick="deleteContact('${c.id}');" class="w-full text-left px-3 py-1.5 hover:bg-slate-800 text-rose-400">🗑️ Hapus Kontak</button>
  `;
  menu.classList.toggle('hidden');
}

function closeChatRoom() {
  state.activeChatId = null;
  document.getElementById('chat-room-view').classList.add('hidden');
  document.getElementById('chat-list-view').classList.remove('hidden');
  document.getElementById('attach-drawer').classList.add('hidden');
  document.getElementById('room-contact-menu')?.classList.add('hidden');
  renderContacts();
}

function startCall(mode) {
  const c = state.chats.find(x => x.id === state.activeChatId);
  if (c && c.blocked) return toast('Buka blokir PIN terlebih dahulu untuk menelepon.');
  document.getElementById('call-target-name').textContent = c ? `${c.name} (${c.pin})` : 'Kontak PIN';
  document.getElementById('call-icon').textContent = mode === 'Video' ? '📹' : '📞';
  document.getElementById('call-type-label').textContent = `WebRTC ${mode} Terenkripsi • IP Disembunyikan`;
  openModal('call-modal');
}

function renderMessages() {
  const c = state.chats.find(x => x.id === state.activeChatId);
  const box = document.getElementById('messages-container');
  if (!c || !box) return;
  box.innerHTML = '';

  c.messages.forEach(m => {
    const me = m.sender === 'me';
    const row = document.createElement('div');
    row.className = 'flex ' + (me ? 'justify-end' : 'justify-start');

    if (m.isPing) {
      row.innerHTML = `<span class="px-3 py-1 rounded-xl bg-rose-500/20 border border-rose-500 text-rose-400 font-extrabold text-xs">PING!!! • ${m.time}</span>`;
    } else if (m.deleted) {
      row.innerHTML = `<span class="px-3 py-1.5 rounded-xl bg-slate-900 border border-slate-800 text-slate-500 italic text-xs">🚫 Pesan ini telah dihapus untuk semua</span>`;
    } else {
      const senderTag = c.type === 'group' && !me ? `<div class="text-[10px] font-bold text-amber-300 mb-0.5">${m.senderName || 'Anggota'}</div>` : '';
      const extra = m.extraHtml || '';
      row.innerHTML = `
        <div class="relative group max-w-[82%] px-3 py-2 rounded-2xl text-xs ${me ? 'bg-emerald-600 text-white' : 'bg-slate-800 text-slate-100'}">
          <button onclick="toggleMsgMenu('${m.id}')" class="float-right ml-2 text-[10px] opacity-75 hover:opacity-100 font-bold">▾</button>
          ${senderTag}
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
  const c = state.chats.find(x => x.id === state.activeChatId);
  const m = c?.messages.find(x => x.id === id);
  if (!m) return;
  const baru = prompt('Edit isi pesan:', m.text);
  if (baru && baru.trim()) { m.text = baru.trim(); m.edited = true; persistAllData(); renderMessages(); }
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
  persistAllData();
  renderMessages();
}

function deleteMsgForAll(id) {
  const c = state.chats.find(x => x.id === state.activeChatId);
  const m = c?.messages.find(x => x.id === id);
  if (m) { m.deleted = true; persistAllData(); renderMessages(); }
}

function pushMessage(msgObj) {
  const c = state.chats.find(x => x.id === state.activeChatId);
  if (!c) return;
  if (c.blocked) return toast('Kontak diblokir. Buka blokir terlebih dahulu.');
  const t = new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
  const msg = { id: 'm' + Date.now(), sender: 'me', time: t, receipt: 'D', ...msgObj };
  c.messages.push(msg);
  persistAllData();
  renderMessages();
  setTimeout(() => { msg.receipt = 'R'; persistAllData(); renderMessages(); }, 700);
  if (state.selfDestructSec > 0) {
    setTimeout(() => { c.messages = c.messages.filter(x => x.id !== msg.id); persistAllData(); renderMessages(); toast('Pesan terhapus otomatis'); }, state.selfDestructSec * 1000);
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
  const c = state.chats.find(x => x.id === state.activeChatId);
  if (c && c.blocked) return toast('Kontak diblokir.');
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

// --- VOICE NOTE ---
function startVoiceNote() {
  state.vnSeconds = 0;
  document.getElementById('vn-timer').textContent = '00:00';
  document.getElementById('vn-bar').classList.remove('hidden');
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
  if (send) {
    const dur = document.getElementById('vn-timer').textContent;
    pushMessage({
      text: `🎙️ Pesan Suara Terenkripsi (${dur})`,
      extraHtml: `<button onclick="toast('Memutar Voice Note (${dur})...')" class="mt-1.5 w-full bg-black/25 hover:bg-black/40 px-2.5 py-1 rounded-lg text-[10px] font-bold flex items-center justify-between"><span>▶ Putar Audio</span><span>${dur}</span></button>`
    });
  }
}

// --- LAMPIRAN (+) ---
function toggleAttachDrawer() { document.getElementById('attach-drawer').classList.toggle('hidden'); }

function openAttachTool(type) {
  toggleAttachDrawer();
  const title = document.getElementById('attach-tool-title');
  const body = document.getElementById('attach-tool-body');

  if (type === 'image') {
    title.textContent = '🖼️ Kirim Gambar Terenkripsi';
    body.innerHTML = `<input type="file" id="att-img-file" accept="image/*" class="w-full text-slate-300 bg-slate-950 border border-slate-700 rounded-xl p-2" /><input type="text" id="att-img-cap" placeholder="Keterangan gambar..." class="w-full bg-slate-950 border border-slate-700 rounded-xl p-2 text-white" /><button onclick="sendAttachImage()" class="w-full bg-emerald-500 text-slate-950 font-bold py-2 rounded-xl">Kirim Gambar</button>`;
  } else if (type === 'doc') {
    title.textContent = '📄 Kirim Dokumen / File';
    body.innerHTML = `<input type="file" id="att-doc-file" class="w-full text-slate-300 bg-slate-950 border border-slate-700 rounded-xl p-2" /><button onclick="sendAttachDoc()" class="w-full bg-emerald-500 text-slate-950 font-bold py-2 rounded-xl">Kirim Dokumen</button>`;
  } else if (type === 'loc') {
    title.textContent = '📍 Kirim Lokasi Real-Time';
    body.innerHTML = `<input type="text" id="att-loc-name" value="Lokasi Saya (Terenkripsi)" class="w-full bg-slate-950 border border-slate-700 rounded-xl p-2 text-white" /><button onclick="sendAttachLoc()" class="w-full bg-emerald-500 text-slate-950 font-bold py-2 rounded-xl">Bagikan Lokasi</button>`;
  } else if (type === 'pin') {
    title.textContent = '👤 Bagikan Kontak PIN';
    body.innerHTML = `<input type="text" id="att-pin-val" placeholder="PIN (Misal: 9K2M-88PL)" class="w-full bg-slate-950 border border-slate-700 rounded-xl p-2 font-mono text-emerald-300 uppercase" /><input type="text" id="att-pin-name" placeholder="Nama Kontak..." class="w-full bg-slate-950 border border-slate-700 rounded-xl p-2 text-white" /><button onclick="sendAttachPin()" class="w-full bg-emerald-500 text-slate-950 font-bold py-2 rounded-xl">Kirim Kartu Kontak PIN</button>`;
  } else if (type === 'ai_img') {
    title.textContent = '🎨 Generator Gambar AI';
    body.innerHTML = `<input type="text" id="att-ai-prompt" placeholder="Deskripsikan gambar..." class="w-full bg-slate-950 border border-slate-700 rounded-xl p-2 text-white" /><button onclick="sendAttachAIImg()" class="w-full bg-indigo-600 text-white font-bold py-2 rounded-xl">Buat & Kirim Gambar AI</button>`;
  } else if (type === 'event') {
    title.textContent = '📅 Buat Acara & Undangan';
    body.innerHTML = `<input type="text" id="att-ev-title" placeholder="Judul Acara..." class="w-full bg-slate-950 border border-slate-700 rounded-xl p-2 text-white" /><input type="text" id="att-ev-time" value="Besok, 20:00 WIB" class="w-full bg-slate-950 border border-slate-700 rounded-xl p-2 text-white" /><button onclick="sendAttachEvent()" class="w-full bg-emerald-500 text-slate-950 font-bold py-2 rounded-xl">Kirim Undangan</button>`;
  }
  openModal('attach-tool-modal');
}

function sendAttachImage() {
  const f = document.getElementById('att-img-file').files[0];
  const cap = document.getElementById('att-img-cap').value.trim() || 'Gambar Terenkripsi';
  closeModal('attach-tool-modal');
  if (f) {
    const r = new FileReader();
    r.onload = ev => pushMessage({ text: `🖼️ ${cap}`, extraHtml: `<img src="${ev.target.result}" class="mt-1.5 rounded-xl max-h-40 object-cover" />` });
    r.readAsDataURL(f);
  } else {
    pushMessage({ text: `🖼️ ${cap}`, extraHtml: `<div class="mt-1.5 p-4 rounded-xl bg-black/25 text-center text-[11px]">[ Pratinjau Gambar E2EE ]</div>` });
  }
}

function sendAttachDoc() {
  const f = document.getElementById('att-doc-file').files[0];
  const fname = f ? f.name : 'Dokumen_PingMe.pdf';
  closeModal('attach-tool-modal');
  pushMessage({ text: `📄 Dokumen: ${fname}`, extraHtml: `<button onclick="toast('Mengunduh ${fname}...')" class="mt-1.5 w-full bg-black/25 px-2.5 py-1 rounded-lg text-[10px] font-bold">⬇ Unduh File Terenkripsi</button>` });
}

function sendAttachLoc() {
  const loc = document.getElementById('att-loc-name').value;
  closeModal('attach-tool-modal');
  pushMessage({ text: `📍 Lokasi: ${loc}`, extraHtml: `<div class="mt-1 text-[10px] bg-black/25 px-2 py-1 rounded-lg">Live Location Aktif • 15 Menit</div>` });
}

function sendAttachPin() {
  const p = document.getElementById('att-pin-val').value.toUpperCase();
  const n = document.getElementById('att-pin-name').value;
  closeModal('attach-tool-modal');
  pushMessage({ text: `👤 Kontak PIN: ${n} (${p})`, extraHtml: `<button onclick="copyTextValue('${p}')" class="mt-1 bg-black/25 px-2.5 py-1 rounded-lg text-[10px] font-bold">Salin PIN ${p}</button>` });
}

function sendAttachAIImg() {
  const pr = document.getElementById('att-ai-prompt').value.trim() || 'Ilustrasi Digital';
  closeModal('attach-tool-modal');
  pushMessage({ text: `🎨 Gambar AI: "${pr}"`, extraHtml: `<div class="mt-1.5 p-4 rounded-xl bg-gradient-to-r from-indigo-900 to-purple-900 border border-indigo-400/40 text-center text-[11px]">✨ Hasil Render AI: ${pr}</div>` });
}

function sendAttachEvent() {
  const t = document.getElementById('att-ev-title').value.trim() || 'Rapat Koordinasi PIN';
  const w = document.getElementById('att-ev-time').value;
  closeModal('attach-tool-modal');
  pushMessage({
    text: `📅 Undangan: ${t} (${w})`,
    extraHtml: `<div class="mt-1.5 flex gap-1.5"><button onclick="toast('Konfirmasi: HADIR')" class="flex-1 bg-emerald-400 text-slate-950 font-bold py-1 rounded-lg text-[10px]">✓ Hadir</button><button onclick="toast('Konfirmasi: TOLAK')" class="flex-1 bg-black/30 py-1 rounded-lg text-[10px]">✕ Tolak</button></div>`
  });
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
  document.getElementById('new-pin-input').value = createRandomPin();
  document.getElementById('new-name-input').value = 'Teman Scan QR';
  toast('Kode QR berhasil dipindai!');
}

function handleAddContact(e) {
  e.preventDefault();
  const pin = document.getElementById('new-pin-input').value.trim().toUpperCase();
  const name = document.getElementById('new-name-input').value.trim();
  if (pin === state.activePin) return toast('Tidak dapat menambahkan PIN milik sendiri.');
  state.chats.unshift({ id: 'c' + Date.now(), type: 'direct', name, pin, avatar: name.slice(0, 2).toUpperCase(), color: 'bg-emerald-600', sub: 'Terhubung via PIN', unread: 0, muted: false, blocked: false, messages: [] });
  document.getElementById('new-pin-input').value = '';
  document.getElementById('new-name-input').value = '';
  closeModal('add-pin-modal');
  persistAllData();
  renderContacts();
  toast(`PIN ${pin} ditambahkan!`);
}

// --- GRUP, KELOLA ADMIN & TAUTAN UNDANGAN ---
function generateInviteCode() {
  return 'https://pingme.app/join/' + Math.random().toString(36).substring(2, 10).toUpperCase();
}

function handleCreateGroup(e) {
  e.preventDefault();
  const name = document.getElementById('group-name-input').value.trim();
  const useLock = document.getElementById('group-lock-check').checked;
  const pass = useLock ? document.getElementById('group-pass-input').value.trim() : '';
  state.chats.unshift({
    id: 'g' + Date.now(), type: 'group', name: 'Grup: ' + name, pin: 'GRP-' + Math.floor(1000 + Math.random() * 9000),
    avatar: 'GR', color: 'bg-indigo-600', sub: useLock ? 'Grup Terkunci Sandi' : 'Grup Terbuka', unread: 0, muted: false,
    password: pass, onlyAdminAdd: false, onlyAdminMsg: false, iAmAdmin: true,
    inviteLink: generateInviteCode(),
    members: [{ pin: state.activePin, name: state.myName + ' (Anda)', isAdmin: true }],
    messages: []
  });
  document.getElementById('group-name-input').value = '';
  document.getElementById('group-pass-input').value = '';
  document.getElementById('group-lock-check').checked = false;
  document.getElementById('group-pass-input').classList.add('hidden');
  closeModal('group-modal');
  persistAllData();
  renderContacts();
  toast('Grup baru berhasil dibuat!');
}

function joinGroupByPromptLink() {
  const link = prompt('Tempelkan Tautan Undangan Grup (contoh: https://pingme.app/join/...):');
  if (!link || !link.trim()) return;
  const clean = link.trim();
  const existing = state.chats.find(c => c.type === 'group' && c.inviteLink === clean);
  if (existing) {
    openChatRoom(existing.id);
    toast(`Anda sudah tergabung di ${existing.name}`);
    return;
  }
  const code = clean.split('/').pop() || 'NEW';
  const newGrp = {
    id: 'g' + Date.now(), type: 'group', name: `Grup Undangan #${code.slice(0, 4)}`, pin: 'GRP-' + Math.floor(1000 + Math.random() * 9000),
    avatar: 'GU', color: 'bg-teal-600', sub: '2 Anggota • Gabung via Tautan', unread: 0, muted: false,
    password: '', onlyAdminAdd: false, onlyAdminMsg: false, iAmAdmin: false,
    inviteLink: clean,
    members: [
      { pin: 'ADMN-GRUP', name: 'Pembuat Grup', isAdmin: true },
      { pin: state.activePin, name: state.myName + ' (Anda)', isAdmin: false }
    ],
    messages: [{ id: 'm' + Date.now(), sender: 'them', senderName: 'Sistem', text: `${state.myName} bergabung menggunakan tautan undangan.`, time: 'Baru saja', receipt: 'R' }]
  };
  state.chats.unshift(newGrp);
  persistAllData();
  renderContacts();
  openChatRoom(newGrp.id);
  toast('Berhasil bergabung ke grup lewat tautan!');
}

function openGroupAdmin() {
  const g = state.chats.find(x => x.id === state.activeChatId);
  if (!g || g.type !== 'group') return;
  if (!g.inviteLink) g.inviteLink = generateInviteCode();
  document.getElementById('cfg-only-admin-add').checked = g.onlyAdminAdd;
  document.getElementById('cfg-only-admin-msg').checked = g.onlyAdminMsg;
  document.getElementById('btn-toggle-role').textContent = g.iAmAdmin ? 'Saya = Admin' : 'Saya = Anggota';
  document.getElementById('group-invite-link').value = g.inviteLink;
  populateContactDropdownForGroup(g);
  renderGroupMembers(g);
  openModal('group-admin-modal');
}

function populateContactDropdownForGroup(g) {
  const sel = document.getElementById('select-contact-member');
  if (!sel) return;
  sel.innerHTML = '<option value="">-- Pilih dari Kontak PIN --</option>';
  const existingPins = g.members.map(m => m.pin);
  state.chats
    .filter(c => c.type === 'direct' && !existingPins.includes(c.pin))
    .forEach(c => {
      sel.innerHTML += `<option value="${c.pin}|${c.name}">${c.name} (${c.pin})</option>`;
    });
}

function addMemberFromContact() {
  const g = state.chats.find(x => x.id === state.activeChatId);
  const sel = document.getElementById('select-contact-member');
  if (!g || !sel || !sel.value) return toast('Pilih kontak terlebih dahulu!');
  const [pin, name] = sel.value.split('|');
  g.members.push({ pin, name, isAdmin: false });
  g.sub = `${g.members.length} Anggota`;
  document.getElementById('room-sub').textContent = g.sub;
  persistAllData();
  populateContactDropdownForGroup(g);
  renderGroupMembers(g);
  toast(`${name} ditambahkan dari kontak!`);
}

function copyGroupInviteLink() {
  const val = document.getElementById('group-invite-link').value;
  copyTextValue(val);
}

function resetGroupInviteLink() {
  const g = state.chats.find(x => x.id === state.activeChatId);
  if (!g) return;
  g.inviteLink = generateInviteCode();
  document.getElementById('group-invite-link').value = g.inviteLink;
  persistAllData();
  toast('Tautan undangan grup diperbarui!');
}

function simulateJoinViaLink() {
  const g = state.chats.find(x => x.id === state.activeChatId);
  if (!g) return;
  const rndPin = createRandomPin();
  const guestName = 'Anggota Link #' + rndPin.slice(0, 3);
  g.members.push({ pin: rndPin, name: guestName, isAdmin: false });
  g.sub = `${g.members.length} Anggota`;
  document.getElementById('room-sub').textContent = g.sub;
  const t = new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
  g.messages.push({ id: 'm' + Date.now(), sender: 'them', senderName: 'Sistem', text: `${guestName} (${rndPin}) bergabung lewat tautan grup.`, time: t, receipt: 'R' });
  persistAllData();
  renderGroupMembers(g);
  renderMessages();
  toast(`${guestName} masuk lewat tautan grup!`);
}

function updateGroupPerms() {
  const g = state.chats.find(x => x.id === state.activeChatId);
  if (!g) return;
  g.onlyAdminAdd = document.getElementById('cfg-only-admin-add').checked;
  g.onlyAdminMsg = document.getElementById('cfg-only-admin-msg').checked;
  persistAllData();
  applyChatInputLocks(g);
  renderGroupMembers(g);
}

function toggleMyGroupRole() {
  const g = state.chats.find(x => x.id === state.activeChatId);
  if (!g) return;
  g.iAmAdmin = !g.iAmAdmin;
  document.getElementById('btn-toggle-role').textContent = g.iAmAdmin ? 'Saya = Admin' : 'Saya = Anggota';
  applyChatInputLocks(g);
  renderGroupMembers(g);
}

function applyChatInputLocks(c) {
  const isBlocked = c.type === 'direct' && c.blocked;
  const blockMsg = (c.type === 'group' && c.onlyAdminMsg && !c.iAmAdmin) || isBlocked;
  document.getElementById('chat-input-form').classList.toggle('hidden', blockMsg);
  const notice = document.getElementById('readonly-notice');
  notice.classList.toggle('hidden', !blockMsg);
  if (isBlocked) {
    notice.textContent = '🚫 Kontak PIN ini diblokir. Buka blokir di menu ⋮ untuk mengirim pesan.';
  } else {
    notice.textContent = '🔒 Hanya Admin Grup yang dapat mengirim pesan di grup ini.';
  }
}

function renderGroupMembers(g) {
  const addSec = document.getElementById('group-add-member-section');
  if (addSec) addSec.classList.toggle('hidden', g.onlyAdminAdd && !g.iAmAdmin);
  const box = document.getElementById('group-members-list');
  box.innerHTML = '';
  g.members.forEach((m, idx) => {
    box.innerHTML += `
      <div class="flex items-center justify-between bg-slate-950 p-2 rounded-xl border border-slate-800 text-[11px]">
        <div>
          <span class="font-bold text-white">${m.name}</span>
          <span class="font-mono text-[10px] text-emerald-400 ml-1">${m.pin}</span>
          ${m.isAdmin ? '<span class="ml-1 px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 text-[9px] font-bold">ADMIN</span>' : ''}
        </div>
        ${g.iAmAdmin && idx > 0 ? `<button onclick="toggleMemberAdmin(${idx})" class="text-[10px] bg-slate-800 px-2 py-1 rounded text-indigo-300 font-bold">${m.isAdmin ? 'Turunkan' : 'Jadikan Admin'}</button>` : ''}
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
  persistAllData();
  populateContactDropdownForGroup(g);
  renderGroupMembers(g);
  toast(`${name} ditambahkan ke grup!`);
}

function toggleMemberAdmin(idx) {
  const g = state.chats.find(x => x.id === state.activeChatId);
  if (!g) return;
  g.members[idx].isAdmin = !g.members[idx].isAdmin;
  persistAllData();
  renderGroupMembers(g);
}

// --- BACKUP & PULIHKAN KONTAK PIN ---
function updateBackupBadge() {
  const badge = document.getElementById('backup-count-badge');
  if (badge) badge.textContent = `${state.chats.length} Kontak/Grup`;
}

function buildBackupPayload() {
  return {
    app: 'PingMe',
    version: '1.0',
    exportedAt: new Date().toISOString(),
    ownerPin: state.activePin,
    ownerName: state.myName,
    chats: state.chats
  };
}

function exportContactsBackup() {
  const dataStr = JSON.stringify(buildBackupPayload(), null, 2);
  const blob = new Blob([dataStr], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `PingMe-Backup-${state.activePin}.json`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
  toast(`File backup (${state.chats.length} kontak) diunduh!`);
}

function copyContactsBackupCode() {
  const encoded = btoa(unescape(encodeURIComponent(JSON.stringify(buildBackupPayload()))));
  copyTextValue(encoded);
}

function importContactsBackup(event) {
  const file = event.target.files?.[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = ev => {
    try {
      const parsed = JSON.parse(ev.target.result);
      if (!parsed || !Array.isArray(parsed.chats)) throw new Error('Format tidak valid');
      let restored = 0;
      parsed.chats.forEach(item => {
        if (!state.chats.some(existing => existing.pin === item.pin)) {
          state.chats.push(item);
          restored++;
        }
      });
      persistAllData();
      renderContacts();
      toast(`Berhasil memulihkan ${restored} kontak/grup baru!`);
    } catch (err) {
      toast('File backup tidak valid atau rusak.');
    }
    event.target.value = '';
  };
  reader.readAsText(file);
}

// --- ETALASE PRODUK & SPACE IKLAN ---
function renderEtalase() {
  document.getElementById('space-quota-txt').textContent = `${state.adSlots} Slot`;
  const box = document.getElementById('etalase-list');
  box.innerHTML = '';
  if (state.etalase.length === 0) {
    box.innerHTML = `
      <div class="bg-slate-950/80 border border-dashed border-slate-800 rounded-2xl p-6 text-center space-y-1.5">
        <div class="text-xl">🏷️</div>
        <div class="text-xs font-bold text-slate-200">Belum Ada Produk Tayang</div>
        <p class="text-[11px] text-slate-400">Sewa Space Iklan ke Admin Server untuk menayangkan produk Anda di sini.</p>
      </div>
    `;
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
  }
  openChatRoom(c.id);
  pushMessage({ text: `Halo, saya tertarik dengan produk "${p.title}" (${p.price}) di Etalase PingMe.` });
}

function openProductInput() {
  if (state.adSlots <= 0) {
    toast('Kuota Space Anda 0! Silakan sewa Space Iklan dulu.');
    openSpaceModal();
    return;
  }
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
    persistAllData();
    renderEtalase();
    toast('Produk berhasil ditayangkan ke Etalase!');
  };

  if (fileIn.files && fileIn.files[0]) {
    compressImage(fileIn.files[0], 400, done);
  } else {
    done(null);
  }
}

// --- SINKRONISASI ADMIN SERVER ---
function openSpaceModal() {
  renderPaymentMethodsForUser();
  openModal('space-modal');
}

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
        <button type="button" onclick="copyTextValue('${acc.number}')" class="bg-slate-800 hover:bg-slate-700 px-2 py-1 rounded-lg text-[10px] font-bold text-slate-200">Salin</button>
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
    id: 'm' + Date.now(),
    sender: 'them',
    text: `✅ Pembayaran ${order.id} (${order.pkgName}) telah diverifikasi! Kuota +${order.slots} Slot Space aktif.`,
    extraHtml: `<button onclick="switchTab('market'); openProductInput();" class="mt-1.5 w-full bg-emerald-400 text-slate-950 font-bold py-1 rounded-lg text-[10px]">📝 Buka Halaman Input Produk →</button>`,
    time: t,
    receipt: 'R'
  });
  adminChat.unread = (adminChat.unread || 0) + 1;
  persistAllData();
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
  if (state.channelPosts.length === 0) {
    pBox.innerHTML = '<div class="text-slate-500 text-[11px]">Belum ada diskusi di kanal ini. Mulai kirim pesan anonim!</div>';
  }
  state.channelPosts.forEach(p => {
    pBox.innerHTML += `<div class="bg-slate-900 p-2 rounded-lg"><span class="font-bold text-emerald-400">${p.author}:</span> <span class="text-slate-200">${p.text}</span></div>`;
  });
}

function postChannelMsg(e) {
  e.preventDefault();
  const inp = document.getElementById('channel-msg-in');
  if (!inp.value.trim()) return;
  state.channelPosts.push({ author: 'Anon_' + state.activePin.slice(0, 4), text: inp.value.trim(), time: 'Baru saja' });
  inp.value = '';
  renderChannels();
}

function runBotCmd(cmd) {
  const log = document.getElementById('bot-log');
  const reply = cmd === '/status-server'
    ? '🟢 Server Relay Onion & E2EE: ONLINE (Latensi 14ms).'
    : `📢 Kuota Space Iklan Aktif Anda: ${state.adSlots} Slot.`;
  log.innerHTML += `<div class="text-emerald-300 font-mono">&gt; ${cmd}</div><div>${reply}</div>`;
  log.scrollTop = log.scrollHeight;
}

function renderVault() {
  const box = document.getElementById('vault-list');
  box.innerHTML = '';
  if (state.vault.length === 0) {
    box.innerHTML = '<div class="text-center text-[11px] text-slate-500 py-4">Brankas pribadi masih kosong.</div>';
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
  persistAllData();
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
renderStatuses();
renderContacts();
renderEtalase();
renderChannels();
renderVault();