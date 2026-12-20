// ============================================================
// MODUL ADMIN SERVER & REKENING PEMBAYARAN IKLAN (admin-server.js)
// Terhubung dengan index.html, app.js & supabase-sync.js
// ============================================================

const savedAdminAccounts = JSON.parse(localStorage.getItem('pingme_admin_accounts') || '[]');
const savedAdminOrders = JSON.parse(localStorage.getItem('pingme_admin_orders') || '[]');

window.PingMeAdmin = {
  adminPin: 'ADMN-0001',
  adminPasscode: 'admin123',
  isAuthenticated: false,

  // Daftar rekening dimulai dari bersih (kosong) dan tersinkronisasi lewat Supabase Cloud
  paymentAccounts: savedAdminAccounts,
  orders: savedAdminOrders,

  saveData() {
    try {
      localStorage.setItem('pingme_admin_accounts', JSON.stringify(this.paymentAccounts));
      localStorage.setItem('pingme_admin_orders', JSON.stringify(this.orders));
    } catch (e) {}
  },

  syncAccountsToCloud() {
    this.saveData();
    if (window.PingMeCloud && window.PingMeCloud.publishAdminAccounts) {
      window.PingMeCloud.publishAdminAccounts(this.paymentAccounts);
    }
  },

  openPanel() {
    if (!this.isAuthenticated) {
      const pass = prompt('Masukkan Kata Sandi Admin Server:');
      if (pass === null) return;
      if (pass.trim() !== this.adminPasscode) {
        if (window.toast) window.toast('Sandi Admin Server salah!');
        return;
      }
      this.isAuthenticated = true;
    }
    if (window.openModal) window.openModal('admin-server-modal');
    this.render();
    if (window.PingMeCloud && window.PingMeCloud.pollIncoming) {
      window.PingMeCloud.pollIncoming();
    }
  },

  addPaymentAccount(e) {
    if (e && e.preventDefault) e.preventDefault();
    const typeEl = document.getElementById('adm-bank-type');
    const numEl = document.getElementById('adm-bank-num');
    const holderEl = document.getElementById('adm-bank-holder');

    const type = typeEl ? typeEl.value.trim() : '';
    const number = numEl ? numEl.value.trim() : '';
    const holder = holderEl ? holderEl.value.trim() : '';

    if (!type || !number || !holder) {
      if (window.toast) window.toast('Lengkapi nama bank, nomor rekening, dan pemilik!');
      return;
    }

    this.paymentAccounts.push({
      id: 'acc' + Date.now(),
      type,
      number,
      holder,
      active: true
    });

    this.syncAccountsToCloud();
    if (typeEl) typeEl.value = '';
    if (numEl) numEl.value = '';
    if (holderEl) holderEl.value = '';

    this.render();
    if (window.renderPaymentMethodsForUser) window.renderPaymentMethodsForUser();
    if (window.toast) window.toast('✅ Rekening disimpan & tayang untuk semua pengguna!');
  },

  toggleAccount(id) {
    const acc = this.paymentAccounts.find(a => a.id === id);
    if (acc) {
      acc.active = !acc.active;
      this.syncAccountsToCloud();
      this.render();
      if (window.renderPaymentMethodsForUser) window.renderPaymentMethodsForUser();
    }
  },

  deleteAccount(id) {
    const acc = this.paymentAccounts.find(a => a.id === id);
    if (!acc) return;
    if (!confirm(`Hapus rekening ${acc.type} (${acc.number})?`)) return;
    this.paymentAccounts = this.paymentAccounts.filter(a => a.id !== id);
    this.syncAccountsToCloud();
    this.render();
    if (window.renderPaymentMethodsForUser) window.renderPaymentMethodsForUser();
    if (window.toast) window.toast('Rekening dihapus dari server!');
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
      proofNote: proofNote || 'Konfirmasi pembayaran via aplikasi',
      status: 'pending'
    };
    this.orders.unshift(newOrder);
    this.saveData();
    if (window.PingMeCloud && window.PingMeCloud.sendAdOrderToAdmin) {
      window.PingMeCloud.sendAdOrderToAdmin(newOrder);
    }
    return newOrder;
  },

  receiveRemoteOrder(orderJson) {
    try {
      const ord = JSON.parse(orderJson);
      if (!ord || !ord.id) return;
      if (!this.orders.some(o => o.id === ord.id)) {
        this.orders.unshift(ord);
        this.saveData();
        this.render();
        if (window.toast) window.toast(`📢 Pengajuan iklan baru ${ord.id} dari ${ord.buyerName}!`);
      }
    } catch (e) {}
  },

  approveOrder(orderId) {
    const ord = this.orders.find(o => o.id === orderId);
    if (!ord || ord.status === 'approved') return;

    ord.status = 'approved';
    this.saveData();

    if (window.state && ord.buyerPin === window.state.activePin) {
      window.state.adSlots += ord.slots;
      if (window.renderEtalase) window.renderEtalase();
      if (window.deliverAdminApprovalMessage) window.deliverAdminApprovalMessage(ord);
    } else if (window.PingMeCloud && window.PingMeCloud.sendAdApprovalToBuyer) {
      window.PingMeCloud.sendAdApprovalToBuyer(ord);
    }

    this.render();
    if (window.toast) window.toast(`Order ${ord.id} disetujui! +${ord.slots} Slot dikirim ke ${ord.buyerPin}`);
  },

  rejectOrder(orderId) {
    const ord = this.orders.find(o => o.id === orderId);
    if (!ord) return;
    ord.status = 'rejected';
    this.saveData();
    this.render();
    if (window.toast) window.toast(`Order ${ord.id} ditolak.`);
  },

  render() {
    const accBox = document.getElementById('adm-accounts-list');
    if (accBox) {
      accBox.innerHTML = '';
      if (this.paymentAccounts.length === 0) {
        accBox.innerHTML = '<div class="text-[11px] text-slate-500 bg-slate-950 border border-dashed border-slate-800 rounded-xl p-3 text-center">Belum ada rekening tersimpan. Tambahkan rekening resmi Anda di bawah ini.</div>';
      } else {
        this.paymentAccounts.forEach(acc => {
          accBox.innerHTML += `
            <div class="flex items-center justify-between gap-2 bg-slate-950 p-2.5 rounded-xl border border-slate-800 text-[11px]">
              <div class="min-w-0">
                <div class="font-bold text-white truncate">${acc.type} • <span class="font-mono text-emerald-400">${acc.number}</span></div>
                <div class="text-[10px] text-slate-400 truncate">a.n. ${acc.holder}</div>
              </div>
              <div class="flex items-center gap-1 shrink-0">
                <button type="button" onclick="PingMeAdmin.toggleAccount('${acc.id}')" class="px-2 py-1 rounded-lg text-[10px] font-bold ${acc.active ? 'bg-emerald-500/20 text-emerald-300' : 'bg-slate-800 text-slate-500'}">
                  ${acc.active ? 'Aktif' : 'Off'}
                </button>
                <button type="button" onclick="PingMeAdmin.deleteAccount('${acc.id}')" title="Hapus Rekening" class="px-2 py-1 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 text-rose-300 text-[10px] font-bold">🗑️</button>
              </div>
            </div>
          `;
        });
      }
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
                <button type="button" onclick="PingMeAdmin.approveOrder('${o.id}')" class="flex-1 bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold py-1 rounded-lg text-[10px]">✓ Verifikasi & Beri ${o.slots} Slot</button>
                <button type="button" onclick="PingMeAdmin.rejectOrder('${o.id}')" class="px-2.5 bg-rose-500/20 text-rose-300 font-bold py-1 rounded-lg text-[10px]">✕</button>
              </div>
            ` : ''}
          </div>
        `;
      });
    }
  }
};
