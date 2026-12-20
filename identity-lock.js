// ============================================================
// MODUL IDENTITAS PERMANEN: 1 HP = 1 PIN & PINDAH PERANGKAT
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
      this.DEVICE_HASH = 'DEV_FALLBACK_' + Date.now();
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
      const idx = Math.floor(Math.random() * words.length);
      picked.push(words[idx]);
    }
    return picked.join(' ');
  },

  async init() {
    const hash = await this.computeDeviceHash();
    const derivedPin = this.derivePinFromHash(hash);
    this.GENERATED_PIN = derivedPin;

    const previewEl = document.getElementById('onboard-pin-preview');
    const statusEl = document.getElementById('device-lock-status');
    if (previewEl) previewEl.textContent = derivedPin;
    if (statusEl) statusEl.textContent = '✓ Perangkat terkunci ke PIN permanen ini.';

    // 1. Cek apakah akun sudah tersimpan di memori perangkat (localStorage)
    const savedRaw = localStorage.getItem('pingme_state_v1') || localStorage.getItem('pingme_user_profile');
    if (savedRaw) {
      try {
        const parsed = JSON.parse(savedRaw);
        const existingPin = parsed.myPin || parsed.pin;
        const existingName = parsed.myName || parsed.name;
        if (existingPin && existingName) {
          const modal = document.getElementById('onboarding-modal');
          if (modal) {
            modal.classList.add('hidden');
            modal.style.display = 'none';
          }
          if (!localStorage.getItem('pingme_recovery_seed')) {
            localStorage.setItem('pingme_recovery_seed', this.generateSeedPhrase());
          }
          const seedBox = document.getElementById('privacy-recovery-seed');
          if (seedBox) seedBox.textContent = localStorage.getItem('pingme_recovery_seed');
          return;
        }
      } catch (_) {}
    }

    // 2. Jika localStorage kosong (misal buka di browser lain pada HP yang sama), cek ke Cloud
    if (window.PingMeCloud && typeof window.PingMeCloud.findIdentityByDeviceHash === 'function') {
      try {
        const cloudAcc = await window.PingMeCloud.findIdentityByDeviceHash(hash);
        if (cloudAcc && cloudAcc.pin) {
          this.applyRecoveredState(cloudAcc);
          const modal = document.getElementById('onboarding-modal');
          if (modal) {
            modal.classList.add('hidden');
            modal.style.display = 'none';
          }
          if (window.showToast) window.showToast('Akun PIN perangkat dipulihkan otomatis: ' + cloudAcc.pin);
          return;
        }
      } catch (_) {}
    }
  },

  applyRecoveredState(acc) {
    let backup = {};
    try { backup = JSON.parse(acc.backup_json || '{}'); } catch (_) {}

    if (window.state) {
      window.state.myPin = acc.pin;
      window.state.myName = acc.display_name || 'PingMe User';
      window.state.myBio = acc.bio || 'Online di PingMe...';
      if (acc.photo_url) window.state.myPhoto = acc.photo_url;
      if (Array.isArray(backup.contacts)) window.state.contacts = backup.contacts;
      if (Array.isArray(backup.groups)) window.state.groups = backup.groups;
      if (typeof window.saveState === 'function') window.saveState();
      if (typeof window.renderAll === 'function') window.renderAll();
    }

    localStorage.setItem('pingme_recovery_seed', acc.recovery_seed || this.generateSeedPhrase());
    const hName = document.getElementById('header-name');
    const hPin = document.getElementById('header-pin');
    if (hName) hName.textContent = acc.display_name || 'PingMe User';
    if (hPin) hPin.textContent = acc.pin;
  }
};

// Switch Tab Daftar vs Pindah HP Lama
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

// Pastikan tombol 'Aktifkan PIN & Masuk ke PingMe' langsung menutup layar awal dan menyimpan akun
(function hookOnboardingSubmit() {
  const origComplete = window.completeOnboarding;
  window.completeOnboarding = async function (e) {
    if (e && e.preventDefault) e.preventDefault();
    const nameInput = document.getElementById('onboard-name');
    const bioInput = document.getElementById('onboard-bio');
    const nameVal = (nameInput?.value || '').trim();
    if (!nameVal) return;

    const pin = window.PingMeIdentity.GENERATED_PIN || window.PingMeIdentity.derivePinFromHash(await window.PingMeIdentity.computeDeviceHash());
    const bioVal = (bioInput?.value || '').trim() || 'Online di PingMe...';
    const seed = localStorage.getItem('pingme_recovery_seed') || window.PingMeIdentity.generateSeedPhrase();
    localStorage.setItem('pingme_recovery_seed', seed);

    if (window.state) {
      window.state.myPin = pin;
      window.state.myName = nameVal;
      window.state.myBio = bioVal;
      if (typeof window.saveState === 'function') window.saveState();
      if (typeof window.renderAll === 'function') window.renderAll();
    } else if (typeof origComplete === 'function') {
      origComplete(e);
    }

    const hName = document.getElementById('header-name');
    const hPin = document.getElementById('header-pin');
    const seedBox = document.getElementById('privacy-recovery-seed');
    if (hName) hName.textContent = nameVal;
    if (hPin) hPin.textContent = pin;
    if (seedBox) seedBox.textContent = seed;

    const modal = document.getElementById('onboarding-modal');
    if (modal) {
      modal.classList.add('hidden');
      modal.style.display = 'none';
    }

    if (window.PingMeCloud && typeof window.PingMeCloud.registerPinIdentity === 'function') {
      window.PingMeCloud.registerPinIdentity({
        pin,
        device_hash: window.PingMeIdentity.DEVICE_HASH,
        display_name: nameVal,
        photo_url: (window.state && window.state.myPhoto) || '',
        bio: bioVal,
        recovery_seed: seed,
        backup_json: JSON.stringify({
          contacts: (window.state && window.state.contacts) || [],
          groups: (window.state && window.state.groups) || []
        })
      }).catch(() => {});
    }
  };
})();

// Pulihkan akun saat pindah HP baru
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
        const modal = document.getElementById('onboarding-modal');
        if (modal) {
          modal.classList.add('hidden');
          modal.style.display = 'none';
        }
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
  if (!window.state || !window.state.myPin) return;
  const seed = localStorage.getItem('pingme_recovery_seed') || window.PingMeIdentity.generateSeedPhrase();
  localStorage.setItem('pingme_recovery_seed', seed);
  const hash = await window.PingMeIdentity.computeDeviceHash();

  if (window.PingMeCloud && typeof window.PingMeCloud.syncFullAccountToCloud === 'function') {
    await window.PingMeCloud.syncFullAccountToCloud({
      pin: window.state.myPin,
      device_hash: hash,
      display_name: window.state.myName,
      photo_url: window.state.myPhoto || '',
      bio: window.state.myBio || '',
      recovery_seed: seed,
      backup_json: JSON.stringify({
        contacts: window.state.contacts || [],
        groups: window.state.groups || []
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
