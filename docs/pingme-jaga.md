# PingMe Jaga · Catatan pengujian dan antrean

## V23.8.41 — Pemeriksaan kode dan simulasi

- Lokasi sekali kirim dan undangan langsung memeriksa blokir sebelum mengirim. Pembatalan saat undangan sudah dikirim ke server mencegah GPS mulai. Pembatalan tidak menarik kembali lokasi yang sudah terkirim.
- Saat chat terbuka, pilihan hemat meminta posisi setiap 45 detik dengan akurasi standar sesudah pratinjau. Titik berusia 60 detik disembunyikan. Posisi awal tetap memakai akurasi tinggi.
- Jika dua menit berlalu tanpa konfirmasi pengiriman posisi ke layanan, sesi pengirim diakhiri saat aplikasi menjalankan pemeriksaan berikutnya. Konfirmasi layanan tidak membuktikan penerima melihat titik. Pembagian tidak dimulai ulang otomatis.
- APK 23.0.18 memakai layanan lokasi Android saat pengguna memilih berbagi saat layar mati. Interval permintaan Android sekitar 25 detik. Kinerja jika proses web ditangguhkan perlu diuji. Belum ada pengukuran baterai fisik.

## V23.8.42 — Temukan HP Saya melalui Google

Akses sebelum login, Privasi dan Bantuan. Pengaturan sebelumnya dan verifikasi akun pemilik dilakukan oleh Google. PingMe tidak menyalin lokasi atau menyimpan kredensial. Pencarian mandiri melalui server PingMe belum tersedia.

## V23.8.43 — Titik pribadi dan bantuan kehilangan

Pemilik yang masuk memilih lokasi satu kali saat perangkat masih di tangan. Berkas .pmj menyimpan satu titik, waktu dan perkiraan akurasi. Frasa berkas terpisah dari sandi akun. Salinan disimpan dan dihapus sendiri oleh pemilik, termasuk di folder unduhan, perangkat lain dan cadangan. Tidak ada penyimpanan titik ini di server PingMe. Membuka berkas tidak memerlukan login. Koordinat diteruskan ke Google Maps hanya jika tautan dipilih. Google menangani lokasi perangkat terkini, dering, penguncian dan pesan layar kunci melalui Hub Pencari.

## V23.8.44 — Keluarga dan SOS

Undangan masuk didahulukan. Permintaan lokasi baru dapat ditinjau selama 24 jam untuk hubungan aktif yang sesuai. Mengabaikan permintaan menghilangkan tombol di HP penerima tanpa mengirim balasan. Pratinjau meminta lokasi dan pengiriman tetap memerlukan pilihan pengguna. Hentikan berbagi mempertahankan hubungan. Hapus dari keluarga mengakhiri hubungan dan sesi. SOS menampilkan penerima dan pilihan lokasi sebelum pengiriman.

## Antrean yang belum selesai

- [ ] Uji akses dari APK dan perangkat pinjaman menggunakan HP dan akun uji milik sendiri.
- [ ] Uji penyimpanan dan pembukaan berkas lintas HP serta dering dan mode kehilangan di perangkat uji.
- [ ] Uji keluarga dan SOS pada dua HP dengan persetujuan kedua pemilik, termasuk ketika salah satu memakai versi lama.
- [ ] V23.8.45 — Audit privasi, penyimpanan dan akses data, lalu lengkapi hasil uji fisik berikut.

## Protokol uji fisik yang masih terbuka

Gunakan akun uji, kontak yang setuju dan lokasi simulasi. Jangan mencatat PIN, koordinat atau isi pesan. Catat model, versi Android, versi APK, jenis jaringan, mode hemat sistem dan hasil.

| Perangkat | Layar mati dan menyala lagi | Pindah Wi-Fi ke seluler | Izin dicabut dan tombol Berhenti | Konsumsi 8 jam |
| --- | --- | --- | --- | --- |
| Redmi | Belum | Belum | Belum | Belum |
| Vivo | Belum | Belum | Belum | Belum |
| Tecno | Belum | Belum | Belum | Belum |
| Tablet Android | Belum | Belum | Belum | Belum |

Uji bergantian sebagai penerima dan pengirim dengan APK dan PWA. Bandingkan sesi tanpa berbagi, normal, hemat saat chat terbuka dan latar belakang APK secara terpisah pada kondisi sebanding. Catat selisih persentase baterai dan jeda pembaruan. Uji durasi 15 menit, 1 jam dan 8 jam. Periksa bahwa setelah izin dicabut, sesi berakhir atau dibatalkan, tidak ada pembaruan berikutnya dan indikator GPS berhenti. Periksa pemutusan jaringan melebihi dua menit dan pastikan sesi tidak dimulai lagi tanpa persetujuan baru.

## Pemeliharaan web 23.8.51

- Riwayat akun terverifikasi, termasuk lokasi dalam pesan, dienkripsi dengan AES-GCM per akun menggunakan kunci lokal yang tidak dapat diekspor. Saat akun dibuka, aplikasi memeriksa hasil enkripsi sebelum mengganti data lama. Riwayat yang tidak dapat dibuka memblokir pemuatan. Jangan menghapus data situs bila terjadi kesalahan.
- Kunci disimpan di IndexedDB perangkat yang sama. Perlindungan ini tidak mencegah pembacaan oleh aplikasi yang sedang terbuka atau kode yang menguasai situs. Data mode lama tanpa akun, persetujuan keluarga, stiker pribadi dan berkas ekspor terpisah dari riwayat tersebut.
- Undangan masuk dan keluar yang kedaluwarsa dibersihkan saat masuk, kembali ke aplikasi, dan setiap 15 menit ketika terlihat. Obrolan dan persetujuan aktif dipertahankan. Salinan sementara untuk mengirim ulang posisi dilepas setelah 50 detik pada pemeriksaan berikutnya.
- Mode Hemat web memeriksa sesi setiap 5 detik dengan batas waktu terpisah. Simulasi delapan jam memeriksa 5.760 putaran dan 640 pengiriman pada koneksi stabil. Layanan latar belakang APK tetap memakai pengaturan sebelumnya.
- Uji fisik masih diperlukan. Bandingkan baterai awal dan akhir pada perangkat yang sama dengan durasi dan jaringan yang sama. Ulangi di APK dan PWA dengan layar terkunci, jaringan putus, pindah tab, cabut izin dan habis waktu. Pastikan tidak ada posisi baru setelah sesi berakhir.

## Audit V23.8.54 · 1 Januari 2027

- V23.8.51 menggabungkan enkripsi riwayat akun terverifikasi, pembersihan undangan dan mode Hemat. V23.8.52 dan V23.8.53 menangani E2EE grup serta ikon kunci.
- Perpindahan HP kini menunggu konfirmasi dengan paket riwayat terenkripsi. Aplikasi memeriksa kembali tanda tangan sebelum menggabungkan data. Paket lama masih dapat diproses. Salinan sementara dihapus setelah penyimpanan berhasil.
- Pratinjau lokasi otomatis kedaluwarsa setelah satu menit. Tautan sementara berkas lokasi dibersihkan setelah dua menit. Berkas unduhan dan pesan lokasi sekali kirim tetap tersimpan.
- Pengirim web memeriksa sesi setiap lima detik dan memiliki pengatur waktu kedaluwarsa terpisah. Simulasi delapan jam memakai 5.760 pemeriksaan berkala per mode, dengan posisi tiap 30 atau 45 detik. Mode latar belakang Android tetap terpisah.
- Saat tersedia, permintaan GPS sesi web menggunakan satu pembacaan yang dapat dibatalkan. Jika perangkat hanya mendukung permintaan sekali baca, hasil terlambat diabaikan. Konfirmasi setelah dua menit tidak memperpanjang sesi.
- Ruang lingkup pengujian mencakup simulasi perangkat, Chrome, pemeriksaan paket Android dan PostgreSQL terisolasi. Belum ada pengukuran daya, GPS dan perilaku penghemat baterai pada HP fisik. Gunakan daftar uji lapangan di atas.
