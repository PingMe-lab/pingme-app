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
