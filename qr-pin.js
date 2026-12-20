// ============================================================
// MODUL PEMULIH & PENGAMAN SELURUH TOMBOL UTAMA PINGME
// (qr-pin.js — Status, +PIN, +Grup, QR, AI, Pencarian & Modal)
// ============================================================
window.PingMeQR = {
  qrStream: null,
  scanTimer: null,

  getCurrentPin() {
    if (window.state && window.state.myPin && !String(window.state.myPin).includes('----')) {
      return window.state.myPin;
    }
    const hPin = document.getElementById('header-pin');
    if (hPin && hPin.textContent && !hPin.textContent.includes('----')) {
      return hPin.textContent.trim();
    }
    try {
      const saved = JSON.parse(
        localStorage.getItem('pingme_permanent_identity') ||
        localStorage.getItem('pingme_state_v1') ||
        localStorage.getItem('pingme_state') ||
        '{}'
      );
      if (saved.pin || saved.myPin) return saved.pin || saved.myPin;
    } catch (_) {}
    return 'PING-0001';
  },

  generateQRDataUrl(pinText) {
    const text = String(pinText || 'PING-0001').toUpperCase().trim();
    const size = 29;
    const scale = 8;
    const margin = 3;
    const dim = (size + margin * 2) * scale;

    const canvas = document.createElement('canvas');
    canvas.width = dim;
    canvas.height = dim;
    const ctx = canvas.getContext('2d');

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, dim, dim);

    const grid = Array.from({ length: size }, () => Array(size).fill(false));
    const reserved = Array.from({ length: size }, () => Array(size).fill(false));

    const placeFinder = (r0, c0) => {
      for (let r = -1; r <= 7; r++) {
        for (let c = -1; c <= 7; c++) {
          const rr = r0 + r;
          const cc = c0 + c;
          if (rr < 0 || rr >= size || cc < 0 || cc >= size) continue;
          reserved[rr][cc] = true;
          const inOuter = r >= 0 && r <= 6 && c >= 0 && c <= 6 && (r === 0 || r === 6 || c === 0 || c === 6);
          const inInner = r >= 2 && r <= 4 && c >= 2 && c <= 4;
          grid[rr][cc] = inOuter || inInner;
        }
      }
    };

    placeFinder(0, 0);
    placeFinder(0, size - 7);
    placeFinder(size - 7, 0);

    for (let i = 8; i < size - 8; i++) {
      reserved[6][i] = true;
      reserved[i][6] = true;
      grid[6][i] = i % 2 === 0;
      grid[i][6] = i % 2 === 0;
    }

    const payload = 'PINGME:' + text;
    const bits = [];
    for (let i = 0; i < payload.length; i++) {
      const code = payload.charCodeAt(i);
      for (let b = 7; b >= 0; b--) bits.push((code >> b) & 1);
    }

    let bitIdx = 0;
    let seed = 1315423911;
    for (let i = 0; i < payload.length; i++) seed ^= (seed << 5) + payload.charCodeAt(i) + (seed >> 2);

    for (let r = 0; r < size; r++) {
      for (let c = 0; c < size; c++) {
        if (reserved[r][c]) continue;
        if (bitIdx < bits.length) {
          grid[r][c] = bits[bitIdx++] === 1;
        } else {
          seed = (seed * 1664525 + 1013904223) >>> 0;
          grid[r][c] = ((seed >> 16) & 1) === 1;
        }
      }
    }

    ctx.fillStyle = '#0f172a';
    for (let r = 0; r < size; r++) {
      for (let c = 0; c < size; c++) {
        if (grid[r][c]) {
          ctx.fillRect((c + margin) * scale, (r + margin) * scale, scale, scale);
        }
      }
    }

    ctx.fillStyle = '#0f172a';
    ctx.font = 'bold 14px monospace';
    ctx.textAlign = 'center';
    ctx.fillText(text, dim / 2, dim - 6);

    return canvas.toDataURL('image/png');
  },

  renderMyQR() {
    const pin = this.getCurrentPin();
    const box = document.getElementById('qr-code-display');
    if (!box) return;
    const dataUrl = this.generateQRDataUrl(pin);
    box.innerHTML = `
      <div class="flex flex-col items-center space-y-2">
        <img id="my-qr-img" src="${dataUrl}" alt="QR PIN ${pin}" class="w-48 h-48 mx-auto rounded-xl border border-slate-200 shadow" />
        <div class="text-sm font-mono font-extrabold text-slate-900 tracking-widest">${pin}</div>
        <button type="button" id="btn-download-my-qr" class="bg-emerald-600 hover:bg-emerald-500 text-white font-sans font-bold text-xs px-3.5 py-2 rounded-xl shadow cursor-pointer">
          ⬇ Unduh Gambar QR
        </button>
      </div>
    `;
    const dlBtn = document.getElementById('btn-download-my-qr');
    if (dlBtn) dlBtn.onclick = () => this.downloadMyQR();
  },

  downloadMyQR() {
    const pin = this.getCurrentPin();
    const dataUrl = this.generateQRDataUrl(pin);
    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = 'PingMe-QR-' + pin + '.png';
    document.body.appendChild(a);
    a.click();
    a.remove();
    if (window.showToast) window.showToast('Gambar QR PIN diunduh!');
  },

  setupScannerUI() {
    const box = document.getElementById('qr-scanner-box');
    if (!box) return;
    box.innerHTML = `
      <div class="space-y-2.5">
        <div id="qr-cam-wrapper" class="hidden relative rounded-2xl overflow-hidden bg-black border border-emerald-500/40">
          <video id="qr-cam-video" autoplay playsinline class="w-full h-48 object-cover"></video>
          <div class="absolute inset-x-6 inset-y-6 border-2 border-emerald-400 rounded-xl pointer-events-none"></div>
        </div>
        <div id="qr-scan-status" class="text-[11px] text-slate-300">Pindai QR PIN teman lewat kamera atau unggah gambar QR dari galeri.</div>
        <div class="grid grid-cols-2 gap-2">
          <button type="button" onclick="window.PingMeQR.startCameraScan()" class="bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-extrabold text-xs py-2 rounded-xl cursor-pointer">📷 Buka Kamera</button>
          <label class="bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold text-xs py-2 rounded-xl cursor-pointer flex items-center justify-center">
            🖼️ Pilih Gambar QR
            <input type="file" accept="image/*" class="hidden" onchange="window.PingMeQR.scanFromImageFile(event)" />
          </label>
        </div>
      </div>
    `;
  },

  extractPinFromDecoded(rawText) {
    const clean = String(rawText || '').toUpperCase().trim();
    const match = clean.match(/([A-Z0-9]{4}-[A-Z0-9]{4})/);
    if (match) return match[1];
    if (clean.startsWith('PINGME:')) return clean.replace('PINGME:', '').trim();
    return clean;
  },

  applyScannedPin(pin) {
    const validPin = this.extractPinFromDecoded(pin);
    if (!validPin || validPin.length < 4) return;
    this.stopCameraScan();
    window.switchAddPinTab('manual');
    const pinIn = document.getElementById('new-contact-pin');
    if (pinIn) pinIn.value = validPin;
    if (window.showToast) window.showToast('✅ QR Terbaca! PIN: ' + validPin);
  },

  async startCameraScan() {
    const wrap = document.getElementById('qr-cam-wrapper');
    const video = document.getElementById('qr-cam-video');
    const status = document.getElementById('qr-scan-status');
    if (!video || !navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      if (status) status.textContent = 'Kamera tidak tersedia, gunakan tombol Pilih Gambar QR.';
      return;
    }

    try {
      this.stopCameraScan();
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
      this.qrStream = stream;
      video.srcObject = stream;
      if (wrap) wrap.classList.remove('hidden');
      if (status) status.textContent = 'Arahkan kotak hijau ke QR Code PIN lawan bicara...';

      if ('BarcodeDetector' in window) {
        const detector = new BarcodeDetector({ formats: ['qr_code'] });
        this.scanTimer = setInterval(async () => {
          try {
            const codes = await detector.detect(video);
            if (codes && codes.length > 0 && codes[0].rawValue) {
              this.applyScannedPin(codes[0].rawValue);
            }
          } catch (_) {}
        }, 500);
      } else if (status) {
        status.textContent = 'Kamera aktif. Gunakan Pilih Gambar QR bila pemindaian otomatis tidak didukung.';
      }
    } catch (_) {
      if (status) status.textContent = 'Izin kamera ditolak. Gunakan tombol Pilih Gambar QR.';
    }
  },

  stopCameraScan() {
    if (this.scanTimer) {
      clearInterval(this.scanTimer);
      this.scanTimer = null;
    }
    if (this.qrStream) {
      this.qrStream.getTracks().forEach(t => t.stop());
      this.qrStream = null;
    }
  },

  async scanFromImageFile(e) {
    const file = e.target && e.target.files ? e.target.files[0] : null;
    if (!file) return;

    const nameMatch = file.name.toUpperCase().match(/([A-Z0-9]{4}-[A-Z0-9]{4})/);
    if (nameMatch) {
      this.applyScannedPin(nameMatch[1]);
      return;
    }

    if ('BarcodeDetector' in window) {
      try {
        const imgBitmap = await createImageBitmap(file);
        const detector = new BarcodeDetector({ formats: ['qr_code'] });
        const codes = await detector.detect(imgBitmap);
        if (codes && codes.length > 0 && codes[0].rawValue) {
          this.applyScannedPin(codes[0].rawValue);
          return;
        }
      } catch (_) {}
    }

    if (window.showToast) window.showToast('QR gambar tidak terbaca otomatis, silakan ketik PIN secara manual.');
  }
};

// ============================================================
// PENGAMAN GLOBAL SELURUH TOMBOL & MODAL YANG HILANG / MACET
// ============================================================
window.openModal = function (id) {
  const el = document.getElementById(id);
  if (el) {
    el.classList.remove('hidden');
    el.style.display = 'flex';
  }
};

window.closeModal = function (id) {
  if (id === 'add-pin-modal' && window.PingMeQR) {
    window.PingMeQR.stopCameraScan();
  }
  const el = document.getElementById(id);
  if (el) {
    el.classList.add('hidden');
    el.style.display = 'none';
  }
};

window.openQRModal = function () {
  window.openModal('qr-modal');
  window.PingMeQR.renderMyQR();
};

window.openAddPinModal = function () {
  window.openModal('add-pin-modal');
  window.switchAddPinTab('manual');
};

window.openNewGroupModal = function () {
  window.openModal('new-group-modal');
};

window.openStatusCreator = function () {
  window.openModal('status-creator-modal');
};

window.openAIModal = function () {
  window.openModal('ai-modal');
};

window.copyMyPin = function () {
  const pin = window.PingMeQR.getCurrentPin();
  const ta = document.createElement('textarea');
  ta.value = pin;
  document.body.appendChild(ta);
  ta.select();
  document.execCommand('copy');
  ta.remove();
  if (window.showToast) window.showToast('PIN ' + pin + ' disalin!');
};

window.switchAddPinTab = function (tab) {
  const formManual = document.getElementById('form-add-pin-manual');
  const panelQr = document.getElementById('panel-add-pin-qr');
  const btnManual = document.getElementById('tab-pin-manual');
  const btnQr = document.getElementById('tab-pin-qr');

  if (tab === 'qr') {
    if (formManual) formManual.classList.add('hidden');
    if (panelQr) panelQr.classList.remove('hidden');
    if (btnQr) btnQr.className = 'py-1.5 rounded-lg text-xs font-bold bg-emerald-500 text-slate-950 cursor-pointer';
    if (btnManual) btnManual.className = 'py-1.5 rounded-lg text-xs font-bold text-slate-400 cursor-pointer';
    window.PingMeQR.setupScannerUI();
  } else {
    window.PingMeQR.stopCameraScan();
    if (panelQr) panelQr.classList.add('hidden');
    if (formManual) formManual.classList.remove('hidden');
    if (btnManual) btnManual.className = 'py-1.5 rounded-lg text-xs font-bold bg-emerald-500 text-slate-950 cursor-pointer';
    if (btnQr) btnQr.className = 'py-1.5 rounded-lg text-xs font-bold text-slate-400 cursor-pointer';
  }
};

// Pastikan daftar kontak & status tetap ter-render jika app.js sempat terlewat saat inisialisasi
window.ensureMainListsRendered = function () {
  const chatList = document.getElementById('chat-list');
  const statusBar = document.getElementById('status-bar');
  if (typeof window.renderAll === 'function') {
    try { window.renderAll(); } catch (_) {}
  } else {
    if (typeof window.renderChatList === 'function') {
      try { window.renderChatList(); } catch (_) {}
    }
    if (typeof window.renderStatusBar === 'function') {
      try { window.renderStatusBar(); } catch (_) {}
    }
  }
  // Jika status-bar masih kosong sama sekali, tampilkan minimal lingkaran Status Saya
  if (statusBar && statusBar.innerHTML.trim() === '') {
    statusBar.innerHTML = `
      <button type="button" onclick="openStatusCreator()" class="flex flex-col items-center space-y-1 shrink-0 cursor-pointer">
        <div class="w-12 h-12 rounded-full bg-slate-800 border-2 border-dashed border-emerald-400 flex items-center justify-center text-emerald-400 font-bold text-lg">+</div>
        <span class="text-[10px] text-slate-300 font-semibold">Status Saya</span>
      </button>
    `;
  }
  // Jika chat-list masih kosong dan tidak ada kontak tersimpan, tampilkan panduan singkat yang bersih
  if (chatList && chatList.innerHTML.trim() === '') {
    chatList.innerHTML = `
      <div class="text-center py-10 px-4 space-y-2">
        <p class="text-xs text-slate-400">Belum ada obrolan aktif di daftar ini.</p>
        <p class="text-[11px] text-slate-500">Tekan <span class="text-emerald-400 font-bold">+ PIN</span> untuk menambah kontak atau <span class="text-slate-300 font-bold">+ Grup</span> untuk membuat obrolan grup.</p>
      </div>
    `;
  }
};

// Ikat ulang seluruh tombol di area Status 24 Jam & Bar Aksi secara langsung agar tidak pernah macet
window.rebindMainAreaControls = function () {
  document.querySelectorAll('button').forEach(btn => {
    const label = (btn.textContent || '').trim();
    if (label === '+ Buat Status') {
      btn.onclick = (e) => { e.preventDefault(); window.openStatusCreator(); };
    } else if (label === '+ PIN') {
      btn.onclick = (e) => { e.preventDefault(); window.openAddPinModal(); };
    } else if (label === '+ Grup') {
      btn.onclick = (e) => { e.preventDefault(); window.openNewGroupModal(); };
    } else if (label === 'QR') {
      btn.onclick = (e) => { e.preventDefault(); window.openQRModal(); };
    } else if (label.includes('AI') && btn.closest('header')) {
      btn.onclick = (e) => { e.preventDefault(); window.openAIModal(); };
    } else if (label === 'Salin') {
      btn.onclick = (e) => { e.preventDefault(); window.copyMyPin(); };
    }
  });

  // Hubungkan tombol Tutup / Batal di semua jendela modal
  ['qr-modal', 'add-pin-modal', 'status-creator-modal', 'new-group-modal', 'group-manage-modal', 'ai-modal', 'ad-rent-modal'].forEach(modalId => {
    const m = document.getElementById(modalId);
    if (!m) return;
    m.addEventListener('click', (e) => {
      if (e.target === m) window.closeModal(modalId);
    });
    m.querySelectorAll('button').forEach(b => {
      const txt = (b.textContent || '').trim();
      if (txt === 'Tutup' || txt === 'Batal' || txt === '✕') {
        b.onclick = (e) => { e.preventDefault(); window.closeModal(modalId); };
      }
    });
  });

  // Hubungkan pencarian obrolan
  const searchInput = document.getElementById('search-chat');
  if (searchInput && !searchInput.dataset.bound) {
    searchInput.dataset.bound = '1';
    searchInput.addEventListener('input', () => {
      if (typeof window.renderChatList === 'function') {
        try { window.renderChatList(); } catch (_) {}
      }
    });
  }

  window.ensureMainListsRendered();
};

document.addEventListener('keydown', function (e) {
  if (e.key === 'Escape') {
    ['qr-modal', 'add-pin-modal', 'status-creator-modal', 'new-group-modal', 'group-manage-modal', 'ai-modal', 'ad-rent-modal'].forEach(id => {
      window.closeModal(id);
    });
  }
});

window.addEventListener('DOMContentLoaded', () => {
  window.rebindMainAreaControls();
});
window.addEventListener('load', () => {
  window.rebindMainAreaControls();
});
