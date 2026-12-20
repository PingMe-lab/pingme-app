// ============================================================
// MODUL PENGIRIMAN & UNDUHAN DOKUMEN SEMUA FORMAT (doc-transfer.js)
// Mendukung .zip, .json, .html, .apk, .pdf, .docx, .xlsx, dll.
// ============================================================
window.PingMeDocTransfer = {
  pendingFile: null,

  formatBytes(bytes) {
    const b = Number(bytes || 0);
    if (b < 1024) return b + ' B';
    if (b < 1024 * 1024) return (b / 1024).toFixed(1) + ' KB';
    return (b / (1024 * 1024)).toFixed(2) + ' MB';
  },

  getFileBadge(fileName) {
    const ext = (String(fileName || '').split('.').pop() || 'FILE').toUpperCase();
    const map = {
      ZIP: { icon: '🗜️', color: 'text-amber-300 bg-amber-500/20 border-amber-500/40', label: 'ARSIP ZIP' },
      RAR: { icon: '🗜️', color: 'text-amber-300 bg-amber-500/20 border-amber-500/40', label: 'ARSIP RAR' },
      JSON: { icon: '🧬', color: 'text-emerald-300 bg-emerald-500/20 border-emerald-500/40', label: 'DATA JSON' },
      HTML: { icon: '🌐', color: 'text-sky-300 bg-sky-500/20 border-sky-500/40', label: 'DOKUMEN HTML' },
      HTM: { icon: '🌐', color: 'text-sky-300 bg-sky-500/20 border-sky-500/40', label: 'DOKUMEN HTML' },
      APK: { icon: '🤖', color: 'text-lime-300 bg-lime-500/20 border-lime-500/40', label: 'APLIKASI APK' },
      PDF: { icon: '📕', color: 'text-rose-300 bg-rose-500/20 border-rose-500/40', label: 'DOKUMEN PDF' },
      JS: { icon: '📜', color: 'text-yellow-300 bg-yellow-500/20 border-yellow-500/40', label: 'SKRIP JS' },
      CSV: { icon: '📊', color: 'text-teal-300 bg-teal-500/20 border-teal-500/40', label: 'DATA CSV' },
      XLSX: { icon: '📊', color: 'text-emerald-300 bg-emerald-500/20 border-emerald-500/40', label: 'EXCEL XLSX' },
      DOCX: { icon: '📘', color: 'text-blue-300 bg-blue-500/20 border-blue-500/40', label: 'WORD DOCX' }
    };
    return map[ext] || { icon: '📄', color: 'text-slate-200 bg-slate-800 border-slate-700', label: 'FILE ' + ext };
  },

  openPicker() {
    this.pendingFile = null;
    const modal = document.getElementById('attach-tool-modal');
    const title = document.getElementById('attach-tool-title');
    const body = document.getElementById('attach-tool-body');
    if (!modal || !title || !body) return;

    title.textContent = '📄 Kirim Dokumen & Arsip (Semua Format)';
    body.innerHTML = `
      <div class="space-y-3">
        <div class="bg-slate-950 border border-dashed border-emerald-500/50 rounded-2xl p-4 text-center space-y-2">
          <div class="text-2xl">📁</div>
          <div class="text-xs font-bold text-white">Pilih File dari HP / Chromebook Anda</div>
          <div class="text-[10px] text-slate-400">Mendukung <strong>.zip, .json, .html, .apk, .pdf, .docx, .xlsx, .js</strong> & semua format lainnya (Maks. 50 MB)</div>
          <label class="inline-block mt-1 bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-extrabold text-xs px-4 py-2 rounded-xl cursor-pointer shadow">
            📂 Pilih File Sekarang
            <input id="doc-any-file-input" type="file" accept="*/*" class="hidden" onchange="window.PingMeDocTransfer.handleFileSelected(event)" />
          </label>
        </div>

        <div id="doc-preview-box" class="hidden bg-slate-950 border border-slate-800 rounded-2xl p-3 space-y-2">
          <div class="flex items-center gap-2.5">
            <div id="doc-prev-icon" class="w-10 h-10 rounded-xl bg-slate-900 flex items-center justify-center text-xl shrink-0">📄</div>
            <div class="min-w-0 flex-1">
              <div id="doc-prev-name" class="text-xs font-bold text-white truncate">nama-file.zip</div>
              <div class="flex items-center gap-2 mt-0.5">
                <span id="doc-prev-badge" class="text-[9px] font-bold px-1.5 py-0.5 rounded border">ARSIP ZIP</span>
                <span id="doc-prev-size" class="text-[10px] text-slate-400 font-mono">0 KB</span>
              </div>
            </div>
          </div>
          <input id="doc-caption-in" type="text" placeholder="Tulis keterangan file (opsional)..." class="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-emerald-500" />
        </div>

        <div id="doc-upload-progress" class="hidden text-center text-[11px] font-bold text-emerald-400 animate-pulse py-1">
          ⏳ Mengunggah file ke Cloud PingMe...
        </div>

        <div class="flex gap-2 pt-1">
          <button type="button" onclick="if(window.closeAttachToolModal) closeAttachToolModal(); else document.getElementById('attach-tool-modal').classList.add('hidden');" class="flex-1 bg-slate-800 py-2 rounded-xl text-xs font-semibold">Batal</button>
          <button type="button" id="btn-send-doc-file" disabled onclick="window.PingMeDocTransfer.sendSelectedFile()" class="flex-1 bg-emerald-500 disabled:opacity-40 text-slate-950 font-extrabold py-2 rounded-xl text-xs">➤ Kirim File</button>
        </div>
      </div>
    `;
    modal.classList.remove('hidden');
  },

  handleFileSelected(e) {
    const file = e.target && e.target.files ? e.target.files[0] : null;
    if (!file) return;

    if (file.size > 50 * 1024 * 1024) {
      if (window.showToast) window.showToast('Ukuran file maksimal 50 MB.');
      return;
    }

    this.pendingFile = file;
    const badge = this.getFileBadge(file.name);
    const prevBox = document.getElementById('doc-preview-box');
    const iconEl = document.getElementById('doc-prev-icon');
    const nameEl = document.getElementById('doc-prev-name');
    const badgeEl = document.getElementById('doc-prev-badge');
    const sizeEl = document.getElementById('doc-prev-size');
    const sendBtn = document.getElementById('btn-send-doc-file');

    if (iconEl) iconEl.textContent = badge.icon;
    if (nameEl) nameEl.textContent = file.name;
    if (badgeEl) {
      badgeEl.textContent = badge.label;
      badgeEl.className = 'text-[9px] font-bold px-1.5 py-0.5 rounded border ' + badge.color;
    }
    if (sizeEl) sizeEl.textContent = this.formatBytes(file.size);
    if (prevBox) prevBox.classList.remove('hidden');
    if (sendBtn) sendBtn.disabled = false;
  },

  readFileAsDataURL(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(new Error('Gagal membaca file'));
      reader.readAsDataURL(file);
    });
  },

  async sendSelectedFile() {
    const file = this.pendingFile;
    const st = window.state;
    if (!file || !st || !st.activeChatId) return;

    const sendBtn = document.getElementById('btn-send-doc-file');
    const progEl = document.getElementById('doc-upload-progress');
    const caption = (document.getElementById('doc-caption-in')?.value || '').trim();

    if (sendBtn) sendBtn.disabled = true;
    if (progEl) progEl.classList.remove('hidden');

    try {
      let fileUrl = '';
      // Unggah file biner ke Supabase Storage (mendukung ukuran besar hingga 50 MB)
      if (window.PingMeCloud && typeof window.PingMeCloud.uploadMediaFile === 'function') {
        fileUrl = await window.PingMeCloud.uploadMediaFile(file);
      }
      // Cadangan DataURL jika bucket storage belum tersedia dan file <= 2.5 MB
      if (!fileUrl) {
        if (file.size <= 2.5 * 1024 * 1024) {
          fileUrl = await this.readFileAsDataURL(file);
        } else {
          throw new Error('Bucket pingme-media belum aktif untuk file > 2.5 MB');
        }
      }

      const badge = this.getFileBadge(file.name);
      const sizeText = this.formatBytes(file.size);
      const safeName = String(file.name).replace(/[<>"']/g, '');
      const safeUrl = String(fileUrl).replace(/"/g, '&quot;');

      const extraHtml = `
        <div class="mt-1 bg-slate-950/90 border border-slate-700/80 rounded-xl p-2.5 space-y-2 text-left">
          <div class="flex items-center gap-2.5">
            <div class="w-9 h-9 rounded-lg bg-slate-900 border border-slate-800 flex items-center justify-center text-lg shrink-0">${badge.icon}</div>
            <div class="min-w-0 flex-1">
              <div class="text-xs font-bold text-white break-all leading-snug">${safeName}</div>
              <div class="flex items-center gap-1.5 mt-0.5">
                <span class="text-[9px] font-bold px-1.5 py-0.5 rounded border ${badge.color}">${badge.label}</span>
                <span class="text-[10px] text-slate-400 font-mono">${sizeText}</span>
              </div>
            </div>
          </div>
          <button type="button" data-dl-url="${safeUrl}" data-dl-name="${safeName}" onclick="window.PingMeDocTransfer.downloadFile(this.getAttribute('data-dl-url'), this.getAttribute('data-dl-name'))" class="w-full bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-extrabold text-[11px] py-1.5 px-3 rounded-lg flex items-center justify-center gap-1.5 shadow">
            <span>⬇ Unduh ${badge.label}</span>
          </button>
        </div>
      `;

      const msgText = caption ? `📎 ${safeName} — ${caption}` : `📎 Mengirim file: ${safeName} (${sizeText})`;

      if (typeof window.pushMessageToActiveChat === 'function') {
        window.pushMessageToActiveChat(msgText, false, extraHtml);
      }

      this.pendingFile = null;
      if (typeof window.closeAttachToolModal === 'function') window.closeAttachToolModal();
      else document.getElementById('attach-tool-modal')?.classList.add('hidden');
      if (window.showToast) window.showToast('File berhasil dikirim!');
    } catch (err) {
      if (sendBtn) sendBtn.disabled = false;
      if (progEl) progEl.classList.add('hidden');
      if (window.showToast) window.showToast('Gagal kirim file: ' + (err.message || 'Cek koneksi'));
    }
  },

  async downloadFile(url, fileName) {
    if (!url) return;
    if (window.showToast) window.showToast('Mengunduh ' + (fileName || 'file') + '...');
    try {
      if (url.startsWith('data:')) {
        const a = document.createElement('a');
        a.href = url;
        a.download = fileName || 'dokumen-pingme';
        document.body.appendChild(a);
        a.click();
        a.remove();
        return;
      }
      // Ambil file sebagai blob agar langsung terunduh dengan nama file asli (tidak sekadar terbuka di tab baru)
      const res = await fetch(url);
      const blob = await res.blob();
      const blobUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = blobUrl;
      a.download = fileName || 'dokumen-pingme';
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(blobUrl), 5000);
    } catch (_) {
      window.open(url, '_blank');
    }
  }
};

// Sambungkan tombol '📄 Dokumen' di laci lampiran (+) ke PingMeDocTransfer
(function hookDocAttachTool() {
  const origOpenAttachTool = window.openAttachTool;
  window.openAttachTool = function (type) {
    if (type === 'doc') {
      document.getElementById('attach-drawer')?.classList.add('hidden');
      window.PingMeDocTransfer.openPicker();
      return;
    }
    if (typeof origOpenAttachTool === 'function') {
      return origOpenAttachTool.apply(this, arguments);
    }
  };
})();
