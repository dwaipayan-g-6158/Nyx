'use strict';

function createThread(saved) {
  const byId = id => document.getElementById(id);
  const list = byId('thread');
  const search = byId('thread-search');
  const latest = byId('latest');
  const talk = byId('talk');
  let expanded = false, follow = true;
  let question = '';
  function scroll() {
    if (follow) list.scrollTop = list.scrollHeight;
    latest.hidden = follow;
  }
  list.onscroll = () => {
    follow = list.scrollHeight - list.clientHeight - list.scrollTop < 32;
    latest.hidden = follow;
  };
  latest.onclick = () => { follow = true; scroll(); };
  function filter() {
    const term = search.value.trim().toLowerCase();
    let matches = 0;
    for (const item of list.querySelectorAll('article')) {
      item.hidden = !item.firstChild.textContent.toLowerCase().includes(term);
      if (!item.hidden) matches++;
    }
    byId('no-match').hidden = !term || matches > 0;
    follow = !term;
    scroll();
  }
  search.oninput = filter;
  function resetSearch() { search.value = ''; search.hidden = true; filter(); }
  byId('find').onclick = () => {
    if (search.hidden) { search.hidden = false; search.focus(); }
    else resetSearch();
  };
  search.onkeydown = e => { if (e.key === 'Escape') { resetSearch(); byId('find').focus(); } };
  function action(label, fn) {
    const b = document.createElement('button');
    b.textContent = label;
    b.onclick = fn;
    return b;
  }
  function message(role, text, { stream = false, literal = false, retry = false } = {}) {
    const row = document.createElement('article');
    row.className = role;
    row.setAttribute('aria-label', role === 'user' ? 'You' : 'Nyx');
    const body = document.createElement('div');
    body.className = 'message-body';
    if (role === 'user' || literal) body.textContent = text;
    else body.innerHTML = renderMarkdown(text);
    row.append(body);
    list.append(row);
    if (list.querySelectorAll('article').length > 200) list.querySelector('article').remove();
    if (!stream && role === 'assistant') finish(body, text, retry);
    scroll();
    return body;
  }
  function finish(body, text, retry = false) {
    body.classList.remove('streaming');
    const actions = document.createElement('footer');
    const copy = action('Copy', async () => {
      try { await navigator.clipboard.writeText(text); copy.textContent = 'Copied'; }
      catch { copy.textContent = 'Select text to copy'; }
      setTimeout(() => { copy.textContent = 'Copy'; }, 1800);
    });
    actions.append(copy, action('Replay', () => {
      if (phase !== 'ask' || pttState || conversation) return;
      nyx.speak(text, true);
    }));
    if (retry) {
      const original = question;
      const button = action('Retry', () => {
        if (phase !== 'ask' || pttState || conversation || desktop.attached || inputEl.value.trim()) return;
        if (history.at(-1)?.content === text && history.at(-2)?.content === original) history.splice(-2);
        body.parentElement.remove();
        void submit(original, true);
      });
      button.className = 'retry';
      actions.append(button);
    }
    body.after(actions);
    scroll();
  }
  function begin(text, retry) {
    resetSearch();
    list.querySelector('.retry')?.remove();
    question = text;
    if (!retry) message('user', text);
    byId('cancel-turn').hidden = false;
    talk.disabled = !conversation;
  }
  function ready() {
    byId('cancel-turn').hidden = true;
    talk.disabled = false;
    scroll();
  }
  function clear() {
    list.querySelectorAll('article').forEach(row => row.remove());
    question = '';
    resetSearch();
  }
  byId('expand').onclick = () => {
    expanded = !expanded;
    bubble.classList.toggle('expanded', expanded);
    byId('expand').textContent = expanded ? 'Compact' : 'Expand';
    scheduleLiveMeasure();
    requestAnimationFrame(scroll);
  };
  byId('new-chat').onclick = async () => {
    if (list.querySelector('article') && !confirm('Start a new chat? This clears the conversation, not your saved notes.')) return;
    interruptTurn();
    desktop.take();
    await cmdReset();
    const cleared = nyx.memory.forgetRecent();
    await showAsk();
    if (!cleared) byId('voice-status').textContent = 'Saved chat could not be cleared. Check Memory.';
  };
  byId('add-source').onclick = () => {
    if (phase !== 'ask' || pttState || conversation) return;
    byId('nyx-tools').click();
    const file = byId('nyx-file');
    file.closest('details').open = true;
    file.focus();
  };
  byId('close-chat').onclick = cmdDismiss;
  byId('cancel-turn').onclick = () => { interruptTurn(); void showAsk(); };
  talk.onclick = () => {
    if (conversation) { endConversation(); nyx.stop(); return; }
    if (phase !== 'ask' || pttState || !inputEl) return;
    if (inputEl.value.trim() || desktop.attached) {
      byId('voice-status').textContent = 'Send or clear your draft and attachment first.';
      return;
    }
    conversation = new AbortController();
    bubble.classList.add('hands-free');
    talk.setAttribute('aria-pressed', 'true');
    talk.textContent = 'Stop voice';
    void startPtt();
  };
  for (const entry of saved) message(entry.role, entry.content);
  return { begin, message, finish, ready, clear, scroll, get expanded() { return expanded; } };
}
