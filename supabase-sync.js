// ============================================================
// SINKRONISASI REAL-TIME ANTAR-PERANGKAT VIA SUPABASE
// ============================================================
const SUPABASE_URL = 'https://supabase.co';
const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im1ycHBsb2toY295cGhhcGF3dG1kIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTc2OTExMzAsImV4cCI6MjExMzI2NzEzMH0.af68nDmhEP60bo0oopGKyjcj4DqBRWb-7xlwB7iGlL4';

window.PingMeCloud = {
  lastId: 0,

  async sendMessage(receiverPin, senderName, text, isPing = false, extraHtml = '') {
    if (!SUPABASE_ANON_KEY || SUPABASE_ANON_KEY.includes('TEMPEL_KUNCI')) return;
    try {
      await fetch(`${SUPABASE_URL}/rest/v1/messages`, {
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
    } catch (err) {
      console.error('Gagal kirim ke cloud:', err);
    }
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
      const rows = await res.json();
      if (Array.isArray(rows) && rows.length > 0) {
        rows.forEach(row => {
          if (row.id > this.lastId) this.lastId = row.id;
          if (window.receiveCloudMessage) window.receiveCloudMessage(row);
        });
      }
    } catch (err) {
      console.error('Polling error:', err);
    }
  },

  start() {
    setInterval(() => this.pollIncoming(), 2500);
  }
};

window.addEventListener('DOMContentLoaded', () => {
  window.PingMeCloud.start();
});
