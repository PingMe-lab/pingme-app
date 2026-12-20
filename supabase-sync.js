// ============================================================
// SINKRONISASI REAL-TIME ANTAR-PERANGKAT VIA SUPABASE
// Mendukung Chat, Foto Kamera, Voice Note, Profil, Status 24 Jam, Grup & Call
// ============================================================
const SUPABASE_URL = 'https://mrpplokhcoyphapawtmd.supabase.co';
const SUPABASE_ANON_KEY = 'sb_publishable_xSpb9htVWreV0TgSLtYXcg_EhJ1VIdd';

window.PingMeCloud = {
  lastId: parseInt(localStorage.getItem('pingme_cloud_last_id') || '0', 10),
  hasAlertedError: false,

  async sendMessage(receiverPin, senderName, text, isPing = false, extraHtml = '') {
    if (!SUPABASE_ANON_KEY || SUPABASE_ANON_KEY.includes('TEMPEL_KUNCI')) return;
    try {
      const res = await fetch(`${SUPABASE_URL}/rest/v1/messages`, {
        method: 'POST',
        headers: {
          'apikey': SUPABASE_ANON_KEY,
          'Authorization': `Bearer ${SUPABASE_ANON_KEY}`,
          'Content-Type': 'application/json',
          'Prefer': 'return=minimal'
        },
        body: JSON.stringify({
          sender_pin: window.state.activePin,
          sender_name: senderName,
          receiver_pin: receiverPin,
          text: text,
          is_ping: isPing,
          extra_html: extraHtml
        })
      });

      if (!res.ok && !this.hasAlertedError) {
        this.hasAlertedError = true;
        if (window.toast) {
          window.toast(`⚠️ Gagal kirim (${res.status}): Cek koneksi atau RLS Supabase.`);
        }
      }
    } catch (err) {
      console.error('Gagal kirim ke cloud:', err);
    }
  },

  async broadcastProfileToContacts(contactPins, senderName, photoDataUrl) {
    if (!Array.isArray(contactPins) || contactPins.length === 0) return;
    const payload = photoDataUrl || '';
    for (const pin of contactPins) {
      if (pin && pin !== window.state.activePin) {
        await this.sendMessage(pin, senderName, '__PROFILE_SYNC__', false, payload);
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
      if (pin && pin !== window.state.activePin) {
        await this.sendMessage(pin, window.state.myName, '__STATUS_SYNC__', false, payload);
      }
    }
  },

  async broadcastDeleteStatus(contactPins, statusId) {
    if (!Array.isArray(contactPins) || contactPins.length === 0) return;
    for (const pin of contactPins) {
      if (pin && pin !== window.state.activePin) {
        await this.sendMessage(pin, window.state.myName, '__STATUS_DELETE__', false, statusId);
      }
    }
  },

  async syncGroupToMembers(groupObj) {
    if (!groupObj || !Array.isArray(groupObj.members)) return;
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
      if (m.pin && m.pin !== window.state.activePin) {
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
      senderName: window.state.myName,
      senderPhoto: window.state.myPhoto || null,
      text: msgObj.text,
      extraHtml: msgObj.extraHtml || ''
    });
    for (const m of groupObj.members) {
      if (m.pin && m.pin !== window.state.activePin) {
        await this.sendMessage(m.pin, window.state.myName, '__GROUP_MSG__', false, payload);
      }
    }
  },

  async sendCallSignal(receiverPin, action, mode) {
    if (!receiverPin) return;
    const payload = JSON.stringify({
      action, // 'ring' | 'accept' | 'reject' | 'end'
      mode,   // 'Suara' | 'Video'
      callerName: window.state.myName,
      callerPhoto: window.state.myPhoto || null
    });
    await this.sendMessage(receiverPin, window.state.myName, '__CALL_SIGNAL__', false, payload);
  },

  async pollIncoming() {
    if (!SUPABASE_ANON_KEY || SUPABASE_ANON_KEY.includes('TEMPEL_KUNCI') || !window.state) return;
    const myPin = window.state.activePin;
    try {
      const res = await fetch(
        `${SUPABASE_URL}/rest/v1/messages?receiver_pin=eq.${encodeURIComponent(myPin)}&id=gt.${this.lastId}&order=id.asc`,
        {
          headers: {
            'apikey': SUPABASE_ANON_KEY,
            'Authorization': `Bearer ${SUPABASE_ANON_KEY}`
          }
        }
      );
      if (!res.ok) return;
      const rows = await res.json();
      if (Array.isArray(rows) && rows.length > 0) {
        rows.forEach(row => {
          if (row.id > this.lastId) {
            this.lastId = row.id;
            localStorage.setItem('pingme_cloud_last_id', String(this.lastId));
          }

          if (row.text === '__PROFILE_SYNC__') {
            if (window.applyRemoteProfile) {
              window.applyRemoteProfile(row.sender_pin, row.sender_name, row.extra_html);
            }
            return;
          }

          if (row.text === '__STATUS_SYNC__') {
            if (window.receiveRemoteStatus) {
              window.receiveRemoteStatus(row.sender_pin, row.sender_name, row.extra_html);
            }
            return;
          }

          if (row.text === '__STATUS_DELETE__') {
            if (window.deleteRemoteStatus) {
              window.deleteRemoteStatus(row.sender_pin, row.extra_html);
            }
            return;
          }

          if (row.text === '__GROUP_SYNC__') {
            if (window.receiveRemoteGroupSync) {
              window.receiveRemoteGroupSync(row.sender_pin, row.extra_html);
            }
            return;
          }

          if (row.text === '__GROUP_MSG__') {
            if (window.receiveRemoteGroupMessage) {
              window.receiveRemoteGroupMessage(row.sender_pin, row.extra_html);
            }
            return;
          }

          if (row.text === '__CALL_SIGNAL__') {
            if (window.receiveRemoteCallSignal) {
              window.receiveRemoteCallSignal(row.sender_pin, row.sender_name, row.extra_html);
            }
            return;
          }

          if (window.receiveCloudMessage) window.receiveCloudMessage(row);
        });
      }
    } catch (err) {
      console.error('Polling error:', err);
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
