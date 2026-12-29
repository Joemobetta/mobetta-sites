/* Mobetta Sites — admin page. Reads requests through POST /api/admin. */
(function () {
  'use strict';

  var loginPanel = document.getElementById('loginPanel');
  var loginForm = document.getElementById('loginForm');
  var passInput = document.getElementById('passcode');
  var loginError = document.getElementById('loginError');
  var loginBtn = document.getElementById('loginBtn');
  var panel = document.getElementById('adminPanel');
  var list = document.getElementById('leadList');
  var empty = document.getElementById('adminEmpty');
  var countEl = document.getElementById('leadCount');
  var errorEl = document.getElementById('adminError');
  var refreshBtn = document.getElementById('refreshBtn');
  var lockBtn = document.getElementById('lockBtn');

  var STORE_KEY = 'mobetta_sites_admin_pass';
  var passcode = '';
  try { passcode = sessionStorage.getItem(STORE_KEY) || ''; } catch (_) { passcode = ''; }

  function api(action, extra) {
    var body = Object.assign({ action: action, passcode: passcode }, extra || {});
    return fetch('/api/admin', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    }).then(function (res) {
      return res.json().catch(function () { return { ok: false, error: 'Unexpected server reply.' }; })
        .then(function (data) { return { status: res.status, data: data }; });
    });
  }

  function showError(message) {
    if (!message) {
      errorEl.classList.remove('is-shown');
      errorEl.textContent = '';
      return;
    }
    errorEl.textContent = message;
    errorEl.classList.add('is-shown');
  }

  function fmtDate(iso) {
    if (!iso) return '';
    var d = new Date(iso);
    if (isNaN(d.getTime())) return iso;
    try {
      return new Intl.DateTimeFormat('en-US', {
        timeZone: 'America/Chicago', dateStyle: 'medium', timeStyle: 'short'
      }).format(d);
    } catch (_) {
      return d.toLocaleString();
    }
  }

  function el(tag, cls, text) {
    var node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text !== undefined && text !== null) node.textContent = text;
    return node;
  }

  function addRow(grid, label, value, wide, isLink) {
    var wrap = el('div', wide ? 'lead-card__wide' : '');
    var dt = el('dt', '', label);
    var dd = el('dd');
    if (isLink && value) {
      var a = el('a', '', value);
      a.href = isLink;
      dd.appendChild(a);
    } else {
      dd.textContent = value || '—';
    }
    wrap.appendChild(dt);
    wrap.appendChild(dd);
    grid.appendChild(wrap);
  }

  function renderLeads(leads) {
    list.textContent = '';
    var open = 0;
    leads.forEach(function (lead) { if (!lead.done) open += 1; });
    countEl.textContent = leads.length + (leads.length === 1 ? ' request' : ' requests') + (open && open !== leads.length ? ' · ' + open + ' open' : '');
    empty.hidden = leads.length > 0;

    leads.forEach(function (lead) {
      var card = el('article', 'lead-card ' + (lead.done ? 'is-done' : 'is-new'));

      var head = el('div', 'lead-card__head');
      head.appendChild(el('h2', '', lead.business || 'Unnamed business'));
      var meta = el('div', 'lead-card__meta');
      meta.appendChild(el('span', 'lead-badge ' + (lead.done ? 'lead-badge--done' : 'lead-badge--new'), lead.done ? 'Done' : 'New'));
      meta.appendChild(el('span', '', fmtDate(lead.createdAt)));
      head.appendChild(meta);
      card.appendChild(head);

      var grid = el('dl', 'lead-grid');
      addRow(grid, 'What they do', lead.what, true);
      addRow(grid, 'City', lead.city);
      addRow(grid, 'Phone', lead.phone, false, lead.phone ? 'tel:' + lead.phone.replace(/[^\d+]/g, '') : null);
      addRow(grid, 'Email', lead.email, false, lead.email ? 'mailto:' + lead.email : null);
      addRow(grid, 'Services', lead.services, true);
      addRow(grid, 'Current website', lead.currentSite, true);
      card.appendChild(grid);

      var actions = el('div', 'lead-card__actions');
      if (lead.phone) {
        var call = el('a', 'btn btn--sm', 'Call ' + lead.phone);
        call.href = 'tel:' + lead.phone.replace(/[^\d+]/g, '');
        actions.appendChild(call);
      }
      if (lead.email) {
        var mail = el('a', 'btn btn--ghost btn--sm', 'Email');
        mail.href = 'mailto:' + lead.email + '?subject=' + encodeURIComponent('Your $500 website preview — ' + (lead.business || 'Mobetta Sites'));
        actions.appendChild(mail);
      }
      var toggle = el('button', 'btn btn--ghost btn--sm', lead.done ? 'Reopen' : 'Mark done');
      toggle.type = 'button';
      toggle.addEventListener('click', function () {
        toggle.disabled = true;
        api('update', { id: lead.id, done: !lead.done }).then(refresh).catch(function () { toggle.disabled = false; showError('Could not update. Try again.'); });
      });
      actions.appendChild(toggle);

      var del = el('button', 'btn btn--danger btn--sm', 'Delete');
      del.type = 'button';
      del.addEventListener('click', function () {
        if (!window.confirm('Delete the request from ' + (lead.business || 'this business') + '?')) return;
        del.disabled = true;
        api('delete', { id: lead.id }).then(refresh).catch(function () { del.disabled = false; showError('Could not delete. Try again.'); });
      });
      actions.appendChild(del);

      card.appendChild(actions);
      list.appendChild(card);
    });
  }

  function lock() {
    passcode = '';
    try { sessionStorage.removeItem(STORE_KEY); } catch (_) {}
    panel.hidden = true;
    loginPanel.hidden = false;
    passInput.value = '';
    list.textContent = '';
  }

  function refresh() {
    showError('');
    return api('list').then(function (out) {
      if (out.status === 401) {
        lock();
        loginError.textContent = 'Wrong passcode.';
        return;
      }
      if (!out.data || !out.data.ok) {
        showError((out.data && out.data.error) || 'Could not load requests.');
        return;
      }
      loginPanel.hidden = true;
      panel.hidden = false;
      renderLeads(out.data.leads || []);
    }).catch(function () {
      showError('Network error. Check your connection and try again.');
    });
  }

  loginForm.addEventListener('submit', function (event) {
    event.preventDefault();
    var value = String(passInput.value || '').trim();
    loginError.textContent = '';
    if (!value) {
      loginError.textContent = 'Enter the admin passcode.';
      passInput.focus();
      return;
    }
    passcode = value;
    loginBtn.disabled = true;
    loginBtn.textContent = 'Checking…';
    api('list').then(function (out) {
      loginBtn.disabled = false;
      loginBtn.textContent = 'Unlock';
      if (out.status === 401) {
        passcode = '';
        loginError.textContent = 'Wrong passcode.';
        passInput.focus();
        return;
      }
      if (!out.data || !out.data.ok) {
        loginError.textContent = (out.data && out.data.error) || 'Could not load requests.';
        return;
      }
      try { sessionStorage.setItem(STORE_KEY, passcode); } catch (_) {}
      loginPanel.hidden = true;
      panel.hidden = false;
      renderLeads(out.data.leads || []);
    }).catch(function () {
      loginBtn.disabled = false;
      loginBtn.textContent = 'Unlock';
      loginError.textContent = 'Network error. Try again.';
    });
  });

  refreshBtn.addEventListener('click', refresh);
  lockBtn.addEventListener('click', lock);

  if (passcode) {
    api('list').then(function (out) {
      if (out.status === 401) { lock(); return; }
      if (out.data && out.data.ok) {
        loginPanel.hidden = true;
        panel.hidden = false;
        renderLeads(out.data.leads || []);
      }
    }).catch(function () {});
  }
})();
