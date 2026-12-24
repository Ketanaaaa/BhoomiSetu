// Assistant chat panel

/* =====================================================================
   BHOOMISETU ASSISTANT (chat) - answers only from this proposal's data.
   The conversation lives in memory for the open proposal only; nothing
   is stored client-side. All text is inserted via textContent/escapeHtml.
===================================================================== */
window._chat = { id: null, history: [], busy: false };

function renderChatPanel(id){
  if(window._chat.id !== id) window._chat = { id, history: [], busy: false };
  return `<div class="panel" id="chatPanel">
    <h3>${t('chat.title')}</h3>
    <p class="hint">${t('chat.hint')}</p>
    <div class="chat-log" id="chatLog" aria-live="polite">${chatLogHtml()}</div>
    <div class="chat-form">
      <input type="text" id="chatInput" maxlength="800" placeholder="${escapeHtml(t('chat.placeholder'))}" aria-label="${escapeHtml(t('chat.title'))}" onkeydown="if(event.key==='Enter'){event.preventDefault();sendChat('${id}');}">
      <button type="button" id="chatSend" class="btn btn-primary btn-sm" onclick="sendChat('${id}')">${t('chat.send')}</button>
    </div>
  </div>`;
}

function chatLogHtml(){
  const h = window._chat.history;
  if(!h.length) return `<div class="hint">${t('chat.empty')}</div>`;
  return h.map(m => `<div class="chat-msg ${m.role === 'user' ? 'user' : (m.error ? 'err' : 'bot')}">${escapeHtml(m.text)}</div>`).join('');
}

function paintChat(){
  const log = document.getElementById('chatLog');
  if(!log) return;
  log.innerHTML = chatLogHtml();
  log.scrollTop = log.scrollHeight;
}

async function sendChat(id){
  const chat = window._chat;
  const input = document.getElementById('chatInput');
  if(!input || chat.busy || chat.id !== id) return;
  const question = input.value.trim();
  if(!question) return;
  chat.busy = true;
  const sendBtn = document.getElementById('chatSend');
  if(sendBtn) sendBtn.disabled = true;
  // history sent to the server = prior successful turns only
  const history = chat.history.filter(m => !m.error).map(m => ({ role: m.role, text: m.text }));
  chat.history.push({ role: 'user', text: question });
  chat.history.push({ role: 'assistant', text: t('chat.thinking'), pending: true });
  input.value = '';
  paintChat();
  try{
    const r = await apiPost(`/proposals/${id}/assistant`, { question, history, lang: currentLang });
    chat.history = chat.history.filter(m => !m.pending);
    chat.history.push({ role: 'assistant', text: r.answer });
  }catch(error){
    chat.history = chat.history.filter(m => !m.pending);
    chat.history.push({ role: 'assistant', text: error.error || t('chat.failed'), error: true });
  }
  chat.busy = false;
  if(window._chat === chat && view === 'detail' && window._selectedId === id){
    paintChat();
    const b = document.getElementById('chatSend'); if(b) b.disabled = false;
  }
}
