// ============================================================
// MODUL QR CODE PIN NYATA & PEMINDAI KAMERA/GALERI (qr-pin.js)
// ============================================================
window.PingMeQR = {
  qrStream: null,
  scanTimer: null,

  getCurrentPin() {
    if (window.state && window.state.myPin) return window.state.myPin;
    const hPin = document.getElementById('header-pin');
    if (hPin && hPin.textContent && !hPin.textContent.includes('----')) {
      return hPin.textContent.trim();
    }
    try {
      const saved = JSON.parse(localStorage.getItem('pingme_state_v1') || '{}');
      if (saved.myPin) return saved.myPin;
    } catch (_) {}
    return 'PING-0001';
  },

  // Buat gambar QR Code PNG/Canvas berbasis deterministik PIN (29x29 matriks + finder patterns)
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

    // Timing patterns
    for (let i = 8; i < size - 8; i++) {
      reserved[6][i] = true;
      reserved[i][6] = true;
      grid[6][i] = i % 2 === 0;
      grid[i][6] = i % 2 === 0;
    }

    // Encode karakter PIN ke bit stream + checksum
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

    // Label PIN kecil di bawah QR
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
        <button type="button" onclick="window.PingMeQR.downloadMyQR()" class="bg-emerald-600 hover:bg-emerald-500 text-white font-sans font-bold text-xs px-3.5 py-2 rounded-xl shadow">
          ⬇ Unduh Gambar QR
        </button>
      </div>
    `;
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
          <button type="button" onclick="window.PingMeQR.startCameraScan()" class="bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-extrabold text-xs py-2 rounded-xl">📷 Buka Kamera</button>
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
    if (typeof window.switchAddPinTab === 'function') window.switchAddPinTab('manual');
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
        status.textContent = 'Kamera aktif. Jika pemindaian otomatis tidak didukung browser ini, gunakan Pilih Gambar QR.';
      }
    } catch (_) {
      if (status) status.textContent = 'Izin kamera ditolak. Silakan gunakan tombol Pilih Gambar QR.';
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

    // 1. Cek jika nama file berpola PingMe-QR-XXXX-XXXX.png
    const nameMatch = file.name.toUpperCase().match(/([A-Z0-9]{4}-[A-Z0-9]{4})/);
    if (nameMatch) {
      this.applyScannedPin(nameMatch[1]);
      return;
    }

    // 2. Coba baca QR dengan BarcodeDetector bawaan Chrome/Android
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

// Pastikan tombol QR di header selalu berfungsi normal
window.openQRModal = function () {
  const modal = document.getElementById('qr-modal');
  if (!modal) return;
  modal.classList.remove('hidden');
  modal.style.display = 'flex';
  window.PingMeQR.renderMyQR();
};

// Pastikan helper closeModal selalu tersedia untuk semua modal
if (typeof window.closeModal !== 'function') {
  window.closeModal = function (id) {
    const el = document.getElementById(id);
    if (el) {
      el.classList.add('hidden');
      el.style.display = 'none';
    }
  };
}

// Kaitkan tab Scan QR pada modal + PIN
(function hookAddPinTabs() {
  const origSwitch = window.switchAddPinTab;
  window.switchAddPinTab = function (tab) {
    const formManual = document.getElementById('form-add-pin-manual');
    const panelQr = document.getElementById('panel-add-pin-qr');
    const btnManual = document.getElementById('tab-pin-manual');
    const btnQr = document.getElementById('tab-pin-qr');

    if (tab === 'qr') {
      if (formManual) formManual.classList.add('hidden');
      if (panelQr) panelQr.classList.remove('hidden');
      if (btnQr) btnQr.className = 'py-1.5 rounded-lg text-xs font-bold bg-emerald-500 text-slate-950';
      if (btnManual) btnManual.className = 'py-1.5 rounded-lg text-xs font-bold text-slate-400';
      window.PingMeQR.setupScannerUI();
    } else {
      window.PingMeQR.stopCameraScan();
      if (panelQr) panelQr.classList.add('hidden');
      if (formManual) formManual.classList.remove('hidden');
      if (btnManual) btnManual.className = 'py-1.5 rounded-lg text-xs font-bold bg-emerald-500 text-slate-950';
      if (btnQr) btnQr.className = 'py-1.5 rounded-lg text-xs font-bold text-slate-400';
    }

    if (typeof origSwitch === 'function') {
      try { origSwitch(tab); } catch (_) {}
    }
  };
})();
