// ============================================================
// MODUL ASISTEN AI PINGME RESPONSIF & KONTEKSTUAL (pingme-ai.js)
// ============================================================
window.PingMeAI = {
  history: [
    {
      role: 'ai',
      text: 'Halo! Saya Asisten AI PingMe 🤖. Anda bisa menanyakan cara memakai fitur PingMe (PIN, QR, Status 24 Jam, Grup, Etalase Iklan, Pindah HP, Brankas AES-256), meringkas pesan, atau meminta ide promosi produk!'
    }
  ],

  render() {
    const box = document.getElementById('ai-chat-history');
    if (!box) return;
    box.innerHTML = '';

    // Bar tombol pertanyaan cepat di bagian atas
    const quickBar = document.createElement('div');
    quickBar.className = 'flex flex-wrap gap-1 pb-2 border-b border-slate-800/80 mb-1';
    const quickPrompts = [
      '📊 Cek Status Akun Saya',
      '📲 Cara Pindah HP',
      '📢 Cara Pasang Iklan',
      '✍️ Buat Teks Promosi'
    ];
    quickPrompts.forEach(q => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'text-[10px] bg-indigo-950/90 hover:bg-indigo-700 border border-indigo-500/40 text-indigo-200 px-2 py-1 rounded-lg font-semibold';
      btn.textContent = q;
      btn.onclick = () => this.ask(q);
      quickBar.appendChild(btn);
    });
    box.appendChild(quickBar);

    this.history.forEach(item => {
      const isUser = item.role === 'user';
      const row = document.createElement('div');
      row.className = 'flex ' + (isUser ? 'justify-end' : 'justify-start');
      row.innerHTML = `
        <div class="max-w-[88%] px-3 py-2 rounded-2xl text-xs leading-relaxed whitespace-pre-line ${
          isUser
            ? 'bg-indigo-600 text-white font-medium'
            : 'bg-slate-900 border border-slate-800 text-slate-200'
        }">${this.escapeHtml(item.text)}</div>
      `;
      box.appendChild(row);
    });

    box.scrollTop = box.scrollHeight;
  },

  escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  },

  generateSmartReply(question) {
    const q = question.toLowerCase().trim();
    const st = window.state || {};
    const myPin = st.activePin || '----';
    const myName = st.myName || 'Pengguna PingMe';
    const totalChats = Array.isArray(st.chats) ? st.chats.filter(c => c.type === 'direct').length : 0;
    const totalGroups = Array.isArray(st.chats) ? st.chats.filter(c => c.type === 'group').length : 0;
    const slots = st.adSlots || 0;
    const totalProducts = Array.isArray(st.etalase) ? st.etalase.length : 0;

    // 1. Cek status akun / profil / statistik pengguna
    if (q.includes('status akun') || q.includes('cek akun') || q.includes('pin saya') || q.includes('profil')) {
      return `📊 Ringkasan Identitas PingMe Anda:\n• Nama Alias: ${myName}\n• PIN Permanen (1-HP): ${myPin}\n• Kontak PIN Tersimpan: ${totalChats} kontak\n• Grup Aktif: ${totalGroups} grup\n• Kuota Space Iklan: ${slots} slot\n• Produk Tayang di Etalase: ${totalProducts} produk`;
    }

    // 2. Cara pindah HP / pulihkan akun
    if (q.includes('pindah') || q.includes('pulih') || q.includes('ganti hp') || q.includes('seed') || q.includes('cadang')) {
      return `📲 Cara Pindah HP Tanpa Kehilangan Akun PIN:\n1. Buka tab 🛡️ Privasi di kanan bawah.\n2. Tekan "☁️ Cadangkan ke Cloud" dan salin "12-Word Recovery Seed" Anda.\n3. Di HP baru, buka aplikasi PingMe -> pilih tab "🔑 Pindah HP Lama" -> masukkan PIN (${myPin}) & 12 kata Recovery Seed tersebut.`;
    }

    // 3. Cara pasang iklan / sewa space / etalase
    if (q.includes('iklan') || q.includes('etalase') || q.includes('space') || q.includes('jual') || q.includes('produk')) {
      return `📢 Cara Memasang Produk di Etalase:\n1. Buka tab 🏪 Etalase -> tekan "📢 Sewa Space".\n2. Transfer ke rekening resmi server yang tampil, lalu isi catatan transfer & tekan "Konfirmasi Bayar".\n3. Setelah Admin menyetujui, kuota slot Anda bertambah otomatis (saat ini: ${slots} slot) dan tekan "+ Pasang Produk".`;
    }

    // 4. Buat teks promosi / copywriting produk
    if (q.includes('promosi') || q.includes('copywriting') || q.includes('kata-kata') || q.includes('caption')) {
      return `✍️ Contoh Caption Promosi Siap Pakai untuk Etalase / Status:\n\n"🔥 PENAWARAN SPESIAL HARI INI!\nDapatkan produk & layanan terbaik langsung tanpa ribet, privasi aman 100%.\n💬 Minat atau mau tanya-tanya? Langsung chat ke PIN PingMe saya: ${myPin} (${myName}) — Fast Respon!"`;
    }

    // 5. Panduan grup, stiker, panggilan, QR
    if (q.includes('grup') || q.includes('group')) {
      return `👥 Fitur Grup Terenkripsi PingMe:\n• Tekan "+ Grup" di tab Obrolan untuk membuat grup baru lengkap dengan logo & opsi kunci sandi.\n• Di dalam grup, tekan "👥 Kelola" untuk menambah anggota dari Kontak PIN, menyalin tautan undangan, atau mengatur izin Admin.\n• Klik gelembung pesan anggota mana pun untuk membalas/mengomentari langsung.`;
    }

    if (q.includes('qr') || q.includes('scan') || q.includes('tambah kontak')) {
      return `📷 Cara Menambah Kontak via PIN atau QR:\n• Tekan tombol "QR" di pojok kanan atas untuk menampilkan & menyimpan gambar QR PIN Anda (${myPin}).\n• Lawan bicara tinggal menekan "+ PIN" -> tab "📷 Scan QR" untuk memindai QR Anda lewat kamera atau galeri.`;
    }

    if (q.includes('call') || q.includes('telepon') || q.includes('video') || q.includes('suara')) {
      return `📞 Panduan Voice Call & Video Call:\n• Buka ruang obrolan kontak -> tekan 📞 (Suara) atau 📹 (Video).\n• Gunakan tombol "🔊 Loudspeaker" untuk mengeraskan suara, atau "🔔 Tes" untuk mengecek speaker.\n• Atur nada dering terpisah di tab 🛡️ Privasi -> Pengaturan Suara & Notifikasi.`;
    }

    if (q.includes('halo') || q.includes('hai') || q.includes('assalam') || q.includes('pagi') || q.includes('siang') || q.includes('malam')) {
      return `Halo ${myName}! 👋 Ada yang bisa saya bantu hari ini? Anda bisa menanyakan status akun PIN Anda, cara pasang iklan Etalase, pindah HP, atau meminta saya membuatkan teks promosi produk.`;
    }

    // Jawaban cerdas umum untuk pertanyaan bebas
    return `🤖 Catatan Asisten AI untuk "${question}":\n• Identitas aktif Anda saat ini adalah ${myName} (PIN: ${myPin}).\n• Seluruh pesan, panggilan, dan catatan di Brankas AES-256 berjalan tanpa nomor HP.\n• Ketik kata kunci seperti "status akun", "pindah HP", "pasang iklan", "grup", atau "teks promosi" jika Anda ingin panduan langkah demi langkah.`;
  },

  ask(question) {
    const clean = String(question || '').trim();
    if (!clean) return;

    this.history.push({ role: 'user', text: clean });
    this.render();

    // Tampilkan indikator mengetik singkat agar terasa natural & responsif
    const box = document.getElementById('ai-chat-history');
    const typingEl = document.createElement('div');
    typingEl.id = 'ai-typing-indicator';
    typingEl.className = 'flex justify-start';
    typingEl.innerHTML = `<div class="px-3 py-2 rounded-2xl text-xs bg-slate-900 border border-slate-800 text-indigo-300 animate-pulse">🤖 Asisten AI sedang mengetik...</div>`;
    if (box) {
      box.appendChild(typingEl);
      box.scrollTop = box.scrollHeight;
    }

    setTimeout(() => {
      document.getElementById('ai-typing-indicator')?.remove();
      const reply = this.generateSmartReply(clean);
      this.history.push({ role: 'ai', text: reply });
      this.render();
    }, 350);
  }
};

// Pastikan handler form & buka modal AI selalu terhubung meskipun urutan muat skrip berubah
window.openAIModal = function () {
  if (window.openModal) window.openModal('ai-modal');
  else document.getElementById('ai-modal')?.classList.remove('hidden');
  window.PingMeAI.render();
  setTimeout(() => document.getElementById('ai-question-input')?.focus(), 100);
};

window.handleAskAI = function (e) {
  if (e) e.preventDefault();
  const inp = document.getElementById('ai-question-input');
  if (!inp) return;
  const val = inp.value.trim();
  if (!val) return;
  inp.value = '';
  window.PingMeAI.ask(val);
};

document.addEventListener('DOMContentLoaded', () => {
  if (document.getElementById('ai-chat-history')) {
    window.PingMeAI.render();
  }
});
