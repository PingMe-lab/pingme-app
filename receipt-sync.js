// ============================================================
// MODUL TANDA TERIMA PESAN NYATA: [⏳] -> [✓] -> [D] -> [R] atau [✗] MERAH
// ============================================================
(function () {
  if (!window.state || !window.PingMeCloud) return;

  // 1. Timpa pushMessage & matikan timer R palsu dari app.js
  window.pushMessage = async function (msgObj) {
    const c = window.state.chats.find(x => x.id === window.state.activeChatId);
    if (!c || c.blocked) return;

    const t = new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
    const clientMsgId = 'm_' + window.state.activePin + '_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6);
    const msg = {
      id: clientMsgId,
      sender: 'me',
      time: t,
      receipt: '⏳',
      ...msgObj
    };

    c.messages.push(msg);
    if (window.persistChats) window.persistChats();
    if (window.renderMessages) window.renderMessages();

    if (c.type === 'direct') {
      const ok = await sendTrackedCloudMessage(c.pin, window.state.myName, msg);
      // Jika sudah sempat dibalas D atau R saat menunggu respons, pertahankan; jika belum, set ✓ atau X
      if (msg.receipt === '⏳') {
        msg.receipt = ok ? '✓' : 'X';
      }
      if (window.persistChats) window.persistChats();
      if (window.renderMessages) window.renderMessages();
    } else if (c.type === 'group') {
      if (window.PingMeCloud.sendGroupMessage) {
        await window.PingMeCloud.sendGroupMessage(c, msg);
      }
      msg.receipt = navigator.onLine ? 'D' : 'X';
      if (window.persistChats) window.persistChats();
      if (window.renderMessages) window.renderMessages();
    }

    if (window.state.selfDestructSec > 0) {
      setTimeout(() => {
        c.messages = c.messages.filter(x => x.id !== msg.id);
        if (window.persistChats) window.persistChats();
        if (window.renderMessages) window.renderMessages();
      }, window.state.selfDestructSec * 1000);
    }
  };

  async function sendTrackedCloudMessage(receiverPin, senderName, msg) {
    if (!navigator.onLine) return false;
    try {
      const metaTag = `<span data-mid="${msg.id}" class="hidden"></span>`;
      const res = await fetch(`${SUPABASE_URL}/rest/v1/messages`, {
        method: 'POST',
        headers: window.PingMeCloud.headers({ 'Prefer': 'return=minimal' }),
        body: JSON.stringify({
          sender_pin: window.state.activePin,
          sender_name: senderName,
          receiver_pin: receiverPin,
          text: msg.text,
          is_ping: !!msg.isPing,
          extra_html: (msg.extraHtml || '') + metaTag
        })
      });
      return res.ok;
    } catch (e) {
      return false;
    }
  }

  async function sendReceiptAck(receiverPin, statusCode, msgIds) {
    if (!receiverPin || !Array.isArray(msgIds) || msgIds.length === 0) return;
    await window.PingMeCloud.sendMessage(
      receiverPin,
      window.state.myName,
      '__RECEIPT_ACK__',
      false,
      JSON.stringify({ status: statusCode, ids: msgIds })
    );
  }

  // 2. Pastikan pengiriman pesan di dalam ruang obrolan selalu memakai pushMessage versi receipt-sync
  function bindReceiptFormHandler() {
    const form = document.getElementById('chat-input-form');
    if (form && !form._receiptBound) {
      form._receiptBound = true;
      form.onsubmit = function (e) {
        e.preventDefault();
        const inp = document.getElementById('msg-input');
        if (!inp || !inp.value.trim()) return;
        const txt = inp.value.trim();
        inp.value = '';
        if (window.activeReplyQuote) {
          const q = window.activeReplyQuote;
          if (window.cancelReplyMessage) window.cancelReplyMessage();
          window.pushMessage({
            text: txt,
            extraHtml: `<div class="mt-1 p-1.5 rounded-lg bg-black/25 border-l-2 border-emerald-300 text-[10px] text-slate-200"><strong>↩ ${q.author}:</strong> ${q.text}</div>`
          });
        } else {
          window.pushMessage({ text: txt });
        }
      };
    }
  }

  // 3. Tangkap pesan masuk & bedakan ketat antara [D] (sekadar masuk) dan [R] (benar-benar dibuka & aktif dibaca)
  const origReceiveCloud = window.receiveCloudMessage;
  window.receiveCloudMessage = function (row) {
    if (row.text === '__RECEIPT_ACK__') {
      try {
        const ack = JSON.parse(row.extra_html || '{}');
        const c = window.state.chats.find(x => x.pin === row.sender_pin);
        if (c && Array.isArray(ack.ids)) {
          let changed = false;
          c.messages.forEach(m => {
            if (m.sender === 'me' && ack.ids.includes(m.id)) {
              if (ack.status === 'R' && m.receipt !== 'R') {
                m.receipt = 'R';
                changed = true;
              } else if (ack.status === 'D' && m.receipt !== 'R' && m.receipt !== 'D') {
                m.receipt = 'D';
                changed = true;
              }
            }
          });
          if (changed) {
            if (window.persistChats) window.persistChats();
            if (window.state.activeChatId === c.id && window.renderMessages) {
              window.renderMessages();
            }
          }
        }
      } catch (e) {}
      return;
    }

    let remoteMid = null;
    const match = (row.extra_html || '').match(/data-mid="([^"]+)"/);
    if (match) remoteMid = match[1];

    if (origReceiveCloud) origReceiveCloud(row);

    const c = window.state.chats.find(x => x.pin === row.sender_pin);
    if (c && remoteMid) {
      const lastMsg = c.messages[c.messages.length - 1];
      if (lastMsg) {
        lastMsg.remoteMid = remoteMid;
        lastMsg.ackReadSent = false;
      }

      const roomView = document.getElementById('chat-room-view');
      const isRoomVisible = roomView && !roomView.classList.contains('hidden');
      const isActivelyReading = (window.state.activeChatId === c.id) && isRoomVisible && !document.hidden && document.hasFocus();

      if (isActivelyReading) {
        if (lastMsg) lastMsg.ackReadSent = true;
        sendReceiptAck(row.sender_pin, 'R', [remoteMid]);
      } else {
        sendReceiptAck(row.sender_pin, 'D', [remoteMid]);
      }
    }
  };

  // 4. Kirim sinyal [R] HANYA saat pengguna benar-benar membuka ruang obrolan & layar fokus
  function markActiveChatAsReadOnServer() {
    const roomView = document.getElementById('chat-room-view');
    const isRoomVisible = roomView && !roomView.classList.contains('hidden');
    if (!isRoomVisible || document.hidden) return;

    const c = window.state.chats.find(x => x.id === window.state.activeChatId);
    if (!c || c.type !== 'direct') return;

    const unreadRemoteIds = [];
    c.messages.forEach(m => {
      if (m.sender === 'them' && m.remoteMid && !m.ackReadSent) {
        m.ackReadSent = true;
        unreadRemoteIds.push(m.remoteMid);
      }
    });
    if (unreadRemoteIds.length > 0) {
      if (window.persistChats) window.persistChats();
      sendReceiptAck(c.pin, 'R', unreadRemoteIds);
    }
  }

  const origOpenChatRoom = window.openChatRoom;
  window.openChatRoom = function (id) {
    if (origOpenChatRoom) origOpenChatRoom(id);
    bindReceiptFormHandler();
    setTimeout(markActiveChatAsReadOnServer, 200);
  };

  window.addEventListener('focus', markActiveChatAsReadOnServer);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) markActiveChatAsReadOnServer();
  });

  // 5. Warnai tanda [X] merah terang, [D] putih/abu, dan [R] biru cyan terang
  const origRenderMessages = window.renderMessages;
  window.renderMessages = function () {
    if (origRenderMessages) origRenderMessages();
    const box = document.getElementById('messages-container');
    if (!box) return;
    box.querySelectorAll('div').forEach(el => {
      if (el.children.length === 0 && el.textContent.includes('[X]')) {
        el.innerHTML = el.innerHTML.replace(
          '[X]',
          '<span class="inline-block px-1.5 py-0.2 rounded bg-rose-600 text-white font-extrabold">✗ Gagal</span>'
        );
      } else if (el.children.length === 0 && el.textContent.includes('[R]')) {
        el.innerHTML = el.innerHTML.replace(
          '[R]',
          '<span class="text-cyan-200 font-extrabold">[R]</span>'
        );
      } else if (el.children.length === 0 && el.textContent.includes('[D]')) {
        el.innerHTML = el.innerHTML.replace(
          '[D]',
          '<span class="text-slate-200 font-bold">[D]</span>'
        );
      }
    });
  };

  window.addEventListener('DOMContentLoaded', bindReceiptFormHandler);
  bindReceiptFormHandler();
})();
