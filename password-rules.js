// Live password checklist for admin accounts. Mirrors the server rules in accounts.mjs.
(() => {
  'use strict';
  const COMMON = ['password', 'password123', 'password1234', 'admin', 'admin123', 'administrator', 'qwerty', 'qwerty123', '123456', '12345678', '123456789', '1234567890', 'letmein', 'welcome', 'iloveyou', 'kenya', 'kenya2024', 'kenya2027', 'nairobi', 'chekikiongozi', 'cheki', 'kiongozi', 'changeme', 'passw0rd'];
  function rules(password = '', email = '') {
    const p = String(password), local = String(email).split('@')[0].toLowerCase();
    const classes = [/[a-z]/, /[A-Z]/, /\d/, /[^A-Za-z0-9]/].filter(re => re.test(p)).length;
    return [
      { label: 'At least 12 characters', ok: p.length >= 12 && p.length <= 200 },
      { label: 'At least 3 of: lower case, upper case, digit, symbol', ok: classes >= 3 },
      { label: 'Not a common or guessable password', ok: !COMMON.includes(p.toLowerCase().replace(/[^a-z0-9]/g, '')) && !/(.)\1{3,}/.test(p) && !/(0123|1234|2345|3456|4567|5678|6789|abcd|qwer)/i.test(p) },
      { label: 'Does not contain your email name', ok: !local || local.length < 3 || !p.toLowerCase().includes(local) }
    ];
  }
  /** Renders a checklist under a password field and keeps it live. */
  function attach(passwordInput, emailInput, list, confirmInput) {
    const draw = () => {
      const items = rules(passwordInput.value, emailInput ? emailInput.value : '');
      if (confirmInput) items.push({ label: 'Both passwords match', ok: Boolean(passwordInput.value) && passwordInput.value === confirmInput.value });
      list.replaceChildren(...items.map(r => { const li = document.createElement('li'); li.className = r.ok ? 'is-ok' : ''; li.textContent = r.label; return li; }));
      return items.every(r => r.ok);
    };
    for (const el of [passwordInput, emailInput, confirmInput]) el?.addEventListener('input', draw);
    draw();
    return draw;
  }
  window.CKPassword = { rules, attach };
})();
