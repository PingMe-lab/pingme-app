// ============================================================
// SINKRONISASI REAL-TIME ANTAR-PERANGKAT VIA SUPABASE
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
    // Kunci JWT lama (eyJ...) membutuhkan header Authorization Bearer,
    // sedangkan format sb_publishable_... cukup menggunakan header apikey.
    if (SUPABASE_ANON_KEY.startsWith('eyJ')) {
      headers['Authorization'] = `Bearer ${SUPABASE_ANON_KEY}`;
    }
    return headers;
  },

  async sendMessage(receiverPin, senderName, text, isPing = false, extraHtml = '') {
    if (!this.isConfigured()) {
      if (window.toast) window.toast('⚠️ Kunci API Supabase belum dipasang di supabase-sync.js!');
      return false;
    }
    try {
      const res = await fetch(`${SUPABASE_URL}/rest/v1/messages`, {
        method: 'POST',
        headers: this.buildHeaders({
          'Content-Type': 'application/json',
          'Prefer': 'return=minimal'
        }),
        body: JSON.stringify({
          sender_pin: window.state.activePin.trim().toUpperCase(),
          sender_name: senderName,
          receiver_pin: receiverPin.trim().toUpperCase(),
          text: text,
          is_ping: isPing,
          extra_html: extraHtml
        })
      });

      if (!res.ok) {
        const errText = await res.text();
        console.error('Supabase POST error:', res.status, errText);
        if (window.toast) window.toast(`⚠️ Gagal kirim (${res.status}): Cek RLS policy tabel messages.`);
        return false;
      }
      return true;
    } catch (err) {
      console.error('Gagal kirim ke cloud:', err);
      if (window.toast) window.toast('⚠️ Koneksi internet ke server terganggu.');
      return false;
    }
  },

  async pollIncoming() {
    if (this.isPolling || !this.isConfigured() || !window.state) return;
    this.isPolling = true;
    const myPin = window.state.activePin.trim().toUpperCase();

    try {
      const res = await fetch(
        `${SUPABASE_URL}/rest/v1/messages?receiver_pin=eq.${encodeURIComponent(myPin)}&id=gt.${this.lastId}&order=id.asc`,
        {
          headers: this.buildHeaders()
        }
      );

      if (res.ok) {
        const rows = await res.json();
        if (Array.isArray(rows) && rows.length > 0) {
          rows.forEach(row => {
            if (row.id > this.lastId) {
              this.lastId = row.id;
              localStorage.setItem('pingme_last_msg_id', String(this.lastId));
            }
            if (window.receiveCloudMessage) window.receiveCloudMessage(row);
          });
        }
      }
    } catch (err) {
      console.error('Polling error:', err);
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
