/* Plan Studio website: sign-in screen and saving through Supabase.
   The app itself is the same file used inside Claude. It asks for claude.use('db'), 'assets' and
   'downloads'; on the website this file answers those with Supabase, once a staff member has signed in. */
(function () {
  const C = window.PS_CONFIG || {};
  const sb = supabase.createClient(C.url, C.key, { auth: { persistSession: true, detectSessionInUrl: true, flowType: 'pkce' } });
  window.psSupabase = sb;

  /* ---------- saving: same shape the app already uses ---------- */
  const wrap = rows => ({ docs: rows.map(r => ({ id: r.id, data: () => r.data })), metadata: { fromCache: false } });
  const colGet = async name => {
    const out = []; const step = 1000;
    for (let from = 0; ; from += step) {
      const { data, error } = await sb.from('docs').select('id,data').eq('collection', name).range(from, from + step - 1);
      if (error) throw error; out.push(...data); if (data.length < step) break;
    }
    return wrap(out);
  };
  const db = {
    collection: name => ({
      get: () => colGet(name),
      onSnapshot(cb, err) {
        let live = true;
        const load = () => colGet(name).then(s => { if (live) cb(s); }).catch(e => err && err(e));
        load();
        const ch = sb.channel('docs-' + name + '-' + Math.random().toString(36).slice(2))
          .on('postgres_changes', { event: '*', schema: 'public', table: 'docs', filter: 'collection=eq.' + name }, () => load())
          .subscribe();
        return () => { live = false; sb.removeChannel(ch); };
      }
    }),
    doc: path => {
      const i = path.indexOf('/'), col = path.slice(0, i), id = path.slice(i + 1);
      return {
        async get() { const { data, error } = await sb.from('docs').select('data').eq('collection', col).eq('id', id).maybeSingle(); if (error) throw error; return { exists: !!data, data: () => (data ? data.data : undefined) }; },
        async set(v) { const { error } = await sb.from('docs').upsert({ collection: col, id, data: v, updated_at: new Date().toISOString() }); if (error) throw error; },
        async delete() { const { error } = await sb.from('docs').delete().eq('collection', col).eq('id', id); if (error) throw error; }
      };
    }
  };
  const assets = {
    async upload(blob, opt) {
      const id = (crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random()).replace(/[^a-z0-9]/gi, '');
      const { error } = await sb.storage.from('assets').upload(id, blob, { contentType: (opt && opt.type) || blob.type || 'application/octet-stream', upsert: false });
      if (error) throw error; return { id };
    }
  };
  window.psFetchBlob = async id => { const { data, error } = await sb.storage.from('assets').download(id); if (error) throw error; return data; };
  const downloads = {
    async save({ filename, data }) {
      const url = URL.createObjectURL(data); const a = document.createElement('a'); a.href = url; a.download = filename || 'download';
      document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 30000);
    }
  };

  /* ---------- sign-in gate: the app waits here until a staff member is signed in ---------- */
  let ready; const signedIn = new Promise(r => ready = r);
  window.claude = { use: async n => { await signedIn; return { db, assets, downloads }[n]; } };

  const css = `.gate{position:fixed;inset:0;z-index:9999;display:flex;align-items:center;justify-content:center;background:#e9ece6;font-family:system-ui,-apple-system,Segoe UI,Arial,sans-serif;padding:16px}
  .gate[hidden]{display:none}.gate .box{background:#fff;border:1px solid #d5dad2;border-radius:12px;padding:26px 24px;width:100%;max-width:380px;box-shadow:0 8px 30px rgba(0,0,0,.08)}
  .gate h1{font-size:22px;margin:0 0 4px;color:#1d2a20}.gate p{margin:6px 0 14px;color:#56625a;font-size:14px;line-height:1.45}
  .gate input{width:100%;box-sizing:border-box;padding:11px 12px;border:1px solid #c5ccc2;border-radius:8px;font-size:15px;margin-bottom:10px}
  .gate button{width:100%;padding:11px 12px;border-radius:8px;font-size:15px;cursor:pointer;border:1px solid #8b4334;background:#8b4334;color:#fff;margin-bottom:8px}
  .gate button.alt{background:#fff;color:#1d2a20;border-color:#c5ccc2}.gate .msg{font-size:14px;color:#1f6a3a;min-height:1em}.gate .err{color:#a33}
  .gate .logo{display:block;height:44px;margin:0 0 14px}
  .ps-signout{margin-left:10px;font-size:12px;color:inherit;opacity:.7;background:none;border:0;cursor:pointer;text-decoration:underline;font-family:inherit;text-transform:none;letter-spacing:0}`;
  const st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);
  const gate = document.createElement('div'); gate.className = 'gate'; gate.hidden = true;
  gate.innerHTML = `<div class="box" role="dialog" aria-label="Sign in">
    ${C.logo ? `<img class="logo" src="${C.logo}" alt="">` : ''}<h1>${C.name || 'Greenline Studio'}</h1><p>Sign in with your work email to open your planting plans.</p>
    <div id="g-in">${C.google ? `<button type="button" id="g-google" class="alt">Sign in with Google</button><p style="text-align:center;margin:4px 0 10px">or</p>` : ''}
    <input type="email" id="g-email" placeholder="you@theplantshack.com.au" autocomplete="email"><button type="button" id="g-send">Email me a sign-in link</button></div>
    <div id="g-out" hidden><p id="g-who"></p><button type="button" id="g-signout" class="alt">Use a different email</button></div>
    <div class="msg" id="g-msg"></div></div>`;
  const show = () => { if (!gate.isConnected) document.body.appendChild(gate); gate.hidden = false; };
  const $g = s => gate.querySelector(s);
  const msg = (t, bad) => { const m = $g('#g-msg'); m.textContent = t || ''; m.className = 'msg' + (bad ? ' err' : ''); };
  const here = location.origin + location.pathname;

  gate.addEventListener('click', async e => {
    if (e.target.id === 'g-send') {
      const email = $g('#g-email').value.trim(); if (!/.+@.+\..+/.test(email)) { msg('Type your email address first.', true); return; }
      e.target.disabled = true; msg('Sending…');
      const { error } = await sb.auth.signInWithOtp({ email, options: { emailRedirectTo: here, shouldCreateUser: true } });
      e.target.disabled = false; msg(error ? 'Could not send: ' + error.message : 'Check your email and click the link to sign in. You can close this tab.', !!error);
    }
    if (e.target.id === 'g-google') { const { error } = await sb.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: here } }); if (error) msg(error.message, true); }
    if (e.target.id === 'g-signout') { await sb.auth.signOut(); location.reload(); }
  });
  gate.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.id === 'g-email') $g('#g-send').click(); });

  /* ---------- one-off import of a backup file made in the old app (All jobs > Download a backup) ---------- */
  function importPanel() {
    const p = document.createElement('div'); p.className = 'gate';
    p.innerHTML = `<div class="box"><h1>Bring in a backup</h1><p>Pick the backup file you downloaded from the old app. Jobs and plants already on the website are left alone unless you tick the box.</p>
      <input type="file" id="i-file" accept=".json,application/json"><label style="display:block;font-size:14px;margin:4px 0 12px"><input type="checkbox" id="i-over"> Replace ones already here</label>
      <button type="button" id="i-go">Bring it in</button><button type="button" id="i-x" class="alt">Close</button><div class="msg" id="i-msg"></div></div>`;
    document.body.appendChild(p);
    const m = (t, bad) => { const e = p.querySelector('#i-msg'); e.textContent = t; e.className = 'msg' + (bad ? ' err' : ''); };
    p.querySelector('#i-x').onclick = () => { history.replaceState(null, '', here); location.reload(); };
    p.querySelector('#i-go').onclick = async ev => {
      const f = p.querySelector('#i-file').files[0]; if (!f) { m('Pick the backup file first.', true); return; }
      const over = p.querySelector('#i-over').checked; ev.target.disabled = true;
      try {
        m('Reading the file…'); const b = JSON.parse(await f.text());
        if (b.format !== 'plan-studio-backup') throw new Error("That file isn't a backup from the app.");
        const ids = Object.keys(b.assets || {}); let n = 0, skipped = 0;
        for (const id of ids) {
          m(`Plans and photos ${++n} of ${ids.length}…`);
          const a = b.assets[id], bin = atob(a.b64), u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
          const { error } = await sb.storage.from('assets').upload(id, new Blob([u], { type: a.type }), { contentType: a.type, upsert: over });
          if (error && !/exists|duplicate/i.test(error.message)) throw error; if (error) skipped++;
        }
        let added = 0, kept = 0;
        for (const col of ['library', 'jobdata', 'jobs']) {
          const rows = (b.docs[col] || []);
          const { data: have, error: e1 } = await sb.from('docs').select('id').eq('collection', col); if (e1) throw e1;
          const there = new Set(have.map(r => r.id));
          const todo = rows.filter(r => over || !there.has(r.id)); kept += rows.length - todo.length;
          for (const r of todo) { m(`Saving ${col} ${++added}…`); const { error } = await sb.from('docs').upsert({ collection: col, id: r.id, data: r.data, updated_at: new Date().toISOString() }); if (error) throw error; }
        }
        m(`Done. ${added} saved, ${kept} already here and left alone, ${ids.length} plans and photos. Click Close to open the app.`);
      } catch (e) { m('Stopped: ' + (e.message || e), true); }
      ev.target.disabled = false;
    };
  }

  let started = false;
  async function check(session) {
    if (started) return;
    if (!session) { $g('#g-in').hidden = false; $g('#g-out').hidden = true; show(); return; }
    const email = session.user.email || '';
    const { data, error } = await sb.rpc('am_i_staff');
    if (error || !data) {
      $g('#g-in').hidden = true; $g('#g-out').hidden = false;
      $g('#g-who').textContent = error ? 'Could not check your access: ' + error.message : `${email} isn't on the staff list yet. Ask Blake to add you.`;
      show(); return;
    }
    started = true; gate.hidden = true; ready();
    if (location.hash === '#import') importPanel();
    const brand = document.querySelector('.brand');
    if (brand && !brand.querySelector('.ps-signout')) { const b = document.createElement('button'); b.className = 'ps-signout'; b.textContent = 'Sign out'; b.title = email; b.onclick = async () => { await sb.auth.signOut(); location.reload(); }; brand.appendChild(b); }
  }
  const boot = async () => {
    const q = new URLSearchParams(location.search);
    if (q.get('error_description')) msg(q.get('error_description'), true);
    const { data } = await sb.auth.getSession(); await check(data.session);
    if (location.search.includes('code=')) history.replaceState(null, '', here);
    sb.auth.onAuthStateChange((ev, session) => { if (ev === 'SIGNED_IN') check(session); });
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
