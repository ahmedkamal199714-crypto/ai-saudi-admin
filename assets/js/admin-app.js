/* Standalone admin panel for AI Saudi (separate site from the public directory). */
(function () {
  const { t, esc, fmtNum, fmtDate, typeLabel } = window.UI;
  const SITE = (window.AI_SAUDI_CONFIG.siteUrl || "").replace(/\/$/, "");
  let tab = "stats";
  let taxonomy = { categories: [], tools: [] };
  let cache = { projects: [], users: [], settings: {}, contacts: {} };

  const el = (id) => document.getElementById(id);
  // The admin site shares an origin (and therefore a sign-in session) with the
  // public directory. Opening this link must never reuse that session: the
  // panel opens only after an explicit sign-in in this tab.
  const GATE_KEY = "ais-admin-signed";
  const VIEWS = ["login-view", "denied-view", "error-view", "shell"];
  const show = (id) => { VIEWS.forEach((x) => el(x).classList.toggle("hidden", x !== id)); };

  async function boot() {
    el("error-retry").onclick = () => location.reload();
    try {
      await window.Store.init();
    } catch (e) {
      show("error-view");
      el("error-text").textContent = "تعذّر الاتصال بقاعدة البيانات. تحقق من الشبكة ثم أعد المحاولة.";
      return;
    }
    UI.applyLang();
    const site = el("view-site"); if (SITE) { site.href = SITE; site.classList.remove("hidden"); }
    el("logout").onclick = async () => { sessionStorage.removeItem(GATE_KEY); await window.Store.signOut(); location.reload(); };
    el("denied-logout").onclick = async () => { sessionStorage.removeItem(GATE_KEY); await window.Store.signOut(); location.reload(); };
    el("login-form").onsubmit = onLogin;
    el("l-google").onclick = async () => {
      try {
        await window.Store.signInGoogle();
        sessionStorage.setItem(GATE_KEY, "1");
        route();
      } catch (e) { UI.toast("تعذّر الدخول بجوجل", "err"); }
    };
    route();
    document.addEventListener("ais:lang", () => { renderNav(); renderPanel(); });
  }

  async function onLogin(e) {
    e.preventDefault();
    const btn = el("l-submit"); btn.disabled = true;
    try {
      await window.Store.signInEmail(el("l-email").value.trim(), el("l-pass").value);
      sessionStorage.setItem(GATE_KEY, "1");
      route();
    } catch (err) { UI.toast("البريد أو كلمة المرور غير صحيحة", "err"); }
    finally { btn.disabled = false; }
  }

  async function route() {
    const u = window.Store.user();
    const gatePassed = sessionStorage.getItem(GATE_KEY) === "1";
    el("logout").classList.toggle("hidden", !u || !gatePassed);
    const who = el("who");
    if (who) { if (u) { who.style.display = ""; who.textContent = u.email || ""; } else { who.style.display = "none"; } }
    if (!u || !gatePassed) { show("login-view"); return; }
    if (!window.Store.isAdmin()) {
      el("denied-email").textContent = "أنت داخل بحساب: " + (u.email || "");
      show("denied-view"); return;
    }
    show("shell");
    await load();
  }

  async function load() {
    try {
      const [projects, users, tx, settings, ads, requests, log, contacts] = await Promise.all([
        window.Store.listProjects({ status: "all", sort: "newest" }),
        window.Store.listUsers().catch(() => []),
        window.Store.getTaxonomy(),
        window.Store.getSettings(),
        window.Store.listAds(true).catch(() => []),
        window.Store.listFeaturedRequests(false).catch(() => []),
        window.Store.listLog().catch(() => []),
        window.Store.listContacts().catch(() => ({}))
      ]);
      cache = { projects: projects.rows, users, settings, ads, requests, log, contacts };
      taxonomy = tx;
      renderNav(); renderPanel();
    } catch (e) {
      // Never leave an empty panel: say what failed and offer a retry.
      el("panel").innerHTML = `<div class="empty"><b>تعذّر تحميل بيانات اللوحة</b>
        <p style="margin:8px 0 16px">${esc(String(e && e.message || e))}</p>
        <button class="btn" onclick="location.reload()">إعادة المحاولة</button></div>`;
      el("admin-nav").innerHTML = "";
    }
  }

  const ownerEmail = (p) => cache.contacts[p.id] || p.ownerEmail || "";

  // Projects saved before emails were separated still carry them publicly.
  const exposed = () => cache.projects.filter((p) => window.Store.hasPublicEmail(p));
  function exposedHtml() {
    const n = exposed().length;
    return n ? `<div class="empty" style="margin-bottom:18px"><b>إيميلات مكشوفة في ${n} من المشاريع</b>
      <p style="margin:8px 0 16px">انقلها إلى سجل خاص لا تقرؤه إلا الإدارة وصاحب المشروع. لا يتغير أي شيء آخر في المشاريع.</p>
      <button class="btn" id="move-emails">نقل الإيميلات</button></div>` : "";
  }
  async function moveEmails() {
    const b = el("move-emails"); b.disabled = true;
    const rows = exposed();
    try {
      for (const p of rows) await window.Store.moveEmail(p, cache.contacts[p.id]);
      await window.Store.addLog("emails-made-private", String(rows.length));
      UI.toast("تم نقل الإيميلات", "ok");
    } catch (e) { UI.toast("تعذّر النقل: " + (e && e.code || ""), "err"); }
    load();
  }

  const pendingCount = () => cache.projects.filter((x) => x.status === "pending").length;

  function renderNav() {
    const tabs = [
      ["stats", t("a_stats"), ""],
      ["review", t("a_review"), pendingCount() ? `<span class="count">${pendingCount()}</span>` : ""],
      ["projects", t("a_projects"), `<span class="count">${cache.projects.length}</span>`],
      ["users", t("a_users"), `<span class="count">${cache.users.length}</span>`],
      ["requests", "طلبات التمييز", ""],
      ["ads", "الإعلانات", ""],
      ["log", "سجل الإدارة", ""],
      ["taxonomy", t("a_taxonomy"), ""],
      ["settings", t("a_settings"), ""]
    ];
    el("admin-nav").innerHTML = tabs.map(([id, label, badge]) =>
      `<button data-tab="${id}" class="${tab === id ? "active" : ""}"><span>${esc(label)}</span>${badge}</button>`).join("");
    document.querySelectorAll("#admin-nav button").forEach((b) => {
      b.onclick = () => { tab = b.dataset.tab; renderNav(); renderPanel(); };
    });
  }

  function renderPanel() {
    const host = el("panel");
    if (tab === "stats") host.innerHTML = statsHtml();
    if (tab === "review") host.innerHTML = reviewHtml();
    if (tab === "projects") host.innerHTML = projectsHtml();
    if (tab === "users") host.innerHTML = usersHtml();
    if (tab === "requests") host.innerHTML = requestsHtml();
    if (tab === "ads") host.innerHTML = adsHtml();
    if (tab === "log") host.innerHTML = logHtml();
    if (tab === "taxonomy") host.innerHTML = taxonomyHtml();
    if (tab === "settings") host.innerHTML = settingsHtml();
    host.insertAdjacentHTML("afterbegin", exposedHtml());
    const mv = el("move-emails"); if (mv) mv.onclick = moveEmails;
    wire();
  }

  const editLink = (id) => `${SITE}/submit.html?id=${encodeURIComponent(id)}`;
  const viewLink = (id) => `${SITE}/project.html?id=${encodeURIComponent(id)}`;

  function statsHtml() {
    const p = cache.projects;
    const approved = p.filter((x) => x.status === "approved");
    const s = [
      [t("a_total"), p.length], [t("a_published"), approved.length],
      [t("a_pending"), p.filter((x) => x.status === "pending").length],
      [t("a_rejected"), p.filter((x) => x.status === "rejected").length],
      [t("a_users_count"), cache.users.length],
      [t("a_views"), approved.reduce((n, x) => n + (x.views || 0), 0)]
    ];
    const recent = p.slice(0, 8).map((x) => `<tr>
        <td><a href="${viewLink(x.id)}" target="_blank" rel="noopener">${esc(x.name)}</a></td>
        <td>${UI.statusChip(x.status)}</td><td class="tiny muted">${fmtDate(x.createdAt)}</td></tr>`).join("")
      || `<tr><td colspan="3" class="muted">${t("no_projects")}</td></tr>`;
    return `
      <h2 style="margin-bottom:16px">${t("a_stats")}</h2>
      <div class="stat-grid">${s.map(([l, v]) => `<div class="stat"><b>${fmtNum(v)}</b><span>${esc(l)}</span></div>`).join("")}</div>
      <h3 style="margin:26px 0 12px">${t("latest")}</h3>
      <div class="table-wrap"><table><thead><tr><th>${t("th_project")}</th><th>${t("th_status")}</th><th>${t("th_date")}</th></tr></thead><tbody>${recent}</tbody></table></div>`;
  }

  function reviewHtml() {
    const pending = cache.projects.filter((x) => x.status === "pending");
    if (!pending.length) return `<h2 style="margin-bottom:16px">${t("a_review")}</h2><div class="empty"><b>${t("no_pending")}</b></div>`;
    return `<h2 style="margin-bottom:16px">${t("a_review")} <span class="chip">${pending.length}</span></h2>
      <div class="stack">${pending.map((p) => `
        <div class="review-item">
          <div class="head">
            <div>
              <div class="row wrap" style="gap:8px">
                <b style="font-size:17px">${esc(p.name)}</b>
                <span class="chip green">${esc(typeLabel(p.type))}</span>
                <span class="chip">${esc(p.city || "—")}</span>
              </div>
              <div class="small muted" style="margin-top:4px">${esc(p.tagline || "")}</div>
            </div>
            <a class="btn ghost sm" href="${esc(p.url)}" target="_blank" rel="noopener nofollow">${t("visit")} ↗</a>
          </div>
          <div class="small" style="color:var(--ink-2);max-height:140px;overflow:auto;white-space:pre-wrap">${esc(p.desc || "")}</div>
          <div class="row wrap" style="gap:6px">
            ${(p.tools || []).map((x) => `<span class="chip">${esc(x)}</span>`).join("")}
            <span class="chip">${esc(p.ownerName || "")}</span>
            <span class="chip">${esc(ownerEmail(p))}</span>
          </div>
          <div class="actions">
            <button class="btn sm approve" data-id="${esc(p.id)}">${t("approve")}</button>
            <button class="btn ghost sm reject" data-id="${esc(p.id)}">${t("reject")}</button>
            <a class="btn ghost sm" href="${editLink(p.id)}" target="_blank" rel="noopener">${t("edit")}</a>
          </div>
        </div>`).join("")}</div>`;
  }

  function projectsHtml() {
    return `<h2 style="margin-bottom:16px">${t("a_projects")}</h2>
      <div class="filters" style="margin-bottom:14px">
        <input id="ap-q" placeholder="${t("a_search")}">
        <select id="ap-status">
          <option value="all">${t("all")}</option>
          <option value="approved">${t("st_approved")}</option>
          <option value="pending">${t("st_pending")}</option>
          <option value="rejected">${t("st_rejected")}</option>
          <option value="suspended">${t("st_suspended")}</option>
        </select>
      </div>
      <div class="table-wrap"><table>
        <thead><tr><th>${t("th_project")}</th><th>${t("th_status")}</th><th>${t("th_views")}</th><th>${t("th_date")}</th><th>${t("th_actions")}</th></tr></thead>
        <tbody id="ap-body"></tbody>
      </table></div>`;
  }

  function renderProjectRows() {
    const q = (el("ap-q").value || "").toLowerCase();
    const st = el("ap-status").value;
    const rows = cache.projects.filter((p) =>
      (st === "all" || p.status === st) &&
      (!q || (p.name + " " + (p.ownerName || "") + " " + ownerEmail(p)).toLowerCase().includes(q)));
    el("ap-body").innerHTML = rows.map((p) => `
      <tr>
        <td><a href="${viewLink(p.id)}" target="_blank" rel="noopener">${esc(p.name)}</a>
          <div class="tiny muted">${esc(p.ownerName || "")}${p.featured ? ` · ${t("featured_badge")}` : ""}</div></td>
        <td>${UI.statusChip(p.status)}</td>
        <td>${fmtNum(p.views || 0)}</td>
        <td class="tiny muted">${fmtDate(p.createdAt)}</td>
        <td><div class="actions">
          ${p.status === "pending" ? `<button class="btn sm approve" data-id="${esc(p.id)}">${t("approve")}</button><button class="btn ghost sm reject" data-id="${esc(p.id)}">${t("reject")}</button>` : ""}
          ${p.status === "approved" ? `<button class="btn ghost sm suspend" data-id="${esc(p.id)}">${t("suspend")}</button>` : ""}
          ${(p.status === "suspended" || p.status === "rejected") ? `<button class="btn ghost sm approve" data-id="${esc(p.id)}">${t("restore")}</button>` : ""}
          <button class="btn ghost sm feat" data-id="${esc(p.id)}" data-on="${p.featured ? 1 : 0}">${p.featured ? t("unfeatured_toggle") : t("featured_toggle")}</button>
          <a class="btn ghost sm" href="${editLink(p.id)}" target="_blank" rel="noopener">${t("edit")}</a>
          <button class="btn ghost sm delp" data-id="${esc(p.id)}">${t("delete")}</button>
        </div></td>
      </tr>`).join("") || `<tr><td colspan="5" class="muted">${t("no_projects")}</td></tr>`;
    wireActions();
  }

  function usersHtml() {
    return `<h2 style="margin-bottom:16px">${t("a_users")}</h2>
      <div class="table-wrap"><table>
        <thead><tr><th>${t("name")}</th><th>${t("email")}</th><th>${t("th_project")}</th><th>${t("user_since")}</th><th>${t("th_actions")}</th></tr></thead>
        <tbody>${cache.users.map((u) => {
          const n = cache.projects.filter((p) => p.ownerId === u.uid).length;
          return `<tr>
            <td>${esc(u.displayName || "—")} ${u.role === "admin" ? `<span class="chip green">${t("nav_admin")}</span>` : ""} ${u.status === "suspended" ? `<span class="chip red">${t("st_suspended")}</span>` : ""}</td>
            <td class="tiny">${esc(u.email || "")}</td>
            <td>${n}</td>
            <td class="tiny muted">${fmtDate(u.createdAt)}</td>
            <td><div class="actions">
              <button class="btn ghost sm usr" data-uid="${esc(u.uid)}" data-status="${u.status === "suspended" ? "active" : "suspended"}">
                ${u.status === "suspended" ? t("activate_user") : t("suspend_user")}</button>
              <button class="btn ghost sm role" data-uid="${esc(u.uid)}" data-role="${u.role === "admin" ? "user" : "admin"}">
                ${u.role === "admin" ? "→ user" : "→ admin"}</button>
            </div></td></tr>`;
        }).join("") || `<tr><td colspan="5" class="muted">${t("no_users")}</td></tr>`}</tbody>
      </table></div>`;
  }

  function taxonomyHtml() {
    return `<h2 style="margin-bottom:16px">${t("a_taxonomy")}</h2>
      <div class="card-panel" style="margin-bottom:18px">
        <h3 style="margin-bottom:12px">${t("categories")}</h3>
        <div class="stack" style="gap:8px">
          ${taxonomy.categories.map((c, i) => `<div class="row between" style="border-bottom:1px solid var(--line-2);padding-bottom:8px">
            <span>${esc(c.ar)} <span class="tiny muted">${esc(c.en || "")}</span></span>
            <button class="btn ghost sm rmcat" data-i="${i}">${t("delete")}</button></div>`).join("")}
        </div>
        <div class="row wrap" style="margin-top:14px;gap:8px">
          <input id="new-cat-ar" placeholder="الاسم بالعربية" style="flex:1;min-width:140px;padding:9px 12px;border:1px solid var(--line);border-radius:8px;font-family:inherit">
          <input id="new-cat-en" placeholder="English name" style="flex:1;min-width:140px;padding:9px 12px;border:1px solid var(--line);border-radius:8px;font-family:inherit">
          <button class="btn sm" id="add-cat">${t("add_category")}</button>
        </div>
      </div>
      <div class="card-panel">
        <h3 style="margin-bottom:12px">${t("ai_tools")}</h3>
        <div class="row wrap" style="gap:8px">
          ${taxonomy.tools.map((x, i) => `<span class="chip">${esc(x.name)} <button class="rmtool" data-i="${i}" style="border:0;background:none;cursor:pointer;color:inherit;padding:0 0 0 4px">×</button></span>`).join("")}
        </div>
        <div class="row wrap" style="margin-top:14px;gap:8px">
          <input id="new-tool" placeholder="اسم الأداة" style="flex:1;min-width:160px;padding:9px 12px;border:1px solid var(--line);border-radius:8px;font-family:inherit">
          <button class="btn sm" id="add-tool">${t("add_tool")}</button>
        </div>
      </div>`;
  }


  function requestsHtml() {
    const rows = (cache.requests || []).filter((r) => r.status === "pending");
    if (!rows.length) return `<h2 style="margin-bottom:16px">طلبات التمييز</h2><div class="empty"><b>لا توجد طلبات تمييز بانتظار المراجعة</b></div>`;
    return `<h2 style="margin-bottom:16px">طلبات التمييز <span class="chip">${rows.length}</span></h2>
      <div class="stack">${rows.map((r) => `
        <div class="review-item">
          <div class="head">
            <div>
              <b style="font-size:16px">${esc(r.projectName || r.projectId)}</b>
              <div class="small muted" style="margin-top:4px">${esc(r.userEmail || "")}</div>
            </div>
            <span class="chip">${fmtDate(r.createdAt)}</span>
          </div>
          ${r.note ? `<div class="small" style="color:var(--ink-2);white-space:pre-wrap">${esc(r.note)}</div>` : ""}
          <div class="actions">
            <button class="btn sm reqok" data-id="${esc(r.id)}" data-pid="${esc(r.projectId)}">تمييز المشروع</button>
            <button class="btn ghost sm reqno" data-id="${esc(r.id)}">رفض الطلب</button>
          </div>
        </div>`).join("")}</div>`;
  }

  function adsHtml() {
    return `<h2 style="margin-bottom:16px">الإعلانات</h2>
      <div class="card-panel" style="margin-bottom:18px">
        <div class="field"><label>عنوان الإعلان</label><input id="ad-title" maxlength="90"></div>
        <div class="field"><label>نص الإعلان</label><textarea id="ad-body" style="min-height:80px" maxlength="400"></textarea></div>
        <div class="field"><label>الرابط (اختياري)</label><input id="ad-url" placeholder="https://"></div>
        <button class="btn" id="ad-save">إضافة الإعلان</button>
        <p class="hint" style="margin-top:8px">الإعلانات تظهر أعلى الصفحة الرئيسية بعلامة «إعلان»، بلا أسعار ولا دفع.</p>
      </div>
      <div class="table-wrap"><table>
        <thead><tr><th>الإعلان</th><th>الحالة</th><th>التاريخ</th><th>إجراءات</th></tr></thead>
        <tbody>${(cache.ads || []).map((a) => `<tr>
          <td><b>${esc(a.title)}</b><div class="tiny muted">${esc(a.body || "")}</div>${a.url ? `<div class="tiny"><a href="${esc(a.url)}" target="_blank" rel="noopener">${esc(a.url)}</a></div>` : ""}</td>
          <td>${a.active ? `<span class="chip green">ظاهر</span>` : `<span class="chip">موقوف</span>`}</td>
          <td class="tiny muted">${fmtDate(a.createdAt)}</td>
          <td><div class="actions">
            <button class="btn ghost sm adtoggle" data-id="${esc(a.id)}" data-on="${a.active ? 1 : 0}">${a.active ? "إيقاف" : "تشغيل"}</button>
            <button class="btn ghost sm addel" data-id="${esc(a.id)}">حذف</button>
          </div></td></tr>`).join("") || `<tr><td colspan="4" class="muted">لا توجد إعلانات</td></tr>`}</tbody>
      </table></div>`;
  }

  function logHtml() {
    const rows = cache.log || [];
    return `<h2 style="margin-bottom:16px">سجل الإدارة</h2>
      <div class="table-wrap"><table>
        <thead><tr><th>الإجراء</th><th>التفاصيل</th><th>المشرف</th><th>الوقت</th></tr></thead>
        <tbody>${rows.map((l) => `<tr>
          <td>${esc(l.action)}</td><td class="tiny">${esc(l.details || "")}</td>
          <td class="tiny muted">${esc(l.adminEmail || l.adminName || "")}</td>
          <td class="tiny muted">${fmtDate(l.createdAt)}</td></tr>`).join("") || `<tr><td colspan="4" class="muted">لا توجد عمليات مسجلة</td></tr>`}</tbody>
      </table></div>`;
  }

  function settingsHtml() {
    const s = cache.settings || {};
    return `<h2 style="margin-bottom:16px">${t("a_settings")}</h2>
      <div class="card-panel">
        <div class="field"><label>${t("brand")}</label><input id="s-name" value="${esc(s.siteName || "AI Saudi")}"></div>
        <div class="field"><label>بريد الإدارة</label>
          <input id="s-admins" value="${esc((s.adminEmails || []).join(", "))}" placeholder="you@example.com, second@example.com">
          <span class="hint">كل بريد هنا يفتح لوحة الإدارة بعد تسجيل الدخول.</span></div>
        <button class="btn" id="save-settings">${t("save")}</button>
      </div>`;
  }

  function wire() {
    if (tab === "projects") {
      el("ap-q").oninput = UI.debounce(renderProjectRows, 200);
      el("ap-status").onchange = renderProjectRows;
      renderProjectRows();
    }
    wireActions();
    document.querySelectorAll(".rmcat").forEach((b) => {
      b.onclick = async () => { taxonomy.categories.splice(+b.dataset.i, 1); await window.Store.saveTaxonomy(taxonomy); UI.toast(t("save"), "ok"); load(); };
    });
    document.querySelectorAll(".rmtool").forEach((b) => {
      b.onclick = async () => { taxonomy.tools.splice(+b.dataset.i, 1); await window.Store.saveTaxonomy(taxonomy); UI.toast(t("save"), "ok"); load(); };
    });
    document.querySelectorAll(".reqok").forEach((b) => {
      b.onclick = async () => {
        await window.Store.adminUpdateProject(b.dataset.pid, { featured: true });
        await window.Store.decideFeaturedRequest(b.dataset.id, "approved");
        await window.Store.addLog("featured-request-approved", b.dataset.pid);
        UI.toast(t("save"), "ok"); load();
      };
    });
    document.querySelectorAll(".reqno").forEach((b) => {
      b.onclick = async () => {
        await window.Store.decideFeaturedRequest(b.dataset.id, "rejected");
        await window.Store.addLog("featured-request-rejected", b.dataset.id);
        UI.toast(t("save"), "ok"); load();
      };
    });
    const adSave = el("ad-save");
    if (adSave) adSave.onclick = async () => {
      const title = el("ad-title").value.trim(); if (!title) return;
      await window.Store.saveAd({ title, body: el("ad-body").value.trim(), url: el("ad-url").value.trim(), active: true });
      await window.Store.addLog("ad-created", title);
      UI.toast(t("save"), "ok"); load();
    };
    document.querySelectorAll(".adtoggle").forEach((b) => {
      b.onclick = async () => {
        const ad = (cache.ads || []).find((x) => x.id === b.dataset.id);
        await window.Store.saveAd({ active: b.dataset.on !== "1" }, b.dataset.id);
        await window.Store.addLog("ad-toggled", (ad ? ad.title : b.dataset.id));
        load();
      };
    });
    document.querySelectorAll(".addel").forEach((b) => {
      b.onclick = async () => {
        await window.Store.deleteAd(b.dataset.id);
        await window.Store.addLog("ad-deleted", b.dataset.id);
        UI.toast(t("save"), "ok"); load();
      };
    });
    const addCat = el("add-cat");
    if (addCat) addCat.onclick = async () => {
      const ar = el("new-cat-ar").value.trim(); const en = el("new-cat-en").value.trim();
      if (!ar) return;
      taxonomy.categories.push({ id: "c-" + Date.now().toString(36), ar, en: en || ar });
      await window.Store.saveTaxonomy(taxonomy); UI.toast(t("save"), "ok"); load();
    };
    const addTool = el("add-tool");
    if (addTool) addTool.onclick = async () => {
      const name = el("new-tool").value.trim(); if (!name) return;
      taxonomy.tools.push({ id: name.toLowerCase().replace(/\s+/g, "-"), name });
      await window.Store.saveTaxonomy(taxonomy); UI.toast(t("save"), "ok"); load();
    };
    const saveS = el("save-settings");
    if (saveS) saveS.onclick = async () => {
      const adminEmails = el("s-admins").value.split(",").map((x) => x.trim()).filter(Boolean);
      await window.Store.saveSettings({ siteName: el("s-name").value.trim() || "AI Saudi", adminEmails });
      UI.toast(t("settings_saved"), "ok"); await load();
    };
  }

  function wireActions() {
    document.querySelectorAll(".approve").forEach((b) => {
      b.onclick = async () => {
        await window.Store.adminUpdateProject(b.dataset.id, { status: "approved", rejectionReason: "", reviewedBy: window.Store.user().uid, reviewedAt: Date.now(), approvedAt: Date.now() });
        await window.Store.addLog("project-approved", b.dataset.id);
        UI.toast(t("st_approved"), "ok"); load();
      };
    });
    document.querySelectorAll(".reject").forEach((b) => {
      b.onclick = () => {
        const reason = prompt(t("rejection_ph"));
        if (reason === null) return;
        if (!reason.trim()) { UI.toast(t("rejection_reason"), "err"); return; }
        window.Store.adminUpdateProject(b.dataset.id, { status: "rejected", rejectionReason: reason.trim(), reviewedBy: window.Store.user().uid, reviewedAt: Date.now() })
          .then(() => window.Store.addLog("project-rejected", b.dataset.id + " — " + reason.trim()))
          .then(() => { UI.toast(t("st_rejected"), "ok"); load(); });
      };
    });
    document.querySelectorAll(".suspend").forEach((b) => {
      b.onclick = async () => { await window.Store.adminUpdateProject(b.dataset.id, { status: "suspended" }); await window.Store.addLog("project-suspended", b.dataset.id); UI.toast(t("st_suspended"), "ok"); load(); };
    });
    document.querySelectorAll(".feat").forEach((b) => {
      b.onclick = async () => { await window.Store.adminUpdateProject(b.dataset.id, { featured: b.dataset.on !== "1" }); await window.Store.addLog(b.dataset.on === "1" ? "project-unfeatured" : "project-featured", b.dataset.id); UI.toast(t("save"), "ok"); load(); };
    });
    document.querySelectorAll(".delp").forEach((b) => {
      b.onclick = async () => { if (!confirm(t("delete_project_confirm"))) return; await window.Store.deleteProject(b.dataset.id); await window.Store.addLog("project-deleted", b.dataset.id); UI.toast(t("save"), "ok"); load(); };
    });
    document.querySelectorAll(".usr").forEach((b) => {
      b.onclick = async () => { await window.Store.setUser(b.dataset.uid, { status: b.dataset.status }); await window.Store.addLog("user-" + b.dataset.status, b.dataset.uid); UI.toast(t("save"), "ok"); load(); };
    });
    document.querySelectorAll(".role").forEach((b) => {
      b.onclick = async () => { await window.Store.setUser(b.dataset.uid, { role: b.dataset.role }); UI.toast(t("save"), "ok"); load(); };
    });
  }

  document.addEventListener("DOMContentLoaded", boot);
})();
