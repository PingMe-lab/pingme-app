// ============================================================
// SINKRONISASI CLOUD REAL-TIME + STORAGE VIDEO + ADMIN & IKLAN
// ============================================================
const SUPABASE_URL = 'https://mrpplokhcoyphapawtmd.supabase.co';
const SUPABASE_ANON_KEY = 'sb_publishable_xSpb9htVWreV0TgSLtYXcg_EhJ1VIdd';
const STORAGE_BUCKET = 'pingme-media';

window.PingMeCloud = {
  lastId: parseInt(localStorage.getItem('pingme_cloud_last_id') || '0', 10),
  isPolling: false,
  realtimeWs: null,

  setLastId(id) {
    if (id > this.lastId) {
      this.lastId = id;
      try { localStorage.setItem('pingme_cloud_last_id', String(id)); } catch (e) {}
    }
  },

  async uploadMediaFile(file) {
    if (!file) return null;
    try {
      const ext = (file.name && file.name.includes('.')) ? file.name.split('.').pop().toLowerCase() : 'mp4';
      const filePath = `videos/${Date.now()}_${Math.random().toString(36).substring(2, 8)}.${ext}`;
      const res = await fetch(`${SUPABASE_URL}/storage/v1/object/${STORAGE_BUCKET}/${filePath}`, {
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
        const errText = await res.text();
        if (window.toast) window.toast(`⚠️ Gagal unggah (${res.status}): ${errText.slice(0, 50)}`);
        return null;
      }
      return `${SUPABASE_URL}/storage/v1/object/public/${STORAGE_BUCKET}/${filePath}`;
    } catch (err) {
      if (window.toast) window.toast('⚠️ Gagal unggah video: Periksa koneksi internet.');
      return null;
    }
  },

  async sendMessage(receiverPin, senderName, text, isPing = false, extraHtml = '') {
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
      if (!res.ok) return false;
      return true;
    } catch (err) {
      return false;
    }
  },

  // --- SINKRONISASI REKENING ADMIN SERVER & ORDER SPACE IKLAN ---
  async publishAdminAccounts(accounts) {
    await this.sendMessage('ALL_USERS_ADMIN_ACCOUNTS', 'Admin Server PingMe', '__ADMIN_ACCOUNTS_SYNC__', false, JSON.stringify(accounts));
  },

  async fetchLatestAdminAccounts() {
    try {
      const res = await fetch(
        `${SUPABASE_URL}/rest/v1/messages?receiver_pin=eq.ALL_USERS_ADMIN_ACCOUNTS&text=eq.__ADMIN_ACCOUNTS_SYNC__&order=id.desc&limit=1`,
        {
          headers: {
            'apikey': SUPABASE_ANON_KEY,
            'Authorization': `Bearer ${SUPABASE_ANON_KEY}`
          }
        }
      );
      if (!res.ok) return;
      const rows = await res.json();
      if (Array.isArray(rows) && rows.length > 0 && rows[0].extra_html) {
        const accounts = JSON.parse(rows[0].extra_html);
        if (window.PingMeAdmin) {
          window.PingMeAdmin.paymentAccounts = accounts;
          window.PingMeAdmin.saveData();
          if (window.renderPaymentMethodsForUser) window.renderPaymentMethodsForUser();
          if (window.PingMeAdmin.render) window.PingMeAdmin.render();
        }
      }
    } catch (e) {}
  },

  async sendAdOrderToAdmin(orderObj) {
    await this.sendMessage('ADMN-0001', orderObj.buyerName, '__AD_ORDER_SUBMIT__', false, JSON.stringify(orderObj));
  },

  async sendAdApprovalToBuyer(orderObj) {
    await this.sendMessage(orderObj.buyerPin, 'Admin Server PingMe', '__AD_ORDER_APPROVE__', false, JSON.stringify(orderObj));
  },

  async broadcastProfileToContacts(contactPins, senderName, photoDataUrl) {
    if (!Array.isArray(contactPins) || contactPins.length === 0) return;
    for (const targetPin of contactPins) {
      if (targetPin && targetPin !== window.state.activePin) {
        await this.sendMessage(targetPin, senderName, '__PROFILE_SYNC__', false, photoDataUrl || '');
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
      createdAt: statusObj.createdAt
    });
    for (const targetPin of contactPins) {
      if (targetPin && targetPin !== window.state.activePin) {
        await this.sendMessage(targetPin, window.state.myName, '__STATUS_SYNC__', false, payload);
      }
    }
  },

  async broadcastDeleteStatus(contactPins, statusId) {
    if (!Array.isArray(contactPins) || contactPins.length === 0) return;
    for (const targetPin of contactPins) {
      if (targetPin && targetPin !== window.state.activePin) {
        await this.sendMessage(targetPin, window.state.myName, '__STATUS_DELETE__', false, statusId);
      }
    }
  },

  async syncGroupToMembers(groupObj) {
    if (!groupObj || !Array.isArray(groupObj.members)) return;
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
      msgId: msgObj.id,
      text: msgObj.text,
      extraHtml: msgObj.extraHtml || ''
    });
    for (const m of groupObj.members) {
      if (m.pin && m.pin !== window.state.activePin) {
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

  handleIncomingRow(row) {
    if (!row || !row.id) return;
    this.setLastId(row.id);

    if (row.text === '__ADMIN_ACCOUNTS_SYNC__') {
      try {
        const accounts = JSON.parse(row.extra_html || '[]');
        if (window.PingMeAdmin) {
          window.PingMeAdmin.paymentAccounts = accounts;
          window.PingMeAdmin.saveData();
          if (window.renderPaymentMethodsForUser) window.renderPaymentMethodsForUser();
        }
      } catch (e) {}
      return;
    }
    if (row.text === '__AD_ORDER_SUBMIT__') {
      if (window.PingMeAdmin && window.PingMeAdmin.receiveRemoteOrder) {
        window.PingMeAdmin.receiveRemoteOrder(row.extra_html);
      }
      return;
    }
    if (row.text === '__AD_ORDER_APPROVE__') {
      try {
        const ord = JSON.parse(row.extra_html || '{}');
        if (window.state && ord.buyerPin === window.state.activePin) {
          window.state.adSlots += (ord.slots || 0);
          if (window.renderEtalase) window.renderEtalase();
          if (window.deliverAdminApprovalMessage) window.deliverAdminApprovalMessage(ord);
        }
      } catch (e) {}
      return;
    }
    if (row.text === '__PROFILE_SYNC__') {
      if (window.applyRemoteProfile) window.applyRemoteProfile(row.sender_pin, row.sender_name, row.extra_html);
      return;
    }
    if (row.text === '__STATUS_SYNC__') {
      if (window.receiveRemoteStatus) window.receiveRemoteStatus(row.sender_pin, row.sender_name, row.extra_html);
      return;
    }
    if (row.text === '__STATUS_DELETE__') {
      if (window.deleteRemoteStatus) window.deleteRemoteStatus(row.sender_pin, row.extra_html);
      return;
    }
    if (row.text === '__GROUP_SYNC__') {
      if (window.receiveRemoteGroupSync) window.receiveRemoteGroupSync(row.sender_pin, row.extra_html);
      return;
    }
    if (row.text === '__GROUP_MSG__') {
      if (window.receiveRemoteGroupMessage) window.receiveRemoteGroupMessage(row.sender_pin, row.extra_html);
      return;
    }
    if (row.text === '__CALL_SIGNAL__') {
      if (window.receiveRemoteCallSignal) window.receiveRemoteCallSignal(row.sender_pin, row.sender_name, row.extra_html);
      return;
    }
    if (window.receiveCloudMessage) window.receiveCloudMessage(row);
  },

  connectRealtimeWebSocket() {
    try {
      const wsUrl = `wss://mrpplokhcoyphapawtmd.supabase.co/realtime/v1/websocket?apikey=${SUPABASE_ANON_KEY}&vsn=1.0.0`;
      const ws = new WebSocket(wsUrl);
      this.realtimeWs = ws;

      ws.onopen = () => {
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
          const rec = msg?.payload?.data?.record || msg?.payload?.record;
          if (rec && window.state) {
            const myPin = window.state.activePin;
            const isAdmin = window.PingMeAdmin && window.PingMeAdmin.isAuthenticated;
            if (rec.receiver_pin === myPin || rec.receiver_pin === 'ALL_USERS_ADMIN_ACCOUNTS' || (isAdmin && rec.receiver_pin === 'ADMN-0001')) {
              this.handleIncomingRow(rec);
            }
          }
        } catch (e) {}
      };

      ws.onclose = () => {
        setTimeout(() => this.connectRealtimeWebSocket(), 3000);
      };
    } catch (e) {}
  },

  async pollIncoming() {
    if (this.isPolling || !window.state) return;
    this.isPolling = true;
    const myPin = window.state.activePin;
    const isAdmin = window.PingMeAdmin && window.PingMeAdmin.isAuthenticated;
    const targets = isAdmin
      ? `(${encodeURIComponent(myPin)},ADMN-0001,ALL_USERS_ADMIN_ACCOUNTS)`
      : `(${encodeURIComponent(myPin)},ALL_USERS_ADMIN_ACCOUNTS)`;
    try {
      const res = await fetch(
        `${SUPABASE_URL}/rest/v1/messages?receiver_pin=in.${targets}&id=gt.${this.lastId}&order=id.asc&limit=40`,
        {
          headers: {
            'apikey': SUPABASE_ANON_KEY,
            'Authorization': `Bearer ${SUPABASE_ANON_KEY}`
          }
        }
      );
      if (!res.ok) { this.isPolling = false; return; }
      const rows = await res.json();
      if (Array.isArray(rows) && rows.length > 0) {
        rows.forEach(row => this.handleIncomingRow(row));
      }
    } catch (err) {
    } finally {
      this.isPolling = false;
    }
  },

  start() {
    this.fetchLatestAdminAccounts();
    this.connectRealtimeWebSocket();
    this.pollIncoming();
    setInterval(() => this.pollIncoming(), 1400);
  }
};

window.addEventListener('DOMContentLoaded', () => {
  window.PingMeCloud.start();
});
