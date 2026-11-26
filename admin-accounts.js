// Admin: accounts list, add an admin, change password, two-step sign-in.
(async () => {
  'use strict';
  const root = document.getElementById('adminAccounts'); if (!root) return;
  const $ = id => document.getElementById(id);
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  const post = async (url, body) => { let r, d; try { r = await fetch(url, { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }); d = await r.json(); } catch { d = { error: 'Could not reach the server.' }; } return { ok: Boolean(r?.ok), d }; };
  const say = (id, text, good) => { const m = $(id); m.className = `auth-message ${good ? 'success' : 'error'}`; m.textContent = text; };
  let me = null;

  async function load() {
    const r = await fetch('/api/admin/accounts', { credentials: 'same-origin' }); if (!r.ok) return;
    const d = await r.json(); me = d.accounts.find(a => a.id === d.me);
    $('demoAdminWarning').style.display = me && me.email === 'admin@demo.local' ? 'block' : 'none';
    $('mustChangeWarning').style.display = d.mustChangePassword ? 'block' : 'none';
    if (d.mustChangePassword && !load.jumped) { load.jumped = true; if (window.CKAdmin) window.CKAdmin.show('adminAccounts'); else $('adminAccounts').scrollIntoView({ block: 'start' }); $('changePwForm').elements.currentPassword?.focus(); }
    const list = $('accountList'); list.replaceChildren();
    for (const a of d.accounts) {
      const row = el('div', 'acct-row');
      const who = el('div'); who.append(el('b', '', a.email + (a.id === d.me ? ' (you)' : '')), el('small', '', `Added ${new Date(a.createdAt).toLocaleDateString()}${a.createdBy ? ` by ${a.createdBy}` : ''} · ${a.lastLoginAt ? `last sign-in ${new Date(a.lastLoginAt).toLocaleString()}` : 'never signed in'}`));
      row.append(who, el('span', `tag ${a.totpEnabled ? 'green' : 'gold'}`, a.totpEnabled ? 'Two-step on' : 'Two-step off'));
      list.append(row);
    }
    $('twoStepOff').hidden = Boolean(me?.totpEnabled); $('twoStepOn').hidden = !me?.totpEnabled;
  }

  // Add an admin.
  const addForm = $('addAdminForm');
  const addOk = window.CKPassword.attach(addForm.elements.password, addForm.elements.email, $('addRules'));
  addForm.addEventListener('submit', async e => {
    e.preventDefault(); if (!addOk()) return say('addMsg', 'Meet every password rule first.');
    const { ok, d } = await post('/api/admin/accounts', Object.fromEntries(new FormData(addForm)));
    say('addMsg', ok ? d.message : d.error, ok); if (ok) { addForm.reset(); load(); }
  });

  // Change password.
  const pwForm = $('changePwForm');
  const pwOk = window.CKPassword.attach(pwForm.elements.newPassword, { value: me?.email || '', addEventListener() {} }, $('pwRulesChange'), pwForm.elements.confirmPassword);
  pwForm.addEventListener('submit', async e => {
    e.preventDefault(); if (!pwOk()) return say('pwMsg', 'Meet every password rule first.');
    const { ok, d } = await post('/api/admin/account/password', Object.fromEntries(new FormData(pwForm)));
    say('pwMsg', ok ? d.message : d.error, ok); if (ok) { pwForm.reset(); load(); }
  });

  // Two-step sign-in.
  $('tsStart').addEventListener('click', async () => {
    const { ok, d } = await post('/api/admin/account/2fa/start', { currentPassword: $('tsPassword').value });
    if (!ok) return say('tsMsg', d.error);
    $('tsSetup').hidden = false; $('tsKey').textContent = d.secret.replace(/(.{4})/g, '$1 ').trim(); $('tsUri').value = d.uri;
    say('tsMsg', 'Add the key to your authenticator app, then enter the 6-digit code it shows.', true); $('tsCode').focus();
  });
  $('tsCopy').addEventListener('click', async () => { try { await navigator.clipboard.writeText($('tsKey').textContent.replace(/\s/g, '')); $('tsCopy').textContent = 'Copied ✓'; } catch { $('tsCopy').textContent = 'Select and copy the key'; } });
  $('tsConfirm').addEventListener('click', async () => {
    const { ok, d } = await post('/api/admin/account/2fa/confirm', { code: $('tsCode').value });
    say('tsMsg', ok ? d.message : d.error, ok); if (ok) { $('tsSetup').hidden = true; load(); }
  });
  $('tsDisable').addEventListener('click', async () => {
    const { ok, d } = await post('/api/admin/account/2fa/disable', { currentPassword: $('tsOffPassword').value, code: $('tsOffCode').value });
    say('tsOffMsg', ok ? d.message : d.error, ok); if (ok) load();
  });
  load();
})();
