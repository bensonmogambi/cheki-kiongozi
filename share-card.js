// Cheki Kiongozi · shareable scorecard images.
// CKShare.open(card) shows a modal with a live preview in three sizes and buttons to
// download, share (phones), post on X or send on WhatsApp.
// card = { kind:'public'|'personal', leader, office, area, county, fy, score, letter,
//          voteCount, categories:{key:score}, focus:[keys], demo:boolean }
(() => {
  'use strict';
  const LABELS = { roads:'Roads & transport', water:'Water & sanitation', health:'Health', education:'Education & bursaries', jobs:'Jobs & youth', corruption:'Integrity', availability:'Availability' };
  const ORDER = ['roads', 'water', 'health', 'education', 'jobs', 'corruption', 'availability'];
  const OFFICE_SHORT = { 'Woman Representative':'Woman Rep', 'NG-CDF Fund Manager':'NG-CDF Manager' };
  const FORMATS = {
    post:{ w:1080, h:1350, label:'Post', hint:'X · Instagram · Facebook' },
    wide:{ w:1600, h:900, label:'Wide', hint:'X / Twitter timeline' },
    story:{ w:1080, h:1920, label:'Story', hint:'WhatsApp · TikTok · IG Story' }
  };
  const C = { bg:'#0a0a0b', panel:'#15181c', line:'#262a31', white:'#ffffff', soft:'#cbd5e1', faint:'#8b96a3', sky:'#38bdf8', skyDeep:'#0284c7', track:'#22272e', warn:'#fab219' };
  const shortOffice = o => OFFICE_SHORT[o] || o;
  const cleanName = n => String(n || '').replace(/^DEMO ONLY — /, '');
  const tag = s => String(s || '').replace(/[^A-Za-z0-9]/g, '');

  function roundRect(ctx, x, y, w, h, r) { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }
  function wrap(ctx, text, maxW, maxLines) {
    const words = text.split(' '), lines = []; let line = '';
    for (const w of words) { const t = line ? `${line} ${w}` : w; if (ctx.measureText(t).width > maxW && line) { lines.push(line); line = w; } else line = t; }
    if (line) lines.push(line);
    if (lines.length > maxLines) { lines.length = maxLines; let last = lines[maxLines - 1]; while (ctx.measureText(`${last}…`).width > maxW && last.length) last = last.slice(0, -1); lines[maxLines - 1] = `${last}…`; }
    return lines;
  }
  function drawMark(ctx, x, y, s) {
    ctx.save(); ctx.translate(x, y); ctx.scale(s / 64, s / 64);
    roundRect(ctx, 0, 0, 64, 64, 16); ctx.fillStyle = '#000'; ctx.fill();
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.strokeStyle = C.sky; ctx.lineWidth = 6; ctx.beginPath(); ctx.arc(28, 28, 15, 0, Math.PI * 2); ctx.stroke();
    ctx.lineWidth = 7; ctx.beginPath(); ctx.moveTo(39.5, 39.5); ctx.lineTo(50, 50); ctx.stroke();
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 4.5; ctx.beginPath(); ctx.moveTo(21, 28.5); ctx.lineTo(26, 33.5); ctx.lineTo(35.5, 23.5); ctx.stroke();
    ctx.restore();
  }

  function render(card, format) {
    const { w, h } = FORMATS[format];
    const canvas = document.createElement('canvas'); canvas.width = w; canvas.height = h;
    const ctx = canvas.getContext('2d');
    const wide = format === 'wide', story = format === 'story';
    const pad = wide ? 80 : 84;
    const display = s => `800 ${s}px Sora, "Segoe UI", sans-serif`;
    const body = (s, wt = 600) => `${wt} ${s}px "DM Sans", "Segoe UI", sans-serif`;

    // Background
    ctx.fillStyle = C.bg; ctx.fillRect(0, 0, w, h);
    const glow = ctx.createRadialGradient(w * 0.85, h * 0.08, 10, w * 0.85, h * 0.08, Math.max(w, h) * 0.7);
    glow.addColorStop(0, 'rgba(56,189,248,0.30)'); glow.addColorStop(1, 'rgba(56,189,248,0)');
    ctx.fillStyle = glow; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = C.sky; ctx.fillRect(0, h - 12, w, 12);

    // Header
    drawMark(ctx, pad, pad - 6, wide ? 64 : 72);
    ctx.fillStyle = C.white; ctx.font = display(wide ? 30 : 34); ctx.textBaseline = 'top';
    ctx.fillText('CHEKI KIONGOZI', pad + (wide ? 84 : 92), pad + 2);
    ctx.fillStyle = C.sky; ctx.font = body(wide ? 20 : 22, 700);
    const kicker = `${card.kind === 'personal' ? 'MY SCORE' : 'PEOPLE’S SCORECARD'} · FY ${card.fy || ''}`;
    ctx.fillText(kicker, pad + (wide ? 84 : 92), pad + (wide ? 40 : 44));
    if (card.demo) { ctx.font = body(20, 800); const t = 'DEMO DATA'; const tw = ctx.measureText(t).width + 28; roundRect(ctx, w - pad - tw, pad, tw, 40, 20); ctx.fillStyle = C.warn; ctx.fill(); ctx.fillStyle = '#000'; ctx.fillText(t, w - pad - tw + 14, pad + 10); }

    // Layout regions
    const leftW = wide ? 640 : w - pad * 2;
    let y = pad + (wide ? 130 : 160);

    // Leader name
    ctx.fillStyle = C.white; ctx.font = display(wide ? 58 : story ? 76 : 70);
    const nameLines = wrap(ctx, cleanName(card.leader), leftW, 2);
    for (const line of nameLines) { ctx.fillText(line, pad, y); y += wide ? 68 : story ? 88 : 80; }
    ctx.fillStyle = C.soft; ctx.font = body(wide ? 26 : 30, 600);
    ctx.fillText([shortOffice(card.office), card.area, card.county && card.area !== `${card.county} County` && card.area !== card.county ? card.county : ''].filter(Boolean).join(' · '), pad, y + 6);
    y += wide ? 70 : 90;

    // Grade block
    const tile = wide ? 210 : story ? 300 : 190;
    roundRect(ctx, pad, y, tile, tile, 36); ctx.fillStyle = C.panel; ctx.fill(); ctx.strokeStyle = C.sky; ctx.lineWidth = 4; ctx.stroke();
    ctx.fillStyle = C.sky; ctx.font = display(tile * 0.6); ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(card.letter || (card.score != null ? card.score.toFixed(1) : '–'), pad + tile / 2, y + tile / 2 + 6);
    ctx.textAlign = 'left'; ctx.textBaseline = 'top';
    const gx = pad + tile + 40;
    const scoreSize = wide ? 84 : story ? 120 : 92;
    ctx.fillStyle = C.white; ctx.font = display(scoreSize);
    ctx.fillText(card.score != null ? card.score.toFixed(1) : '–', gx, y + (wide ? 18 : 14));
    const sw = ctx.measureText(card.score != null ? card.score.toFixed(1) : '–').width;
    ctx.fillStyle = C.faint; ctx.font = display(wide ? 40 : 44); ctx.fillText('/10', gx + sw + 10, y + (wide ? 50 : story ? 82 : 54));
    ctx.fillStyle = C.soft; ctx.font = body(wide ? 26 : 30, 600);
    const basis = card.kind === 'personal' ? 'My score as a resident' : `From ${card.voteCount} verified resident${card.voteCount === 1 ? '' : 's'}`;
    ctx.fillText(basis, gx, y + tile - (wide ? 52 : 50));
    y += tile + (wide ? 0 : story ? 80 : 50);

    // Footer position, and the focus line (left column on wide cards, above the footer otherwise).
    const footY = h - (wide ? 150 : story ? 250 : 190);
    const hasFocus = card.focus && card.focus.length && card.kind !== 'personal';
    const focusText = hasFocus ? `▲ Residents want focus on: ${card.focus.slice(0, 2).map(k => LABELS[k]).join(' & ')}` : '';
    if (hasFocus) {
      ctx.fillStyle = C.warn; ctx.font = body(wide ? 26 : 28, 800);
      if (wide) { let fy = y + 44; for (const line of wrap(ctx, focusText, leftW, 2)) { ctx.fillText(line, pad, fy); fy += 36; } }
      else ctx.fillText(focusText, pad, footY - 58);
    }

    // Category bars, spaced to fit the room left.
    const cats = ORDER.filter(k => card.categories && card.categories[k] != null);
    const bx = wide ? 780 : pad, bw = wide ? w - 780 - pad : w - pad * 2;
    let by = wide ? pad + 130 : y;
    const barsBottom = wide ? footY - 30 : footY - (hasFocus ? 90 : 36);
    const headH = wide ? 44 : 52;
    const rowH = Math.min(wide ? 74 : story ? 104 : 84, (barsBottom - by - headH) / Math.max(cats.length, 1));
    const labelW = wide ? 300 : 370;
    const focus = new Set((card.focus || []).slice(0, 2));
    ctx.font = body(wide ? 20 : 22, 800); ctx.fillStyle = C.faint;
    ctx.fillText(card.kind === 'personal' ? 'HOW I RATED THEM' : 'HOW RESIDENTS RATE THEM', bx, by); by += wide ? 44 : 52;
    for (const k of cats) {
      const v = card.categories[k];
      ctx.fillStyle = C.white; ctx.font = body(wide ? 24 : 28, 600); ctx.fillText(LABELS[k], bx, by + 6);
      const tx = bx + labelW, tw = bw - labelW - 90, th = wide ? 16 : 20, ty = by + (wide ? 12 : 14);
      roundRect(ctx, tx, ty, tw, th, th / 2); ctx.fillStyle = C.track; ctx.fill();
      roundRect(ctx, tx, ty, Math.max(th, tw * v / 10), th, th / 2); ctx.fillStyle = focus.has(k) ? C.warn : C.sky; ctx.fill();
      ctx.fillStyle = C.white; ctx.font = display(wide ? 28 : 32); ctx.textAlign = 'right'; ctx.fillText(v.toFixed(1), bx + bw, by + 2); ctx.textAlign = 'left';
      by += rowH;
    }

    // Call to action
    ctx.fillStyle = C.line; ctx.fillRect(pad, footY, w - pad * 2, 2);
    ctx.fillStyle = C.white; ctx.font = display(wide ? 30 : 36);
    ctx.fillText('How is YOUR leader doing?', pad, footY + (wide ? 26 : 34));
    ctx.fillStyle = C.sky; ctx.font = body(wide ? 24 : 28, 700);
    ctx.fillText(`Score them in 60 seconds · ${location.host}/vote`, pad, footY + (wide ? 70 : 86));
    ctx.fillStyle = C.faint; ctx.font = body(wide ? 22 : 24, 700);
    const tags = ['#ChekiKiongozi', card.county ? `#${tag(card.county)}` : '', `#${tag(shortOffice(card.office))}Scorecard`].filter(Boolean).join('  ');
    ctx.fillText(tags, pad, footY + (wide ? 106 : 128));
    return canvas;
  }

  function shareText(card) {
    const name = cleanName(card.leader), office = shortOffice(card.office);
    const grade = `${card.letter ? `${card.letter} · ` : ''}${card.score != null ? card.score.toFixed(1) : '–'}/10`;
    const focus = card.focus && card.focus.length ? ` Residents want focus on ${card.focus.slice(0, 2).map(k => LABELS[k]).join(' & ')}.` : '';
    return card.kind === 'personal'
      ? `I just scored my ${office}, ${name}: ${grade}. How is your leader doing?`
      : `${name} (${office}, ${card.area}) scores ${grade} from ${card.voteCount} residents on Cheki Kiongozi.${focus} Score your leaders:`;
  }

  /* ---------------- modal ---------------- */
  let modal, current = { card:null, format:'post', blob:null, url:null };
  function ensureModal() {
    if (modal) return modal;
    modal = document.createElement('div');
    modal.className = 'share-modal'; modal.hidden = true;
    modal.innerHTML = `
      <div class="share-dialog" role="dialog" aria-modal="true" aria-labelledby="shareTitle">
        <button type="button" class="share-close" aria-label="Close">×</button>
        <div class="share-preview"><img alt="Scorecard image preview" id="sharePreview"></div>
        <div class="share-side">
          <span class="kicker">SHARE THIS SCORECARD</span>
          <h2 id="shareTitle">Post it. Get people talking.</h2>
          <div class="share-formats" role="radiogroup" aria-label="Image size"></div>
          <div class="share-actions">
            <button type="button" class="btn share-native" hidden>Share image…</button>
            <a class="btn share-download" download="cheki-kiongozi-scorecard.png" href="#">Download image</a>
            <a class="btn secondary share-x" target="_blank" rel="noopener noreferrer" href="#">Post on X</a>
            <a class="btn secondary share-wa" target="_blank" rel="noopener noreferrer" href="#">WhatsApp</a>
          </div>
          <label class="share-caption-label" for="shareCaption">Caption</label>
          <textarea id="shareCaption" class="share-caption" rows="4" readonly></textarea>
          <button type="button" class="btn secondary share-copy">Copy caption</button>
          <p class="share-tip">Tip: download the image, then attach it to your post with the caption.</p>
        </div>
      </div>`;
    document.body.append(modal);
    const formats = modal.querySelector('.share-formats');
    for (const [key, f] of Object.entries(FORMATS)) {
      const b = document.createElement('button'); b.type = 'button'; b.className = 'share-format'; b.dataset.format = key; b.setAttribute('role', 'radio');
      b.innerHTML = `<b>${f.label}</b><small>${f.hint}</small>`;
      b.addEventListener('click', () => draw(key)); formats.append(b);
    }
    modal.querySelector('.share-close').addEventListener('click', close);
    modal.addEventListener('click', e => { if (e.target === modal) close(); });
    document.addEventListener('keydown', e => { if (e.key === 'Escape' && !modal.hidden) close(); });
    modal.querySelector('.share-copy').addEventListener('click', async e => {
      const area = modal.querySelector('.share-caption');
      try { await navigator.clipboard.writeText(area.value); e.target.textContent = 'Copied ✓'; } catch { area.select(); e.target.textContent = 'Press Ctrl+C to copy'; }
      setTimeout(() => { e.target.textContent = 'Copy caption'; }, 1800);
    });
    modal.querySelector('.share-native').addEventListener('click', async () => {
      if (!current.blob) return;
      const file = new File([current.blob], 'cheki-kiongozi-scorecard.png', { type:'image/png' });
      try { await navigator.share({ files:[file], text:modal.querySelector('.share-caption').value }); } catch {}
    });
    return modal;
  }
  function close() { modal.hidden = true; document.body.style.overflow = ''; }
  async function draw(format) {
    current.format = format;
    modal.querySelectorAll('.share-format').forEach(b => { const on = b.dataset.format === format; b.classList.toggle('is-on', on); b.setAttribute('aria-checked', String(on)); });
    const canvas = render(current.card, format);
    const blob = await new Promise(r => canvas.toBlob(r, 'image/png'));
    if (current.url) URL.revokeObjectURL(current.url);
    current.blob = blob; current.url = URL.createObjectURL(blob);
    const img = modal.querySelector('#sharePreview'); img.src = current.url;
    img.parentElement.dataset.format = format;
    const dl = modal.querySelector('.share-download'); dl.href = current.url;
    dl.download = `cheki-kiongozi-${tag(cleanName(current.card.leader)).toLowerCase() || 'scorecard'}-${format}.png`;
    const nativeOk = navigator.canShare && navigator.canShare({ files:[new File([blob], 'x.png', { type:'image/png' })] });
    modal.querySelector('.share-native').hidden = !nativeOk;
  }
  async function open(card) {
    ensureModal();
    current.card = card;
    const text = shareText(card), url = `${location.origin}/vote`;
    const hashtags = ['ChekiKiongozi', tag(card.county)].filter(Boolean).join(',');
    modal.querySelector('.share-caption').value = `${text} ${url} #ChekiKiongozi${card.county ? ` #${tag(card.county)}` : ''}`;
    modal.querySelector('.share-x').href = `https://x.com/intent/tweet?text=${encodeURIComponent(text)}&url=${encodeURIComponent(url)}&hashtags=${encodeURIComponent(hashtags)}`;
    modal.querySelector('.share-wa').href = `https://wa.me/?text=${encodeURIComponent(`${text} ${url}`)}`;
    modal.hidden = false; document.body.style.overflow = 'hidden';
    try { await Promise.all([document.fonts.load('800 60px Sora'), document.fonts.load('600 30px "DM Sans"'), document.fonts.load('700 30px "DM Sans"'), document.fonts.load('800 30px "DM Sans"')]); } catch {}
    await draw(current.format);
    modal.querySelector('.share-close').focus();
  }
  window.CKShare = { open, render, FORMATS };
})();
