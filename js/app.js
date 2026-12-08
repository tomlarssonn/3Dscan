/* Scan — capture app for photogrammetry on a ChArUco scale mat. */
(function () {
  'use strict';
  const VERSION = '0.1.1';
  const $ = s => document.querySelector(s);
  const root = document.documentElement;

  // ---------------------------------------------------------------- toast + errors on screen
  const toastEl = $('#toast');
  function toast(msg, o = {}) {
    toastEl.innerHTML = ''; toastEl.classList.toggle('err', !!o.err);
    toastEl.append(document.createTextNode(msg));
    if (o.action) {
      const b = document.createElement('button'); b.className = 'act'; b.type = 'button'; b.textContent = o.action;
      b.onclick = () => { hide(); o.onAction && o.onAction(); }; toastEl.append(b);
    }
    toastEl.classList.add('show'); clearTimeout(toastEl._h);
    const hide = () => { toastEl.classList.remove('show'); o.onClose && o.onClose(); o.onClose = null; };
    toastEl._h = setTimeout(hide, o.ms || 2200);
  }
  window.addEventListener('error', e => toast('Error: ' + e.message, { err: true, ms: 6000 }));
  window.addEventListener('unhandledrejection', e => toast('Error: ' + ((e.reason && e.reason.message) || e.reason), { err: true, ms: 6000 }));

  // ---------------------------------------------------------------- dark / light (always opens dark)
  root.classList.add('js');
  const modeBtns = document.querySelectorAll('.seg.mode button');
  function applyMode(m) {
    root.setAttribute('data-mode', m);
    modeBtns.forEach(b => b.setAttribute('aria-pressed', String(b.dataset.mode === m)));
    $('.seg.mode').dataset.on = m === 'light' ? '1' : '0';
    document.querySelector('meta[name=theme-color]').content = m === 'light' ? '#F2F5F9' : '#1B1B1B';
  }
  applyMode('dark');
  modeBtns.forEach(b => b.addEventListener('click', () => applyMode(b.dataset.mode)));

  // ---------------------------------------------------------------- custom dropdowns
  document.querySelectorAll('[data-dd]').forEach(dd => {
    const btn = dd.querySelector('.dd-btn'), list = dd.querySelector('.dd-list'), val = dd.querySelector('.dd-val');
    const opts = [...list.querySelectorAll('[role=option]')]; let act = -1;
    const setActive = i => { opts.forEach((o, j) => o.classList.toggle('active', j === i)); act = i;
      if (i >= 0) btn.setAttribute('aria-activedescendant', opts[i].id); else btn.removeAttribute('aria-activedescendant'); };
    const isOpen = () => dd.classList.contains('open');
    const open = () => { dd.classList.add('open'); btn.setAttribute('aria-expanded', 'true'); setActive(opts.findIndex(o => o.getAttribute('aria-selected') === 'true')); };
    const close = () => { dd.classList.remove('open'); btn.setAttribute('aria-expanded', 'false'); setActive(-1); };
    const choose = (i, silent) => { opts.forEach((o, j) => o.setAttribute('aria-selected', String(j === i)));
      val.textContent = opts[i].dataset.value; close(); if (!silent) { btn.focus(); dd.dispatchEvent(new CustomEvent('ddchange', { detail: opts[i].dataset.value })); } };
    dd._set = v => { const i = opts.findIndex(o => o.dataset.value === v); if (i >= 0) choose(i, true); };
    btn.addEventListener('click', () => isOpen() ? close() : open());
    opts.forEach((o, i) => { o.addEventListener('click', e => { e.stopPropagation(); choose(i); }); o.addEventListener('mousemove', () => { if (act !== i) setActive(i); }); });
    btn.addEventListener('keydown', e => {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); if (!isOpen()) { open(); return; } setActive((act + (e.key === 'ArrowDown' ? 1 : -1) + opts.length) % opts.length); }
      else if ((e.key === 'Enter' || e.key === ' ') && isOpen()) { e.preventDefault(); if (act >= 0) choose(act); }
      else if (e.key === 'Escape' && isOpen()) { e.preventDefault(); close(); }
      else if (e.key === 'Tab' && isOpen()) close();
    });
    document.addEventListener('click', e => { if (!dd.contains(e.target)) close(); });
  });

  // ---------------------------------------------------------------- scale mat settings
  const MAT_KEY = 'scan.mat.v1';
  let mat = { size: 'A4', mx: '', my: '' };
  try { Object.assign(mat, JSON.parse(localStorage.getItem(MAT_KEY) || '{}')); } catch (e) { /* ignore */ }
  const saveMat = () => { try { localStorage.setItem(MAT_KEY, JSON.stringify(mat)); } catch (e) { /* ignore */ } };
  const num = s => { const v = parseFloat(String(s).replace(',', '.').trim()); return isFinite(v) ? v : null; };
  function nominal() { const B = BOARDS[mat.size]; return { x: B.hbar, y: B.vbar }; }
  function checkBar(axis) {
    const inp = $('#m' + axis), box = $('#m' + axis + 'Box'), err = $('#m' + axis + 'Err');
    const v = inp.value.trim(), nom = nominal()[axis];
    inp.placeholder = nom.toFixed(1);
    let msg = '';
    if (v) {
      const n = num(v);
      if (n === null) msg = 'Enter a number, e.g. ' + nom.toFixed(1);
      else if (Math.abs(n / nom - 1) > 0.04) msg = `Expected about ${nom} mm. Measure the ${axis.toUpperCase()} bar from 0 to ${nom}`;
    }
    box.classList.toggle('invalid', !!msg); inp.setAttribute('aria-invalid', String(!!msg));
    err.hidden = !msg; err.querySelector('span').textContent = msg;
    return !msg;
  }
  $('#mx').value = mat.mx; $('#my').value = mat.my; $('#matDd')._set(mat.size);
  ['x', 'y'].forEach(a => $('#m' + a).addEventListener('input', () => { mat['m' + a] = $('#m' + a).value; saveMat(); checkBar(a); }));
  $('#matDd').addEventListener('ddchange', e => { mat.size = e.detail; saveMat(); checkBar('x'); checkBar('y'); });
  checkBar('x'); checkBar('y');
  function matInfo() {
    const ok = a => checkBar(a) && num(mat['m' + a]) !== null ? num(mat['m' + a]) : null;
    return { size: mat.size, measuredX: ok('x'), measuredY: ok('y') };
  }

  // ---------------------------------------------------------------- settings
  const SET_KEY = 'scan.settings.v1';
  let settings = { auto: true };
  try { Object.assign(settings, JSON.parse(localStorage.getItem(SET_KEY) || '{}')); } catch (e) { /* ignore */ }
  $('#setAuto').checked = settings.auto;
  $('#setAuto').addEventListener('change', () => { settings.auto = $('#setAuto').checked; try { localStorage.setItem(SET_KEY, JSON.stringify(settings)); } catch (e) { /* ignore */ } });

  // ---------------------------------------------------------------- scan list
  const fmtDate = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  const fmtMB = b => (b / 1048576).toLocaleString('en-GB', { maximumFractionDigits: b < 10485760 ? 1 : 0 }) + ' MB';
  const prepared = new Map();
  let thumbs = [];
  const pendingDelete = new Set();

  async function renderList() {
    const el = $('#scanList');
    thumbs.forEach(u => URL.revokeObjectURL(u)); thumbs = [];
    const scans = (await Store.listScans()).filter(s => !pendingDelete.has(s.id)).sort((a, b) => b.created - a.created);
    el.innerHTML = '';
    if (!scans.length) {
      el.innerHTML = '<div class="empty"><span>No scans yet. Print a scale mat, put an object on it and start your first scan.</span>' +
        '<button class="btn ghost boxed" type="button" id="emptyNew"><svg class="i"><use href="#i-camera"/></svg>Start a new scan</button></div>';
      $('#emptyNew').onclick = () => startCapture(null);
    }
    for (const s of scans) {
      const row = document.createElement('div'); row.className = 'row';
      const n = s.items.length;
      row.innerHTML = `<div class="thumb"></div><div class="txt"><b></b><small>${n} photo${n === 1 ? '' : 's'} · ${fmtMB(s.bytes)} · mat ${s.mat.size}${s.w ? ` · ${s.w}×${s.h}` : ''}</small></div>
        <div class="acts">
          <button class="btn ghost sm boxed ic" type="button" data-a="more" aria-label="Add more photos" title="Add more photos"><svg class="i"><use href="#i-camera"/></svg></button>
          <button class="btn primary sm boxed" type="button" data-a="exp"><svg class="i"><use href="#i-download"/></svg><span>Export zip</span></button>
          <button class="btn ghost sm boxed ic" type="button" data-a="del" aria-label="Delete scan" title="Delete scan"><svg class="i"><use href="#i-trash"/></svg></button>
        </div>`;
      row.querySelector('b').textContent = s.name; row.querySelector('b').title = s.name;
      const expBtn = row.querySelector('[data-a=exp]');
      if (prepared.has(s.id)) { expBtn.querySelector('span').textContent = 'Share zip'; expBtn.querySelector('use').setAttribute('href', '#i-share'); }
      if (!n) expBtn.disabled = true;
      row.querySelector('[data-a=more]').onclick = () => startCapture(s.id);
      expBtn.onclick = () => exportScan(s, expBtn);
      row.querySelector('[data-a=del]').onclick = () => deleteScan(s);
      el.append(row);
      if (n) Store.photos(s.id).then(ps => { const p = ps.sort((a, b) => a.idx - b.idx)[0]; if (p) { const u = URL.createObjectURL(p.data ? new Blob([p.data], { type: 'image/jpeg' }) : p.blob); thumbs.push(u); row.querySelector('.thumb').style.backgroundImage = `url(${u})`; } });
    }
    const est = await Store.estimate();
    $('#storeInfo').textContent = est && est.usage != null ? `${fmtMB(est.usage)} used on this phone` : '';
  }

  function deleteScan(s) {
    pendingDelete.add(s.id); prepared.delete(s.id); renderList();
    let undone = false;
    toast(`Deleted “${s.name}”`, { action: 'Undo', ms: 5000, onAction: () => { undone = true; pendingDelete.delete(s.id); renderList(); },
      onClose: () => { if (!undone) Store.deleteScan(s.id).then(() => { pendingDelete.delete(s.id); renderList(); }); } });
  }

  async function exportScan(s, btn) {
    const ready = prepared.get(s.id);
    if (ready) { await shareFile(ready); return; }
    const label = btn.querySelector('span'), w = btn.offsetWidth;
    btn.style.width = w + 'px'; btn.disabled = true; label.textContent = 'Preparing…';
    try {
      const ps = (await Store.photos(s.id)).sort((a, b) => a.idx - b.idx);
      // Read every photo into memory and check it. Safari can silently drop stored Blobs when they are
      // packed into a new file and shared, which produced zips without photos.
      const files = [], bad = [];
      for (let i = 0; i < ps.length; i++) {
        const p = ps[i];
        if (i % 4 === 0) { label.textContent = `Reading ${i + 1}/${ps.length}…`; await new Promise(r => setTimeout(r, 0)); }
        let u8 = null;
        try { u8 = p.data ? new Uint8Array(p.data) : new Uint8Array(await p.blob.arrayBuffer()); } catch (e) { u8 = null; }
        if (!u8 || u8.length !== p.size || Zip.crc32(u8) !== p.crc) { bad.push(p.name); continue; }
        files.push({ name: p.name, blob: u8, crc: p.crc, size: p.size });
      }
      if (!files.length) throw new Error('none of the photos could be read back from the phone storage. Please take this scan again (version 0.1.1 stores photos differently)');
      if (bad.length) toast(`${bad.length} photo${bad.length > 1 ? 's' : ''} could not be read and ${bad.length > 1 ? 'were' : 'was'} left out`, { err: true, ms: 5000 });
      const info = { app: 'Scan', version: VERSION, name: s.name, created: new Date(s.created).toISOString(),
        mat: s.mat, image: { width: s.w, height: s.h },
        photos: ps.map(p => ({ name: p.name, el: p.pose ? +p.pose.el.toFixed(1) : null, az: p.pose ? +p.pose.az.toFixed(1) : null, dist: p.pose ? Math.round(p.pose.dist) : null })) };
      const j = new TextEncoder().encode(JSON.stringify(info, null, 1));
      files.push({ name: 'scan.json', blob: new Blob([j]), crc: Zip.crc32(j), size: j.length });
      const d = new Date(s.created), pad = v => String(v).padStart(2, '0');
      const fname = `scan ${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}${pad(d.getMinutes())}.zip`;
      label.textContent = 'Packing…'; await new Promise(r => setTimeout(r, 0));
      const zipBlob = Zip.build(files, d);
      const expect = files.reduce((a, f) => a + f.size, 0);
      if (zipBlob.size < expect) throw new Error('the zip came out too small');
      const file = new File([zipBlob], fname, { type: 'application/zip' });
      prepared.set(s.id, file);
      toast(`Zip ready (${fmtMB(file.size)}). Tap Share zip to save it`);
    } catch (e) { toast('Could not prepare the zip: ' + e.message, { err: true, ms: 6000 }); }
    btn.disabled = false; btn.style.width = '';
    renderList();
  }

  async function shareFile(file) {
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      try { await navigator.share({ files: [file], title: file.name }); return; }
      catch (e) { if (e.name === 'AbortError') return; }
    }
    const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = file.name;
    document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  }

  // ---------------------------------------------------------------- coverage cells
  const BANDS = [{ lo: 15, hi: 30, n: 24 }, { lo: 30, hi: 50, n: 24 }, { lo: 50, hi: 70, n: 16 }, { lo: 70, hi: 90, n: 1 }];
  const TOTAL = BANDS.reduce((a, b) => a + b.n, 0);
  function cellOf(el, az) {
    if (el < BANDS[0].lo) return null;
    for (let i = 0; i < BANDS.length; i++) {
      const b = BANDS[i];
      if (el < b.hi || i === BANDS.length - 1) return i + '-' + (Math.floor(((az % 360) + 360) % 360 / (360 / b.n)) % b.n);
    }
    return null;
  }
  const domeR = el => 56 * (90 - Math.min(90, Math.max(BANDS[0].lo, el))) / (90 - BANDS[0].lo);
  function buildDome() {
    const svg = $('#dome'); let h = '';
    BANDS.forEach((b, i) => {
      const r0 = domeR(b.hi), r1 = domeR(b.lo);
      if (b.n === 1) { h += `<circle class="cell" data-c="${i}-0" r="${r1}"/>`; return; }
      for (let k = 0; k < b.n; k++) {
        const a0 = k * 2 * Math.PI / b.n, a1 = (k + 1) * 2 * Math.PI / b.n;
        const P = (r, a) => `${(r * Math.cos(a)).toFixed(2)} ${(-r * Math.sin(a)).toFixed(2)}`;
        h += `<path class="cell" data-c="${i}-${k}" d="M${P(r1, a0)}A${r1} ${r1} 0 0 0 ${P(r1, a1)}L${P(r0, a1)}A${r0} ${r0} 0 0 1 ${P(r0, a0)}Z"/>`;
      }
    });
    h += '<circle class="me-halo" id="meHalo" r="7" cx="0" cy="0" style="display:none"/><circle class="me" id="me" r="4" cx="0" cy="0" style="display:none"/>';
    svg.innerHTML = h;
  }
  buildDome();
  function paintDome(done, here, pose) {
    document.querySelectorAll('#dome .cell').forEach(c => { c.classList.toggle('done', done.has(c.dataset.c)); c.classList.toggle('here', c.dataset.c === here); });
    const me = $('#me'), halo = $('#meHalo');
    if (pose) {
      const r = domeR(pose.el), a = pose.az * Math.PI / 180, x = r * Math.cos(a), y = -r * Math.sin(a);
      [me, halo].forEach(e => { e.style.display = ''; e.setAttribute('cx', x.toFixed(1)); e.setAttribute('cy', y.toFixed(1)); });
    } else { me.style.display = 'none'; halo.style.display = 'none'; }
    $('#domeTxt').textContent = `${done.size} of ${TOTAL} angles`;
  }

  // ---------------------------------------------------------------- capture
  const vid = $('#vid'), ov = $('#ov'), cap = $('#cap');
  const proc = document.createElement('canvas'), pctx = proc.getContext('2d', { willReadFrequently: true });
  const full = document.createElement('canvas');
  const C = { scan: null, stream: null, on: false, mode: 'auto', busy: false, lastPose: null, still: 0, lap: [], lastShot: 0,
              wake: null, raf: 0, lastTick: 0, frozen: 0, lastTime: -1, markers: [], pose: null, fps: 0 };

  function setPill(text, kind) { const p = $('#capPill'); p.textContent = text; p.className = 'pill boxed' + (kind ? ' ' + kind : ''); }
  function setMode(m) {
    C.mode = m;
    $('#modeSeg').dataset.on = m === 'auto' ? '0' : '1';
    $('#modeSeg').querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.v === m)));
    $('#shutter').classList.toggle('auto', m === 'auto');
  }
  $('#modeSeg').querySelectorAll('button').forEach(b => b.addEventListener('click', () => setMode(b.dataset.v)));

  async function startCapture(scanId) {
    let scan = scanId ? await Store.getScan(scanId) : null;
    if (!scan) {
      const now = Date.now();
      scan = { id: now.toString(36), name: 'Scan ' + fmtDate.format(new Date(now)), created: now, mat: matInfo(), items: [], bytes: 0, next: 0, w: 0, h: 0 };
      await Store.putScan(scan);
    }
    prepared.delete(scan.id);
    C.scan = scan; C.on = true; C.still = 0; C.lap = []; C.lastPose = null; C.busy = false;
    setMode(settings.auto ? 'auto' : 'manual');
    cap.classList.add('on'); cap.setAttribute('aria-hidden', 'false'); document.body.style.overflow = 'hidden';
    $('#capErr').hidden = true; setPill('Starting camera…'); updateCount(); paintDome(doneCells(), null, null);
    Store.persist();
    await openCamera();
    wake();
    C.raf = requestAnimationFrame(loop);
  }

  async function openCamera() {
    stopStream();
    const tries = [
      { facingMode: { ideal: 'environment' }, width: { ideal: 4032 }, height: { ideal: 3024 } },
      { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1440 } },
      { facingMode: 'environment' }];
    let err;
    for (const v of tries) {
      try { C.stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: v }); break; } catch (e) { err = e; }
    }
    if (!C.stream) {
      $('#capErr').hidden = false;
      $('#capErrM').textContent = (err && err.name === 'NotAllowedError')
        ? 'Camera access was refused. Allow it in Settings → Safari → Camera (or for this app), then try again.'
        : 'The camera could not be started (' + (err ? err.name : 'unknown') + ').';
      setPill('No camera', 'warn'); return;
    }
    vid.srcObject = C.stream;
    try { await vid.play(); } catch (e) { /* autoplay with muted+playsinline is allowed */ }
  }
  function stopStream() { if (C.stream) { C.stream.getTracks().forEach(t => t.stop()); C.stream = null; } vid.srcObject = null; }
  async function wake() { try { if (navigator.wakeLock) C.wake = await navigator.wakeLock.request('screen'); } catch (e) { /* not critical */ } }

  async function stopCapture() {
    C.on = false; cancelAnimationFrame(C.raf);
    while (C.busy) await new Promise(r => setTimeout(r, 50));
    stopStream();
    try { C.wake && C.wake.release(); } catch (e) { /* ignore */ } C.wake = null;
    cap.classList.remove('on'); cap.setAttribute('aria-hidden', 'true'); document.body.style.overflow = '';
    const s = C.scan; C.scan = null;
    if (s && !s.items.length) await Store.deleteScan(s.id);
    else if (s) toast(`${s.name} saved · ${s.items.length} photos`);
    renderList();
  }
  $('#capDone').addEventListener('click', stopCapture);

  document.addEventListener('visibilitychange', () => {
    if (!C.on) return;
    if (document.visibilityState === 'visible') { if (!C.stream || C.stream.getVideoTracks().some(t => t.readyState === 'ended')) openCamera(); wake(); }
  });

  const doneCells = () => new Set(C.scan ? C.scan.items.map(i => i.cell).filter(Boolean) : []);
  function updateCount() { const n = C.scan ? C.scan.items.length : 0; $('#capCount').textContent = `${n} photo${n === 1 ? '' : 's'}`; $('#capUndo').disabled = !n; }

  function sharpness(g, w, h) {
    let s = 0, n = 0;
    const x0 = Math.floor(w * 0.2), x1 = Math.floor(w * 0.8), y0 = Math.floor(h * 0.2), y1 = Math.floor(h * 0.8);
    for (let y = y0; y < y1; y += 2) for (let x = x0; x < x1; x += 2) {
      const i = y * w + x; s += Math.abs(4 * g[i] - g[i - 1] - g[i + 1] - g[i - w] - g[i + w]); n++;
    }
    return s / n;
  }

  function loop(ts) {
    if (!C.on) return;
    C.raf = requestAnimationFrame(loop);
    if (ts - C.lastTick < 110 || C.busy) return;
    C.lastTick = ts;
    const vw = vid.videoWidth, vh = vid.videoHeight;
    if (!vw || vid.readyState < 2) return;
    // frozen-frame watchdog (iOS can stop delivering frames)
    if (vid.currentTime === C.lastTime) { if (++C.frozen > 25) { C.frozen = 0; openCamera(); } return; }
    C.frozen = 0; C.lastTime = vid.currentTime;

    const k = 960 / Math.max(vw, vh), pw = Math.round(vw * k), ph = Math.round(vh * k);
    if (proc.width !== pw || proc.height !== ph) { proc.width = pw; proc.height = ph; }
    pctx.drawImage(vid, 0, 0, pw, ph);
    const d = pctx.getImageData(0, 0, pw, ph).data, g = new Uint8Array(pw * ph);
    for (let i = 0, j = 0; i < g.length; i++, j += 4) g[i] = (d[j] * 77 + d[j + 1] * 150 + d[j + 2] * 29) >> 8;
    const lap = sharpness(g, pw, ph);
    C.lap.push(lap); if (C.lap.length > 30) C.lap.shift();
    const ref = C.lap.slice().sort((a, b) => a - b)[Math.floor(C.lap.length * 0.85)] || lap;
    const sharp = lap >= 0.72 * ref;
    const markers = Aruco.detect(g, pw, ph, MARKER_CODES);
    const pose = Aruco.matPose(markers, BOARDS, pw, ph, 0.75 * Math.max(pw, ph));
    if (pose && C.lastPose) {
      const m = Math.hypot(pose.cam[0] - C.lastPose.cam[0], pose.cam[1] - C.lastPose.cam[1], pose.cam[2] - C.lastPose.cam[2]);
      C.still = m < Math.max(5, pose.dist * 0.015) ? C.still + 1 : 0;
    } else C.still = 0;
    C.lastPose = pose;
    drawOverlay(markers, vw / pw, vw, vh);
    $('#capInfo').textContent = `${vw}×${vh}${pose ? ` · ${Math.round(pose.dist)} mm · ${Math.round(pose.el)}°` : ''}`;

    const s = C.scan, done = doneCells();
    const cell = pose ? cellOf(pose.el, pose.az) : null;
    paintDome(done, cell, pose);
    const wrongWay = s.w && (vw !== s.w || vh !== s.h);
    let ready = false;
    if (wrongWay) setPill(s.h > s.w ? 'Turn the phone back to portrait' : 'Turn the phone back to landscape', 'warn');
    else if (!pose) setPill(markers.length ? 'Show more of the mat' : 'Point the camera at the mat');
    else if (pose.el < BANDS[0].lo) setPill('Too low, raise the phone a little', 'warn');
    else if (pose.dist > 1000) setPill('Move closer', 'warn');
    else if (pose.dist < 120) setPill('Too close, move back', 'warn');
    else if (C.mode === 'auto' && done.has(cell)) setPill('Angle done, move on');
    else if (C.still < 2) setPill('Hold still', 'ok');
    else if (!sharp) setPill('Blurry, hold still', 'warn');
    else { ready = true; setPill(C.mode === 'auto' ? 'Taking photo' : 'Ready', 'ok'); }
    if (ready && C.mode === 'auto' && ts - C.lastShot > 700) shoot(pose, cell);
  }

  function drawOverlay(markers, k, vw, vh) {
    const dpr = window.devicePixelRatio || 1, W = ov.clientWidth, H = ov.clientHeight;
    if (ov.width !== Math.round(W * dpr) || ov.height !== Math.round(H * dpr)) { ov.width = Math.round(W * dpr); ov.height = Math.round(H * dpr); }
    const c = ov.getContext('2d'); c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, W, H);
    const s = Math.min(W / vw, H / vh), ox = (W - vw * s) / 2, oy = (H - vh * s) / 2;
    c.strokeStyle = '#79B8F7'; c.lineWidth = 2; c.lineJoin = 'round';
    for (const m of markers) {
      c.beginPath();
      m.corners.forEach((p, i) => { const x = ox + p[0] * k * s, y = oy + p[1] * k * s; i ? c.lineTo(x, y) : c.moveTo(x, y); });
      c.closePath(); c.stroke();
    }
  }

  async function shoot(pose, cell) {
    const s = C.scan; if (!s || C.busy) return;
    const vw = vid.videoWidth, vh = vid.videoHeight;
    if (s.w && (vw !== s.w || vh !== s.h)) { toast('Hold the phone the same way as for the first photo', { err: true }); return; }
    C.busy = true; C.lastShot = performance.now();
    const fl = $('#flash'); fl.classList.remove('go'); void fl.offsetWidth; fl.classList.add('go');
    try {
      full.width = vw; full.height = vh;
      full.getContext('2d').drawImage(vid, 0, 0, vw, vh);
      const blob = await new Promise((res, rej) => full.toBlob(b => b ? res(b) : rej(new Error('JPEG encoding failed')), 'image/jpeg', 0.92));
      const u8 = new Uint8Array(await blob.arrayBuffer());
      const idx = s.next, name = `IMG_${String(idx).padStart(3, '0')}.jpg`, key = s.id + '-' + idx;
      // store the bytes (ArrayBuffer), not the Blob: Safari can lose Blobs kept in IndexedDB
      const photo = { key, scanId: s.id, idx, name, data: u8.buffer, crc: Zip.crc32(u8), size: u8.length,
        pose: pose ? { el: pose.el, az: pose.az, dist: pose.dist } : null, cell: cell || null, t: Date.now() };
      if (!s.w) { s.w = vw; s.h = vh; }
      s.next = idx + 1; s.items.push({ key, cell: cell || null, size: u8.length }); s.bytes += u8.length;
      await Store.addPhoto(s, photo);
      updateCount();
      setPill(`Photo ${s.items.length} saved`, 'success');
    } catch (e) {
      toast('Photo not saved: ' + e.message + (e.name === 'QuotaExceededError' ? ' (phone storage full)' : ''), { err: true, ms: 6000 });
      setMode('manual');
    }
    C.busy = false; C.still = 0;
  }
  $('#shutter').addEventListener('click', () => {
    if (!C.on) return;
    const pose = C.lastPose;
    shoot(pose, pose ? cellOf(pose.el, pose.az) : null);
  });
  $('#capUndo').addEventListener('click', async () => {
    const s = C.scan; if (!s || !s.items.length || C.busy) return;
    const it = s.items.pop(); s.bytes -= it.size;
    await Store.deletePhoto(s, it.key); updateCount();
    toast('Last photo deleted');
  });

  // ---------------------------------------------------------------- start, version, updates
  $('#newScan').addEventListener('click', () => startCapture(null));
  $('#ver').textContent = 'Version ' + VERSION;
  $('#verInfo').textContent = VERSION;

  async function checkUpdate(manual) {
    try {
      const r = await fetch('version.json', { cache: 'no-store' });
      const v = (await r.json()).version;
      if (v && v !== VERSION) { $('#updNotice').hidden = false; return true; }
      if (manual) toast('You have the latest version');
    } catch (e) { if (manual) toast('Could not check for updates (offline?)', { err: true }); }
    return false;
  }
  async function updateNow() {
    try {
      if (navigator.serviceWorker) for (const r of await navigator.serviceWorker.getRegistrations()) await r.unregister();
      if (window.caches) for (const k of await caches.keys()) await caches.delete(k);
    } catch (e) { /* ignore */ }
    location.replace(location.pathname + '?v=' + Date.now());
  }
  if (location.search.includes('v=')) history.replaceState(null, '', location.pathname);
  $('#updNow').addEventListener('click', updateNow);
  $('#checkUpd').addEventListener('click', () => checkUpdate(true));
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && !C.on) checkUpdate(false); });
  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
  checkUpdate(false);
  renderList();

  // test hooks
  window.__scan = { C, cellOf, startCapture, stopCapture, renderList, exportScan };
})();
