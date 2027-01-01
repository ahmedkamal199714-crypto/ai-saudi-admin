/* AI Saudi data layer.
   Two backends behind one API:
   - Firebase (Firestore + Auth) once assets/js/config.js holds real keys
   - Demo mode (localStorage) while the keys are placeholders            */

(function () {
  const CFG = window.AI_SAUDI_CONFIG || {};
  const FB = CFG.firebase || {};
  const DEMO = !FB.apiKey || /^PASTE/i.test(FB.apiKey);

  const TYPES = [
    { id: "website", ar: "موقع إلكتروني", en: "Website", icon: "🌐" },
    { id: "store", ar: "متجر إلكتروني", en: "Online store", icon: "🛍️" },
    { id: "mobile", ar: "تطبيق جوال", en: "Mobile app", icon: "📱" },
    { id: "webapp", ar: "تطبيق ويب", en: "Web app", icon: "🧩" },
    { id: "saas", ar: "منصة SaaS", en: "SaaS platform", icon: "☁️" },
    { id: "system", ar: "نظام أو برنامج", en: "System / software", icon: "🖥️" },
    { id: "ai_tool", ar: "أداة ذكاء اصطناعي", en: "AI tool", icon: "🤖" },
    { id: "service", ar: "خدمة رقمية", en: "Digital service", icon: "⚡" }
  ];

  const CITIES = [
    "الرياض", "جدة", "مكة المكرمة", "المدينة المنورة", "الدمام", "الخبر", "الظهران",
    "الأحساء", "الجبيل", "القطيف", "الطائف", "أبها", "خميس مشيط", "بريدة", "عنيزة",
    "الرس", "تبوك", "حائل", "جازان", "نجران", "الباحة", "ينبع", "سكاكا", "عرعر",
    "الخرج", "بيشة", "القريات", "رابغ", "أخرى"
  ];

  const DEFAULT_TOOLS = [
    "ChatGPT", "Claude", "Gemini", "GitHub Copilot", "Cursor", "Lovable", "v0",
    "Bolt", "Replit", "Midjourney", "Canva AI", "Firefly", "Leonardo AI",
    "Suno", "ElevenLabs", "DeepSeek", "Qwen", "Notion AI", "Perplexity"
  ];

  const STATUSES = ["pending", "approved", "rejected", "suspended"];

  /* ---------------------------------------------------------------- utils */
  const uid = (p) => (p || "id") + "-" + Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-4);
  const now = () => Date.now();
  const clone = (o) => JSON.parse(JSON.stringify(o));

  /* --------------------------------------------------------------- demo db */
  const LS = {
    get(k, d) { try { const v = localStorage.getItem("ais." + k); return v ? JSON.parse(v) : d; } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem("ais." + k, JSON.stringify(v)); } catch (e) {} },
    del(k) { try { localStorage.removeItem("ais." + k); } catch (e) {} }
  };

  function demoDb() {
    return {
      projects: LS.get("projects", []),
      users: LS.get("users", []),
      taxonomy: LS.get("taxonomy", null) || { categories: TYPES.map((t) => ({ id: t.id, ar: t.ar, en: t.en, icon: t.icon })), tools: DEFAULT_TOOLS.map((n) => ({ id: n.toLowerCase().replace(/\s+/g, "-"), name: n })) },
      settings: LS.get("settings", { siteName: "AI Saudi", adminEmails: [] })
    };
  }
  function demoSave(db) {
    LS.set("projects", db.projects); LS.set("users", db.users);
    LS.set("taxonomy", db.taxonomy); LS.set("settings", db.settings);
  }

  /* ------------------------------------------------------------ firebase */
  let fb = null; // {app, db, auth, fns}
  async function initFirebase() {
    if (DEMO || fb) return fb;
    const v = "10.12.2";
    const [appMod, authMod, fsMod] = await Promise.all([
      import(`https://www.gstatic.com/firebasejs/${v}/firebase-app.js`),
      import(`https://www.gstatic.com/firebasejs/${v}/firebase-auth.js`),
      import(`https://www.gstatic.com/firebasejs/${v}/firebase-firestore.js`)
    ]);
    const app = appMod.initializeApp(FB);
    fb = { app, auth: authMod.getAuth(app), db: fsMod.getFirestore(app), A: authMod, F: fsMod };
    return fb;
  }

  /* ---------------------------------------------------------------- auth */
  let currentUser = null;     // {uid,email,displayName,role,status}
  let authReady = null;
  const authSubs = [];

  function notifyAuth() { authSubs.forEach((cb) => { try { cb(currentUser); } catch (e) {} }); }

  async function loadProfile(fbUser) {
    if (!fbUser) { currentUser = null; return; }
    const { F, db } = fb;
    let profile = { uid: fbUser.uid, email: fbUser.email || "", displayName: fbUser.displayName || (fbUser.email || "").split("@")[0], role: "user", status: "active", createdAt: now() };
    try {
      const snap = await F.getDoc(F.doc(db, "users", fbUser.uid));
      if (snap.exists()) profile = Object.assign(profile, snap.data());
      else await F.setDoc(F.doc(db, "users", fbUser.uid), profile);
    } catch (e) { /* rules may block; keep defaults */ }
    const settings = await Store.getSettings();
    const admins = (settings && settings.adminEmails) || [];
    if (admins.map((e) => String(e).toLowerCase()).includes(String(profile.email).toLowerCase())) profile.role = "admin";
    if (CFG.adminBootstrapEmail && String(profile.email).toLowerCase() === String(CFG.adminBootstrapEmail).toLowerCase()) profile.role = "admin";
    currentUser = profile;
  }

  const Store = {
    DEMO, TYPES, CITIES, STATUSES, DEFAULT_TOOLS,
    uid, now,

    async init() {
      if (DEMO) {
        const sess = LS.get("session", null);
        if (sess) {
          const db = demoDb();
          const u = db.users.find((x) => x.uid === sess.uid);
          currentUser = u || null;
        }
        authReady = Promise.resolve(currentUser);
        return { demo: true };
      }
      await initFirebase();
      authReady = new Promise((resolve) => {
        let first = true;
        fb.A.onAuthStateChanged(fb.auth, async (u) => {
          await loadProfile(u);
          if (first) { first = false; resolve(currentUser); }
          notifyAuth();
        });
      });
      await authReady;
      return { demo: false };
    },

    ready() { return authReady || Promise.resolve(currentUser); },
    onAuth(cb) { authSubs.push(cb); if (authReady) authReady.then(() => cb(currentUser)); },
    user() { return currentUser; },
    isAdmin() { return !!(currentUser && currentUser.role === "admin" && currentUser.status !== "suspended"); },

    async signInEmail(email, password) {
      if (DEMO) {
        const db = demoDb();
        const u = db.users.find((x) => x.email.toLowerCase() === email.toLowerCase());
        if (!u || u.pass !== password) throw new Error("auth/wrong-password");
        if (u.status === "suspended") throw new Error("auth/user-disabled");
        currentUser = Object.assign({}, u); delete currentUser.pass;
        LS.set("session", { uid: u.uid });
        notifyAuth(); return currentUser;
      }
      await initFirebase();
      const cred = await fb.A.signInWithEmailAndPassword(fb.auth, email, password);
      await loadProfile(cred.user); notifyAuth(); return currentUser;
    },

    async signUpEmail(email, password, displayName) {
      if (DEMO) {
        const db = demoDb();
        if (db.users.some((x) => x.email.toLowerCase() === email.toLowerCase())) throw new Error("auth/email-already-in-use");
        if (String(password).length < 6) throw new Error("auth/weak-password");
        const u = { uid: uid("u"), email, displayName: displayName || email.split("@")[0], pass: password, role: "user", status: "active", createdAt: now() };
        db.users.push(u); demoSave(db);
        currentUser = Object.assign({}, u); delete currentUser.pass;
        LS.set("session", { uid: u.uid });
        notifyAuth(); return currentUser;
      }
      await initFirebase();
      const cred = await fb.A.createUserWithEmailAndPassword(fb.auth, email, password);
      if (displayName) { try { await fb.A.updateProfile(cred.user, { displayName }); } catch (e) {} }
      await loadProfile(cred.user); notifyAuth(); return currentUser;
    },

    async signInGoogle() {
      if (DEMO) {
        // demo: create/reuse a fake google account
        const db = demoDb();
        let u = db.users.find((x) => x.email === "demo.google@aisaudi.sa");
        if (!u) {
          u = { uid: uid("u"), email: "demo.google@aisaudi.sa", displayName: "مستخدم تجريبي", role: "user", status: "active", createdAt: now() };
          db.users.push(u); demoSave(db);
        }
        currentUser = Object.assign({}, u);
        LS.set("session", { uid: u.uid });
        notifyAuth(); return currentUser;
      }
      await initFirebase();
      const provider = new fb.A.GoogleAuthProvider();
      const cred = await fb.A.signInWithPopup(fb.auth, provider);
      await loadProfile(cred.user); notifyAuth(); return currentUser;
    },

    async signOut() {
      if (DEMO) { LS.del("session"); currentUser = null; notifyAuth(); return; }
      await initFirebase();
      await fb.A.signOut(fb.auth);
      currentUser = null; notifyAuth();
    },

    async updateProfileName(name) {
      if (currentUser) { currentUser.displayName = name; }
      if (DEMO) { const db = demoDb(); const u = db.users.find((x) => x.uid === currentUser.uid); if (u) { u.displayName = name; demoSave(db); } notifyAuth(); return; }
      await initFirebase();
      await fb.F.setDoc(fb.F.doc(fb.db, "users", currentUser.uid), { displayName: name }, { merge: true });
      notifyAuth();
    },

    /* ------------------------------------------------------------ data */
    async listProjects(opts) {
      opts = opts || {};
      const all = await this._allProjects(opts);
      let rows = all;
      if (opts.status && opts.status !== "all") rows = rows.filter((p) => p.status === opts.status);
      if (opts.ownerId) rows = rows.filter((p) => p.ownerId === opts.ownerId);
      if (opts.type) rows = rows.filter((p) => p.type === opts.type);
      if (opts.city) rows = rows.filter((p) => p.city === opts.city);
      if (opts.tool) rows = rows.filter((p) => (p.tools || []).some((t) => t.toLowerCase() === String(opts.tool).toLowerCase()));
      if (opts.featured) rows = rows.filter((p) => p.featured);
      if (opts.q) {
        const q = String(opts.q).toLowerCase().trim();
        rows = rows.filter((p) => [p.name, p.nameEn, p.tagline, p.desc, p.city, p.ownerName, (p.tools || []).join(" "), (p.tags || []).join(" ")]
          .filter(Boolean).join(" ").toLowerCase().includes(q));
      }
      const sort = opts.sort || "newest";
      rows.sort((a, b) => sort === "oldest" ? (a.createdAt || 0) - (b.createdAt || 0)
        : sort === "views" ? (b.views || 0) - (a.views || 0)
        : (b.createdAt || 0) - (a.createdAt || 0));
      const total = rows.length;
      const page = opts.page || 1;
      const per = opts.per || 0;
      if (per) rows = rows.slice((page - 1) * per, page * per);
      return { rows, total };
    },

    async _allProjects(opts) {
      opts = opts || {};
      if (DEMO) return demoDb().projects.slice();
      await initFirebase();
      const { F, db } = fb;
      // Firestore can only answer a query it can prove against the rules:
      // visitors query approved projects, owners query their own, admins query everything.
      let q;
      if (this.isAdmin()) {
        q = F.query(F.collection(db, "projects"), F.limit(600));
      } else if (opts.ownerId) {
        q = F.query(F.collection(db, "projects"), F.where("ownerId", "==", opts.ownerId), F.limit(600));
      } else {
        q = F.query(F.collection(db, "projects"), F.where("status", "==", "approved"), F.limit(600));
      }
      const snap = await F.getDocs(q);
      return snap.docs.map((d) => Object.assign({ id: d.id }, d.data()));
    },

    async getProject(id) {
      if (DEMO) return demoDb().projects.find((p) => p.id === id) || null;
      await initFirebase();
      const snap = await fb.F.getDoc(fb.F.doc(fb.db, "projects", id));
      return snap.exists() ? Object.assign({ id: snap.id }, snap.data()) : null;
    },

    async saveProject(id, data) {
      if (!currentUser) throw new Error("auth/required");
      if (DEMO) {
        const db = demoDb();
        if (id) {
          const i = db.projects.findIndex((p) => p.id === id);
          if (i < 0) throw new Error("not-found");
          db.projects[i] = Object.assign(db.projects[i], data, { updatedAt: now() });
          demoSave(db); return db.projects[i];
        }
        const row = Object.assign({ id: uid("p"), views: 0, featured: false, status: "pending", createdAt: now(), updatedAt: now() }, data);
        db.projects.unshift(row); demoSave(db); return row;
      }
      await initFirebase();
      const { F, db } = fb;
      if (id) {
        await F.updateDoc(F.doc(db, "projects", id), Object.assign({}, data, { updatedAt: now() }));
        return Object.assign({ id }, data);
      }
      const ref = F.doc(F.collection(db, "projects"));
      const row = Object.assign({}, data, { views: 0, featured: false, status: "pending", createdAt: now(), updatedAt: now() });
      await F.setDoc(ref, row);
      return Object.assign({ id: ref.id }, row);
    },

    /* owner emails live in projectContacts, never in the public project document */
    async listContacts() {
      if (DEMO) return {};
      await initFirebase();
      const snap = await fb.F.getDocs(fb.F.query(fb.F.collection(fb.db, "projectContacts"), fb.F.limit(600)));
      const out = {};
      snap.docs.forEach((d) => { out[d.id] = d.data().email || ""; });
      return out;
    },
    hasPublicEmail(p) { return p.ownerEmail !== undefined || String(p.reviewedBy || "").includes("@"); },
    async moveEmail(p, savedEmail) {
      await initFirebase();
      const { F, db } = fb;
      const batch = F.writeBatch(db);
      if (p.ownerEmail && !savedEmail) batch.set(F.doc(db, "projectContacts", p.id), { ownerId: p.ownerId, email: p.ownerEmail });
      const patch = { ownerEmail: F.deleteField() };
      if (String(p.reviewedBy || "").includes("@")) patch.reviewedBy = F.deleteField();
      batch.update(F.doc(db, "projects", p.id), patch);
      await batch.commit();
    },

    async adminUpdateProject(id, patch) {
      if (!this.isAdmin()) throw new Error("permission-denied");
      if (DEMO) {
        const db = demoDb();
        const i = db.projects.findIndex((p) => p.id === id);
        if (i < 0) throw new Error("not-found");
        db.projects[i] = Object.assign(db.projects[i], patch, { updatedAt: now() });
        demoSave(db); return db.projects[i];
      }
      await initFirebase();
      await fb.F.updateDoc(fb.F.doc(fb.db, "projects", id), Object.assign({}, patch, { updatedAt: now() }));
    },

    async deleteProject(id) {
      if (DEMO) { const db = demoDb(); db.projects = db.projects.filter((p) => p.id !== id); demoSave(db); return; }
      await initFirebase();
      const batch = fb.F.writeBatch(fb.db);
      batch.delete(fb.F.doc(fb.db, "projects", id));
      batch.delete(fb.F.doc(fb.db, "projectContacts", id));
      await batch.commit();
    },

    async incView(id) {
      if (DEMO) {
        const db = demoDb(); const p = db.projects.find((x) => x.id === id);
        if (p) { p.views = (p.views || 0) + 1; demoSave(db); }
        return;
      }
      try {
        await initFirebase();
        await fb.F.updateDoc(fb.F.doc(fb.db, "projects", id), { views: fb.F.increment(1) });
      } catch (e) { /* view counting is best-effort */ }
    },

    /* users */
    async listUsers() {
      if (DEMO) return demoDb().users.map((u) => { const c = Object.assign({}, u); delete c.pass; return c; });
      await initFirebase();
      const snap = await fb.F.getDocs(fb.F.query(fb.F.collection(fb.db, "users"), fb.F.limit(500)));
      return snap.docs.map((d) => Object.assign({ uid: d.id }, d.data()));
    },
    async setUser(uidv, patch) {
      if (DEMO) { const db = demoDb(); const u = db.users.find((x) => x.uid === uidv); if (u) Object.assign(u, patch); demoSave(db); return; }
      await initFirebase();
      await fb.F.setDoc(fb.F.doc(fb.db, "users", uidv), patch, { merge: true });
    },

    /* taxonomy */
    async getTaxonomy() {
      if (DEMO) { const db = demoDb(); return { categories: db.taxonomy.categories.slice(), tools: db.taxonomy.tools.slice() }; }
      await initFirebase();
      const out = { categories: [], tools: [] };
      try {
        const s = await fb.F.getDoc(fb.F.doc(fb.db, "settings", "taxonomy"));
        if (s.exists()) return Object.assign(out, s.data());
      } catch (e) {}
      return { categories: TYPES.map((t) => ({ id: t.id, ar: t.ar, en: t.en, icon: t.icon })), tools: DEFAULT_TOOLS.map((n) => ({ id: n.toLowerCase().replace(/\s+/g, "-"), name: n })) };
    },
    async saveTaxonomy(tx) {
      if (DEMO) { const db = demoDb(); db.taxonomy = tx; demoSave(db); return; }
      await initFirebase();
      await fb.F.setDoc(fb.F.doc(fb.db, "settings", "taxonomy"), tx);
    },

    /* settings */
    async getSettings() {
      if (DEMO) return demoDb().settings;
      await initFirebase();
      try {
        const s = await fb.F.getDoc(fb.F.doc(fb.db, "settings", "app"));
        return s.exists() ? s.data() : { siteName: "AI Saudi", adminEmails: [] };
      } catch (e) { return { siteName: "AI Saudi", adminEmails: [] }; }
    },
    async saveSettings(patch) {
      if (DEMO) { const db = demoDb(); db.settings = Object.assign(db.settings, patch); demoSave(db); return; }
      await initFirebase();
      await fb.F.setDoc(fb.F.doc(fb.db, "settings", "app"), patch, { merge: true });
    },

    /* aggregates */
    async stats() {
      const all = await this._allProjects(opts);
      const users = DEMO ? demoDb().users : await this.listUsers().catch(() => []);
      const approved = all.filter((p) => p.status === "approved");
      return {
        total: all.length,
        approved: approved.length,
        pending: all.filter((p) => p.status === "pending").length,
        rejected: all.filter((p) => p.status === "rejected").length,
        suspended: all.filter((p) => p.status === "suspended").length,
        users: users.length,
        views: approved.reduce((s, p) => s + (p.views || 0), 0),
        cities: new Set(approved.map((p) => p.city).filter(Boolean)).size
      };
    },


    /* ------------------------------------------------- ads (no prices) */
    async listAds(all) {
      if (DEMO) return (LS.get("ads", []) || []).filter((a) => all || a.active);
      await initFirebase();
      const snap = await fb.F.getDocs(fb.F.query(fb.F.collection(fb.db, "ads"), fb.F.limit(50)));
      const rows = snap.docs.map((d) => Object.assign({ id: d.id }, d.data()));
      return rows.filter((a) => all || a.active).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
    },
    async saveAd(data, id) {
      if (DEMO) { const rows = LS.get("ads", []); if (id) { const i = rows.findIndex((a) => a.id === id); rows[i] = Object.assign(rows[i], data); } else rows.push(Object.assign({ id: uid("ad"), createdAt: now() }, data)); LS.set("ads", rows); return; }
      await initFirebase();
      if (id) await fb.F.updateDoc(fb.F.doc(fb.db, "ads", id), data);
      else await fb.F.setDoc(fb.F.doc(fb.F.collection(fb.db, "ads")), Object.assign({ createdAt: now() }, data));
    },
    async deleteAd(id) {
      if (DEMO) { LS.set("ads", LS.get("ads", []).filter((a) => a.id !== id)); return; }
      await initFirebase();
      await fb.F.deleteDoc(fb.F.doc(fb.db, "ads", id));
    },

    /* ------------------------------------- featured requests (no payment) */
    async createFeaturedRequest(data) {
      if (!currentUser) throw new Error("auth/required");
      const row = Object.assign({ status: "pending", userId: currentUser.uid, userEmail: currentUser.email, createdAt: now() }, data);
      if (DEMO) { const rows = LS.get("featuredRequests", []); rows.unshift(Object.assign({ id: uid("fr") }, row)); LS.set("featuredRequests", rows); return row; }
      await initFirebase();
      await fb.F.setDoc(fb.F.doc(fb.F.collection(fb.db, "featuredRequests")), row);
      return row;
    },
    async listFeaturedRequests(mine) {
      if (DEMO) { const rows = LS.get("featuredRequests", []); return mine ? rows.filter((r) => r.userId === currentUser.uid) : rows; }
      await initFirebase();
      const col = fb.F.collection(fb.db, "featuredRequests");
      const q = mine && currentUser ? fb.F.query(col, fb.F.where("userId", "==", currentUser.uid), fb.F.limit(100)) : fb.F.query(col, fb.F.limit(200));
      const snap = await fb.F.getDocs(q);
      return snap.docs.map((d) => Object.assign({ id: d.id }, d.data()));
    },
    async decideFeaturedRequest(id, status) {
      if (DEMO) { const rows = LS.get("featuredRequests", []); const r = rows.find((x) => x.id === id); if (r) { r.status = status; r.decidedAt = now(); } LS.set("featuredRequests", rows); return; }
      await initFirebase();
      await fb.F.updateDoc(fb.F.doc(fb.db, "featuredRequests", id), { status, decidedBy: currentUser ? currentUser.email : "", decidedAt: now() });
    },

    /* ------------------------------------------------- admin action log */
    async addLog(action, details) {
      const row = { action, details: details || "", adminEmail: currentUser ? currentUser.email : "", adminName: currentUser ? (currentUser.displayName || currentUser.email) : "", createdAt: now() };
      if (DEMO) { const rows = LS.get("adminLog", []); rows.unshift(Object.assign({ id: uid("log") }, row)); LS.set("adminLog", rows.slice(0, 300)); return; }
      try {
        await initFirebase();
        await fb.F.setDoc(fb.F.doc(fb.F.collection(fb.db, "adminLog")), row);
      } catch (e) { /* logging must never block the action */ }
    },
    async listLog() {
      if (DEMO) return LS.get("adminLog", []);
      await initFirebase();
      const snap = await fb.F.getDocs(fb.F.query(fb.F.collection(fb.db, "adminLog"), fb.F.limit(100)));
      return snap.docs.map((d) => Object.assign({ id: d.id }, d.data())).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
    },

    /* image helper: compress a File to a data URL */
    compressImage(file, maxDim, quality) {
      return new Promise((resolve, reject) => {
        if (!file.type.startsWith("image/")) return reject(new Error("not-image"));
        if (file.size > 4 * 1024 * 1024) return reject(new Error("too-large"));
        const img = new Image();
        const url = URL.createObjectURL(file);
        img.onload = () => {
          const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
          const w = Math.round(img.width * scale), h = Math.round(img.height * scale);
          const c = document.createElement("canvas");
          c.width = w; c.height = h;
          c.getContext("2d").drawImage(img, 0, 0, w, h);
          URL.revokeObjectURL(url);
          resolve(c.toDataURL("image/jpeg", quality || 0.8));
        };
        img.onerror = () => { URL.revokeObjectURL(url); reject(new Error("bad-image")); };
        img.src = url;
      });
    }
  };

  window.Store = Store;
})();
