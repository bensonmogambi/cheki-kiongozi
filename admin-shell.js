// Admin workspace shell: everything stays inside /admin.
// - The header menu becomes workspace tabs (Overview, Records, Leaders, Money, What Works, Accounts).
// - Each tab shows only its sections; the address keeps the tab (#money), so Back/Refresh work.
// - Links to public pages open in a new browser tab, so the workspace never closes.
(() => {
  'use strict';
  const main = document.querySelector('main'); if (!main || !document.getElementById('reviewQueue')) return;
  const TABS = [
    { id: 'overview', label: 'Overview', sections: ['reviewQueue', 'methodSettings', 'publicResults'] },
    { id: 'records', label: 'Records', sections: ['dataCollection', 'superData'] },
    { id: 'leaders', label: 'Leaders', sections: ['dirSync'] },
    { id: 'money', label: 'Money', sections: ['projectChecks', 'budgetEditor', 'moneyQuestions', 'budgetYearImport', 'nationalImport'] },
    { id: 'reports', label: 'Reports', sections: ['problemQueue', 'requestQueue', 'officeContacts', 'mailOutbox'] },
    { id: 'data', label: 'Data', sections: ['dataExplorer'] },
    { id: 'works', label: 'What Works', sections: ['worksAdmin'] },
    { id: 'accounts', label: 'Accounts', sections: ['adminAccounts'] }
  ];
  // Name the sections that have no id yet.
  const strip = main.querySelector(':scope > section.metric-strip'); if (strip) strip.id ||= 'adminMetrics';
  for (const s of main.querySelectorAll(':scope > section')) {
    if (s.id) continue;
    if (s.querySelector('#methodSettingsForm')) s.id = 'methodSettings';
    else if (s.classList.contains('full-row')) s.id = 'publicResults';
  }
  // Within each tab, show sections in the order listed above (review queues first).
  for (const t of TABS) {
    const els = t.sections.map(id => document.getElementById(id)).filter(s => s && s.parentElement === main);
    if (els.length < 2) continue;
    const first = els.reduce((a, b) => (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_PRECEDING ? b : a));
    const marker = document.createComment('tab'); first.before(marker); marker.after(...els); marker.remove();
  }
  const tabOf = id => TABS.find(t => t.sections.includes(id));
  const sectionEls = [...main.querySelectorAll(':scope > section')].filter(s => s.id !== 'adminMetrics');

  // Header: workspace tabs + view site + sign out.
  const nav = document.querySelector('.page-top .page-nav');
  const brand = document.querySelector('.page-top .page-brand'); if (brand) brand.href = '/admin#overview';
  const logout = nav?.querySelector('[data-logout]');
  const buttons = new Map();
  if (nav) {
    nav.replaceChildren();
    nav.setAttribute('aria-label', 'Admin workspace');
    for (const t of TABS) {
      const a = document.createElement('a'); a.href = `#${t.id}`; a.textContent = t.label; a.dataset.tab = t.id;
      a.addEventListener('click', e => { e.preventDefault(); show(t.id, { push: true }); });
      nav.append(a); buttons.set(t.id, a);
    }
    const site = document.createElement('a'); site.href = '/'; site.target = '_blank'; site.rel = 'noopener'; site.className = 'admin-view-site'; site.textContent = 'View site ↗';
    nav.append(site);
    if (logout) nav.append(logout);
  }

  function show(target, { push = false, scrollTo = null } = {}) {
    const tab = TABS.find(t => t.id === target) || tabOf(target) || TABS[0];
    for (const s of sectionEls) s.hidden = !tab.sections.includes(s.id);
    if (strip) strip.hidden = tab.id !== 'overview';
    for (const [id, a] of buttons) { a.classList.toggle('active', id === tab.id); if (id === tab.id) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); }
    const hash = `#${scrollTo && scrollTo !== tab.id ? scrollTo : tab.id}`;
    if (push && location.hash !== hash) history.pushState(null, '', hash); else if (!push) history.replaceState(null, '', hash);
    document.title = `${tab.label} · Admin · Cheki Kiongozi`;
    const el = scrollTo && document.getElementById(scrollTo);
    if (el && el !== main) el.scrollIntoView({ block: 'start' }); else window.scrollTo({ top: 0 });
    return tab.id;
  }
  const fromHash = () => { const h = decodeURIComponent(location.hash.slice(1)); return h ? show(h, { scrollTo: tabOf(h) ? h : null }) : show('overview'); };
  window.addEventListener('popstate', fromHash);
  window.addEventListener('hashchange', fromHash);
  window.CKAdmin = { show: (id) => show(id, { push: true, scrollTo: tabOf(id) ? id : null }) };

  // Links inside the workspace that point at public pages open in a new tab.
  document.addEventListener('click', e => {
    const a = e.target.closest('a[href]'); if (!a || a.target || e.defaultPrevented) return;
    const url = new URL(a.href, location.href);
    if (url.origin !== location.origin) { a.target = '_blank'; a.rel = 'noopener noreferrer'; return; }
    if (url.pathname === '/admin' || url.pathname === '/admin.html') {
      if (url.hash) { e.preventDefault(); window.CKAdmin.show(url.hash.slice(1)); }
      return;
    }
    a.target = '_blank'; a.rel = 'noopener';
  }, true);

  fromHash();
})();
