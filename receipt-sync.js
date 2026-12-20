// ============================================================
// MODUL TANDA TERIMA PESAN NYATA + LIVE PRESENCE + AUTO-RETRY + PWA BADGE (receipt-sync.js)
// ============================================================
(function () {
  if (!window.state || !window.PingMeCloud) return;

  const processedMsgIds = new Set();
  const onlinePeers = {};
  let isSendingLock = false;
  let isRetryingOutbox = false;
  let backgroundUnreadCount = parseInt(localStorage.getItem('pingme_bg_unread') || '0', 10) || 0;

  const INTERNAL_SYSTEM_SIGNALS = new Set([
    '__PRESENCE_ALIVE__',
    '__PRESENCE_PROBE__',
    '__RECEIPT_ACK__',
    '__PROFILE_SYNC__',
    '__STATUS_SYNC__',
    '__STATUS_DELETE__',
    '__GROUP_SYNC__',
    '__GROUP_MSG__',
    '__CALL_SIGNAL__',
    '__ADMIN_ACCOUNTS_SYNC__',
    '__AD_ORDER_SUBMIT__',
    '__AD_ORDER_APPROVE__'
  ]);

  function isSystemSignalText(txt) {
    if (typeof txt !== 'string') return false;
    const trimmed = txt.trim();
    return INTERNAL_SYSTEM_SIGNALS.has(trimmed) || (trimmed.startsWith('__') && trimmed.endsWith('__'));
  }

  // Bersihkan gelembung sinyal internal sistem yang sempat tersimpan di riwayat chat lama
  function purgeLegacySystemMessages() {
    if (!window.state || !Array.isArray(window.state.chats)) return;
    let cleaned = false;
    window.state.chats.forEach(c => {
      if (!Array.isArray(c.messages)) return;
      const before = c.messages.length;
      c.messages = c.messages.filter(m => !isSystemSignalText(m.text));
      if (c.messages.length !== before) cleaned = true;
    });
    if (cleaned) {
      if (window.persistChats) window.persistChats();
      if (window.renderMessages && window.state.activeChatId) window.renderMessages();
      if (window.renderContacts) window.renderContacts();
    }
  }

  // Perbarui angka lencana pada ikon PWA (App Badge)
  function syncPwaIconBadge(count) {
    backgroundUnreadCount = Math.max(0, count);
    try { localStorage.setItem('pingme_bg_unread', String(backgroundUnreadCount)); } catch (e) {}

    if (backgroundUnreadCount > 0) {
      if (navigator.setAppBadge) {
        navigator.setAppBadge(backgroundUnreadCount).catch(() => {});
      }
      document.title = `(${backgroundUnreadCount}) PingMe`;
      if ('serviceWorker' in navigator && navigator.serviceWorker.controller) {
        navigator.serviceWorker.controller.postMessage({
          type: 'SET_BADGE_COUNT',
          count: backgroundUnreadCount
        });
      }
    } else {
      if (navigator.clearAppBadge) {
        navigator.clearAppBadge().catch(() => {});
      }
      document.title = 'PingMe — Komunikasi Berbasis PIN Tanpa Nomor HP';
      if ('serviceWorker' in navigator && navigator.serviceWorker.controller) {
        navigator.serviceWorker.controller.postMessage({
          type: 'CLEAR_BADGE_AND_NOTIFS'
        });
      }
    }
  }

  function resetBadgeWhenAppOpened() {
    if (!document.hidden && document.hasFocus()) {
      syncPwaIconBadge(0);
    }
  }

  function triggerBackgroundSync() {
    if ('serviceWorker' in navigator && 'SyncManager' in window) {
      navigator.serviceWorker.ready.then(reg => {
        reg.sync.register('pingme-bg-check').catch(() => {});
      }).catch(() => {});
    }
  }

  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.addEventListener('message', event => {
      if (event.data && event.data.type === 'FORCE_POLL_NOW') {
        if (window.PingMeCloud && window.PingMeCloud.pollIncoming) {
          window.PingMeCloud.pollIncoming();
        }
        retryFailedOutboxMessages();
      }
    });
  }

  async function broadcastOnlineHeartbeat() {
    if (!navigator.onLine || !window.state || !window.state.chats) return;
    const directContacts = window.state.chats.filter(c => c.type === 'direct' && !c.blocked);
    for (const c of directContacts) {
      window.PingMeCloud.sendMessage(
        c.pin,
        window.state.myName,
        '__PRESENCE_ALIVE__',
        false,
        String(Date.now())
      ).catch(() => {});
    }
  }

  // Kirim ulang otomatis semua pesan berstatus [X] (Gagal) atau [⏳] saat sinyal internet kembali
  async function retryFailedOutboxMessages() {
    if (isRetryingOutbox || !navigator.onLine || !window.state || !Array.isArray(window.state.chats)) return;
    isRetryingOutbox = true;
    let anyUpdated = false;

    try {
      for (const c of window.state.chats) {
        if (!Array.isArray(c.messages) || c.blocked) continue;
        for (const m of c.messages) {
          if (m.sender === 'me' && !m.deleted && (m.receipt === 'X' || m.receipt === '⏳')) {
            if (c.type === 'direct') {
              const ok = await sendTrackedCloudMessage(c.pin, window.state.myName, m);
              if (ok) {
                const lastSeen = onlinePeers[c.pin] || 0;
                const isPeerAlive = (Date.now() - lastSeen) < 35000;
                m.receipt = isPeerAlive ? 'D' : '✓';
                anyUpdated = true;

                window.PingMeCloud.sendMessage(
                  c.pin,
                  window.state.myName,
                  '__PRESENCE_PROBE__',
                  false,
                  JSON.stringify({ mid: m.id })
                ).catch(() => {});
              }
            } else if (c.type === 'group') {
              if (window.PingMeCloud.sendGroupMessage) {
                await window.PingMeCloud.sendGroupMessage(c, m);
                m.receipt = 'D';
                anyUpdated = true;
              }
            }
          }
        }
      }
    } finally {
      isRetryingOutbox = false;
    }

    if (anyUpdated) {
      if (window.persistChats) window.persistChats();
      if (window.renderMessages && window.state.activeChatId) window.renderMessages();
      if (window.renderContacts) window.renderContacts();
      if (window.toast) window.toast('📶 Sinyal kembali! Pesan tertunda berhasil dikirim ulang.');
    }
  }

  window.addEventListener('online', () => {
    broadcastOnlineHeartbeat();
    retryFailedOutboxMessages();
  });

  setTimeout(() => {
    purgeLegacySystemMessages();
    broadcastOnlineHeartbeat();
    retryFailedOutboxMessages();
  }, 1200);

  setInterval(() => {
    if (navigator.onLine) {
      broadcastOnlineHeartbeat();
      retryFailedOutboxMessages();
    }
  }, 15000);

  // Timpa pushMessage dengan pengecekan perangkat hidup/online + anti-duplikat
  window.pushMessage = async function (msgObj) {
    if (isSendingLock) return;
    const c = window.state.chats.find(x => x.id === window.state.activeChatId);
    if (!c || c.blocked) return;

    isSendingLock = true;
    setTimeout(() => { isSendingLock = false; }, 450);

    const t = new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
    const clientMsgId = 'm_' + window.state.activePin + '_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6);
    processedMsgIds.add(clientMsgId);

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
      if (!ok) {
        msg.receipt = 'X';
      } else {
        const lastSeen = onlinePeers[c.pin] || 0;
        const isPeerAlive = (Date.now() - lastSeen) < 35000;
        if (msg.receipt === '⏳') {
          msg.receipt = isPeerAlive ? 'D' : '✓';
        }
        window.PingMeCloud.sendMessage(
          c.pin,
          window.state.myName,
          '__PRESENCE_PROBE__',
          false,
          JSON.stringify({ mid: msg.id })
        ).catch(() => {});
      }
      if (window.persistChats) window.persistChats();
      if (window.renderMessages) window.renderMessages();
    } else if (c.type === 'group') {
      if (!navigator.onLine) {
        msg.receipt = 'X';
      } else {
        if (window.PingMeCloud.sendGroupMessage) {
          await window.PingMeCloud.sendGroupMessage(c, msg);
        }
        msg.receipt = 'D';
      }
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

  window.sendTextMessage = function (e) {
    if (e) e.preventDefault();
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

  function showBackgroundMessageNotification(senderName, text, totalCount) {
    if (!('Notification' in window) || Notification.permission !== 'granted') return;
    const opts = {
      body: `${senderName}: ${text}`,
      icon: './icon-192.svg',
      badge: './icon-192.svg',
      tag: 'pingme-msg-counter',
      renotify: true,
      data: { count: totalCount }
    };
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.ready.then(reg => {
        reg.showNotification(`PingMe (${totalCount} Pesan Baru)`, opts).catch(() => {});
      }).catch(() => {});
    } else {
      try { new Notification(`PingMe (${totalCount} Pesan Baru)`, opts); } catch (e) {}
    }
  }

  // Tangkap sinyal sistem SEBELUM diteruskan ke layar obrolan agar tidak pernah muncul sebagai gelembung chat
  function handleIncomingRowSafely(row, fallbackFn) {
    if (!row) return;
    if (row.id) {
      const rowKey = 'row_' + row.id;
      if (processedMsgIds.has(rowKey)) return;
      processedMsgIds.add(rowKey);
    }

    if (row.sender_pin) {
      onlinePeers[row.sender_pin] = Date.now();
    }

    const rawText = (row.text || '').trim();

    if (rawText === '__PRESENCE_ALIVE__') {
      const c = window.state.chats.find(x => x.pin === row.sender_pin);
      if (c) {
        let updated = false;
        c.messages.forEach(m => {
          if (m.sender === 'me' && m.receipt === '✓') {
            m.receipt = 'D';
            updated = true;
          }
        });
        if (updated) {
          if (window.persistChats) window.persistChats();
          if (window.state.activeChatId === c.id && window.renderMessages) window.renderMessages();
        }
      }
      return;
    }

    if (rawText === '__PRESENCE_PROBE__') {
      try {
        const probe = JSON.parse(row.extra_html || '{}');
        if (probe.mid) {
          sendReceiptAck(row.sender_pin, 'D', [probe.mid]);
        }
      } catch (e) {}
      return;
    }

    if (rawText === '__RECEIPT_ACK__') {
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

    const isInternalSystemSignal = isSystemSignalText(rawText);

    let remoteMid = null;
    const match = (row.extra_html || '').match(/data-mid="([^"]+)"/);
    if (match) {
      remoteMid = match[1];
      if (processedMsgIds.has(remoteMid)) return;
      processedMsgIds.add(remoteMid);
    }

    const cleanRow = {
      ...row,
      extra_html: (row.extra_html || '').replace(/<span data-mid="[^"]+" class="hidden"><\/span>/g, '')
    };

    if (fallbackFn) fallbackFn(cleanRow);

    if (isInternalSystemSignal) return;

    const c = window.state.chats.find(x => x.pin === row.sender_pin);
    const roomView = document.getElementById('chat-room-view');
    const isRoomVisible = roomView && !roomView.classList.contains('hidden');
    const isActivelyReading = c && (window.state.activeChatId === c.id) && isRoomVisible && !document.hidden && document.hasFocus();

    if (!isActivelyReading || document.hidden) {
      if (!c || !c.muted) {
        const nextCount = backgroundUnreadCount + 1;
        syncPwaIconBadge(nextCount);
        showBackgroundMessageNotification(row.sender_name || row.sender_pin, row.text, nextCount);
      }
    }

    if (c && remoteMid) {
      const lastMsg = c.messages[c.messages.length - 1];
      if (lastMsg) {
        lastMsg.remoteMid = remoteMid;
        lastMsg.ackReadSent = false;
      }

      if (isActivelyReading) {
        if (lastMsg) lastMsg.ackReadSent = true;
        sendReceiptAck(row.sender_pin, 'R', [remoteMid]);
      } else {
        sendReceiptAck(row.sender_pin, 'D', [remoteMid]);
      }
    }
    triggerBackgroundSync();
  }

  let currentCloudHandler = window.receiveCloudMessage;
  Object.defineProperty(window, 'receiveCloudMessage', {
    configurable: true,
    get() {
      return function (row) {
        handleIncomingRowSafely(row, currentCloudHandler);
      };
    },
    set(newFn) {
      currentCloudHandler = newFn;
    }
  });

  function markActiveChatAsReadOnServer() {
    resetBadgeWhenAppOpened();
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
    purgeLegacySystemMessages();
    resetBadgeWhenAppOpened();
    setTimeout(markActiveChatAsReadOnServer, 200);
  };

  window.addEventListener('focus', () => {
    resetBadgeWhenAppOpened();
    broadcastOnlineHeartbeat();
    retryFailedOutboxMessages();
    markActiveChatAsReadOnServer();
  });

  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) {
      resetBadgeWhenAppOpened();
      broadcastOnlineHeartbeat();
      retryFailedOutboxMessages();
      markActiveChatAsReadOnServer();
    } else {
      triggerBackgroundSync();
    }
  });

  window.addEventListener('pageshow', resetBadgeWhenAppOpened);
  setTimeout(resetBadgeWhenAppOpened, 500);

  const origRenderMessages = window.renderMessages;
  window.renderMessages = function () {
    if (origRenderMessages) origRenderMessages();
    const box = document.getElementById('messages-container');
    if (!box) return;
    box.querySelectorAll('div').forEach(el => {
      if (el.children.length === 0 && el.textContent.includes('[X]')) {
        el.innerHTML = el.innerHTML.replace(
          '[X]',
          '<span class="inline-block px-1.5 py-0.2 rounded bg-rose-600 text-white font-extrabold">✗ Gagal (Menunggu Sinyal)</span>'
        );
      } else if (el.children.length === 0 && el.textContent.includes('[R]')) {
        el.innerHTML = el.innerHTML.replace(
          '[R]',
          '<span class="text-cyan-200 font-extrabold">[R]</span>'
        );
      } else if (el.children.length === 0 && el.textContent.includes('[D]')) {
        el.innerHTML = el.innerHTML.replace(
          '[D]',
          '<span class="text-slate-100 font-bold">[D]</span>'
        );
      }
    });
  };
})();
