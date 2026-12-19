// ============================================================
// MODUL ADMIN SERVER & REKENING PEMBAYARAN IKLAN (admin-server.js)
// Terhubung dengan index.html & app.js
// ============================================================

window.PingMeAdmin = {
  adminPin: 'ADMN-0001',
  adminPasscode: 'admin123', // Ganti dengan kata sandi rahasia Anda sebelum rilis
  isAuthenticated: false,

  // Daftar Rekening / Metode Pembayaran Milik Admin Server
  paymentAccounts: [
    { id: 'acc1', type: 'Bank BCA', number: '8830-4512-9901', holder: 'PT PingMe Teknologi Nusantara', active: true },
    { id: 'acc2', type: 'Bank Mandiri', number: '132-00-9876543-2', holder: 'PT PingMe Teknologi Nusantara', active: true },
    { id: 'acc3', type: 'QRIS Server PingMe', number: 'ID1020268899102 (NMID)', holder: 'PingMe Official Ad-Space', active: true }
  ],

  // Daftar Pengajuan Sewa Space Iklan dari Pengguna
  orders: [
    {
      id: 'INV-202601',
      buyerPin: '9K2M-88PL',
      buyerName: 'Andi R. (Supplier)',
      pkgName: 'Paket Bisnis — 3 Slot Produk',
      slots: 3,
      amount: 'Rp 120.000',
      method: 'Bank BCA (8830-4512-9901)',
      proofNote: 'Transfer m-BCA a.n. Andi R. #REF8821',
      status: 'pending' // pending | approved | rejected
    }
  ],

  openPanel() {
    if (!this.isAuthenticated) {
      const pass = prompt('Masukkan Kata Sandi Admin Server:');
      if (pass !== this.adminPasscode) {
        if (window.toast) window.toast('Sandi Admin Server salah!');
        return;
      }
      this.isAuthenticated = true;
    }
    if (window.openModal) window.openModal('admin-server-modal');
    this.render();
  },

  addPaymentAccount(e) {
    e.preventDefault();
    const type = document.getElementById('adm-bank-type').value.trim();
    const number = document.getElementById('adm-bank-num').value.trim();
    const holder = document.getElementById('adm-bank-holder').value.trim();
    if (!type || !number || !holder) return;

    this.paymentAccounts.push({
      id: 'acc' + Date.now(),
      type,
      number,
      holder,
      active: true
    });

    document.getElementById('adm-bank-type').value = '';
    document.getElementById('adm-bank-num').value = '';
    document.getElementById('adm-bank-holder').value = '';
    this.render();
    if (window.renderPaymentMethodsForUser) window.renderPaymentMethodsForUser();
    if (window.toast) window.toast('Rekening pembayaran server ditambahkan!');
  },

  toggleAccount(id) {
    const acc = this.paymentAccounts.find(a => a.id === id);
    if (acc) {
      acc.active = !acc.active;
      this.render();
      if (window.renderPaymentMethodsForUser) window.renderPaymentMethodsForUser();
    }
  },

  submitUserOrder(buyerPin, buyerName, pkgName, slots, amount, method, proofNote) {
    const newOrder = {
      id: 'INV-' + Math.floor(100000 + Math.random() * 900000),
      buyerPin,
      buyerName,
      pkgName,
      slots,
      amount,
      method,
      proofNote: proofNote || 'Konfirmasi pembayaran otomatis via aplikasi',
      status: 'pending'
    };
    this.orders.unshift(newOrder);
    return newOrder;
  },

  approveOrder(orderId) {
    const ord = this.orders.find(o => o.id === orderId);
    if (!ord || ord.status === 'approved') return;

    ord.status = 'approved';

    if (window.state && ord.buyerPin === window.state.activePin) {
      window.state.adSlots += ord.slots;
      if (window.renderEtalase) window.renderEtalase();
    }

    if (window.deliverAdminApprovalMessage) {
      window.deliverAdminApprovalMessage(ord);
    }

    this.render();
    if (window.toast) window.toast(`Order ${ord.id} disetujui! +${ord.slots} Slot diberikan ke ${ord.buyerPin}`);
  },

  rejectOrder(orderId) {
    const ord = this.orders.find(o => o.id === orderId);
    if (!ord) return;
    ord.status = 'rejected';
    this.render();
    if (window.toast) window.toast(`Order ${ord.id} ditolak.`);
  },

  render() {
    const accBox = document.getElementById('adm-accounts-list');
    if (accBox) {
      accBox.innerHTML = '';
      this.paymentAccounts.forEach(acc => {
        accBox.innerHTML += `
          <div class="flex items-center justify-between bg-slate-950 p-2 rounded-xl border border-slate-800 text-[11px]">
            <div>
              <div class="font-bold text-white">${acc.type} • <span class="font-mono text-emerald-400">${acc.number}</span></div>
              <div class="text-[10px] text-slate-400">a.n. ${acc.holder}</div>
            </div>
            <button onclick="PingMeAdmin.toggleAccount('${acc.id}')" class="px-2 py-1 rounded-lg text-[10px] font-bold ${acc.active ? 'bg-emerald-500/20 text-emerald-300' : 'bg-slate-800 text-slate-500'}">
              ${acc.active ? 'Aktif' : 'Nonaktif'}
            </button>
          </div>
        `;
      });
    }

    const ordBox = document.getElementById('adm-orders-list');
    if (ordBox) {
      ordBox.innerHTML = '';
      if (this.orders.length === 0) {
        ordBox.innerHTML = '<div class="text-[11px] text-slate-500 text-center py-2">Belum ada pengajuan space iklan.</div>';
        return;
      }
      this.orders.forEach(o => {
        const badge = o.status === 'approved'
          ? '<span class="px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 text-[9px] font-bold">DISETUJUI</span>'
          : o.status === 'rejected'
          ? '<span class="px-1.5 py-0.5 rounded bg-rose-500/20 text-rose-300 text-[9px] font-bold">DITOLAK</span>'
          : '<span class="px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 text-[9px] font-bold">MENUNGGU VERIFIKASI</span>';

        ordBox.innerHTML += `
          <div class="bg-slate-950 p-2.5 rounded-xl border border-slate-800 space-y-1.5 text-[11px]">
            <div class="flex justify-between items-center">
              <span class="font-mono font-bold text-emerald-400">${o.id} • PIN: ${o.buyerPin}</span>
              ${badge}
            </div>
            <div class="text-white font-semibold">${o.pkgName} (${o.amount})</div>
            <div class="text-[10px] text-slate-400">Tujuan: ${o.method}</div>
            <div class="text-[10px] text-amber-300/90 bg-slate-900 px-2 py-1 rounded">Bukti: ${o.proofNote}</div>
            ${o.status === 'pending' ? `
              <div class="flex gap-1.5 pt-1">
                <button onclick="PingMeAdmin.approveOrder('${o.id}')" class="flex-1 bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold py-1 rounded-lg text-[10px]">✓ Verifikasi & Beri ${o.slots} Slot</button>
                <button onclick="PingMeAdmin.rejectOrder('${o.id}')" class="px-2.5 bg-rose-500/20 text-rose-300 font-bold py-1 rounded-lg text-[10px]">✕</button>
              </div>
            ` : ''}
          </div>
        `;
      });
    }
  }
};