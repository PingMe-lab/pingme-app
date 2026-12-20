// ============================================================
// MODUL SINKRONISASI PRODUK ETALASE LINTAS PERANGKAT (etalase-sync.js)
// ============================================================
(function () {
  if (!window.state || !window.PingMeCloud) return;

  const ETALASE_STORAGE_KEY = 'pingme_saved_etalase_v1';
  const ETALASE_CHANNEL_PIN = 'ETALASE_PUBLIC_BOARD';

  // Muat produk Etalase yang sudah tersimpan di perangkat
  function loadLocalEtalase() {
    try {
      const saved = JSON.parse(localStorage.getItem(ETALASE_STORAGE_KEY) || '[]');
      if (Array.isArray(saved) && saved.length > 0) {
        window.state.etalase = saved;
      }
    } catch (e) {}
  }

  function saveLocalEtalase() {
    try {
      localStorage.setItem(ETALASE_STORAGE_KEY, JSON.stringify(window.state.etalase || []));
    } catch (e) {}
  }

  // Terbitkan produk baru ke Supabase Cloud agar muncul di HP/Laptop semua pengguna
  async function publishProductToCloud(productObj) {
    if (typeof SUPABASE_URL === 'undefined' || !window.PingMeCloud) return;
    try {
      await fetch(`${SUPABASE_URL}/rest/v1/messages`, {
        method: 'POST',
        headers: window.PingMeCloud.headers({ 'Prefer': 'return=minimal' }),
        body: JSON.stringify({
          sender_pin: productObj.sellerPin,
          sender_name: productObj.sellerName,
          receiver_pin: ETALASE_CHANNEL_PIN,
          text: '__ETALASE_ADD__',
          is_ping: false,
          extra_html: JSON.stringify(productObj)
        })
      });
    } catch (e) {}
  }

  // Hapus produk dari Etalase Cloud
  async function deleteProductFromCloud(productId) {
    if (typeof SUPABASE_URL === 'undefined' || !window.PingMeCloud) return;
    try {
      await fetch(`${SUPABASE_URL}/rest/v1/messages`, {
        method: 'POST',
        headers: window.PingMeCloud.headers({ 'Prefer': 'return=minimal' }),
        body: JSON.stringify({
          sender_pin: window.state.activePin,
          sender_name: window.state.myName,
          receiver_pin: ETALASE_CHANNEL_PIN,
          text: '__ETALASE_DELETE__',
          is_ping: false,
          extra_html: JSON.stringify({ id: productId })
        })
      });
    } catch (e) {}
  }

  // Tarik seluruh daftar produk Etalase terbaru dari Supabase Cloud
  async function fetchCloudEtalase() {
    if (typeof SUPABASE_URL === 'undefined' || !window.PingMeCloud) return;
    try {
      const res = await fetch(
        `${SUPABASE_URL}/rest/v1/messages?receiver_pin=eq.${ETALASE_CHANNEL_PIN}&order=id.asc&limit=200`,
        { headers: window.PingMeCloud.headers() }
      );
      if (!res.ok) return;
      const rows = await res.json();
      if (!Array.isArray(rows) || rows.length === 0) return;

      const productMap = new Map();
      // Masukkan produk lokal yang sudah ada terlebih dahulu
      (window.state.etalase || []).forEach(p => {
        if (p && p.id) productMap.set(p.id, p);
      });

      rows.forEach(row => {
        try {
          if (row.text === '__ETALASE_ADD__') {
            const prod = JSON.parse(row.extra_html || '{}');
            if (prod && prod.id) productMap.set(prod.id, prod);
          } else if (row.text === '__ETALASE_DELETE__') {
            const del = JSON.parse(row.extra_html || '{}');
            if (del && del.id) productMap.delete(del.id);
          }
        } catch (err) {}
      });

      window.state.etalase = Array.from(productMap.values()).reverse();
      saveLocalEtalase();
      if (window.renderEtalase) window.renderEtalase();
    } catch (e) {}
  }

  // Kompres foto produk agar ringan & cepat tampil di semua perangkat
  function compressProductImage(file) {
    return new Promise(resolve => {
      if (!file) return resolve(null);
      const reader = new FileReader();
      reader.onload = ev => {
        const img = new Image();
        img.onload = () => {
          const canvas = document.createElement('canvas');
          const max = 480;
          const scale = Math.min(max / img.width, max / img.height, 1);
          canvas.width = img.width * scale;
          canvas.height = img.height * scale;
          canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
          resolve(canvas.toDataURL('image/jpeg', 0.78));
        };
        img.onerror = () => resolve(null);
        img.src = ev.target.result;
      };
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(file);
    });
  }

  // Timpa publishProduct agar menyimpan permanen & menyiarkan ke seluruh pengguna
  window.publishProduct = async function (e) {
    if (e) e.preventDefault();
    if (window.state.adSlots <= 0) {
      if (window.toast) window.toast('Kuota Space Anda 0! Silakan sewa Space Iklan dulu.');
      return;
    }

    const title = document.getElementById('prod-title').value.trim();
    const price = document.getElementById('prod-price').value.trim();
    const cat = document.getElementById('prod-cat').value;
    const desc = document.getElementById('prod-desc').value.trim();
    const fileIn = document.getElementById('prod-photo');
    const photoFile = fileIn && fileIn.files ? fileIn.files[0] : null;

    if (window.toast) window.toast('⏳ Menayangkan produk ke Etalase Cloud...');
    const photoData = await compressProductImage(photoFile);

    window.state.adSlots--;
    try {
      localStorage.setItem('pingme_ad_slots_' + window.state.activePin, String(window.state.adSlots));
    } catch (err) {}

    const newProd = {
      id: 'prod_' + window.state.activePin + '_' + Date.now(),
      title,
      price,
      cat,
      desc,
      photo: photoData,
      sellerName: window.state.myName,
      sellerPin: window.state.activePin,
      createdAt: new Date().toLocaleDateString('id-ID')
    };

    window.state.etalase.unshift(newProd);
    saveLocalEtalase();

    document.getElementById('prod-title').value = '';
    document.getElementById('prod-price').value = '';
    document.getElementById('prod-desc').value = '';
    if (fileIn) fileIn.value = '';
    if (window.closeModal) window.closeModal('product-input-modal');
    if (window.renderEtalase) window.renderEtalase();

    await publishProductToCloud(newProd);
    if (window.toast) window.toast('✅ Produk tayang permanen di Etalase semua pengguna!');
  };

  window.removeEtalaseProduct = async function (prodId) {
    if (!confirm('Hapus produk ini dari Etalase?')) return;
    window.state.etalase = (window.state.etalase || []).filter(p => p.id !== prodId);
    saveLocalEtalase();
    if (window.renderEtalase) window.renderEtalase();
    await deleteProductFromCloud(prodId);
    if (window.toast) window.toast('Produk dihapus dari Etalase.');
  };

  // Perbarui renderEtalase agar menampilkan tombol Hapus untuk pemilik produk atau Admin
  window.renderEtalase = function () {
    const quotaEl = document.getElementById('space-quota-txt');
    if (quotaEl) quotaEl.textContent = `${window.state.adSlots} Slot`;

    const box = document.getElementById('etalase-list');
    if (!box) return;
    box.innerHTML = '';

    if (!window.state.etalase || window.state.etalase.length === 0) {
      box.innerHTML = `<div class="text-center py-8 px-4 bg-slate-950/60 border border-dashed border-slate-800 rounded-2xl text-xs text-slate-400">Belum ada produk tayang. Sewa Space Iklan untuk memajang produk Anda di Etalase.</div>`;
      return;
    }

    const isAdminUnlocked = window.PingMeAdmin && window.PingMeAdmin.isAuthenticated;

    window.state.etalase.forEach(p => {
      const canDelete = (p.sellerPin === window.state.activePin) || isAdminUnlocked;
      box.innerHTML += `
        <div class="p-3 rounded-2xl bg-slate-950 border border-slate-800 space-y-2">
          ${p.photo ? `<img src="${p.photo}" onclick="openFullImageViewer('${p.photo}', '${(p.title || 'Produk').replace(/'/g, '')}')" class="w-full h-36 object-cover rounded-xl cursor-zoom-in" />` : ''}
          <div class="flex justify-between items-start gap-2">
            <div class="min-w-0">
              <div class="flex items-center gap-1.5">
                <span class="text-[9px] px-1.5 py-0.5 rounded bg-slate-800 text-slate-300">${p.cat || 'Produk'}</span>
                ${p.createdAt ? `<span class="text-[9px] text-slate-500">${p.createdAt}</span>` : ''}
              </div>
              <h3 class="text-xs font-bold text-white mt-1">${p.title}</h3>
              <p class="text-[11px] text-slate-400 mt-0.5">${p.desc || ''}</p>
              <div class="text-[10px] font-mono text-emerald-400 mt-1">Penjual: ${p.sellerName} (${p.sellerPin})</div>
            </div>
            <div class="flex flex-col items-end gap-1 shrink-0">
              <span class="text-xs font-extrabold text-amber-300">${p.price}</span>
              ${canDelete ? `<button type="button" onclick="removeEtalaseProduct('${p.id}')" title="Hapus Iklan" class="text-[10px] bg-rose-950/70 hover:bg-rose-600 text-rose-300 hover:text-white px-2 py-0.5 rounded-lg">🗑️ Hapus</button>` : ''}
            </div>
          </div>
          <button type="button" onclick="chatProductSeller('${p.id}')" class="w-full bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-500/40 text-emerald-300 font-bold text-xs py-1.5 rounded-xl">💬 Chat Penjual PIN</button>
        </div>
      `;
    });
  };

  // Pulihkan kuota slot iklan pengguna jika tersimpan di localStorage
  try {
    const savedSlots = parseInt(localStorage.getItem('pingme_ad_slots_' + window.state.activePin) || '0', 10);
    if (savedSlots > window.state.adSlots) {
      window.state.adSlots = savedSlots;
    }
  } catch (e) {}

  loadLocalEtalase();
  if (window.renderEtalase) window.renderEtalase();
  setTimeout(fetchCloudEtalase, 900);
  setInterval(fetchCloudEtalase, 10000);
})();
