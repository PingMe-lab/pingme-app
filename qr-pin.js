// ============================================================
// MODUL GENERATOR & PEMINDAI QR CODE STANDAR NYATA (qr-pin.js)
// Mendukung Kamera Langsung & Gambar Galeri di Semua Perangkat
// ============================================================
(function loadQRLibraries() {
  if (!window.jsQR) {
    const s1 = document.createElement('script');
    s1.src = 'https://cdnjs.cloudflare.com/ajax/libs/jsQR/1.4.0/jsQR.min.js';
    document.head.appendChild(s1);
  }
  if (!window.QRCode) {
    const s2 = document.createElement('script');
    s2.src = 'https://cdnjs.cloudflare.com/ajax/libs/qrcodejs/1.0.0/qrcode.min.js';
    document.head.appendChild(s2);
  }
})();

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
    return 'H7FQ-W6MM';
  },

  renderMyQR() {
    const pin = this.getCurrentPin();
    const box = document.getElementById('qr-code-display');
    if (!box) return;

    box.innerHTML = `
      <div class="flex flex-col items-center space-y-2.5">
        <div id="qrcode-canvas-target" class="p-2 bg-white rounded-xl border border-slate-200 flex items-center justify-center min-h-[192px] min-w-[192px]"></div>
        <div class="text-sm font-mono font-extrabold text-slate-900 tracking-widest">${pin}</div>
        <button type="button" id="btn-download-my-qr" class="bg-emerald-600 hover:bg-emerald-500 text-white font-sans font-bold text-xs px-3.5 py-2 rounded-xl shadow cursor-pointer">
          ⬇ Unduh Gambar QR
        </button>
      </div>
    `;

    const renderCode = () => {
      const target = document.getElementById('qrcode-canvas-target');
      if (!target) return;
      target.innerHTML = '';
      if (window.QRCode) {
        new window.QRCode(target, {
          text: 'PINGME:' + pin,
          width: 184,
          height: 184,
          colorDark: '#0f172a',
          colorLight: '#ffffff',
          correctLevel: window.QRCode.CorrectLevel.H
        });
      } else {
        setTimeout(renderCode, 200);
      }
    };
    renderCode();

    const dlBtn = document.getElementById('btn-download-my-qr');
    if (dlBtn) dlBtn.onclick = () => this.downloadMyQR();
  },

  downloadMyQR() {
    const pin = this.getCurrentPin();
    const target = document.getElementById('qrcode-canvas-target');
    const canvas = target ? target.querySelector('canvas') : null;
    const img = target ? target.querySelector('img') : null;
    const dataUrl = canvas ? canvas.toDataURL('image/png') : (img ? img.src : '');

    if (!dataUrl) {
      if (window.showToast) window.showToast('Tunggu sebentar hingga QR selesai dimuat...');
      return;
    }

    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = 'PingMe-QR-' + pin + '.png';
    document.body.appendChild(a);
    a.click();
    a.remove();
    if (window.showToast) window.showToast('Gambar QR PIN ' + pin + ' diunduh!');
  },

  setupScannerUI() {
    const box = document.getElementById('qr-scanner-box');
    if (!box) return;
    box.innerHTML = `
      <div class="space-y-2.5">
        <div id="qr-cam-wrapper" class="hidden relative rounded-2xl overflow-hidden bg-black border border-emerald-500/40">
          <video id="qr-cam-video" autoplay playsinline muted class="w-full h-52 object-cover"></video>
          <canvas id="qr-scan-canvas" class="hidden"></canvas>
          <div class="absolute inset-x-8 inset-y-6 border-2 border-emerald-400 rounded-xl pointer-events-none shadow-[0_0_0_9999px_rgba(0,0,0,0.45)]"></div>
        </div>
        <div id="qr-scan-status" class="text-[11px] text-slate-300 bg-slate-950 p-2 rounded-xl border border-slate-800">
          Tekan <b>📷 Buka Kamera</b> untuk memindai langsung atau <b>🖼️ Pilih Gambar QR</b> dari galeri.
        </div>
        <div class="grid grid-cols-2 gap-2">
          <button type="button" onclick="window.PingMeQR.startCameraScan()" class="bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-extrabold text-xs py-2.5 rounded-xl cursor-pointer">📷 Buka Kamera</button>
          <label class="bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold text-xs py-2.5 rounded-xl cursor-pointer flex items-center justify-center">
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

  applyScannedPin(rawValue) {
    const validPin = this.extractPinFromDecoded(rawValue);
    if (!validPin || validPin.length < 4) return;
    this.stopCameraScan();
    window.switchAddPinTab('manual');
    const pinIn = document.getElementById('new-contact-pin');
    const nameIn = document.getElementById('new-contact-name');
    if (pinIn) pinIn.value = validPin;
    if (nameIn && !nameIn.value) nameIn.focus();
    if (window.showToast) window.showToast('✅ QR Terbaca! PIN: ' + validPin);
  },

  decodeImageSource(source, width, height) {
    const canvas = document.getElementById('qr-scan-canvas') || document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(source, 0, 0, width, height);
    if (window.jsQR) {
      const imgData = ctx.getImageData(0, 0, width, height);
      const code = window.jsQR(imgData.data, width, height, { inversionAttempts: 'attemptBoth' });
      if (code && code.data) return code.data;
    }
    return null;
  },

  async startCameraScan() {
    const wrap = document.getElementById('qr-cam-wrapper');
    const video = document.getElementById('qr-cam-video');
    const status = document.getElementById('qr-scan-status');

    if (!video || !navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      if (status) status.textContent = '⚠️ Kamera tidak tersedia di browser ini. Gunakan tombol Pilih Gambar QR.';
      return;
    }

    try {
      this.stopCameraScan();
      if (status) status.textContent = '⏳ Membuka kamera...';
      let stream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false });
      } catch (_) {
        stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
      }

      this.qrStream = stream;
      video.srcObject = stream;
      await video.play().catch(() => {});
      if (wrap) wrap.classList.remove('hidden');
      if (status) status.textContent = '🔍 Arahkan QR Code PIN ke dalam kotak hijau...';

      this.scanTimer = setInterval(async () => {
        if (!video || video.readyState < 2 || !video.videoWidth) return;

        // 1. Coba jsQR (bekerja di semua browser termasuk Chromebook & Firefox/Safari)
        const decoded = this.decodeImageSource(video, video.videoWidth, video.videoHeight);
        if (decoded) {
          this.applyScannedPin(decoded);
          return;
        }

        // 2. Fallback BarcodeDetector bawaan Chrome/Android jika tersedia
        if ('BarcodeDetector' in window) {
          try {
            const detector = new BarcodeDetector({ formats: ['qr_code'] });
            const codes = await detector.detect(video);
            if (codes && codes.length > 0 && codes[0].rawValue) {
              this.applyScannedPin(codes[0].rawValue);
            }
          } catch (_) {}
        }
      }, 300);
    } catch (err) {
      if (status) status.textContent = '⚠️ Izin kamera diblokir. Izinkan kamera di browser atau gunakan Pilih Gambar QR.';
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
    const wrap = document.getElementById('qr-cam-wrapper');
    if (wrap) wrap.classList.add('hidden');
  },

  async scanFromImageFile(e) {
    const file = e.target && e.target.files ? e.target.files[0] : null;
    const status = document.getElementById('qr-scan-status');
    if (!file) return;

    if (status) status.textContent = '⏳ Memindai gambar QR...';

    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = async () => {
      try {
        const decoded = this.decodeImageSource(img, img.naturalWidth || img.width, img.naturalHeight || img.height);
        if (decoded) {
          URL.revokeObjectURL(url);
          this.applyScannedPin(decoded);
          return;
        }

        if ('BarcodeDetector' in window) {
          const detector = new BarcodeDetector({ formats: ['qr_code'] });
          const codes = await detector.detect(img);
          if (codes && codes.length > 0 && codes[0].rawValue) {
            URL.revokeObjectURL(url);
            this.applyScannedPin(codes[0].rawValue);
            return;
          }
        }
      } catch (_) {}

      URL.revokeObjectURL(url);
      if (status) status.textContent = '⚠️ QR tidak terbaca dari gambar tersebut. Pastikan gambar QR jelas dan tidak terpotong.';
      if (window.showToast) window.showToast('QR tidak terbaca, pastikan gambar QR jelas.');
    };
    img.src = url;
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
