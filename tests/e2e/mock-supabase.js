// Faux client Supabase en mémoire pour les tests de bout en bout (jamais livré dans l’appli) : mêmes appels que
// supabase-js (from, rpc, auth), base dans window.__DB.
(function () {
  const uid = () => crypto.randomUUID();
  const now = () => new Date().toISOString();
  const DB = { pump_prints: [], profiles: [], households: [], household_members: [], setups: [], roasters: [], coffees: [], recipes: [], brews: [], custom_methods: [], coffee_photos: [], gear_requests: [], catalog_gear: [{ id: 'g-df54', kind: 'grinder', brand: 'DF', model: 'DF54', stepless: true, grind_min: 0, grind_max: 90, coarser_up: true, verified: true }, { id: 'g-encore', kind: 'grinder', brand: 'Baratza', model: 'Encore', stepless: false, grind_step: 1, grind_min: 1, grind_max: 40, coarser_up: true, verified: true }, { id: 'g-sage-be', kind: 'grinder', brand: 'Sage', model: 'Barista Express', stepless: false, grind_step: 1, grind_min: 1, grind_max: 16, coarser_up: true, verified: true }, { id: 'm-lelit', kind: 'machine', brand: 'Lelit', model: 'Anna PL41EM', verified: true }, { id: 'm-sage-be', kind: 'machine', brand: 'Sage', model: 'Barista Express', verified: true }] };
  let session = null;
  let listeners = [];
  const USER = { id: 'u-yann', email: 'yann@example.com', created_at: window.__newUser ? now() : '2026-01-01T00:00:00Z', user_metadata: { display_name: 'Yann' } };
  window.__DB = DB;
  // Rechargement avec la même base et le même compte, à la demande d'un scénario (window.__keep()).
  const KEPT = sessionStorage.getItem('mock.kept');
  if (KEPT) { sessionStorage.removeItem('mock.kept'); Object.assign(DB, JSON.parse(KEPT)); session = { user: USER, access_token: 'x' }; }
  window.__keep = () => sessionStorage.setItem('mock.kept', JSON.stringify(DB));
  const fire = (ev) => listeners.forEach((f) => f(ev, session));
  class Q {
    constructor(t) { this.t = t; this.f = []; this.op = 'select'; this.one = 0; this.ord = null; this.lim = null; }
    select() { if (this.op === 'select') this.op = 'select'; this.ret = true; return this; }
    insert(o) { this.op = 'insert'; this.payload = o; return this; }
    update(o) { this.op = 'update'; this.payload = o; return this; }
    delete() { this.op = 'delete'; return this; }
    upsert(o) { this.op = 'upsert'; this.payload = o; return this; }
    eq(k, v) { this.f.push([k, v]); return this; }
    order(k, o) { this.ord = [k, o?.ascending !== false]; return this; }
    limit(n) { this.lim = n; return this; }
    single() { this.one = 1; return this; }
    maybeSingle() { this.one = 2; return this; }
    run() {
      const T = DB[this.t];
      const m = (r) => this.f.every(([k, v]) => r[k] === v);
      let rows;
      if (this.op === 'insert') {
        const base = { id: uid(), created_at: now(), updated_at: now() };
        if (this.t === 'brews') Object.assign(base, { user_id: session.user.id, brewed_at: now(), taste: {}, params: {}, notes: '' });
        if (this.t === 'coffees') Object.assign(base, { status: 'active' });
        if (['coffees', 'recipes', 'setups', 'roasters', 'custom_methods'].includes(this.t)) base.created_by = session.user.id;
        if (this.t === 'recipes') Object.assign(base, { status: 'test', params: {}, notes: '' });
        const list = Array.isArray(this.payload) ? this.payload : [this.payload];
        rows = list.map((pl) => { const r = { ...base, id: uid(), ...pl }; T.push(r); return r; });
      } else if (this.op === 'upsert') {
        const T2 = DB[this.t]; const K = this.t === 'pump_prints' ? ['user_id', 'setup_id', 'device'] : ['coffee_id']; const i = T2.findIndex((r) => K.every((k) => r[k] === this.payload[k]));
        if (i >= 0) T2[i] = { ...this.payload }; else T2.push({ ...this.payload }); rows = [this.payload];
      } else if (this.op === 'update') {
        rows = T.filter(m); rows.forEach((r) => Object.assign(r, this.payload, { updated_at: now() }));
      } else if (this.op === 'delete') {
        const del = T.filter(m); DB[this.t] = T.filter((r) => !m(r)); rows = del;
        if (this.t === 'coffees') for (const c of del) { DB.recipes = DB.recipes.filter((x) => x.coffee_id !== c.id); DB.brews = DB.brews.filter((x) => x.coffee_id !== c.id); }
        if (this.t === 'setups') for (const s of del) DB.recipes = DB.recipes.filter((x) => x.setup_id !== s.id);
      } else rows = T.filter(m);
      rows = rows.map((r) => JSON.parse(JSON.stringify(r)));
      if (this.ord) rows.sort((a, b) => (String(a[this.ord[0]]) < String(b[this.ord[0]]) ? -1 : 1) * (this.ord[1] ? 1 : -1));
      if (this.lim) rows = rows.slice(0, this.lim);
      if (this.one === 1) return rows.length ? { data: rows[0], error: null } : { data: null, error: { message: 'no rows' } };
      if (this.one === 2) return { data: rows[0] || null, error: null };
      return { data: this.op === 'delete' && !this.ret ? null : rows, error: null };
    }
    then(res, rej) { return new Promise((r) => setTimeout(r, 30)).then(() => this.run()).then(res, rej); }
  }
  const rpc = async (name, a) => {
    await new Promise((r) => setTimeout(r, 30));
    const u = session?.user.id;
    const prof = DB.profiles.find((p) => p.id === u);
    if (name === 'count_event') { (window.__counts ||= []).push(a.p_event); return { data: null, error: null }; }
    if (name === 'create_household') {
      const h = { id: uid(), name: a.p_name || 'Mon foyer', invite_code: 'K7Q2M9PXAB3D', created_by: u };
      DB.households.push(h); DB.household_members.push({ household_id: h.id, user_id: u, role: 'owner' }); prof.household_id = h.id;
      return { data: h, error: null };
    }
    if (name === 'join_household') {
      const h = DB.households.find((x) => x.invite_code === a.p_code.trim().toUpperCase());
      if (!h) return { data: null, error: null };
      DB.household_members.push({ household_id: h.id, user_id: u, role: 'member' }); prof.household_id = h.id;
      return { data: h, error: null };
    }
    if (name === 'leave_household') { DB.household_members = DB.household_members.filter((m) => !(m.user_id === u && m.household_id === a.p_id)); prof.household_id = null; return { data: null, error: null }; }
    if (name === 'regenerate_invite_code') { const h = DB.households.find((x) => x.id === a.p_id); h.invite_code = 'NEWC0DE23456'.replace('0','Q'); return { data: h.invite_code, error: null }; }
    if (name === 'remove_member') { DB.household_members = DB.household_members.filter((m) => !(m.household_id === a.p_id && m.user_id === a.p_user)); return { data: null, error: null }; }
    if (name === 'delete_my_account') { DB.brews = DB.brews.filter((b) => b.user_id !== u); DB.household_members = DB.household_members.filter((m) => m.user_id !== u); DB.profiles = DB.profiles.filter((p) => p.id !== u); window.__deleted = true; return { data: null, error: null }; }
    if (name === 'community_settings') { window.__comm = a; return { data: a.p_grinder === 'g-df54' && a.p_method === 'm-chemex' ? [{ scope: 'grinder', grind: 61.4, ratio: 16.5, secs: 210, households: 6 }] : [], error: null }; }
    if (name === 'household_people') return { data: DB.household_members.filter((m) => m.household_id === a.p_id).map((m) => ({ user_id: m.user_id, display_name: DB.profiles.find((p) => p.id === m.user_id)?.display_name || '', role: m.role })), error: null };
    if (name === 'save_push_subscription') { window.__push = { endpoint: a.p_endpoint, p256dh: a.p_p256dh, auth: a.p_auth }; return { data: null, error: null }; }
    if (name === 'set_reminders') { window.__reminders = a.p_items; return { data: null, error: null }; }
    // Le comptoir : deux personnes et leurs tasses, plus celles que publie le scénario (window.__CPT).
    const C = (window.__CPT ||= { me: null, posts: [], likes: new Set(), follows: new Set(), blocks: new Set(), spot: null, admin: !!window.__cptAdmin, reports: [], spots: [], calls: [], people: [
      { user_id: 'u-max', handle: 'max.expresso', machine: 'Lelit', grinder: 'DF54' }, { user_id: 'u-lea', handle: 'lea_v60', machine: '', grinder: 'Comandante C40' }] });
    if (!C.posts.length && !C.seeded) {
      C.seeded = true;
      const day = new Date().toISOString().slice(0, 10);
      C.posts.push({ id: 'p1', cursor: 2, user_id: 'u-max', day, brew_id: null, method_id: 'm-espresso', method_name: '', coffee: { name: 'Alizée', country: 'Éthiopie', process: 'Nature' }, roaster: 'Atelier Kayú', params: { dose: 18, out: 38, grind: 16.5, time: 29 }, rating: 5, flavors: [], likes: 4 },
        { id: 'p2', cursor: 1, user_id: 'u-lea', day, brew_id: null, method_id: 'm-v60', method_name: '', coffee: { name: 'Santa <b>Rosa</b>' }, roaster: '', params: { dose: 15, water: 250, grind: 24, time: 165 }, rating: 4, flavors: [], likes: 7 });
    }
    C.calls.push([name, a]);
    const okd = (data) => ({ data, error: null });
    const ko = (message) => ({ data: null, error: { message } });
    const person = (id) => (id === u ? { user_id: u, handle: C.me?.handle, machine: 'Lelit', grinder: 'DF54' } : C.people.find((x) => x.user_id === id));
    const full = (x) => ({ ...x, ...person(x.user_id), day: x.day, id: x.id, likes: x.likes + (C.likes.has(x.id) ? 1 : 0), liked: C.likes.has(x.id), following: C.follows.has(x.user_id), mine: x.user_id === u });
    const card = (x) => ({ ...x, posts: C.posts.filter((p) => p.user_id === x.user_id).length, followers: C.follows.has(x.user_id) ? 1 : 0, following: C.follows.has(x.user_id), mine: x.user_id === u });
    const myself = () => (C.me ? { ...C.me, followers: 0, posts: C.posts.filter((p) => p.user_id === u).length, blocked: [...C.blocks].map((id) => ({ user_id: id, handle: person(id).handle })) } : null);
    // SOS réglage : un seul lien ouvert, celui de la tasse envoyée par le scénario (ou window.__sosPage).
    const SOS = (C.sos ||= window.__sosPage ? { id: 'sos1', token: 'a'.repeat(64), data: window.__sosPage, replies: [] } : null);
    if (name === 'create_sos') {
      const b = DB.brews.find((x) => x.id === a.p_brew);
      const cf = DB.coffees.find((x) => x.id === b.coffee_id);
      C.sos = { id: 'sos1', token: 'a'.repeat(64), brew_id: b.id, replies: C.sos?.replies || [], data: { method_id: b.method_id, method_name: '', coffee: cf.name, roaster: DB.roasters.find((x) => x.id === cf.roaster_id)?.name, machine: 'Lelit', grinder: 'DF54', step: 0.5, coarser_up: true, lo: 25, hi: 33, age: 12, params: { dose: b.params.dose, out: b.params.out, grind: b.params.grind, time: b.params.time }, problems: a.p_problems, tries: [{ grind: 18.5, time: 36 }] } };
      return okd(C.sos);
    }
    if (name === 'my_sos') return okd(SOS?.brew_id && !SOS.closed ? [structuredClone(SOS)] : []);
    if (name === 'close_sos') { SOS.closed = true; return okd(null); }
    if (name === 'delete_sos_reply') { SOS.replies = SOS.replies.filter((x) => x.id !== a.p_id); return okd(null); }
    if (name === 'sos_get') return okd(SOS && SOS.token === a.p_token && !SOS.closed ? { ...SOS.data, mine: false, full: false } : null);
    if (name === 'sos_reply') { if (a.p_name === '<b>') return ko('prénom invalide'); SOS.replies.push({ id: 'r1', name: a.p_name, grind: a.p_grind, yield: a.p_yield }); return okd(null); }
    if (name === 'my_public_profile') return okd(myself());
    if (name === 'my_published') return okd(C.posts.filter((p) => p.user_id === u).map((p) => p.brew_id));
    if (name === 'is_admin') return okd(C.admin);
    if (name === 'set_public_profile') { if (a.p_handle === 'max.expresso') return ko('pseudo déjà pris'); C.me = { handle: a.p_handle, notify_follow: a.p_notify ?? C.me?.notify_follow ?? true }; return okd(myself()); }
    if (name === 'delete_public_profile') { C.me = null; C.posts = C.posts.filter((p) => p.user_id !== u); return okd(null); }
    if (name === 'publish_brew') { const b = DB.brews.find((x) => x.id === a.p_brew); const c = DB.coffees.find((x) => x.id === b.coffee_id); C.posts.unshift({ id: 'mine-' + b.id, cursor: 100, user_id: u, day: new Date().toISOString().slice(0, 10), brew_id: b.id, method_id: b.method_id, method_name: '', coffee: { name: c.name }, roaster: '', params: b.params, rating: b.rating, flavors: [], likes: 0 }); return okd('mine-' + b.id); }
    if (name === 'admin_gear') return okd(DB.gear_requests.filter((r) => (r.status || 'open') === 'open').map((r) => ({ ...r, builtin: false, cups: 1, stepless: false, grind_step: 0.5, grind_min: null, grind_max: null })));
    if (name === 'admin_gear_done' || name === 'admin_gear_add') {
      Object.assign(DB.gear_requests.find((r) => r.id === a.p_request), { status: name === 'admin_gear_done' && !a.p_gear ? 'refused' : 'done' });
      (window.__ADM ||= []).push([name, a]);
      return okd(null);
    }
    if (name === 'coffee_posts') return okd(window.__OTHERS || []);
    if (name === 'unpublish_brew') { C.posts = C.posts.filter((p) => p.brew_id !== a.p_brew); return okd(null); }
    if (name === 'comptoir_feed') return okd(C.posts.filter((p) => !C.blocks.has(p.user_id) && (!a.p_user || p.user_id === a.p_user) && (!a.p_following || C.follows.has(p.user_id) || p.user_id === u) && (!a.p_before || p.cursor < a.p_before)).map(full));
    if (name === 'find_people') return okd(C.people.filter((x) => !C.blocks.has(x.user_id) && (a.p_user ? x.user_id === a.p_user : (!a.p_grinder || x.grinder === 'DF54') && (!a.p_machine || x.machine === 'Lelit') && (x.handle + x.machine + x.grinder).toLowerCase().includes(a.p_q))).map(card));
    if (name === 'like_post') { C.likes[a.p_on ? 'add' : 'delete'](a.p_post); return okd(null); }
    if (name === 'follow_user') { C.follows[a.p_on ? 'add' : 'delete'](a.p_user); return okd(null); }
    if (name === 'block_user') { C.blocks[a.p_on ? 'add' : 'delete'](a.p_user); return okd(null); }
    if (name === 'report_post') { C.reports.push(a.p_post); return okd(null); }
    if (name === 'current_spotlight') return okd(C.spot);
    if (name === 'admin_comptoir') return okd({ spotlights: C.spots, reports: C.reports.map((id) => ({ post_id: id, handle: 'max.expresso', coffee: 'Alizée', roaster: '', method: '', n: 1, hidden: false })) });
    if (name === 'admin_save_spotlight') {
      if (C.spots.some((x) => x.id !== a.p.id && x.starts_on < a.p.ends_on && x.ends_on > a.p.starts_on)) return ko('semaine déjà prise');
      const old = C.spots.find((x) => x.id === a.p.id);
      if (old) Object.assign(old, a.p);
      else C.spots.push({ ...a.p, id: 'sp' + C.spots.length });
      C.spot = old || C.spots.at(-1);
      return okd(C.spot.id);
    }
    if (name === 'admin_delete_spotlight') { C.spots = C.spots.filter((x) => x.id !== a.p_id); return okd(null); }
    if (name === 'admin_review') { C.reports = C.reports.filter((x) => x !== a.p_post); return okd(null); }
    return { data: null, error: { message: 'rpc inconnue ' + name } };
  };
  const signIn = (user) => {
    session = { user, access_token: 'x' };
    if (!DB.profiles.find((p) => p.id === user.id)) DB.profiles.push({ id: user.id, display_name: user.user_metadata.display_name || '', household_id: null });
    setTimeout(() => fire('SIGNED_IN'), 10);
  };
  window.supabase = {
    createClient: () => ({
      auth: {
        getSession: async () => ({ data: { session }, error: null }),
        onAuthStateChange: (fn) => { listeners.push(fn); setTimeout(() => fn('INITIAL_SESSION', session), 0); return { data: { subscription: { unsubscribe() {} } } }; },
        signInWithPassword: async ({ email, password }) => (password === 'bad' ? { data: null, error: { message: 'Invalid login credentials' } } : (signIn({ ...USER, email }), { data: { session }, error: null })),
        signUp: async ({ email, options }) => ({ data: { session: null, user: { id: 'u-new', email } }, error: null }),
        signInWithIdToken: async ({ token, nonce }) => ((window.__idToken = { token, nonce }), token === 'bad' ? { data: null, error: { message: 'Failed to fetch' } } : (signIn(USER), { data: { session }, error: null })),
        signInWithOAuth: async () => (signIn(USER), { data: {}, error: null }),
        resetPasswordForEmail: async () => ({ data: {}, error: null }),
        updateUser: async () => ({ data: {}, error: null }),
        signOut: async (o) => { session = null; fire('SIGNED_OUT'); return { error: null }; },
        exchangeCodeForSession: async () => ({ data: {}, error: null }),
        setSession: async () => ({ data: {}, error: null }),
      },
      from: (t) => new Q(t),
      rpc,
    }),
  };
})();
