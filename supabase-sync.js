// ============================================================
// SINKRONISASI REAL-TIME PESAN, PROFIL, STATUS & GRUP VIA SUPABASE
// ============================================================
const SUPABASE_URL = 'https://mrpplokhcoyphapawtmd.supabase.co';
const SUPABASE_ANON_KEY = 'sb_publishable_xSpb9htVWreV0TgSLtYXcg_EhJ1VIdd';

window.PingMeCloud = {
  lastId: parseInt(localStorage.getItem('pingme_last_msg_id') || '0', 10),
  isPolling: false,

  isConfigured() {
    return SUPABASE_ANON_KEY && SUPABASE_ANON_KEY.length > 20;
  },

  buildHeaders(extra = {}) {
    const headers = {
      'apikey': SUPABASE_ANON_KEY,
      ...extra
    };
    if (SUPABASE_ANON_KEY.startsWith('eyJ')) {
      headers['Authorization'] = `Bearer ${SUPABASE_ANON_KEY}`;
    }
    return headers;
  },

  async sendMessage(receiverPin, senderName, text, isPing = false, extraHtml = '') {
    if (!this.isConfigured()) return;
    try {
      const res = await fetch(`${SUPABASE_URL}/rest/v1/messages`, {
        method: 'POST',
        headers: this.buildHeaders({
          'Content-Type': 'application/json',
          'Prefer': 'return=minimal'
        }),
        body: JSON.stringify({
          sender_pin: window.state.activePin,
          sender_name: senderName,
          receiver_pin: receiverPin,
          text: text,
          is_ping: isPing,
          extra_html: extraHtml
        })
      });

      if (!res.ok && window.toast) {
        window.toast(`⚠️ Gagal kirim (${res.status}): Cek koneksi Supabase.`);
      }
    } catch (err) {
      console.error('Gagal kirim ke cloud:', err);
    }
  },

  async broadcastProfileToContacts(contactPins, myName, myPhoto) {
    if (!this.isConfigured() || !Array.isArray(contactPins) || contactPins.length === 0) return;
    for (const pin of contactPins) {
      await this.sendMessage(pin, myName, '__PROFILE_SYNC__', false, myPhoto || '');
    }
  },

  async broadcastStatusToContacts(contactPins, statusObj) {
    if (!this.isConfigured() || !Array.isArray(contactPins) || contactPins.length === 0) return;
    const payload = JSON.stringify({
      id: statusObj.id,
      text: statusObj.text,
      photo: statusObj.photo || null,
      bg: statusObj.bg,
      privacy: statusObj.privacy,
      createdAt: statusObj.createdAt || Date.now()
    });
    for (const pin of contactPins) {
      await this.sendMessage(pin, statusObj.author, '__STATUS_SYNC__', false, payload);
    }
  },

  async broadcastDeleteStatus(contactPins, statusId) {
    if (!this.isConfigured() || !Array.isArray(contactPins) || contactPins.length === 0) return;
    for (const pin of contactPins) {
      await this.sendMessage(pin, window.state.myName, '__STATUS_DELETE__', false, statusId);
    }
  },

  // Sinkronkan struktur, logo grup, & daftar anggota grup ke semua anggota
  async syncGroupToMembers(groupObj) {
    if (!this.isConfigured() || !groupObj || !Array.isArray(groupObj.members)) return;
    const myPin = window.state.activePin;
    const payload = JSON.stringify({
      pin: groupObj.pin,
      name: groupObj.name,
      photo: groupObj.photo || null,
      inviteCode: groupObj.inviteCode,
      color: groupObj.color || 'bg-indigo-600',
      password: groupObj.password || '',
      onlyAdminAdd: !!groupObj.onlyAdminAdd,
      onlyAdminMsg: !!groupObj.onlyAdminMsg,
      members: groupObj.members
    });
    for (const m of groupObj.members) {
      if (m.pin && m.pin !== myPin) {
        await this.sendMessage(m.pin, window.state.myName, '__GROUP_SYNC__', false, payload);
      }
    }
  },

  // Kirim pesan obrolan grup beserta foto profil pengirim ke seluruh anggota grup
  async sendGroupMessage(groupObj, msgObj) {
    if (!this.isConfigured() || !groupObj || !Array.isArray(groupObj.members)) return;
    const myPin = window.state.activePin;
    const payload = JSON.stringify({
      groupPin: groupObj.pin,
      groupName: groupObj.name,
      groupPhoto: groupObj.photo || null,
      senderName: window.state.myName,
      senderPhoto: window.state.myPhoto || null,
      text: msgObj.text,
      extraHtml: msgObj.extraHtml || ''
    });
    for (const m of groupObj.members) {
      if (m.pin && m.pin !== myPin) {
        await this.sendMessage(m.pin, window.state.myName, '__GROUP_MSG__', false, payload);
      }
    }
  },

  async pollIncoming() {
    if (!this.isConfigured() || !window.state || this.isPolling) return;
    this.isPolling = true;
    const myPin = window.state.activePin;

    try {
      const url = `${SUPABASE_URL}/rest/v1/messages?receiver_pin=eq.${encodeURIComponent(myPin)}&id=gt.${this.lastId}&order=id.asc`;
      const res = await fetch(url, { headers: this.buildHeaders() });

      if (res.ok) {
        const rows = await res.json();
        if (Array.isArray(rows) && rows.length > 0) {
          rows.forEach(row => {
            if (row.id > this.lastId) {
              this.lastId = row.id;
              localStorage.setItem('pingme_last_msg_id', String(this.lastId));
            }
            if (row.text === '__PROFILE_SYNC__') {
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
            } else if (window.receiveCloudMessage) {
              window.receiveCloudMessage(row);
            }
          });
        }
      }
    } catch (err) {
      console.error('Polling cloud error:', err);
    } finally {
      this.isPolling = false;
    }
  },

  start() {
    this.pollIncoming();
    setInterval(() => this.pollIncoming(), 1500);
  }
};

window.addEventListener('DOMContentLoaded', () => {
  window.PingMeCloud.start();
});
