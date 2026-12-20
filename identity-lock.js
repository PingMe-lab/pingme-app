// ============================================================
// MODUL IDENTITAS PERMANEN: 1 HP = 1 PIN & ANTI-RESET REFRESH
// (identity-lock.js)
// ============================================================
window.PingMeIdentity = {
  DEVICE_HASH: '',
  GENERATED_PIN: '',

  async computeDeviceHash() {
    if (this.DEVICE_HASH) return this.DEVICE_HASH;
    try {
      let glInfo = '';
      try {
        const canvas = document.createElement('canvas');
        const gl = canvas.getContext('webgl') || canvas.getContext('experimental-webgl');
        if (gl) {
          const dbg = gl.getExtension('WEBGL_debug_renderer_info');
          glInfo = dbg ? (gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || '') : '';
        }
      } catch (_) {}

      const raw = [
        screen.width + 'x' + screen.height,
        screen.colorDepth || 24,
        window.devicePixelRatio || 1,
        navigator.hardwareConcurrency || 4,
        navigator.deviceMemory || 4,
        Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Jakarta',
        navigator.platform || 'device',
        glInfo
      ].join('|');

      if (window.crypto && window.crypto.subtle) {
        const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(raw));
        const arr = Array.from(new Uint8Array(buf));
        this.DEVICE_HASH = arr.map(b => b.toString(16).padStart(2, '0')).join('');
      } else {
        let h = 0;
        for (let i = 0; i < raw.length; i++) h = ((h << 5) - h) + raw.charCodeAt(i);
        this.DEVICE_HASH = 'DEV_' + Math.abs(h).toString(16).toUpperCase();
      }
    } catch (_) {
      this.DEVICE_HASH = 'DEV_FIXED_LOCAL';
    }
    return this.DEVICE_HASH;
  },

  derivePinFromHash(hash) {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let out = '';
    for (let i = 0; i < 8; i++) {
      const hexPair = parseInt(hash.slice(i * 2, i * 2 + 2) || '1A', 16);
      out += chars[hexPair % chars.length];
      if (i === 3) out += '-';
    }
    return out;
  },

  generateSeedPhrase() {
    const words = [
      'elang', 'bintang', 'samudra', 'gunung', 'cahaya', 'angin', 'hutan', 'awan',
      'permata', 'surya', 'bulan', 'pelangi', 'nusa', 'raya', 'kunci', 'aman',
      'sandi', 'teras', 'kilat', 'ombak', 'lembah', 'bukit', 'telaga', 'senja'
    ];
    const picked = [];
    for (let i = 0; i < 12; i++) {
      picked.push(words[Math.floor(Math.random() * words.length)]);
    }
    return picked.join(' ');
  },

  // Cari identitas yang sudah tersimpan di semua kemungkinan kunci localStorage
  readSavedIdentity() {
    const keysToCheck = [
      'pingme_permanent_identity',
      'pingme_state_v1',
      'pingme_state',
      'pingme_user_profile'
    ];
    for (const k of keysToCheck) {
      try {
        const raw = localStorage.getItem(k);
        if (!raw) continue;
        const obj = JSON.parse(raw);
        const pin = obj.myPin || obj.pin;
        const name = obj.myName || obj.name;
        if (pin && name && !String(pin).includes('----')) {
          return {
            pin: String(pin).toUpperCase().trim(),
            name: String(name).trim(),
            bio: obj.myBio || obj.bio || 'Online di PingMe...',
            photo: obj.myPhoto || obj.photo || ''
          };
        }
      } catch (_) {}
    }

    // Pemindaian seluruh localStorage bila kunci memakai nama lain
    try {
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (!key || !key.toLowerCase().includes('pingme')) continue;
        const obj = JSON.parse(localStorage.getItem(key) || '{}');
        const pin = obj.myPin || obj.pin;
        const name = obj.myName || obj.name;
        if (pin && name && !String(pin).includes('----')) {
          return {
            pin: String(pin).toUpperCase().trim(),
            name: String(name).trim(),
            bio: obj.myBio || obj.bio || 'Online di PingMe...',
            photo: obj.myPhoto || obj.photo || ''
          };
        }
      }
    } catch (_) {}

    return null;
  },

  persistPermanentIdentity(data) {
    try {
      localStorage.setItem('pingme_permanent_identity', JSON.stringify(data));
      const existingState = JSON.parse(localStorage.getItem('pingme_state_v1') || '{}');
      existingState.myPin = data.pin;
      existingState.myName = data.name;
      existingState.myBio = data.bio || existingState.myBio || 'Online di PingMe...';
      if (data.photo) existingState.myPhoto = data.photo;
      localStorage.setItem('pingme_state_v1', JSON.stringify(existingState));
    } catch (_) {}
  },

  hideOnboardingImmediately() {
    const modal = document.getElementById('onboarding-modal');
    if (modal) {
      modal.classList.add('hidden');
      modal.style.display = 'none';
    }
  },

  applyIdentityToApp(saved) {
    if (!saved || !saved.pin) return;
    this.hideOnboardingImmediately();
    this.persistPermanentIdentity(saved);

    if (window.state) {
      window.state.myPin = saved.pin;
      window.state.myName = saved.name;
      window.state.myBio = saved.bio || 'Online di PingMe...';
      if (saved.photo) window.state.myPhoto = saved.photo;
      if (typeof window.saveState === 'function') {
        try { window.saveState(); } catch (_) {}
      }
      if (typeof window.renderAll === 'function') {
        try { window.renderAll(); } catch (_) {}
      }
    }

    const hName = document.getElementById('header-name');
    const hPin = document.getElementById('header-pin');
    if (hName) hName.textContent = saved.name;
    if (hPin) hPin.textContent = saved.pin;

    if (!localStorage.getItem('pingme_recovery_seed')) {
      localStorage.setItem('pingme_recovery_seed', this.generateSeedPhrase());
    }
    const seedBox = document.getElementById('privacy-recovery-seed');
    if (seedBox) seedBox.textContent = localStorage.getItem('pingme_recovery_seed');
  },

  async init() {
    const hash = await this.computeDeviceHash();
    const derivedPin = this.derivePinFromHash(hash);
    this.GENERATED_PIN = derivedPin;

    const previewEl = document.getElementById('onboard-pin-preview');
    const statusEl = document.getElementById('device-lock-status');
    if (previewEl) previewEl.textContent = derivedPin;
    if (statusEl) statusEl.textContent = '✓ Perangkat terkunci ke PIN permanen ini.';

    // 1. Cek langsung memori lokal — jika sudah pernah daftar, JANGAN PERNAH tampilkan onboarding lagi
    const saved = this.readSavedIdentity();
    if (saved) {
      this.applyIdentityToApp(saved);
      return;
    }

    // 2. Jika localStorage bersih (misal buka di browser lain di HP sama), cek Supabase Cloud
    if (window.PingMeCloud && typeof window.PingMeCloud.findIdentityByDeviceHash === 'function') {
      try {
        const cloudAcc = await window.PingMeCloud.findIdentityByDeviceHash(hash);
        if (cloudAcc && cloudAcc.pin) {
          this.applyRecoveredState(cloudAcc);
          return;
        }
      } catch (_) {}
    }
  },

  applyRecoveredState(acc) {
    let backup = {};
    try { backup = JSON.parse(acc.backup_json || '{}'); } catch (_) {}

    const idData = {
      pin: acc.pin,
      name: acc.display_name || 'PingMe User',
      bio: acc.bio || 'Online di PingMe...',
      photo: acc.photo_url || ''
    };
    this.persistPermanentIdentity(idData);

    if (window.state) {
      window.state.myPin = idData.pin;
      window.state.myName = idData.name;
      window.state.myBio = idData.bio;
      if (idData.photo) window.state.myPhoto = idData.photo;
      if (Array.isArray(backup.contacts)) window.state.contacts = backup.contacts;
      if (Array.isArray(backup.groups)) window.state.groups = backup.groups;
      if (typeof window.saveState === 'function') window.saveState();
      if (typeof window.renderAll === 'function') window.renderAll();
    }

    this.hideOnboardingImmediately();
    localStorage.setItem('pingme_recovery_seed', acc.recovery_seed || this.generateSeedPhrase());

    const hName = document.getElementById('header-name');
    const hPin = document.getElementById('header-pin');
    const seedBox = document.getElementById('privacy-recovery-seed');
    if (hName) hName.textContent = idData.name;
    if (hPin) hPin.textContent = idData.pin;
    if (seedBox) seedBox.textContent = localStorage.getItem('pingme_recovery_seed');
  }
};

// Jalankan pengecekan identitas secepat mungkin sebelum render selesai
(function immediateBootCheck() {
  const saved = window.PingMeIdentity.readSavedIdentity();
  if (saved) {
    window.PingMeIdentity.hideOnboardingImmediately();
  }
})();

window.switchOnboardMode = function (mode) {
  const formNew = document.getElementById('onboard-form-new');
  const formRec = document.getElementById('onboard-form-recover');
  const tabNew = document.getElementById('tab-onboard-new');
  const tabRec = document.getElementById('tab-onboard-recover');
  if (!formNew || !formRec) return;

  if (mode === 'recover') {
    formNew.classList.add('hidden');
    formRec.classList.remove('hidden');
    if (tabRec) tabRec.className = 'py-2 rounded-lg text-xs font-bold bg-amber-500 text-slate-950 transition';
    if (tabNew) tabNew.className = 'py-2 rounded-lg text-xs font-bold text-slate-400 hover:text-white transition';
  } else {
    formRec.classList.add('hidden');
    formNew.classList.remove('hidden');
    if (tabNew) tabNew.className = 'py-2 rounded-lg text-xs font-bold bg-emerald-500 text-slate-950 transition';
    if (tabRec) tabRec.className = 'py-2 rounded-lg text-xs font-bold text-slate-400 hover:text-white transition';
  }
};

window.completeOnboarding = async function (e) {
  if (e && e.preventDefault) e.preventDefault();
  const nameVal = (document.getElementById('onboard-name')?.value || '').trim();
  if (!nameVal) return;

  const hash = await window.PingMeIdentity.computeDeviceHash();
  const pin = window.PingMeIdentity.GENERATED_PIN || window.PingMeIdentity.derivePinFromHash(hash);
  const bioVal = (document.getElementById('onboard-bio')?.value || '').trim() || 'Online di PingMe...';
  const seed = localStorage.getItem('pingme_recovery_seed') || window.PingMeIdentity.generateSeedPhrase();
  localStorage.setItem('pingme_recovery_seed', seed);

  const idData = {
    pin,
    name: nameVal,
    bio: bioVal,
    photo: (window.state && window.state.myPhoto) || ''
  };
  window.PingMeIdentity.applyIdentityToApp(idData);

  if (window.PingMeCloud && typeof window.PingMeCloud.registerPinIdentity === 'function') {
    window.PingMeCloud.registerPinIdentity({
      pin,
      device_hash: hash,
      display_name: nameVal,
      photo_url: idData.photo,
      bio: bioVal,
      recovery_seed: seed,
      backup_json: JSON.stringify({
        contacts: (window.state && window.state.contacts) || [],
        groups: (window.state && window.state.groups) || []
      })
    }).catch(() => {});
  }
};

window.recoverExistingAccount = async function (e) {
  if (e && e.preventDefault) e.preventDefault();
  const pin = (document.getElementById('recover-pin-input')?.value || '').trim().toUpperCase();
  const seed = (document.getElementById('recover-seed-input')?.value || '').trim().toLowerCase();
  if (!pin || !seed) return;

  const btn = document.getElementById('btn-recover-pin');
  if (btn) btn.textContent = '⏳ Memverifikasi ke Cloud...';

  try {
    if (window.PingMeCloud && typeof window.PingMeCloud.recoverPinIdentity === 'function') {
      const hash = await window.PingMeIdentity.computeDeviceHash();
      const acc = await window.PingMeCloud.recoverPinIdentity(pin, seed, hash);
      if (acc && acc.pin) {
        window.PingMeIdentity.applyRecoveredState(acc);
        if (window.showToast) window.showToast('✅ Akun berhasil dipindahkan ke perangkat ini!');
        return;
      }
    }
    if (window.showToast) window.showToast('❌ PIN atau 12-Word Recovery Seed tidak cocok.');
  } catch (_) {
    if (window.showToast) window.showToast('Gagal memulihkan akun, periksa koneksi.');
  } finally {
    if (btn) btn.textContent = '📲 Pulihkan & Pindahkan Akun ke HP Ini';
  }
};

window.syncAccountNowToCloud = async function () {
  const saved = window.PingMeIdentity.readSavedIdentity();
  const pin = (window.state && window.state.myPin) || (saved && saved.pin);
  if (!pin) return;

  const seed = localStorage.getItem('pingme_recovery_seed') || window.PingMeIdentity.generateSeedPhrase();
  localStorage.setItem('pingme_recovery_seed', seed);
  const hash = await window.PingMeIdentity.computeDeviceHash();

  if (window.PingMeCloud && typeof window.PingMeCloud.syncFullAccountToCloud === 'function') {
    await window.PingMeCloud.syncFullAccountToCloud({
      pin,
      device_hash: hash,
      display_name: (window.state && window.state.myName) || saved?.name || 'PingMe User',
      photo_url: (window.state && window.state.myPhoto) || saved?.photo || '',
      bio: (window.state && window.state.myBio) || saved?.bio || '',
      recovery_seed: seed,
      backup_json: JSON.stringify({
        contacts: (window.state && window.state.contacts) || [],
        groups: (window.state && window.state.groups) || []
      })
    });
    if (window.showToast) window.showToast('☁️ Akun & kontak berhasil dicadangkan ke Cloud!');
  }
};

window.copyRecoverySeed = function () {
  const seed = localStorage.getItem('pingme_recovery_seed') || '';
  if (!seed) return;
  const ta = document.createElement('textarea');
  ta.value = seed;
  document.body.appendChild(ta);
  ta.select();
  document.execCommand('copy');
  ta.remove();
  if (window.showToast) window.showToast('12-Word Recovery Seed disalin!');
};

window.addEventListener('DOMContentLoaded', () => {
  window.PingMeIdentity.init();
});
window.addEventListener('load', () => {
  const saved = window.PingMeIdentity.readSavedIdentity();
  if (saved) window.PingMeIdentity.applyIdentityToApp(saved);
});
