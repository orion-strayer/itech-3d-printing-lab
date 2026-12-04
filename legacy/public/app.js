'use strict';

// ---------- tiny helpers ----------

const $app = document.getElementById('app');

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// Escaped text with URLs turned into links.
const richText = (s) => esc(s).replace(/https?:\/\/[^\s<]+/g, (u) => `<a href="${u}" target="_blank" rel="noopener">${u}</a>`);

const fmtDate = (iso) => new Date(iso).toLocaleString(undefined, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' });
const fmtDay = (iso) => new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });

function fmtSize(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 ** 2) return `${(bytes / 1024).toFixed(0)} KB`;
  if (bytes < 1024 ** 3) return `${(bytes / 1024 ** 2).toFixed(1)} MB`;
  return `${(bytes / 1024 ** 3).toFixed(2)} GB`;
}

const KINDS = {
  note: { label: 'Note', hint: 'Observation or general note' },
  tried: { label: 'Tried', hint: 'Something you did / changed' },
  result: { label: 'Result', hint: 'What happened after' },
  fix: { label: 'Fix', hint: 'What solved it' },
};

function toast(msg, isError = false) {
  const t = document.getElementById('toast');
  t.textContent = msg;
  t.className = 'show' + (isError ? ' error' : '');
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => (t.className = ''), isError ? 5000 : 2500);
}

async function api(method, url, body) {
  const res = await fetch('/api' + url, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : {},
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
  return data;
}

// Upload one file with progress; resolves to attachment metadata.
function uploadFile(file, onProgress) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', '/api/upload');
    xhr.setRequestHeader('X-Filename', encodeURIComponent(file.name || 'capture'));
    xhr.setRequestHeader('Content-Type', file.type || 'application/octet-stream');
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress(e.loaded / e.total);
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) resolve(JSON.parse(xhr.responseText));
      else reject(new Error(`Upload failed for ${file.name} (${xhr.status})`));
    };
    xhr.onerror = () => reject(new Error(`Upload failed for ${file.name} — connection lost`));
    xhr.send(file);
  });
}

const draftKey = (issueId) => `draft:${issueId}`;
function getDraft(issueId) { try { return localStorage.getItem(draftKey(issueId)) || ''; } catch { return ''; } }
function setDraft(issueId, v) { try { v ? localStorage.setItem(draftKey(issueId), v) : localStorage.removeItem(draftKey(issueId)); } catch {} }

// ---------- routing ----------

async function route() {
  const [, view, id] = location.hash.split('/');
  try {
    if (view === 'printer' && id) await renderPrinter(id);
    else if (view === 'issue' && id) await renderIssue(id);
    else await renderHome();
  } catch (err) {
    $app.innerHTML = `<div class="card"><h2>Something went wrong</h2><p>${esc(err.message)}</p><p><a href="#/">Back to all printers</a></p></div>`;
  }
}
window.addEventListener('hashchange', () => { route(); window.scrollTo(0, 0); });
route();

// ---------- home: all printers ----------

async function renderHome() {
  const printers = await api('GET', '/printers');
  document.title = 'Print Lab Log';
  $app.innerHTML = `
    <div class="page-head">
      <h1>Printers</h1>
    </div>
    ${printers.length ? '' : '<p class="muted">No printers yet. Add your first one below.</p>'}
    <div class="grid">
      ${printers.map((p) => `
        <a class="card printer-card" href="#/printer/${p.id}">
          <div class="row-between">
            <h2>${esc(p.name)}</h2>
            ${p.openIssues ? `<span class="badge open">${p.openIssues} open</span>` : '<span class="badge ok">OK</span>'}
          </div>
          <p class="muted">${esc([p.model, p.location].filter(Boolean).join(' · ')) || '&nbsp;'}</p>
          <p class="small muted">${p.totalIssues} issue${p.totalIssues === 1 ? '' : 's'} logged · last activity ${fmtDay(p.lastActivity)}</p>
        </a>`).join('')}
    </div>
    <details class="card add-box" ${printers.length ? '' : 'open'}>
      <summary>+ Add a printer</summary>
      <form id="add-printer" class="stack">
        <label>Name <input name="name" required placeholder="e.g. Creality 2" autocomplete="off"></label>
        <label>Model <input name="model" placeholder="e.g. Ender 3 V2" autocomplete="off"></label>
        <label>Location <input name="location" placeholder="e.g. Back bench" autocomplete="off"></label>
        <label>Notes <textarea name="notes" rows="2" placeholder="Serial number, mods, nozzle size…"></textarea></label>
        <button class="btn primary">Add printer</button>
      </form>
    </details>`;

  document.getElementById('add-printer').onsubmit = async (e) => {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.target));
    try {
      const p = await api('POST', '/printers', f);
      location.hash = `#/printer/${p.id}`;
    } catch (err) { toast(err.message, true); }
  };
}

// ---------- printer page ----------

async function renderPrinter(id) {
  const { printer: p, issues } = await api('GET', `/printers/${id}`);
  document.title = `${p.name} · Print Lab Log`;
  const open = issues.filter((i) => i.status === 'open');
  const resolved = issues.filter((i) => i.status !== 'open');
  const issueRow = (i) => `
    <a class="list-row" href="#/issue/${i.id}">
      <div>
        <div class="row-title">${esc(i.title)}</div>
        <div class="small muted">Opened ${fmtDay(i.createdAt)}${i.resolvedAt ? ` · resolved ${fmtDay(i.resolvedAt)}` : ''} · ${i.entryCount} log entr${i.entryCount === 1 ? 'y' : 'ies'}${i.attachmentCount ? ` · ${i.attachmentCount} file${i.attachmentCount === 1 ? '' : 's'}` : ''}</div>
      </div>
      <span class="badge ${i.status === 'open' ? 'open' : 'ok'}">${i.status === 'open' ? 'Open' : 'Resolved'}</span>
    </a>`;

  $app.innerHTML = `
    <nav class="crumbs"><a href="#/">All printers</a> ›</nav>
    <div class="card">
      <div class="row-between">
        <h1>${esc(p.name)}</h1>
        <button class="btn small" id="edit-printer-btn">Edit</button>
      </div>
      <p class="muted">${esc([p.model, p.location].filter(Boolean).join(' · '))}</p>
      ${p.notes ? `<p class="prewrap">${richText(p.notes)}</p>` : ''}
      <form id="edit-printer" class="stack" hidden>
        <label>Name <input name="name" required value="${esc(p.name)}"></label>
        <label>Model <input name="model" value="${esc(p.model)}"></label>
        <label>Location <input name="location" value="${esc(p.location)}"></label>
        <label>Notes <textarea name="notes" rows="3">${esc(p.notes)}</textarea></label>
        <div class="row"><button class="btn primary">Save</button><button type="button" class="btn" id="cancel-edit">Cancel</button></div>
      </form>
    </div>

    <details class="card add-box" id="new-issue-box">
      <summary>+ Start a new troubleshooting issue</summary>
      <form id="new-issue" class="stack">
        <label>What's wrong? <input name="title" required placeholder="e.g. Loud buzzing when print starts" autocomplete="off"></label>
        <label>Details <textarea name="description" rows="3" placeholder="When does it happen? What were you printing? Anything change recently?"></textarea></label>
        <button class="btn primary">Create issue</button>
      </form>
    </details>

    <h2 class="section">Open issues (${open.length})</h2>
    <div class="card list">${open.length ? open.map(issueRow).join('') : '<p class="muted pad">Nothing open. 🎉</p>'}</div>

    <h2 class="section">History (${resolved.length})</h2>
    <div class="card list">${resolved.length ? resolved.map(issueRow).join('') : '<p class="muted pad">No resolved issues yet.</p>'}</div>`;

  const editForm = document.getElementById('edit-printer');
  document.getElementById('edit-printer-btn').onclick = () => (editForm.hidden = !editForm.hidden);
  document.getElementById('cancel-edit').onclick = () => (editForm.hidden = true);
  editForm.onsubmit = async (e) => {
    e.preventDefault();
    try {
      await api('PATCH', `/printers/${id}`, Object.fromEntries(new FormData(editForm)));
      toast('Saved');
      renderPrinter(id);
    } catch (err) { toast(err.message, true); }
  };

  document.getElementById('new-issue').onsubmit = async (e) => {
    e.preventDefault();
    try {
      const issue = await api('POST', `/printers/${id}/issues`, Object.fromEntries(new FormData(e.target)));
      location.hash = `#/issue/${issue.id}`;
    } catch (err) { toast(err.message, true); }
  };
}

// ---------- issue page: the troubleshooting log ----------

function attachmentHtml(a) {
  const src = `/media/${encodeURIComponent(a.file)}`;
  const dl = `<a class="small" href="${src}?download" download="${esc(a.name)}">Download ${esc(a.name)} (${fmtSize(a.size)})</a>`;
  if (a.type.startsWith('image/')) return `<figure><a href="${src}" target="_blank"><img src="${src}" alt="${esc(a.name)}" loading="lazy"></a><figcaption>${dl}</figcaption></figure>`;
  // "#t=0.1" makes phones show the first frame instead of a black box.
  if (a.type.startsWith('video/')) return `<figure><video controls playsinline preload="metadata" src="${src}#t=0.1"></video><figcaption>${dl}</figcaption></figure>`;
  if (a.type.startsWith('audio/')) return `<figure><audio controls preload="metadata" src="${src}"></audio><figcaption>${dl}</figcaption></figure>`;
  return `<figure class="file">📎 <a href="${src}" target="_blank">${esc(a.name)}</a> <span class="small muted">${fmtSize(a.size)}</span></figure>`;
}

function entryHtml(e) {
  const kind = KINDS[e.kind] || KINDS.note;
  const edited = e.updatedAt && e.updatedAt.slice(0, 16) !== e.createdAt.slice(0, 16);
  return `
    <li class="entry kind-${esc(e.kind)}" data-id="${e.id}">
      <div class="entry-head">
        <span class="kind">${kind.label}</span>
        <time datetime="${e.createdAt}">${fmtDate(e.createdAt)}</time>
        ${edited ? '<span class="small muted">(edited)</span>' : ''}
        <span class="spacer"></span>
        <button class="link-btn" data-act="edit">Edit</button>
        <button class="link-btn danger" data-act="delete">Delete</button>
      </div>
      ${e.text ? `<div class="entry-text prewrap">${richText(e.text)}</div>` : ''}
      <form class="entry-edit stack" hidden>
        <textarea rows="4">${esc(e.text)}</textarea>
        <div class="row"><button class="btn primary small">Save</button><button type="button" class="btn small" data-act="cancel">Cancel</button></div>
      </form>
      ${e.attachments.length ? `<div class="attachments">${e.attachments.map(attachmentHtml).join('')}</div>` : ''}
    </li>`;
}

async function renderIssue(id) {
  const { issue, printer, entries } = await api('GET', `/issues/${id}`);
  document.title = `${issue.title} · ${printer.name}`;
  const isOpen = issue.status === 'open';

  $app.innerHTML = `
    <nav class="crumbs"><a href="#/">All printers</a> › <a href="#/printer/${printer.id}">${esc(printer.name)}</a> ›</nav>
    <div class="card">
      <div class="row-between">
        <span class="badge ${isOpen ? 'open' : 'ok'}">${isOpen ? 'Open' : 'Resolved'}</span>
        <button class="btn small" id="edit-issue-btn">Edit</button>
      </div>
      <h1>${esc(issue.title)}</h1>
      <p class="small muted">${esc(printer.name)} · opened ${fmtDate(issue.createdAt)}${issue.resolvedAt ? ` · resolved ${fmtDate(issue.resolvedAt)}` : ''}</p>
      ${issue.description ? `<p class="prewrap">${richText(issue.description)}</p>` : ''}
      ${issue.resolution ? `<div class="resolution"><strong>Resolution:</strong> <span class="prewrap">${richText(issue.resolution)}</span></div>` : ''}
      <form id="edit-issue" class="stack" hidden>
        <label>Title <input name="title" required value="${esc(issue.title)}"></label>
        <label>Details <textarea name="description" rows="3">${esc(issue.description)}</textarea></label>
        <label>Resolution <textarea name="resolution" rows="2">${esc(issue.resolution)}</textarea></label>
        <div class="row"><button class="btn primary">Save</button><button type="button" class="btn" id="cancel-issue-edit">Cancel</button></div>
      </form>
      <div class="row top-gap">
        ${isOpen ? '<a class="btn primary" href="#composer" id="jump-add">+ Add to log</a><button class="btn" id="resolve-btn">Mark resolved…</button>' : '<button class="btn" id="reopen-btn">Reopen issue</button>'}
      </div>
      <form id="resolve-form" class="stack top-gap" hidden>
        <label>How was it fixed? (summary for future you) <textarea name="resolution" rows="3" placeholder="e.g. Replaced hotend fan — bearing was worn">${esc(issue.resolution)}</textarea></label>
        <div class="row"><button class="btn primary">Mark resolved</button><button type="button" class="btn" id="cancel-resolve">Cancel</button></div>
      </form>
    </div>

    <h2 class="section">Troubleshooting log (${entries.length})</h2>
    ${entries.length ? `<ol class="timeline">${entries.map(entryHtml).join('')}</ol>` : '<p class="muted">No entries yet. Add your first note or video below.</p>'}

    <form class="card composer stack" id="composer">
      <h2>Add to the log</h2>
      <div class="chips" role="radiogroup" aria-label="Entry type">
        ${Object.entries(KINDS).map(([k, v], i) => `
          <label class="chip" title="${v.hint}"><input type="radio" name="kind" value="${k}" ${i === 0 ? 'checked' : ''}><span>${v.label}</span></label>`).join('')}
      </div>
      <textarea name="text" rows="5" placeholder="What did you notice, try, or change? Settings, parts, temperatures…">${esc(getDraft(id))}</textarea>
      <label class="btn file-btn">📷 Add photo / video / file
        <input type="file" name="files" multiple hidden>
      </label>
      <ul class="pending-files" id="pending-files"></ul>
      <button class="btn primary big" id="save-entry">Save entry</button>
    </form>`;

  // Issue editing / status
  const editForm = document.getElementById('edit-issue');
  document.getElementById('edit-issue-btn').onclick = () => (editForm.hidden = !editForm.hidden);
  document.getElementById('cancel-issue-edit').onclick = () => (editForm.hidden = true);
  editForm.onsubmit = async (e) => {
    e.preventDefault();
    try { await api('PATCH', `/issues/${id}`, Object.fromEntries(new FormData(editForm))); toast('Saved'); renderIssue(id); }
    catch (err) { toast(err.message, true); }
  };
  const resolveForm = document.getElementById('resolve-form');
  document.getElementById('resolve-btn')?.addEventListener('click', () => { resolveForm.hidden = false; resolveForm.querySelector('textarea').focus(); });
  document.getElementById('cancel-resolve').onclick = () => (resolveForm.hidden = true);
  resolveForm.onsubmit = async (e) => {
    e.preventDefault();
    try { await api('PATCH', `/issues/${id}`, { status: 'resolved', resolution: resolveForm.resolution.value }); toast('Marked resolved'); renderIssue(id); }
    catch (err) { toast(err.message, true); }
  };
  document.getElementById('reopen-btn')?.addEventListener('click', async () => {
    try { await api('PATCH', `/issues/${id}`, { status: 'open' }); toast('Reopened'); renderIssue(id); }
    catch (err) { toast(err.message, true); }
  });
  document.getElementById('jump-add')?.addEventListener('click', (e) => {
    e.preventDefault();
    const c = document.getElementById('composer');
    c.scrollIntoView({ behavior: 'smooth' });
    c.text.focus({ preventScroll: true });
  });

  // Entry edit / delete
  document.querySelector('.timeline')?.addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-act]');
    if (!btn) return;
    const li = btn.closest('.entry');
    const entryId = li.dataset.id;
    const form = li.querySelector('.entry-edit');
    if (btn.dataset.act === 'edit') { form.hidden = false; li.querySelector('.entry-text')?.setAttribute('hidden', ''); form.querySelector('textarea').focus(); }
    if (btn.dataset.act === 'cancel') { form.hidden = true; li.querySelector('.entry-text')?.removeAttribute('hidden'); }
    if (btn.dataset.act === 'delete') {
      if (!confirm('Delete this log entry? (Any attached files stay saved in the data folder.)')) return;
      try { await api('DELETE', `/entries/${entryId}`); toast('Entry deleted'); renderIssue(id); }
      catch (err) { toast(err.message, true); }
    }
  });
  document.querySelectorAll('.entry-edit').forEach((form) => {
    form.onsubmit = async (e) => {
      e.preventDefault();
      const entryId = form.closest('.entry').dataset.id;
      try { await api('PATCH', `/entries/${entryId}`, { text: form.querySelector('textarea').value }); toast('Saved'); renderIssue(id); }
      catch (err) { toast(err.message, true); }
    };
  });

  // Composer
  const composer = document.getElementById('composer');
  const fileInput = composer.querySelector('input[type=file]');
  const list = document.getElementById('pending-files');
  let pending = [];

  composer.text.addEventListener('input', () => setDraft(id, composer.text.value));

  const drawPending = () => {
    list.innerHTML = pending.map((f, i) => `
      <li data-i="${i}">
        <span class="fname">${f.type.startsWith('video/') ? '🎬' : f.type.startsWith('image/') ? '🖼️' : '📎'} ${esc(f.name || 'capture')}</span>
        <span class="small muted">${fmtSize(f.size)}</span>
        <progress max="1" value="0" hidden></progress>
        <button type="button" class="link-btn danger" data-remove="${i}">Remove</button>
      </li>`).join('');
  };
  fileInput.onchange = () => { pending.push(...fileInput.files); fileInput.value = ''; drawPending(); };
  list.onclick = (e) => {
    const i = e.target.dataset.remove;
    if (i !== undefined) { pending.splice(Number(i), 1); drawPending(); }
  };

  composer.onsubmit = async (e) => {
    e.preventDefault();
    const text = composer.text.value.trim();
    if (!text && !pending.length) return toast('Write a note or add a file first', true);
    const btn = document.getElementById('save-entry');
    btn.disabled = true;
    list.querySelectorAll('[data-remove]').forEach((b) => (b.hidden = true));
    try {
      const attachments = [];
      for (let i = 0; i < pending.length; i++) {
        const bar = list.querySelector(`[data-i="${i}"] progress`);
        bar.hidden = false;
        btn.textContent = `Uploading ${i + 1} of ${pending.length}…`;
        attachments.push(await uploadFile(pending[i], (p) => (bar.value = p)));
        bar.value = 1;
      }
      btn.textContent = 'Saving…';
      await api('POST', `/issues/${id}/entries`, { kind: composer.kind.value, text, attachments });
      setDraft(id, '');
      toast('Entry saved');
      await renderIssue(id);
      document.querySelector('.timeline li:last-child')?.scrollIntoView({ block: 'center' });
    } catch (err) {
      toast(err.message + ' — your note is still here, try again.', true);
      btn.disabled = false;
      btn.textContent = 'Save entry';
      list.querySelectorAll('[data-remove]').forEach((b) => (b.hidden = false));
    }
  };
}
