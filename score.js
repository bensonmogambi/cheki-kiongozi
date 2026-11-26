// Cheki Kiongozi · scoring flow (vote.html) and landing quick-start (index.html).
// Both share one draft in sessionStorage so a score started on the landing page
// continues on the scoring page without retyping.
(() => {
  'use strict';

  const DRAFT_KEY = 'ck-score-draft';
  const DONE_KEY = 'ck-scored-offices';
  const COUNTIES = ['Baringo','Bomet','Bungoma','Busia','Elgeyo-Marakwet','Embu','Garissa','Homa Bay','Isiolo','Kajiado','Kakamega','Kericho','Kiambu','Kilifi','Kirinyaga','Kisii','Kisumu','Kitui','Kwale','Laikipia','Lamu','Machakos','Makueni','Mandera','Marsabit','Meru','Migori','Mombasa',"Murang'a",'Nairobi','Nakuru','Nandi','Narok','Nyamira','Nyandarua','Nyeri','Samburu','Siaya','Taita-Taveta','Tana River','Tharaka-Nithi','Trans Nzoia','Turkana','Uasin Gishu','Vihiga','Wajir','West Pokot'];
  const OFFICE_AREA = { 'Governor':'county','Senator':'county','Woman Representative':'county','MP':'constituency','MCA':'ward','CEC':'county','Chief Officer':'county','Ward Administrator':'ward','NG-CDF Fund Manager':'constituency' };
  const OFFICE_LABEL = { 'Woman Representative':'Woman Rep', 'NG-CDF Fund Manager':'NG-CDF Manager' };
  const MAIN_OFFICES = ['Governor','MP','MCA','Senator','Woman Representative'];
  const QUESTIONS = [
    { key:'roads', label:'Roads & transport', text:'How well are roads and transport handled where you live?' },
    { key:'water', label:'Water & sanitation', text:'Is clean water and sanitation getting better?' },
    { key:'health', label:'Health', text:'How good are local health services — clinics, medicine, staff?' },
    { key:'education', label:'Education & bursaries', text:'How fair and helpful are schools and bursaries?' },
    { key:'jobs', label:'Jobs & youth', text:'Are there real opportunities for jobs and young people?' },
    { key:'corruption', label:'Integrity', text:'How honest and transparent is this leader with public money?' },
    { key:'availability', label:'Availability & listening', text:'Does this leader show up and listen to residents?' }
  ];

  const $ = id => document.getElementById(id);
  const officeName = office => OFFICE_LABEL[office] || office;
  const readJSON = (store, key, fallback) => { try { const v = JSON.parse(store.getItem(key)); return v ?? fallback; } catch { return fallback; } };
  const writeJSON = (store, key, value) => { try { store.setItem(key, JSON.stringify(value)); } catch {} };
  const emptyDraft = () => ({ office:'', county:'', constituency:'', ward:'', leader:'', scores:{}, skipped:[], comment:'', q:0 });
  const loadDraft = () => ({ ...emptyDraft(), ...readJSON(sessionStorage, DRAFT_KEY, {}) });
  const saveDraft = d => writeJSON(sessionStorage, DRAFT_KEY, d);
  const answeredCount = d => Object.keys(d.scores || {}).length;
  const average = scores => { const v = Object.values(scores).filter(Number.isFinite); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null; };
  const firstOpenQuestion = d => { const i = QUESTIONS.findIndex(q => !(q.key in d.scores) && !d.skipped.includes(q.key)); return i < 0 ? QUESTIONS.length : i; };

  function buildScale(container, onPick, selected) {
    container.replaceChildren();
    for (let n = 1; n <= 10; n++) {
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'scale-btn'; b.textContent = String(n);
      b.dataset.value = String(n); b.setAttribute('aria-label', `${n} out of 10`);
      b.style.setProperty('--level', String(n));
      if (selected === n) b.classList.add('is-picked');
      b.addEventListener('click', () => onPick(n, b));
      container.append(b);
    }
  }

  /* ---------------------------------------------------------------- landing */
  const quick = $('quickScore');
  if (quick) {
    let d = loadDraft();
    const officeStep = $('qsOffice'), questionStep = $('qsQuestion'), doneStep = $('qsDone');
    const show = step => { for (const el of [officeStep, questionStep, doneStep]) el.hidden = el !== step; };
    const goFinish = () => { location.href = 'vote.html#score'; };

    const renderDone = () => {
      const left = QUESTIONS.length - answeredCount(d) - d.skipped.length;
      $('qsDoneTitle').textContent = `Great start on your ${officeName(d.office)}.`;
      $('qsDoneText').textContent = `${Math.max(left, 0)} quick questions left — about 40 seconds.`;
      show(doneStep);
    };
    const renderQuestion = () => {
      const q = QUESTIONS[0];
      $('qsQuestionTitle').textContent = `Your ${officeName(d.office)}: ${q.text.charAt(0).toLowerCase()}${q.text.slice(1)}`;
      buildScale($('qsScale'), (n, btn) => {
        btn.classList.add('is-picked');
        d.scores[q.key] = n; d.q = 1; saveDraft(d);
        setTimeout(renderDone, 220);
      }, d.scores[q.key]);
      show(questionStep);
    };

    quick.querySelectorAll('[data-quick-office]').forEach(btn => btn.addEventListener('click', () => {
      if (d.office !== btn.dataset.quickOffice) d = { ...emptyDraft(), county:d.county, constituency:d.constituency, ward:d.ward };
      d.office = btn.dataset.quickOffice; saveDraft(d); renderQuestion();
    }));
    $('qsBack')?.addEventListener('click', () => show(officeStep));
    $('qsFinish')?.addEventListener('click', goFinish);
    $('qsRestart')?.addEventListener('click', () => { d = { ...emptyDraft(), county:d.county, constituency:d.constituency, ward:d.ward }; saveDraft(d); show(officeStep); });

    if (d.office && answeredCount(d)) renderDone(); else show(officeStep);

    // Gentle reminder bar once the visitor scrolls past the hero (dismissible, never blocking).
    const bar = $('scoreNudge');
    if (bar) {
      let dismissed = false; try { dismissed = sessionStorage.getItem('ck-nudge-dismissed') === '1'; } catch {}
      const hero = document.querySelector('.hero2, .home-hero');
      const refreshText = () => {
        const cur = loadDraft();
        const started = cur.office && answeredCount(cur);
        $('nudgeText').textContent = started ? `You started scoring your ${officeName(cur.office)} — finish in under a minute.` : 'Your leaders work for you. How are they doing? Score one in 60 seconds.';
        $('nudgeCta').textContent = started ? 'Finish my score →' : 'Score a leader →';
      };
      const update = () => {
        if (dismissed) { bar.hidden = true; return; }
        const past = hero ? hero.getBoundingClientRect().bottom < 0 : window.scrollY > 500;
        const atJoin = document.querySelector('.join-section')?.getBoundingClientRect().top < window.innerHeight;
        const ask = document.getElementById('ask')?.getBoundingClientRect();
        const inAsk = ask && ask.top < window.innerHeight && ask.bottom > 0;
        // Never sit on top of program cards: hide while that section is on screen.
        const inCards = [...document.querySelectorAll('.prog-home, .works-strip')].some(sec => { const r = sec.getBoundingClientRect(); return r.top < window.innerHeight && r.bottom > 0; });
        bar.hidden = !past || atJoin || inAsk || inCards;
        document.body.style.paddingBottom = bar.hidden ? '' : `${bar.offsetHeight + 28}px`;
        if (!bar.hidden) refreshText();
      };
      window.addEventListener('scroll', update, { passive:true });
      $('nudgeClose')?.addEventListener('click', () => { dismissed = true; try { sessionStorage.setItem('ck-nudge-dismissed', '1'); } catch {} update(); });
      update();
    }
    return;
  }

  /* ------------------------------------------------------------- vote page */
  const root = $('score');
  if (!root) return;

  let d = loadDraft();
  let config = { enabled:false, identityStatus:'not_verified' };
  let challengeId = '';
  let leaderProfiles = [];
  let bands = null;
  const letterFor = s => !bands ? null : s >= bands.A ? 'A' : s >= bands.B ? 'B' : s >= bands.C ? 'C' : s >= bands.D ? 'D' : 'E';

  function showStep(name) {
    root.querySelectorAll('[data-step]').forEach(el => { el.hidden = el.dataset.step !== name; });
    const order = { who:0, score:1, review:1, verify:2, done:3 };
    root.querySelectorAll('[data-step-dot]').forEach(dot => {
      const i = ['who', 'score', 'verify'].indexOf(dot.dataset.stepDot);
      dot.classList.toggle('is-current', i === order[name]);
      dot.classList.toggle('is-done', i < order[name]);
    });
    const pct = name === 'who' ? 8 : name === 'score' ? 15 + (d.q / QUESTIONS.length) * 55 : name === 'review' ? 75 : name === 'verify' ? 88 : 100;
    $('scoreProgressBar').style.width = `${pct}%`;
    const focusTarget = root.querySelector(`[data-step="${name}"] .score-title`);
    if (focusTarget) { focusTarget.setAttribute('tabindex', '-1'); focusTarget.focus({ preventScroll:true }); }
    if (window.scrollY > root.offsetTop) root.scrollIntoView({ behavior:'smooth', block:'start' });
  }

  /* Step 1 · who */
  const countySelect = $('countyInput');
  for (const c of COUNTIES) { const o = document.createElement('option'); o.value = c; o.textContent = c; countySelect.append(o); }

  function selectOffice(office) {
    d.office = office;
    root.querySelectorAll('.office-card').forEach(c => c.classList.toggle('is-picked', c.dataset.office === office));
    $('officeMore').value = MAIN_OFFICES.includes(office) ? '' : office;
    const wardNeeded = OFFICE_AREA[office] === 'ward';
    $('wardOptional').hidden = wardNeeded;
    $('leaderInput').placeholder = office ? `Full name of your ${officeName(office)}` : 'Type their full name';
    refreshSuggestions(); saveDraft(d);
  }
  root.querySelectorAll('.office-card').forEach(c => c.addEventListener('click', () => selectOffice(c.dataset.office)));
  $('officeMore').addEventListener('change', e => { if (e.target.value) selectOffice(e.target.value); });

  function refreshSuggestions() {
    const list = $('leaderSuggestions'); list.replaceChildren();
    const same = (a, b) => String(a || '').trim().toLowerCase() === String(b || '').trim().toLowerCase();
    const place = OFFICE_AREA[d.office] === 'ward' ? d.ward : OFFICE_AREA[d.office] === 'constituency' ? d.constituency : '';
    const matches = leaderProfiles.filter(p => (!d.office || p.office === d.office) && (!d.county || !p.county || same(p.county, d.county)) && (!place || !p.area || same(p.area, place)));
    for (const n of new Set(matches.map(p => p.leader))) { const o = document.createElement('option'); o.value = n; list.append(o); }
    const hint = $('leaderHint');
    if (hint) hint.textContent = d.office && matches.length === 1 ? `Official list: ${matches[0].leader.replace(/^DEMO ONLY — /, '')}` : d.office && matches.length > 1 ? `${matches.length} names on the official list — start typing to pick one.` : '';
    if (d.office && matches.length === 1 && !$('leaderInput').value) { $('leaderInput').value = matches[0].leader; d.leader = matches[0].leader; saveDraft(d); }
  }
  const bindField = (id, key) => { const el = $(id); el.value = d[key] || ''; el.addEventListener('input', () => { d[key] = el.value; saveDraft(d); if (key === 'county' || key === 'constituency' || key === 'ward') refreshSuggestions(); }); el.addEventListener('change', () => { d[key] = el.value; saveDraft(d); if (key === 'county' || key === 'constituency' || key === 'ward') refreshSuggestions(); }); };
  bindField('countyInput', 'county'); bindField('constituencyInput', 'constituency'); bindField('wardInput', 'ward'); bindField('leaderInput', 'leader');

  // Official counties → constituencies → wards (Legal Notice 14 of 2012).
  let AREAS = {};
  const sameName = (a, b) => String(a || '').trim().toLowerCase() === String(b || '').trim().toLowerCase();
  function setOptions(select, values, placeholder, current) {
    const keep = values.find(v => sameName(v, current)) || '';
    select.replaceChildren(new Option(placeholder, ''), ...values.map(v => new Option(v, v)));
    if (current && !keep) select.append(new Option(current, current)); // keep an older spelling selectable
    select.value = keep || current || '';
  }
  function fillConstituencies() {
    const cons = Object.keys(AREAS[countySelect.value] || {});
    setOptions($('constituencyInput'), cons, cons.length ? 'Choose your constituency' : 'Choose your county first', d.constituency);
    d.constituency = $('constituencyInput').value; fillWards();
  }
  function fillWards() {
    const wards = (AREAS[countySelect.value] || {})[$('constituencyInput').value] || [];
    setOptions($('wardInput'), wards, wards.length ? 'Choose your ward' : 'Choose your constituency first', d.ward);
    d.ward = $('wardInput').value; saveDraft(d); refreshSuggestions();
  }
  countySelect.addEventListener('change', () => { d.constituency = ''; d.ward = ''; fillConstituencies(); });
  $('constituencyInput').addEventListener('change', () => { d.ward = ''; fillWards(); });
  const areasReady = fetch('assets/kenya-areas.json').then(r => r.json()).then(data => { AREAS = data.counties || {}; fillConstituencies(); }).catch(() => {});

  $('whoNext').addEventListener('click', () => {
    const err = $('whoError');
    d.leader = $('leaderInput').value.trim(); d.constituency = $('constituencyInput').value.trim(); d.ward = $('wardInput').value.trim(); d.county = countySelect.value;
    const problem = !d.office ? 'Choose which office you are scoring.' : !d.county ? 'Choose your county.' : !d.constituency ? 'Enter your constituency.' : OFFICE_AREA[d.office] === 'ward' && !d.ward ? `Enter your ward — an ${officeName(d.office)} represents a ward.` : d.leader.length < 3 ? 'Enter the leader’s full name.' : '';
    err.textContent = problem;
    if (problem) return;
    saveDraft(d);
    d.q = firstOpenQuestion(d);
    if (d.q >= QUESTIONS.length) { renderReview(); showStep('review'); } else { renderQuestion(); showStep('score'); }
  });

  /* Step 2 · questions */
  function renderQuestion() {
    const q = QUESTIONS[d.q];
    $('questionCount').textContent = `Question ${d.q + 1} of ${QUESTIONS.length}`;
    $('questionKicker').textContent = q.label.toUpperCase();
    $('questionText').textContent = q.text;
    $('questionLeader').textContent = `Scoring ${d.leader} · ${officeName(d.office)}`;
    buildScale($('scale'), (n, btn) => {
      root.querySelectorAll('.scale-btn').forEach(b => b.classList.toggle('is-picked', b === btn));
      d.scores[q.key] = n; d.skipped = d.skipped.filter(k => k !== q.key); saveDraft(d);
      setTimeout(nextQuestion, 200);
    }, d.scores[q.key]);
    $('scoreProgressBar').style.width = `${15 + (d.q / QUESTIONS.length) * 55}%`;
  }
  function nextQuestion() {
    d.q += 1; saveDraft(d);
    if (d.q >= QUESTIONS.length) { renderReview(); showStep('review'); } else renderQuestion();
  }
  $('skipQuestion').addEventListener('click', () => { const k = QUESTIONS[d.q].key; delete d.scores[k]; if (!d.skipped.includes(k)) d.skipped.push(k); nextQuestion(); });
  $('questionBack').addEventListener('click', () => { if (d.q === 0) showStep('who'); else { d.q -= 1; saveDraft(d); renderQuestion(); } });
  document.addEventListener('keydown', e => {
    if (root.querySelector('[data-step="score"]').hidden || e.target.matches('input,textarea,select')) return;
    const n = e.key === '0' ? 10 : Number(e.key);
    if (Number.isInteger(n) && n >= 1 && n <= 10) root.querySelector(`.scale-btn[data-value="${n}"]`)?.click();
  });

  /* Step 2b · review */
  function renderReview() {
    const avg = average(d.scores);
    $('reviewAverage').textContent = avg === null ? '–' : avg.toFixed(1);
    $('reviewLeader').textContent = d.leader;
    $('reviewMeta').textContent = `${officeName(d.office)} · ${[d.ward, d.constituency, d.county].filter(Boolean).join(', ')}`;
    const bars = $('reviewBars'); bars.replaceChildren();
    QUESTIONS.forEach((q, i) => {
      const li = document.createElement('li'); const v = d.scores[q.key];
      const name = document.createElement('span'); name.textContent = q.label;
      const track = document.createElement('i'); const fill = document.createElement('b'); fill.style.width = v ? `${v * 10}%` : '0'; track.append(fill);
      const val = document.createElement('button'); val.type = 'button'; val.className = 'review-edit'; val.textContent = v ? `${v}` : 'Skipped'; val.setAttribute('aria-label', `Change ${q.label}`);
      val.addEventListener('click', () => { d.q = i; renderQuestion(); showStep('score'); });
      li.append(name, track, val); bars.append(li);
    });
    $('commentInput').value = d.comment || '';
    $('reviewNext').disabled = avg === null;
    $('reviewNext').title = avg === null ? 'Answer at least one question' : '';
  }
  $('commentInput').addEventListener('input', e => { d.comment = e.target.value; saveDraft(d); });
  $('reviewEdit').addEventListener('click', () => { d.q = 0; renderQuestion(); showStep('score'); });
  $('reviewNext').addEventListener('click', () => { if (config.identityStatus === 'verified') submitRating(); else { renderVerify(); showStep('verify'); } });

  /* Step 3 · verify + submit */
  function renderVerify() {
    $('verifyError').textContent = '';
    $('verificationUnavailable').hidden = config.enabled;
    $('idForm').hidden = !config.enabled || Boolean(challengeId);
    $('otpForm').hidden = !challengeId;
  }
  async function postJSON(url, body) {
    let response, data;
    try { response = await fetch(url, { method:'POST', headers:{ 'Content-Type':'application/json' }, credentials:'same-origin', body:JSON.stringify(body) }); data = await response.json(); }
    catch { data = { error:'Could not reach the server. Check your connection and try again.' }; }
    return { ok:Boolean(response?.ok), status:response?.status, data };
  }
  $('idForm').addEventListener('submit', async e => {
    e.preventDefault();
    const err = $('verifyError'), btn = $('idSubmit');
    if (!$('consentBox').checked) { err.textContent = 'Please tick the consent box to continue.'; return; }
    btn.disabled = true; err.textContent = '';
    const r = await postJSON('/api/voter/verification/start', { nationalId:$('nationalId').value, phone:$('phoneNumber').value, consent:true });
    btn.disabled = false;
    if (!r.ok) { err.textContent = r.data.error || 'Verification failed.'; return; }
    $('nationalId').value = ''; $('phoneNumber').value = '';
    if (r.data.identityStatus === 'verified') { config.identityStatus = 'verified'; submitRating(); }
    else { challengeId = r.data.challengeId; renderVerify(); $('otpCode').focus(); }
  });
  $('otpForm').addEventListener('submit', async e => {
    e.preventDefault();
    const r = await postJSON('/api/voter/verification/complete', { otp:$('otpCode').value, challengeId });
    if (!r.ok) { $('verifyError').textContent = r.data.error || 'That code did not work.'; return; }
    challengeId = ''; config.identityStatus = 'verified'; submitRating();
  });

  // A verified voter scores leaders in one home area per year; lock the area fields to it.
  function applyHome(h) {
    if (!h || !h.county) return;
    d.county = h.county; d.constituency = h.constituency; if (h.ward) d.ward = h.ward; saveDraft(d);
    if (![...countySelect.options].some(o => o.value === h.county)) countySelect.append(new Option(h.county, h.county));
    countySelect.value = h.county; countySelect.disabled = true;
    const lock = () => {
      fillConstituencies();
      $('constituencyInput').disabled = true;
      if (h.ward) $('wardInput').disabled = true;
    };
    lock(); areasReady.then(lock);
    const note = $('homeNote'); note.hidden = false;
    note.textContent = `You score leaders in ${h.county} County · ${h.constituency}${h.ward ? ` · ${h.ward} ward` : ''} this year.`;
    refreshSuggestions();
  }

  async function submitRating() {
    const btn = $('reviewNext'); btn.disabled = true;
    const r = await postJSON('/api/ratings', { office:d.office, leader:d.leader, county:d.county, constituency:d.constituency, ward:d.ward, scores:d.scores, comment:d.comment });
    btn.disabled = false;
    if (!r.ok) {
      if (r.status === 403) { config.identityStatus = 'not_verified'; renderVerify(); showStep('verify'); return; }
      // Leader is outside the voter's home area: lock the area and ask them to pick a local leader.
      if (r.status === 409 && r.data.home) { applyHome(r.data.home); d.leader = ''; $('leaderInput').value = ''; saveDraft(d); showStep('who'); $('whoError').textContent = r.data.error; return; }
      renderVerify(); showStep('verify'); $('verifyError').textContent = r.data.error || 'Your score could not be saved.'; return;
    }
    const avg = average(d.scores);
    $('doneTitle').textContent = r.data.updated ? 'Your score is updated.' : 'Thank you. Your voice is in.';
    $('doneMessage').textContent = r.data.message || 'Your score is saved privately and counts after review.';
    $('doneAverage').textContent = avg === null ? '–' : avg.toFixed(1);
    $('doneLeader').textContent = `${d.leader} (${officeName(d.office)})`;
    const done = new Set(readJSON(localStorage, DONE_KEY, [])); done.add(d.office); writeJSON(localStorage, DONE_KEY, [...done]);
    const shareText = `I just scored my ${officeName(d.office)} on Cheki Kiongozi. How is your leader doing? Score them in 60 seconds:`;
    const shareUrl = `${location.origin}/vote`;
    $('shareWhatsApp').href = `https://wa.me/?text=${encodeURIComponent(`${shareText} ${shareUrl}`)}`;
    // Sharing always shows the combined score from all residents, never one person's answers.
    const scored = { office:d.office, leader:r.data.leader || d.leader, county:r.data.county || d.county };
    const shareBtn = $('shareCard'), shareNote = $('shareNote');
    shareBtn.disabled = true; shareNote.textContent = 'Loading the residents’ scorecard…';
    (async () => {
      try {
        const [res, ins] = await Promise.all([fetch('/api/results').then(x => x.json()), fetch('/api/insights').then(x => x.ok ? x.json() : { leaders:[] })]);
        const same = (a, b) => String(a || '').toLowerCase() === String(b || '').toLowerCase();
        const L = (res.eligibleLeaders || []).find(l => l.office === scored.office && same(l.leader, scored.leader) && same(l.county, scored.county));
        if (!L) { shareNote.textContent = 'The residents’ scorecard appears once enough residents have scored this leader. Share the link to get more people scoring.'; return; }
        const rich = (ins.leaders || []).find(l => l.office === L.office && same(l.leader, L.leader) && l.area === L.area);
        const card = { kind:'public', leader:L.leader, office:L.office, area:L.area, county:L.county, fy:L.fy, score:L.score, letter:L.letter, voteCount:L.voteCount,
          categories:rich ? Object.fromEntries(rich.categories.map(c => [c.key, c.score])) : (L.categoryScores || {}), focus:rich?.focus || [], demo:Boolean(config.demo) || /^DEMO ONLY/.test(L.leader) };
        shareBtn.disabled = false; shareBtn.onclick = () => window.CKShare?.open(card);
        shareNote.textContent = `Shares ${L.leader.replace(/^DEMO ONLY — /, '')}’s combined score: ${L.score.toFixed(1)}/10 from ${L.voteCount} resident${L.voteCount === 1 ? '' : 's'}.`;
      } catch { shareNote.textContent = 'Could not load the residents’ scorecard. Try again from the leaderboard.'; }
    })();
    renderNextLeaders(done);
    const keep = { county:d.county, constituency:d.constituency, ward:d.ward };
    d = { ...emptyDraft(), ...keep }; saveDraft(d);
    if (r.data.home) applyHome(r.data.home);
    const view = $('viewScorecard');
    view.hidden = !r.data.live;
    if (r.data.live) view.href = `scorecard.html?office=${encodeURIComponent(r.data.office)}&leader=${encodeURIComponent(r.data.leader)}&county=${encodeURIComponent(r.data.county)}&fy=${encodeURIComponent(r.data.fy)}`;
    showStep('done'); loadHistory();
  }

  function renderNextLeaders(done) {
    const grid = $('nextLeaders'); grid.replaceChildren();
    const remaining = MAIN_OFFICES.filter(o => !done.has(o));
    $('nextLeadersNote').textContent = remaining.length ? `You’ve scored ${MAIN_OFFICES.length - remaining.length} of your ${MAIN_OFFICES.length} main leaders. Each takes under a minute — your area is already filled in.` : 'You’ve scored all five of your main leaders. Asante sana!';
    for (const office of MAIN_OFFICES) {
      const b = document.createElement('button'); b.type = 'button'; b.className = 'next-leader' + (done.has(office) ? ' is-done' : '');
      const t = document.createElement('b'); t.textContent = officeName(office);
      const s = document.createElement('small'); s.textContent = done.has(office) ? '✓ Scored' : 'Score now →';
      b.append(t, s);
      b.addEventListener('click', () => { d.office = ''; selectOffice(office); $('leaderInput').value = ''; d.leader = ''; showStep('who'); $('leaderInput').focus(); });
      grid.append(b);
    }
  }

  async function loadHistory() {
    const target = $('scoreHistory');
    try {
      const response = await fetch('/api/voter/ratings', { credentials:'same-origin' });
      if (!response.ok) { target.textContent = 'Verify once to see your scores here.'; return; }
      const data = await response.json();
      if (!data.ratings.length) { target.textContent = `No scores yet for FY ${data.financialYear}.`; return; }
      target.replaceChildren();
      for (const rating of data.ratings) {
        const row = document.createElement('div'); row.className = 'history-row';
        const t = document.createElement('b'); t.textContent = `${officeName(rating.office)} · ${rating.leader}`;
        const avg = average(rating.scores);
        const m = document.createElement('span'); m.textContent = `${avg === null ? '' : `${avg.toFixed(1)}/10 · `}FY ${rating.fy}`;
        const tag = document.createElement('span'); tag.className = `tag ${rating.voteStatus === 'counted' ? 'green' : rating.voteStatus === 'excluded' ? 'red' : 'gold'}`;
        tag.textContent = rating.voteStatus === 'counted' ? 'Live on the scorecard' : rating.voteStatus === 'excluded' ? 'Excluded after review' : 'Held for a reviewer';
        row.append(t, m, tag);
        if (rating.voteStatus === 'pending_review') {
          const why = document.createElement('small'); why.className = 'history-why';
          why.textContent = rating.reviewReasons?.length ? `Why: ${rating.reviewReasons.join('; ')}.` : 'Waiting for the automatic checks.';
          row.append(why);
        }
        target.append(row);
      }
    } catch { target.textContent = 'Could not load your scores.'; }
  }

  /* Boot */
  (async () => {
    try { const r = await fetch('/api/voter/session', { credentials:'same-origin' }); if (r.ok) config = await r.json(); } catch {}
    if (config.demo) $('demoBanner').hidden = false;
    else if (config.providerName) $('consentText').textContent = `I agree to send my ID and phone number to ${config.providerName} to check I’m eligible. Cheki Kiongozi will not store these raw numbers.`;
    if (config.privacyUrl) { const a = document.createElement('a'); a.href = config.privacyUrl; a.target = '_blank'; a.rel = 'noopener noreferrer'; a.textContent = `${config.providerName} privacy information`; $('providerPrivacy').replaceChildren(a); }
    if (config.identityStatus === 'verified') $('verifyLead').textContent = 'You’re already verified in this browser.';
    if (config.home) applyHome(config.home);
    try { const r = await fetch('/api/method'); if (r.ok) bands = (await r.json()).letterBands; } catch {}
    try { const r = await fetch('/api/directory', { credentials:'same-origin' }); if (r.ok) { const data = await r.json(); leaderProfiles = (data.leaders || []).map(x => ({ office:x.office, leader:x.name, county:x.county, area:x.area })); refreshSuggestions(); } } catch {}
    loadHistory();
  })();

  const params = new URLSearchParams(location.search);
  if (params.get('office') && OFFICE_AREA[params.get('office')] && d.office !== params.get('office')) { d = { ...emptyDraft(), county:d.county, constituency:d.constituency, ward:d.ward }; d.office = params.get('office'); }
  if (params.get('leader') && !answeredCount(d)) { d.leader = params.get('leader'); $('leaderInput').value = d.leader; }
  if (params.get('county') && COUNTIES.includes(params.get('county'))) { d.county = params.get('county'); countySelect.value = d.county; }
  if (d.office) selectOffice(d.office);
  if (d.office && answeredCount(d)) {
    const note = $('resumeNote'); note.hidden = false;
    note.textContent = `Welcome back — your ${officeName(d.office)} answers are saved. Add the name and area to continue.`;
  }
  showStep('who');
})();
