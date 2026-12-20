// ============================================================
// MODUL QR CODE PIN NYATA & PEMINDAI KAMERA/GALERI (qr-pin.js)
// ============================================================
(function () {
  if (!window.state) return;

  // Library ringan QR Code Generator berbasis Canvas murni (tanpa dependensi eksternal)
  const QRGen = (function () {
    const EXP_TABLE = new Array(256);
    const LOG_TABLE = new Array(256);
    for (let i = 0; i < 8; i++) EXP_TABLE[i] = 1 << i;
    for (let i = 8; i < 256; i++) {
      EXP_TABLE[i] = EXP_TABLE[i - 4] ^ EXP_TABLE[i - 5] ^ EXP_TABLE[i - 6] ^ EXP_TABLE[i - 8];
    }
    for (let i = 0; i < 255; i++) LOG_TABLE[EXP_TABLE[i]] = i;

    function glog(n) { return LOG_TABLE[n]; }
    function gexp(n) { while (n < 0) n += 255; while (n >= 256) n -= 255; return EXP_TABLE[n]; }

    function polyMultiply(p1, p2) {
      const res = new Array(p1.length + p2.length - 1).fill(0);
      for (let i = 0; i < p1.length; i++) {
        for (let j = 0; j < p2.length; j++) {
          res[i + j] ^= gexp(glog(p1[i]) + glog(p2[j]));
        }
      }
      return res;
    }

    function polyMod(dividend, divisor) {
      const res = dividend.slice();
      for (let i = 0; i <= dividend.length - divisor.length; i++) {
        if (res[i] === 0) continue;
        const factor = glog(res[i]);
        for (let j = 0; j < divisor.length; j++) {
          res[i + j] ^= gexp(glog(divisor[j]) + factor);
        }
      }
      return res.slice(dividend.length - divisor.length + 1);
    }

    function getRSGenerator(ecCount) {
      let g = [1];
      for (let i = 0; i < ecCount; i++) g = polyMultiply(g, [1, gexp(i)]);
      return g;
    }

    // Menggunakan QR Version 2 (25x25 modul, Level L -> kapasitas 32 byte, cukup untuk "PINGME:XXXX-XXXX")
    const SIZE = 25;
    const TOTAL_CODEWORDS = 44;
    const DATA_CODEWORDS = 34;
    const EC_CODEWORDS = 10;

    function encodeTextToCodewords(text) {
      const bytes = [];
      for (let i = 0; i < text.length; i++) bytes.push(text.charCodeAt(i) & 0xff);
      const bits = [];
      const pushBits = (val, len) => {
        for (let i = len - 1; i >= 0; i--) bits.push((val >>> i) & 1);
      };
      // Mode Byte (0100) + Length (8 bit)
      pushBits(0b0100, 4);
      pushBits(bytes.length, 8);
      bytes.forEach(b => pushBits(b, 8));
      pushBits(0, 4); // Terminator
      while (bits.length % 8 !== 0) bits.push(0);

      const codewords = [];
      for (let i = 0; i < bits.length; i += 8) {
        let byte = 0;
        for (let b = 0; b < 8; b++) byte = (byte << 1) | bits[i + b];
        codewords.push(byte);
      }
      const pads = [0xec, 0x11];
      let pIdx = 0;
      while (codewords.length < DATA_CODEWORDS) {
        codewords.push(pads[pIdx % 2]);
        pIdx++;
      }
      const ec = polyMod(codewords.concat(new Array(EC_CODEWORDS).fill(0)), getRSGenerator(EC_CODEWORDS));
      return codewords.concat(ec);
    }

    function buildMatrix(text) {
      const modules = Array.from({ length: SIZE }, () => new Array(SIZE).fill(null));
      const reserved = Array.from({ length: SIZE }, () => new Array(SIZE).fill(false));

      const setMod = (r, c, val, isRes = true) => {
        if (r >= 0 && r < SIZE && c >= 0 && c < SIZE) {
          modules[r][c] = val;
          if (isRes) reserved[r][c] = true;
        }
      };

      // Finder patterns + separators
      const placeFinder = (row, col) => {
        for (let r = -1; r <= 7; r++) {
          for (let c = -1; c <= 7; c++) {
            if (r >= 0 && r <= 6 && c >= 0 && c <= 6) {
              const on = r === 0 || r === 6 || c === 0 || c === 6 || (r >= 2 && r <= 4 && c >= 2 && c <= 4);
              setMod(row + r, col + c, on);
            } else {
              setMod(row + r, col + c, false);
            }
          }
        }
      };
      placeFinder(0, 0);
      placeFinder(0, SIZE - 7);
      placeFinder(SIZE - 7, 0);

      // Alignment pattern (Version 2 di (18, 18))
      for (let r = -2; r <= 2; r++) {
        for (let c = -2; c <= 2; c++) {
          const on = Math.max(Math.abs(r), Math.abs(c)) !== 1;
          setMod(18 + r, 18 + c, on);
        }
      }

      // Timing patterns
      for (let i = 8; i < SIZE - 8; i++) {
        setMod(6, i, i % 2 === 0);
        setMod(i, 6, i % 2 === 0);
      }

      // Dark module & reserve format info
      setMod(SIZE - 8, 8, true);
      for (let i = 0; i < 9; i++) {
        if (i !== 6) {
          reserved[8][i] = true;
          reserved[i][8] = true;
        }
      }
      for (let i = 0; i < 8; i++) {
        reserved[8][SIZE - 1 - i] = true;
        reserved[SIZE - 1 - i][8] = true;
      }

      // Place data bits (zigzag upward/downward)
      const codewords = encodeTextToCodewords(text);
      let bitIdx = 0;
      const totalBits = TOTAL_CODEWORDS * 8;
      let dir = -1;
      for (let col = SIZE - 1; col > 0; col -= 2) {
        if (col === 6) col--;
        for (let step = 0; step < SIZE; step++) {
          const row = dir === -1 ? SIZE - 1 - step : step;
          for (let dx = 0; dx < 2; dx++) {
            const c = col - dx;
            if (!reserved[row][c]) {
              let bit = false;
              if (bitIdx < totalBits) {
                const cw = codewords[bitIdx >> 3];
                bit = ((cw >>> (7 - (bitIdx & 7))) & 1) === 1;
                bitIdx++;
              }
              // Mask pattern 0: (row + c) % 2 === 0
              if ((row + c) % 2 === 0) bit = !bit;
              modules[row][c] = bit;
            }
          }
        }
        dir = -dir;
      }

      // Format info untuk Error Correction Level L (01) + Mask 0 (000) -> 0x77C4
      const fmt = 0x77c4;
      for (let i = 0; i < 6; i++) setMod(8, i, ((fmt >>> (14 - i)) & 1) === 1);
      setMod(8, 7, ((fmt >>> 8) & 1) === 1);
      setMod(8, 8, ((fmt >>> 7) & 1) === 1);
      setMod(7, 8, ((fmt >>> 6) & 1) === 1);
      for (let i = 0; i < 6; i++) setMod(5 - i, 8, ((fmt >>> i) & 1) === 1);

      for (let i = 0; i < 8; i++) setMod(SIZE - 1 - i, 8, ((fmt >>> (14 - i)) & 1) === 1);
      for (let i = 0; i < 7; i++) setMod(8, SIZE - 7 + i, ((fmt >>> (6 - i)) & 1) === 1);

      return modules;
    }

    function drawToCanvas(canvas, text, sizePx = 210) {
      const matrix = buildMatrix(text);
      const quiet = 3;
      const count = matrix.length + quiet * 2;
      const cell = Math.floor(sizePx / count);
      const realSize = cell * count;
      canvas.width = realSize;
      canvas.height = realSize;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, realSize, realSize);
      ctx.fillStyle = '#0f172a';
      for (let r = 0; r < matrix.length; r++) {
        for (let c = 0; c < matrix.length; c++) {
          if (matrix[r][c]) {
            ctx.fillRect((c + quiet) * cell, (r + quiet) * cell, cell, cell);
          }
        }
      }
    }

    return { drawToCanvas };
  })();

  // 1. Render QR Code nyata di dalam Modal "Identitas QR PIN Anda"
  function renderRealPinQRCode() {
    const pinDisp = document.getElementById('qr-pin-display');
    if (!pinDisp || !window.state) return;
    const activePin = window.state.activePin || 'PING-0000';
    const box = pinDisp.parentElement;
    if (!box) return;

    box.className = 'bg-white rounded-2xl p-4 flex flex-col items-center justify-center gap-2 mx-auto shadow-inner';
    box.innerHTML = `
      <canvas id="real-qr-canvas" class="rounded-lg"></canvas>
      <div id="qr-pin-display" class="font-mono text-xs font-extrabold text-slate-900 tracking-wider">${activePin}</div>
      <button type="button" onclick="downloadMyPinQR()" class="mt-1 px-3 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-bold">⬇ Simpan Gambar QR</button>
    `;

    const canvas = document.getElementById('real-qr-canvas');
    if (canvas) {
      const payload = `PINGME:${activePin}`;
      QRGen.drawToCanvas(canvas, payload, 200);
    }
  }

  window.downloadMyPinQR = function () {
    const canvas = document.getElementById('real-qr-canvas');
    if (!canvas) return;
    const a = document.createElement('a');
    a.href = canvas.toDataURL('image/png');
    a.download = `QR-PIN-${window.state.activePin}.png`;
    a.click();
    if (window.toast) window.toast('Gambar QR PIN disimpan!');
  };

  // Pantau pembukaan modal QR & pembaruan PIN aktif
  const origOpenModal = window.openModal;
  window.openModal = function (id) {
    if (origOpenModal) origOpenModal(id);
    if (id === 'qr-modal') {
      renderRealPinQRCode();
    } else if (id === 'add-pin-modal') {
      setupRealScannerUI();
    }
  };

  const origSwitchActivePin = window.switchActivePin;
  window.switchActivePin = function (pin) {
    if (origSwitchActivePin) origSwitchActivePin(pin);
    renderRealPinQRCode();
  };

  // 2. Pemindai QR Code Nyata (Kamera Langsung & Galeri Gambar)
  let qrCameraStream = null;
  let qrScanTimer = null;

  function stopQrScannerCamera() {
    if (qrScanTimer) {
      clearInterval(qrScanTimer);
      qrScanTimer = null;
    }
    if (qrCameraStream) {
      qrCameraStream.getTracks().forEach(t => t.stop());
      qrCameraStream = null;
    }
  }

  const origCloseModal = window.closeModal;
  window.closeModal = function (id) {
    if (id === 'add-pin-modal') stopQrScannerCamera();
    if (origCloseModal) origCloseModal(id);
  };

  function extractPinFromQrText(rawText) {
    if (!rawText) return null;
    const clean = rawText.trim().toUpperCase();
    const matchPrefixed = clean.match(/PINGME:([A-Z0-9]{4}-[A-Z0-9]{4})/);
    if (matchPrefixed) return matchPrefixed[1];
    const matchPin = clean.match(/\b([A-Z0-9]{4}-[A-Z0-9]{4})\b/);
    if (matchPin) return matchPin[1];
    return null;
  }

  function applyScannedPinResult(detectedPin) {
    stopQrScannerCamera();
    if (window.switchAddMode) window.switchAddMode('manual');
    const pinInp = document.getElementById('new-pin-input');
    const nameInp = document.getElementById('new-name-input');
    if (pinInp) pinInp.value = detectedPin;
    if (nameInp && !nameInp.value.trim()) nameInp.value = `Kontak ${detectedPin}`;
    if (window.toast) window.toast(`✅ QR Terdeteksi! PIN: ${detectedPin}`);
  }

  function setupRealScannerUI() {
    const scanBox = document.getElementById('box-add-scan');
    if (!scanBox) return;
    scanBox.innerHTML = `
      <div class="space-y-2.5 text-center">
        <div class="relative w-full h-52 bg-black rounded-2xl overflow-hidden border border-emerald-500/40 flex items-center justify-center">
          <video id="qr-scanner-video" autoplay playsinline muted class="w-full h-full object-cover"></video>
          <div class="absolute inset-8 border-2 border-emerald-400/80 rounded-xl pointer-events-none"></div>
          <div id="qr-scanner-status" class="absolute bottom-2 left-2 right-2 bg-slate-950/80 text-[10px] text-emerald-300 py-1 px-2 rounded-lg">
            Arahkan kamera ke QR Code PIN teman...
          </div>
        </div>
        <div class="grid grid-cols-2 gap-2">
          <button type="button" onclick="startLiveQrCamera()" class="bg-emerald-500 text-slate-950 font-bold text-xs py-2 rounded-xl">📷 Nyalakan Kamera</button>
          <label class="bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold text-xs py-2 rounded-xl cursor-pointer flex items-center justify-center">
            🖼️ Pilih Gambar QR
            <input type="file" accept="image/*" onchange="scanQrFromImageFile(event)" class="hidden" />
          </label>
        </div>
      </div>
    `;
  }

  window.startLiveQrCamera = async function () {
    stopQrScannerCamera();
    const videoEl = document.getElementById('qr-scanner-video');
    const statusEl = document.getElementById('qr-scanner-status');
    if (!videoEl) return;

    try {
      qrCameraStream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' },
        audio: false
      });
      videoEl.srcObject = qrCameraStream;
      if (statusEl) statusEl.textContent = '🔍 Memindai QR Code PIN secara langsung...';

      if ('BarcodeDetector' in window) {
        const detector = new BarcodeDetector({ formats: ['qr_code'] });
        qrScanTimer = setInterval(async () => {
          if (!videoEl || videoEl.readyState < 2) return;
          try {
            const barcodes = await detector.detect(videoEl);
            if (barcodes && barcodes.length > 0) {
              const foundPin = extractPinFromQrText(barcodes[0].rawValue);
              if (foundPin) {
                applyScannedPinResult(foundPin);
              }
            }
          } catch (e) {}
        }, 450);
      } else {
        if (statusEl) {
          statusEl.textContent = 'Browser tidak mendukung scan kamera otomatis. Gunakan tombol "🖼️ Pilih Gambar QR".';
        }
      }
    } catch (err) {
      if (statusEl) {
        statusEl.textContent = 'Izin kamera ditolak. Gunakan tombol "🖼️ Pilih Gambar QR" dari galeri.';
      }
    }
  };

  window.scanQrFromImageFile = async function (event) {
    const file = event.target.files && event.target.files[0];
    if (!file) return;
    if ('BarcodeDetector' in window) {
      try {
        const imgBitmap = await createImageBitmap(file);
        const detector = new BarcodeDetector({ formats: ['qr_code'] });
        const barcodes = await detector.detect(imgBitmap);
        if (barcodes && barcodes.length > 0) {
          const foundPin = extractPinFromQrText(barcodes[0].rawValue);
          if (foundPin) {
            applyScannedPinResult(foundPin);
            return;
          }
        }
        if (window.toast) window.toast('QR PIN tidak terbaca pada gambar tersebut.');
      } catch (e) {
        if (window.toast) window.toast('Gagal membaca gambar QR.');
      }
    } else {
      if (window.toast) window.toast('Gunakan Chrome Android/Desktop terbaru untuk memindai gambar QR.');
    }
    event.target.value = '';
  };

  const origSwitchAddMode = window.switchAddMode;
  window.switchAddMode = function (mode) {
    if (origSwitchAddMode) origSwitchAddMode(mode);
    if (mode === 'scan') {
      setupRealScannerUI();
      startLiveQrCamera();
    } else {
      stopQrScannerCamera();
    }
  };

  setTimeout(renderRealPinQRCode, 600);
})();
