// ============================================================
// MODUL IDENTITAS PERMANEN 1 HP = 1 PIN & PINDAH PERANGKAT
// ============================================================
(function () {
  const SEED_WORDS = [
    'aman', 'sandi', 'kunci', 'garut', 'langit', 'bintang', 'samudra', 'puncak',
    'cahaya', 'perisai', 'kilat', 'suara', 'jejak', 'nadi', 'teras', 'rimba',
    'embun', 'pelita', 'angin', 'karang', 'merdeka', 'lestari', 'setia', 'tangguh',
    'elangs', 'rajawali', 'nusantara', 'pusaka', 'abadi', 'murni', 'cerdas', 'cepat'
  ];

  function generateRecoverySeed() {
    const out = [];
    for (let i = 0; i < 12; i++) {
      out.push(SEED_WORDS[Math.floor(Math.random() * SEED_WORDS.length)]);
    }
    return out.join(' ');
  }

  function computeDeviceHash() {
    try {
      let gpu = '';
      const c = document.createElement('canvas');
      const gl = c.getContext('webgl') || c.getContext('experimental-webgl');
      if (gl) {
        const dbg = gl.getExtension('WEBGL_debug_renderer_info');
        if (dbg) gpu = gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || '';
      }
      const raw = [
        screen.width,
        screen.height,
        window.devicePixelRatio || 1,
        navigator.hardwareConcurrency || 0,
        navigator.deviceMemory || 0,
        navigator.maxTouchPoints || 0,
        Intl.DateTimeFormat().resolvedOptions().timeZone || '',
        gpu
      ].join('|');

      let h1 = 0x811c9dc5, h2 = 0x1b873593;
      for (let i = 0; i < raw.length; i++) {
        const ch = raw.charCodeAt(i);
        h1 ^= ch;
        h1 = Math.imul(h1, 0x01000193);
        h2 ^= ch;
        h2 = Math.imul(h2, 0x85ebca6b);
      }
      return 'DEV-' + (h1 >>> 0).toString(16).toUpperCase() + '-' + (h2 >>> 0).toString(16).toUpperCase();
    } catch (e) {
      return 'DEV-FALLBACK-' + (screen.width + 'X' + screen.height);
    }
  }

  const DEVICE_HASH = computeDeviceHash();
  let recoverySeed = localStorage.getItem('pingme_recovery_seed') || generateRecoverySeed();

  function applyIdentityToApp(row) {
    if (!row || !row.pin || !window.state) return;
    localStorage.setItem('pingme_user_pin', row.pin);
    localStorage.setItem('pingme_user_name', row.display_name || 'Pengguna PingMe');
    if (row.photo_url) localStorage.setItem('pingme_user_photo', row.photo_url);
    if (row.bio) localStorage.setItem('pingme_user_bio', row.bio);
    if (row.recovery_seed) {
      recoverySeed = row.recovery_seed;
      localStorage.setItem('pingme_recovery_seed', recoverySeed);
    }

    window.state.activePin = row.pin;
    window.state.myName = row.display_name || window.state.myName;
    if (row.photo_url) window.state.myPhoto = row.photo_url;

    try {
      const parsed = JSON.parse(row.backup_json || '{}');
      if (Array.isArray(parsed.chats) && parsed.chats.length > 0) {
        window.state.chats = parsed.chats;
        localStorage.setItem('pingme_saved_chats', JSON.stringify(parsed.chats));
      }
    } catch (e) {}

    const ob = document.getElementById('onboarding-modal');
    if (ob) { ob.classList.add('hidden'); ob.style.display = 'none'; }

    if (window.initIdentityUI) window.initIdentityUI();
    if (window.renderContacts) window.renderContacts();
    const sb = document.getElementById('seed-box');
    if (sb) sb.textContent = recoverySeed;
  }

  window.switchOnboardingMode = function (mode) {
    const isNew = mode === 'new';
    document.getElementById('form-ob-new')?.classList.toggle('hidden', !isNew);
    document.getElementById('form-ob-recover')?.classList.toggle('hidden', isNew);
    const bNew = document.getElementById('btn-ob-new');
    const bRec = document.getElementById('btn-ob-recover');
    if (bNew) bNew.className = isNew ? 'py-1.5 rounded-lg bg-emerald-500 text-slate-950 font-bold' : 'py-1.5 rounded-lg text-slate-400 font-bold';
    if (bRec) bRec.className = !isNew ? 'py-1.5 rounded-lg bg-amber-500 text-slate-950 font-bold' : 'py-1.5 rounded-lg text-slate-400 font-bold';
  };

  window.completeOnboarding = async function (e) {
    e.preventDefault();
    const nameVal = document.getElementById('ob-name-in')?.value.trim();
    if (!nameVal || !window.state) return;
    const btn = document.getElementById('btn-ob-submit');
    if (btn) { btn.disabled = true; btn.textContent = '⏳ Mengunci PIN ke Perangkat...'; }

    // Cek ulang ke Cloud apakah HP ini sudah pernah terdaftar di browser lain
    if (window.PingMeCloud && window.PingMeCloud.findIdentityByDeviceHash) {
      const existing = await window.PingMeCloud.findIdentityByDeviceHash(DEVICE_HASH);
      if (existing && existing.pin) {
        applyIdentityToApp(existing);
        if (window.toast) window.toast(`PIN lama perangkat ini (${existing.pin}) otomatis dipulihkan!`);
        return;
      }
    }

    window.state.myName = nameVal;
    localStorage.setItem('pingme_user_pin', window.state.activePin);
    localStorage.setItem('pingme_user_name', nameVal);
    localStorage.setItem('pingme_recovery_seed', recoverySeed);

    if (window.PingMeCloud && window.PingMeCloud.registerPinIdentity) {
      await window.PingMeCloud.registerPinIdentity({
        pin: window.state.activePin,
        deviceHash: DEVICE_HASH,
        displayName: nameVal,
        photoUrl: window.state.myPhoto || null,
        bio: document.getElementById('header-bio')?.value || '',
        recoverySeed: recoverySeed,
        backupJson: JSON.stringify({ chats: window.state.chats || [] })
      });
    }

    const ob = document.getElementById('onboarding-modal');
    if (ob) { ob.classList.add('hidden'); ob.style.display = 'none'; }
    if (window.initIdentityUI) window.initIdentityUI();
    const sb = document.getElementById('seed-box');
    if (sb) sb.textContent = recoverySeed;
    if (window.toast) window.toast(`PIN Permanen ${window.state.activePin} terkunci ke HP ini!`);
  };

  window.recoverExistingAccount = async function (e) {
    e.preventDefault();
    const pin = document.getElementById('rec-pin-in')?.value.trim().toUpperCase();
    const seed = document.getElementById('rec-seed-in')?.value.trim();
    if (!pin || !seed) return;
    const btn = document.getElementById('btn-rec-submit');
    if (btn) { btn.disabled = true; btn.textContent = '⏳ Memverifikasi & Memindahkan Data...'; }

    if (window.PingMeCloud && window.PingMeCloud.recoverPinIdentity) {
      const res = await window.PingMeCloud.recoverPinIdentity(pin, seed, DEVICE_HASH);
      if (!res.ok) {
        if (btn) { btn.disabled = false; btn.textContent = '☁️ Pindahkan PIN & Data ke HP Ini'; }
        if (window.toast) window.toast(`⚠️ ${res.reason}`);
        return;
      }
      applyIdentityToApp(res.identity);
      if (window.toast) window.toast(`✅ Akun ${res.identity.pin} & seluruh kontak dipindahkan ke HP ini!`);
    }
  };

  window.syncAccountNowToCloud = async function () {
    if (!window.state || !window.PingMeCloud) return;
    localStorage.setItem('pingme_recovery_seed', recoverySeed);
    const payload = {
      pin: window.state.activePin,
      deviceHash: DEVICE_HASH,
      displayName: window.state.myName,
      photoUrl: window.state.myPhoto || null,
      bio: document.getElementById('header-bio')?.value || '',
      recoverySeed: recoverySeed,
      backupJson: JSON.stringify({ chats: window.state.chats || [] })
    };
    let ok = await window.PingMeCloud.syncFullAccountToCloud(payload);
    if (!ok) ok = await window.PingMeCloud.registerPinIdentity(payload);
    if (window.toast) window.toast(ok ? '☁️ Identitas & kontak berhasil dicadangkan ke Cloud!' : '⚠️ Gagal mencadangkan ke Cloud.');
  };

  window.copyRecoverySeed = function () {
    if (window.copyTextValue) window.copyTextValue(recoverySeed);
  };

  window.addEventListener('DOMContentLoaded', async () => {
    const sb = document.getElementById('seed-box');
    if (sb) sb.textContent = recoverySeed;

    // Jika browser baru dibuka di HP yang sama, otomatis tarik akun PIN yang sudah terikat ke HP ini
    if (!localStorage.getItem('pingme_user_pin') && window.PingMeCloud && window.PingMeCloud.findIdentityByDeviceHash) {
      const existing = await window.PingMeCloud.findIdentityByDeviceHash(DEVICE_HASH);
      if (existing && existing.pin) {
        applyIdentityToApp(existing);
        if (window.toast) window.toast(`Identitas HP dikenali: PIN ${existing.pin}`);
      }
    } else if (localStorage.getItem('pingme_user_pin')) {
      // Sinkronkan diam-diam di latar belakang
      setTimeout(() => window.syncAccountNowToCloud(), 2000);
    }
  });
})();
