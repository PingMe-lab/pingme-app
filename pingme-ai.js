// ============================================================
// MODUL ASISTEN AI KHUSUS APLIKASI PINGME (pingme-ai.js)
// Hanya menjawab seputar fitur & cara kerja aplikasi PingMe
// ============================================================

const PINGME_KB = [
  {
    keys: ['pin', 'nomor', 'daftar', 'registrasi', 'identitas', 'login', 'akun'],
    answer: '🔐 **Sistem Identitas PIN PingMe:**\nPingMe tidak menggunakan nomor HP, SIM card, atau email. Saat aplikasi dibuka, perangkat otomatis membuat kunci kriptografi lokal dan menghasilkan **8 karakter PIN unik** (contoh: `7X9A-4B2K`). Anda bisa menyalin PIN atau membagikan QR Code di bagian atas aplikasi untuk terhubung dengan orang lain.'
  },
  {
    keys: ['burner', 'sementara', 'sekali pakai', 'anonim'],
    answer: '🎭 **Burner PIN (PIN Sementara):**\nFitur di tab **Privasi** untuk membuat PIN sekunder sementara. Cocok digunakan saat bertransaksi di Etalase atau berkenalan dengan orang baru. Jika selesai, Burner PIN bisa dihapus/diganti tanpa mengganggu PIN utama Anda.'
  },
  {
    keys: ['ping', 'getar', 'bbm', 'notifikasi'],
    answer: '📳 **Fitur PING!!! & Status Baca:**\nBuka ruang obrolan kontak mana pun lalu tekan tombol merah **PING!!!** di kanan atas untuk mengirim getaran layar instan. Setiap pesan juga dilengkapi indikator status terkirim (**D**) dan terbaca (**R**).'
  },
  {
    keys: ['status', 'story', '24 jam', 'cerita'],
    answer: '⭕ **Status PIN 24 Jam:**\nDi bagian atas tab **Chat**, klik lingkaran **+ Tambah** untuk membuat status teks berwarna atau mengunggah foto yang bertahan 24 jam. Anda juga bisa mengklik status kontak lain untuk membalasnya secara privat.'
  },
  {
    keys: ['grup', 'group', 'admin', 'sandi', 'password', 'anggota'],
    answer: '👥 **Grup & Pengaturan Admin:**\nKlik **+ Buat Grup** di tab Chat. Kunci kata sandi bersifat **opsional** (bisa dicentang atau dibiarkan terbuka). Di dalam ruang grup, klik **👥 Kelola** untuk menambah anggota lewat PIN, mengatur izin khusus admin (hanya admin yang bisa tambah anggota / kirim pesan), serta mengangkat anggota menjadi admin.'
  },
  {
    keys: ['voice', 'suara', 'vn', 'mic', 'mikrofon', 'rekam', 'audio'],
    answer: '🎙️ **Voice Note (Pesan Suara):**\nDi dalam ruang obrolan, tekan ikon **mikrofon (🎙️)** di sebelah tombol Kirim untuk mulai merekam pesan suara terenkripsi, lalu tekan **Kirim VN ➤** untuk mengirimkannya.'
  },
  {
    keys: ['lampiran', 'gambar', 'foto', 'file', 'dokumen', 'lokasi', 'ai', 'acara', 'undangan', 'plus', '+'],
    answer: '📎 **Menu Lampiran Lengkap (`+`):**\nTekan tombol **`+`** di kiri kotak ketik chat untuk mengirim:\n• **Gambar** (unggah foto)\n• **Dokumen/File** terenkripsi\n• **Lokasi** real-time\n• **Kontak PIN** orang lain\n• **Gambar AI** dari teks prompt\n• **Acara & Undangan** dengan tombol konfirmasi Hadir/Tolak.'
  },
  {
    keys: ['edit', 'hapus', 'copy', 'salin', 'panah', 'tarik'],
    answer: '▾ **Opsi Pesan (Dropdown Panah Kecil):**\nKlik tanda panah kecil **`▾`** di pojok kanan atas gelembung pesan untuk memilih **Edit**, **Copy**, **Hapus untuk saya**, atau **Hapus untuk semua**.'
  },
  {
    keys: ['etalase', 'iklan', 'space', 'jual', 'produk', 'market', 'bayar', 'qris'],
    answer: '🏷️ **Etalase & Space Iklan Berbayar:**\nPingMe tidak menyimpan saldo/dompet pengguna. Untuk memajang produk di tab **Etalase**, klik **📢 Space Iklan** di atas -> pilih paket slot -> bayar via QRIS/VA server -> **Admin Server (`ADMN-0001`)** otomatis membuka akses halaman **Input Produk** sesuai kuota slot Anda.'
  },
  {
    keys: ['brankas', 'vault', 'catatan', 'rahasia', 'simpan'],
    answer: '🔒 **Brankas Rahasia (Vault):**\nBuka tab **Brankas** di menu bawah untuk menyimpan catatan sensitif atau dokumen pribadi yang terkunci enkripsi lokal AES-256.'
  },
  {
    keys: ['panggilan', 'telepon', 'video', 'call', 'webrtc'],
    answer: '📞 **Panggilan Suara & Video Anonim:**\nBuka obrolan kontak lalu tekan ikon telepon atau kamera di kanan atas. Panggilan menggunakan jalur terenkripsi yang menyembunyikan alamat IP asli Anda.'
  },
  {
    keys: ['scan', 'qr', 'tambah kontak', 'cari'],
    answer: '📷 **Tambah Kontak & Scan QR:**\nTekan **+ Tambah PIN** di halaman utama Chat. Anda bisa mengetik 8 digit PIN secara manual pada tab **Input PIN** atau memindai kartu QR teman melalui tab **Scan QR**.'
  },
  {
    keys: ['seed', 'pulih', 'recovery', 'cadangan', 'ganti hp', 'privasi', 'keamanan'],
    answer: '🛡️ **Keamanan & Pemulihan Akun:**\nDi tab **Privasi**, Anda dapat melihat **12-Word Recovery Seed Phrase** untuk memulihkan PIN jika berganti perangkat, serta mengaktifkan **Onion Routing** dan **Anti-Screenshot**.'
  }
];

window.PingMeAI = {
  history: [
    {
      sender: 'ai',
      text: 'Halo! Saya **Asisten AI PingMe** 🤖.\nSaya hanya dapat menjawab pertanyaan seputar fitur dan cara penggunaan aplikasi **PingMe** (seperti PIN tanpa nomor HP, Burner PIN, Grup Admin, Voice Note, Lampiran, Brankas, dan Etalase Space Iklan). Ada yang ingin ditanyakan?'
    }
  ],

  ask(question) {
    const q = question.trim();
    if (!q) return;
    this.history.push({ sender: 'user', text: q });

    const lower = q.toLowerCase();
    let bestMatch = null;
    let highestScore = 0;

    for (const item of PINGME_KB) {
      let score = 0;
      for (const kw of item.keys) {
        if (lower.includes(kw)) score++;
      }
      if (score > highestScore) {
        highestScore = score;
        bestMatch = item.answer;
      }
    }

    let reply = '';
    if (highestScore > 0) {
      reply = bestMatch;
    } else if (['halo', 'hai', 'pagi', 'siang', 'sore', 'malam', 'tes', 'help', 'bantuan', 'fitur'].some(g => lower.includes(g))) {
      reply = 'Halo! Silakan tanyakan fitur **PingMe** mana yang ingin Anda ketahui, misalnya:\n• *Bagaimana cara membuat Burner PIN?*\n• *Bagaimana alur pasang iklan di Etalase?*\n• *Bagaimana cara mengatur Admin Grup atau mengirim Voice Note?*';
    } else {
      reply = '⚠️ Maaf, saya adalah **AI khusus aplikasi PingMe** dan hanya dibatasi untuk menjawab pertanyaan seputar fitur, keamanan, serta cara penggunaan aplikasi **PingMe**.\n\nSilakan tanyakan topik seperti *PIN, Burner PIN, Grup, Status, Voice Note, Brankas,* atau *Etalase Iklan*.';
    }

    this.history.push({ sender: 'ai', text: reply });
    this.render();
  },

  quickAsk(topic) {
    this.ask(topic);
  },

  render() {
    const box = document.getElementById('ai-chat-messages');
    if (!box) return;
    box.innerHTML = '';
    this.history.forEach(m => {
      const isUser = m.sender === 'user';
      const div = document.createElement('div');
      div.className = `flex ${isUser ? 'justify-end' : 'justify-start'}`;
      const formatted = m.text
        .replace(/\*\*(.*?)\*\*/g, '<strong class="text-white font-bold">$1</strong>')
        .replace(/\*(.*?)\*/g, '<em class="text-emerald-300">$1</em>')
        .replace(/`(.*?)`/g, '<code class="bg-slate-950 text-emerald-400 px-1 rounded font-mono">$1</code>')
        .replace(/\n/g, '<br/>');

      div.innerHTML = `
        <div class="max-w-[85%] px-3 py-2 rounded-2xl text-xs leading-relaxed ${
          isUser
            ? 'bg-emerald-600 text-white rounded-br-sm'
            : 'bg-slate-800 border border-slate-700 text-slate-200 rounded-bl-sm'
        }">
          ${formatted}
        </div>
      `;
      box.appendChild(div);
    });
    box.scrollTop = box.scrollHeight;
  }
};
