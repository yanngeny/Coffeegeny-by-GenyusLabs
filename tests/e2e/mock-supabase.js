// Faux client Supabase en mémoire pour les tests de bout en bout (jamais livré dans l’appli) : mêmes appels que
// supabase-js (from, rpc, auth), base dans window.__DB.
(function () {
  const uid = () => crypto.randomUUID();
  const now = () => new Date().toISOString();
  const DB = { profiles: [], households: [], household_members: [], setups: [], roasters: [], coffees: [], recipes: [], brews: [], custom_methods: [], coffee_photos: [], gear_requests: [], catalog_gear: [{ id: 'g-df54', kind: 'grinder', brand: 'DF', model: 'DF54', stepless: true, grind_min: 0, grind_max: 90, coarser_up: true, verified: true }, { id: 'g-encore', kind: 'grinder', brand: 'Baratza', model: 'Encore', stepless: false, grind_step: 1, grind_min: 1, grind_max: 40, coarser_up: true, verified: true }, { id: 'g-sage-be', kind: 'grinder', brand: 'Sage', model: 'Barista Express', stepless: false, grind_step: 1, grind_min: 1, grind_max: 16, coarser_up: true, verified: true }, { id: 'm-lelit', kind: 'machine', brand: 'Lelit', model: 'Anna PL41EM', verified: true }, { id: 'm-sage-be', kind: 'machine', brand: 'Sage', model: 'Barista Express', verified: true }] };
  let session = null;
  let listeners = [];
  const USER = { id: 'u-yann', email: 'yann@example.com', user_metadata: { display_name: 'Yann' } };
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
        const T2 = DB[this.t]; const i = T2.findIndex((r) => r.coffee_id === this.payload.coffee_id);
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
    const u = session.user.id;
    const prof = DB.profiles.find((p) => p.id === u);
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
