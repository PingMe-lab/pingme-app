// ============================================================
// SINKRONISASI REAL-TIME & UPLOAD VIDEO BESAR VIA SUPABASE
// ============================================================
const SUPABASE_URL = 'https://mrpplokhcoyphapawtmd.supabase.co';
const SUPABASE_ANON_KEY = 'sb_publishable_xSpb9htVWreV0TgSLtYXcg_EhJ1VIdd';
const STORAGE_BUCKET = 'pingme-media';

window.PingMeCloud = {
  lastId: parseInt(localStorage.getItem('pingme_cloud_last_id') || '0', 10),
  ws: null,
  wsReady: false,

  // Upload file video/media ukuran besar (hingga 50 MB) ke Supabase Storage
  async uploadMediaFile(file) {
    if (!file || !SUPABASE_ANON_KEY || SUPABASE_ANON_KEY.includes('TEMPEL_KUNCI')) return null;
    try {
      const ext = (file.name && file.name.includes('.')) ? file.name.split('.').pop() : 'mp4';
      const safePath = `videos/${window.state.activePin}_${Date.now()}.${ext}`;
      const uploadUrl = `${SUPABASE_URL}/storage/v1/object/${STORAGE_BUCKET}/${safePath}`;

      const res = await fetch(uploadUrl, {
        method: 'POST',
        headers: {
          'apikey': SUPABASE_ANON_KEY,
          'Authorization': `Bearer ${SUPABASE_ANON_KEY}`,
          'Content-Type': file.type || 'video/mp4',
          'x-upsert': 'true'
        },
        body: file
      });

      if (!res.ok) {
        console.warn('Storage upload status:', res.status);
        return null;
      }

      return `${SUPABASE_URL}/storage/v1/object/public/${STORAGE_BUCKET}/${safePath}`;
    } catch (err) {
      console.error('Upload storage error:', err);
      return null;
    }
  },

  async sendMessage(receiverPin, senderName, text, isPing = false, extraHtml = '') {
    if (!SUPABASE_ANON_KEY || SUPABASE_ANON_KEY.includes('TEMPEL_KUNCI')) return false;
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
      if (!res.ok) {
        if (text !== '__CALL_SIGNAL__' && window.toast) {
          window.toast(`⚠️ Gagal kirim (${res.status}): Pastikan bucket pingme-media sudah dibuat.`);
        }
        return false;
      }
      return true;
    } catch (err) {
      if (text !== '__CALL_SIGNAL__' && window.toast) {
        window.toast('⚠️ Gagal terhubung ke Cloud Supabase.');
      }
      return false;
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

  async broadcastProfileToContacts(contactPins, myName, myPhoto) {
    if (!Array.isArray(contactPins) || contactPins.length === 0) return;
    for (const pin of contactPins) {
      await this.sendMessage(pin, myName, '__PROFILE_SYNC__', false, myPhoto || '');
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
      createdAt: statusObj.createdAt
    });
    for (const pin of contactPins) {
      await this.sendMessage(pin, window.state.myName, '__STATUS_SYNC__', false, payload);
    }
  },

  async broadcastDeleteStatus(contactPins, statusId) {
    if (!Array.isArray(contactPins) || contactPins.length === 0) return;
    for (const pin of contactPins) {
      await this.sendMessage(pin, window.state.myName, '__STATUS_DELETE__', false, statusId);
    }
  },

  async syncGroupToMembers(groupObj) {
    if (!groupObj || !Array.isArray(groupObj.members)) return;
    const myPin = window.state.activePin;
    const payload = JSON.stringify({
      pin: groupObj.pin,
      name: groupObj.name,
      photo: groupObj.photo || null,
      inviteCode: groupObj.inviteCode || '',
      color: groupObj.color || 'bg-indigo-600',
      password: groupObj.password || '',
      onlyAdminAdd: !!groupObj.onlyAdminAdd,
      onlyAdminMsg: !!groupObj.onlyAdminMsg,
      members: groupObj.members
    });
    for (const mem of groupObj.members) {
      if (mem.pin && mem.pin !== myPin) {
        await this.sendMessage(mem.pin, window.state.myName, '__GROUP_SYNC__', false, payload);
      }
    }
  },

  async sendGroupMessage(groupObj, msgObj) {
    if (!groupObj || !Array.isArray(groupObj.members)) return;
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
    for (const mem of groupObj.members) {
      if (mem.pin && mem.pin !== myPin) {
        await this.sendMessage(mem.pin, window.state.myName, '__GROUP_MSG__', false, payload);
      }
    }
  },

  processIncomingRow(row) {
    if (!row || !window.state) return;
    if (row.receiver_pin !== window.state.activePin) return;
    if (row.id && row.id <= this.lastId) return;
    if (row.id) {
      this.lastId = row.id;
      localStorage.setItem('pingme_cloud_last_id', String(this.lastId));
    }

    if (row.text === '__CALL_SIGNAL__') {
      if (window.receiveRemoteCallSignal) window.receiveRemoteCallSignal(row.sender_pin, row.sender_name, row.extra_html);
    } else if (row.text === '__PROFILE_SYNC__') {
      if (window.applyRemoteProfile) window.applyRemoteProfile(row.sender_pin, row.sender_name, row.extra_html);
    } else if (row.text === '__STATUS_SYNC__') {
      if (window.receiveRemoteStatus) window.receiveRemoteStatus(row.sender_pin, row.sender_name, row.extra_html);
    } else if (row.text === '__STATUS_DELETE__') {
      if (window.deleteRemoteStatus) window.deleteRemoteStatus(row.sender_pin, row.extra_html);
    } else if (row.text === '__GROUP_SYNC__') {
      if (window.receiveRemoteGroupSync) window.receiveRemoteGroupSync(row.sender_pin, row.extra_html);
    } else if (row.text === '__GROUP_MSG__') {
      if (window.receiveRemoteGroupMessage) window.receiveRemoteGroupMessage(row.sender_pin, row.extra_html);
    } else if (window.receiveCloudMessage) {
      window.receiveCloudMessage(row);
    }
  },

  connectRealtimeWS() {
    try {
      const wsUrl = SUPABASE_URL.replace('https://', 'wss://') + `/realtime/v1/websocket?apikey=${SUPABASE_ANON_KEY}&vsn=1.0.0`;
      const ws = new WebSocket(wsUrl);
      this.ws = ws;

      ws.onopen = () => {
        this.wsReady = true;
        ws.send(JSON.stringify({
          topic: 'realtime:public:messages',
          event: 'phx_join',
          payload: {
            config: {
              broadcast: { self: false },
              presence: { key: '' },
              postgres_changes: [{ event: 'INSERT', schema: 'public', table: 'messages' }]
            }
          },
          ref: '1'
        }));
      };

      ws.onmessage = (ev) => {
        try {
          const msg = JSON.parse(ev.data);
          if (msg.event === 'postgres_changes' && msg.payload && msg.payload.data && msg.payload.data.record) {
            this.processIncomingRow(msg.payload.data.record);
          }
        } catch (e) {}
      };

      ws.onclose = () => {
        this.wsReady = false;
        setTimeout(() => this.connectRealtimeWS(), 3000);
      };
    } catch (e) {}
  },

  async pollIncoming() {
    if (!SUPABASE_ANON_KEY || SUPABASE_ANON_KEY.includes('TEMPEL_KUNCI') || !window.state) return;
    const myPin = window.state.activePin;
    try {
      const res = await fetch(
        `${SUPABASE_URL}/rest/v1/messages?receiver_pin=eq.${encodeURIComponent(myPin)}&id=gt.${this.lastId}&order=id.asc&limit=20`,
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
        rows.forEach(row => this.processIncomingRow(row));
      }
    } catch (err) {}
  },

  start() {
    this.connectRealtimeWS();
    setInterval(() => {
      if (this.ws && this.ws.readyState === WebSocket.OPEN) {
        this.ws.send(JSON.stringify({ topic: 'phoenix', event: 'heartbeat', payload: {}, ref: 'hb' }));
      }
      this.pollIncoming();
    }, 1200);
  }
};

window.addEventListener('DOMContentLoaded', () => {
  window.PingMeCloud.start();
});
