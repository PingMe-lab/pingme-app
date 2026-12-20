// ============================================================
// SINKRONISASI REAL-TIME & IDENTITAS 1 HP = 1 PIN (supabase-sync.js)
// ============================================================
const SUPABASE_URL = 'https://mrpplokhcoyphapawtmd.supabase.co';
const SUPABASE_ANON_KEY = 'sb_publishable_xSpb9htVWreV0TgSLtYXcg_EhJ1VIdd';

window.PingMeCloud = {
  lastId: parseInt(localStorage.getItem('pingme_cloud_last_id') || '0', 10),
  hasShownError: false,

  headers(extra = {}) {
    return {
      'apikey': SUPABASE_ANON_KEY,
      'Authorization': `Bearer ${SUPABASE_ANON_KEY}`,
      'Content-Type': 'application/json',
      ...extra
    };
  },

  // --- MANAJEMEN IDENTITAS 1 HP = 1 PIN & PINDAH PERANGKAT ---
  async findIdentityByDeviceHash(deviceHash) {
    try {
      const res = await fetch(
        `${SUPABASE_URL}/rest/v1/pin_identities?device_hash=eq.${encodeURIComponent(deviceHash)}&order=updated_at.desc&limit=1`,
        { headers: this.headers() }
      );
      if (!res.ok) return null;
      const rows = await res.json();
      return Array.isArray(rows) && rows.length > 0 ? rows[0] : null;
    } catch (e) {
      return null;
    }
  },

  async findIdentityByPin(pin) {
    try {
      const res = await fetch(
        `${SUPABASE_URL}/rest/v1/pin_identities?pin=eq.${encodeURIComponent(pin.toUpperCase())}&limit=1`,
        { headers: this.headers() }
      );
      if (!res.ok) return null;
      const rows = await res.json();
      return Array.isArray(rows) && rows.length > 0 ? rows[0] : null;
    } catch (e) {
      return null;
    }
  },

  async registerPinIdentity(payload) {
    try {
      const res = await fetch(`${SUPABASE_URL}/rest/v1/pin_identities`, {
        method: 'POST',
        headers: this.headers({ 'Prefer': 'resolution=merge-duplicates,return=representation' }),
        body: JSON.stringify({
          pin: payload.pin,
          device_hash: payload.deviceHash,
          display_name: payload.displayName,
          photo_url: payload.photoUrl || null,
          bio: payload.bio || 'Online tanpa nomor HP • Privasi aktif',
          recovery_seed: payload.recoverySeed,
          backup_json: payload.backupJson || '{}',
          updated_at: new Date().toISOString()
        })
      });
      if (!res.ok) return false;
      return true;
    } catch (e) {
      return false;
    }
  },

  async syncFullAccountToCloud(accountObj) {
    if (!accountObj || !accountObj.pin) return false;
    try {
      const res = await fetch(
        `${SUPABASE_URL}/rest/v1/pin_identities?pin=eq.${encodeURIComponent(accountObj.pin)}`,
        {
          method: 'PATCH',
          headers: this.headers({ 'Prefer': 'return=minimal' }),
          body: JSON.stringify({
            device_hash: accountObj.deviceHash,
            display_name: accountObj.displayName,
            photo_url: accountObj.photoUrl || null,
            bio: accountObj.bio || '',
            backup_json: accountObj.backupJson || '{}',
            updated_at: new Date().toISOString()
          })
        }
      );
      return res.ok;
    } catch (e) {
      return false;
    }
  },

  async recoverPinIdentity(pin, recoverySeed, newDeviceHash) {
    const row = await this.findIdentityByPin(pin);
    if (!row) return { ok: false, reason: 'PIN tidak ditemukan di Cloud!' };
    const cleanInput = recoverySeed.trim().toLowerCase().replace(/\s+/g, ' ');
    const cleanStored = (row.recovery_seed || '').trim().toLowerCase().replace(/\s+/g, ' ');
    if (cleanInput !== cleanStored) {
      return { ok: false, reason: '12-Word Recovery Seed tidak cocok!' };
    }
    await fetch(
      `${SUPABASE_URL}/rest/v1/pin_identities?pin=eq.${encodeURIComponent(row.pin)}`,
      {
        method: 'PATCH',
        headers: this.headers({ 'Prefer': 'return=minimal' }),
        body: JSON.stringify({
          device_hash: newDeviceHash,
          updated_at: new Date().toISOString()
        })
      }
    );
    return { ok: true, identity: row };
  },

  // --- UPLOAD FILE BESAR (VIDEO / MEDIA HINGGA 50 MB) ---
  async uploadMediaFile(file) {
    const ext = (file.name.split('.').pop() || 'mp4').replace(/[^a-zA-Z0-9]/g, '');
    const path = `${window.state.activePin}/${Date.now()}_${Math.random().toString(36).slice(2, 7)}.${ext}`;
    try {
      const res = await fetch(`${SUPABASE_URL}/storage/v1/object/pingme-media/${path}`, {
        method: 'POST',
        headers: {
          'apikey': SUPABASE_ANON_KEY,
          'Authorization': `Bearer ${SUPABASE_ANON_KEY}`,
          'Content-Type': file.type || 'application/octet-stream',
          'x-upsert': 'true'
        },
        body: file
      });
      if (!res.ok) {
        if (window.toast) window.toast(`⚠️ Gagal unggah (${res.status}): Jalankan SQL bucket pingme-media.`);
        return null;
      }
      return `${SUPABASE_URL}/storage/v1/object/public/pingme-media/${path}`;
    } catch (err) {
      if (window.toast) window.toast('⚠️ Koneksi terputus saat mengunggah video.');
      return null;
    }
  },

  // --- PENGIRIMAN PESAN & SINYAL ---
  async sendMessage(receiverPin, senderName, text, isPing = false, extraHtml = '') {
    if (!SUPABASE_ANON_KEY || SUPABASE_ANON_KEY.includes('TEMPEL_KUNCI')) return;
    try {
      const res = await fetch(`${SUPABASE_URL}/rest/v1/messages`, {
        method: 'POST',
        headers: this.headers({ 'Prefer': 'return=minimal' }),
        body: JSON.stringify({
          sender_pin: window.state.activePin,
          sender_name: senderName,
          receiver_pin: receiverPin,
          text: text,
          is_ping: isPing,
          extra_html: extraHtml
        })
      });
      if (!res.ok && !this.hasShownError) {
        this.hasShownError = true;
        if (window.toast) window.toast(`⚠️ Gagal kirim (${res.status}): Cek izin tabel messages.`);
      }
    } catch (err) {
      console.error('Gagal kirim ke cloud:', err);
    }
  },

  async broadcastProfileToContacts(contactPins, displayName, photoDataUrl) {
    if (!Array.isArray(contactPins) || contactPins.length === 0) return;
    const payload = photoDataUrl || '__NO_PHOTO__';
    for (const pin of contactPins) {
      if (pin && pin !== window.state.activePin && !pin.startsWith('GRP-') && pin !== 'ADMN-0001') {
        await this.sendMessage(pin, displayName, '__PROFILE_SYNC__', false, payload);
      }
    }
  },

  async broadcastStatusToContacts(contactPins, statusObj) {
    if (!Array.isArray(contactPins) || contactPins.length === 0) return;
    const payload = JSON.stringify({
      id: statusObj.id,
      text: statusObj.text,
      photo: statusObj.photo || null,
      bg: statusObj.bg,
      privacy: statusObj.privacy,
      createdAt: statusObj.createdAt || Date.now()
    });
    for (const pin of contactPins) {
      if (pin && pin !== window.state.activePin && !pin.startsWith('GRP-') && pin !== 'ADMN-0001') {
        await this.sendMessage(pin, window.state.myName, '__STATUS_SYNC__', false, payload);
      }
    }
  },

  async broadcastDeleteStatus(contactPins, statusId) {
    if (!Array.isArray(contactPins) || contactPins.length === 0) return;
    for (const pin of contactPins) {
      if (pin && pin !== window.state.activePin && !pin.startsWith('GRP-') && pin !== 'ADMN-0001') {
        await this.sendMessage(pin, window.state.myName, '__STATUS_DELETE__', false, statusId);
      }
    }
  },

  async syncGroupToMembers(groupObj) {
    if (!groupObj || !Array.isArray(groupObj.members)) return;
    const payload = JSON.stringify({
      pin: groupObj.pin,
      name: groupObj.name,
      inviteCode: groupObj.inviteCode,
      photo: groupObj.photo || null,
      color: groupObj.color || 'bg-indigo-600',
      password: groupObj.password || '',
      onlyAdminAdd: !!groupObj.onlyAdminAdd,
      onlyAdminMsg: !!groupObj.onlyAdminMsg,
      members: groupObj.members
    });
    for (const m of groupObj.members) {
      if (m.pin && m.pin !== window.state.activePin && m.pin !== 'ADMN-GRUP') {
        await this.sendMessage(m.pin, window.state.myName, '__GROUP_SYNC__', false, payload);
      }
    }
  },

  async sendGroupMessage(groupObj, msgObj) {
    if (!groupObj || !Array.isArray(groupObj.members)) return;
    const payload = JSON.stringify({
      groupPin: groupObj.pin,
      groupName: groupObj.name,
      groupPhoto: groupObj.photo || null,
      msgId: msgObj.id,
      senderName: window.state.myName,
      senderPhoto: window.state.myPhoto || null,
      text: msgObj.text,
      extraHtml: msgObj.extraHtml || ''
    });
    for (const m of groupObj.members) {
      if (m.pin && m.pin !== window.state.activePin && m.pin !== 'ADMN-GRUP') {
        await this.sendMessage(m.pin, window.state.myName, '__GROUP_MSG__', false, payload);
      }
    }
  },

  async sendCallSignal(receiverPin, action, mode, extraData = {}) {
    if (!receiverPin) return;
    const payload = JSON.stringify({
      action,
      mode,
      callerName: window.state.myName,
      callerPhoto: window.state.myPhoto || null,
      ...extraData
    });
    await this.sendMessage(receiverPin, window.state.myName, '__CALL_SIGNAL__', false, payload);
  },

  async publishAdminAccounts(accounts) {
    const payload = JSON.stringify(accounts || []);
    await this.sendMessage('ALL_USERS', 'Admin Server PingMe', '__ADMIN_ACCOUNTS_SYNC__', false, payload);
  },

  async fetchLatestAdminAccounts() {
    try {
      const res = await fetch(
        `${SUPABASE_URL}/rest/v1/messages?receiver_pin=eq.ALL_USERS&text=eq.__ADMIN_ACCOUNTS_SYNC__&order=id.desc&limit=1`,
        { headers: this.headers() }
      );
      if (!res.ok) return;
      const rows = await res.json();
      if (Array.isArray(rows) && rows.length > 0 && rows[0].extra_html) {
        const list = JSON.parse(rows[0].extra_html);
        if (window.PingMeAdmin && Array.isArray(list)) {
          window.PingMeAdmin.paymentAccounts = list;
          localStorage.setItem('pingme_admin_accounts', JSON.stringify(list));
          if (window.renderPaymentMethodsForUser) window.renderPaymentMethodsForUser();
        }
      }
    } catch (e) {}
  },

  async submitAdminAdOrder(orderObj) {
    await this.sendMessage('ADMN-0001', orderObj.userName, '__AD_ORDER_SUBMIT__', false, JSON.stringify(orderObj));
  },

  async sendAdminAdApproval(receiverPin, orderObj) {
    await this.sendMessage(receiverPin, 'Admin Server PingMe', '__AD_ORDER_APPROVE__', false, JSON.stringify(orderObj));
  },

  async pollIncoming() {
    if (!SUPABASE_ANON_KEY || SUPABASE_ANON_KEY.includes('TEMPEL_KUNCI') || !window.state) return;
    const myPin = window.state.activePin;
    try {
      const filter = `or=(receiver_pin.eq.${encodeURIComponent(myPin)},receiver_pin.eq.ALL_USERS)`;
      const res = await fetch(
        `${SUPABASE_URL}/rest/v1/messages?${filter}&id=gt.${this.lastId}&order=id.asc&limit=40`,
        { headers: this.headers() }
      );
      if (!res.ok) return;
      const rows = await res.json();
      if (Array.isArray(rows) && rows.length > 0) {
        rows.forEach(row => {
          if (row.id > this.lastId) {
            this.lastId = row.id;
            localStorage.setItem('pingme_cloud_last_id', String(this.lastId));
          }
          if (row.text === '__ADMIN_ACCOUNTS_SYNC__') {
            try {
              const list = JSON.parse(row.extra_html || '[]');
              if (window.PingMeAdmin && Array.isArray(list)) {
                window.PingMeAdmin.paymentAccounts = list;
                localStorage.setItem('pingme_admin_accounts', JSON.stringify(list));
                if (window.renderPaymentMethodsForUser) window.renderPaymentMethodsForUser();
              }
            } catch (e) {}
            return;
          }
          if (row.sender_pin === myPin) return;

          if (row.text === '__AD_ORDER_SUBMIT__') {
            try {
              const ord = JSON.parse(row.extra_html || '{}');
              if (window.PingMeAdmin && window.PingMeAdmin.receiveCloudOrder) {
                window.PingMeAdmin.receiveCloudOrder(ord);
              }
            } catch (e) {}
          } else if (row.text === '__AD_ORDER_APPROVE__') {
            try {
              const ord = JSON.parse(row.extra_html || '{}');
              if (window.PingMeAdmin && window.PingMeAdmin.receiveCloudApproval) {
                window.PingMeAdmin.receiveCloudApproval(ord);
              }
            } catch (e) {}
          } else if (row.text === '__PROFILE_SYNC__') {
            if (window.applyRemoteProfile) {
              window.applyRemoteProfile(row.sender_pin, row.sender_name, row.extra_html);
            }
          } else if (row.text === '__STATUS_SYNC__') {
            if (window.receiveRemoteStatus) {
              window.receiveRemoteStatus(row.sender_pin, row.sender_name, row.extra_html);
            }
          } else if (row.text === '__STATUS_DELETE__') {
            if (window.deleteRemoteStatus) {
              window.deleteRemoteStatus(row.sender_pin, row.extra_html);
            }
          } else if (row.text === '__GROUP_SYNC__') {
            if (window.receiveRemoteGroupSync) {
              window.receiveRemoteGroupSync(row.sender_pin, row.extra_html);
            }
          } else if (row.text === '__GROUP_MSG__') {
            if (window.receiveRemoteGroupMessage) {
              window.receiveRemoteGroupMessage(row.sender_pin, row.extra_html);
            }
          } else if (row.text === '__CALL_SIGNAL__') {
            if (window.receiveRemoteCallSignal) {
              window.receiveRemoteCallSignal(row.sender_pin, row.sender_name, row.extra_html);
            }
          } else if (window.receiveCloudMessage) {
            window.receiveCloudMessage(row);
          }
        });
      }
    } catch (err) {
      console.error('Polling error:', err);
    }
  },

  start() {
    this.fetchLatestAdminAccounts();
    this.pollIncoming();
    setInterval(() => this.pollIncoming(), 900);
  }
};

window.addEventListener('DOMContentLoaded', () => {
  window.PingMeCloud.start();
});
