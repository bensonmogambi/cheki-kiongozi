// First-admin setup page: live password checklist.
(() => {
  const form = document.querySelector('[data-auth-form="setup"]'); if (!form || !window.CKPassword) return;
  const ok = window.CKPassword.attach(form.elements.password, form.elements.email, document.getElementById('pwRules'), form.elements.confirmPassword);
  form.addEventListener('submit', e => { if (!ok()) { e.stopImmediatePropagation(); e.preventDefault(); const m = form.querySelector('.auth-message'); m.className = 'auth-message error'; m.textContent = 'Meet every password rule before continuing.'; } }, true);
})();
