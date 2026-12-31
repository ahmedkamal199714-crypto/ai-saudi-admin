/* Shared UI: language, header, footer, cards, toasts, formatting. */
(function () {
  const LSKEY = "ais.lang";
  let lang = localStorage.getItem(LSKEY) || (window.AI_SAUDI_CONFIG && window.AI_SAUDI_CONFIG.defaultLang) || "ar";

  const t = (k) => {
    const d = window.I18N[lang] || window.I18N.ar;
    return (k in d) ? d[k] : (window.I18N.ar[k] !== undefined ? window.I18N.ar[k] : k);
  };

  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  const fmtNum = (n) => {
    n = Number(n || 0);
    if (lang === "ar") {
      if (n >= 1000) return (n / 1000).toFixed(n % 1000 === 0 ? 0 : 1) + " ألف";
      return String(n);
    }
    if (n >= 1000) return (n / 1000).toFixed(n % 1000 === 0 ? 0 : 1) + "k";
    return String(n);
  };

  const fmtDate = (ts) => {
    if (!ts) return "";
    const d = new Date(ts);
    const loc = lang === "ar" ? "ar-SA" : "en-GB";
    try { return d.toLocaleDateString(loc, { year: "numeric", month: "short", day: "numeric" }); }
    catch (e) { return d.toISOString().slice(0, 10); }
  };

  const typeInfo = (id) => (window.Store.TYPES.find((x) => x.id === id) || { ar: id || "—", en: id || "—", icon: "•" });
  const typeLabel = (id) => { const x = typeInfo(id); return lang === "ar" ? x.ar : x.en; };

  const statusMeta = (s) => ({
    pending: { cls: "chip", key: "st_pending" },
    approved: { cls: "chip green", key: "st_approved" },
    rejected: { cls: "chip red", key: "st_rejected" },
    suspended: { cls: "chip dark", key: "st_suspended" }
  }[s] || { cls: "chip", key: "st_pending" });

  function applyStaticText(root) {
    (root || document).querySelectorAll("[data-i18n]").forEach((el) => { el.textContent = t(el.dataset.i18n); });
    (root || document).querySelectorAll("[data-i18n-ph]").forEach((el) => { el.setAttribute("placeholder", t(el.dataset.i18nPh)); });
    (root || document).querySelectorAll("[data-i18n-title]").forEach((el) => { el.setAttribute("title", t(el.dataset.i18nTitle)); });
  }

  function applyLang(next) {
    if (next) { lang = next; localStorage.setItem(LSKEY, lang); }
    document.documentElement.lang = lang;
    document.documentElement.dir = t("dir");
    applyStaticText(document);
    document.querySelectorAll("[data-lang-btn]").forEach((b) => { b.textContent = lang === "ar" ? "EN" : "العربية"; });
    document.dispatchEvent(new CustomEvent("ais:lang", { detail: { lang } }));
  }

  function toggleLang() { applyLang(lang === "ar" ? "en" : "ar"); }

  /* ---------------------------------------------------------------- toast */
  function toast(msg, kind) {
    let host = document.querySelector(".toast-host");
    if (!host) { host = document.createElement("div"); host.className = "toast-host"; document.body.appendChild(host); }
    const el = document.createElement("div");
    el.className = "toast " + (kind || "");
    el.textContent = msg;
    host.appendChild(el);
    setTimeout(() => { el.style.opacity = "0"; el.style.transition = ".3s"; setTimeout(() => el.remove(), 320); }, 4200);
  }


  /* --------------------------------------------------------------- icons */
  const ICON_PATHS = {
    website: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18"/><path d="M12 3c2.5 2.6 2.5 15.4 0 18-2.5-2.6-2.5-15.4 0-18z"/>',
    store: '<path d="M3 9l1.6-5h14.8L21 9"/><path d="M4.5 9v10.5h15V9"/><path d="M9.5 19.5V14h5v5.5"/>',
    mobile: '<rect x="7" y="2.5" width="10" height="19" rx="2.2"/><path d="M11 18.5h2"/>',
    webapp: '<rect x="3" y="3.5" width="18" height="17" rx="2.2"/><path d="M3 9h18"/><path d="M9 9v11.5"/>',
    saas: '<path d="M7 18.5a4.2 4.2 0 0 1-.4-8.4A5.6 5.6 0 0 1 17.3 11a3.8 3.8 0 0 1 .4 7.5H7z"/>',
    system: '<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8.5 20h7"/><path d="M12 16v4"/>',
    ai_tool: '<path d="M12 3.2l1.9 4.9 4.9 1.9-4.9 1.9L12 16.8l-1.9-4.9L5.2 10l4.9-1.9z"/><path d="M18.5 16.5l.8 2 2 .8-2 .8-.8 2-.8-2-2-.8 2-.8z"/>',
    service: '<path d="M13 2.5L4.5 14H11l-1 7.5L19.5 10H13z"/>'
  };
  function icon(name, size) {
    const p = ICON_PATHS[name];
    if (!p) return "";
    const s = size || 18;
    return `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${p}</svg>`;
  }

  /* --------------------------------------------------------------- header */
  function headerHtml(active) {
    const u = window.Store.user();
    const admin = window.Store.isAdmin();
    const nav = [
      ["index.html", "nav_home", "home"],
      ["projects.html", "nav_projects", "projects"],
      ["projects.html#categories", "nav_categories", "categories"],
      ["submit.html", "nav_add", "add"]
    ];
    const navHtml = nav.map(([href, key, id]) =>
      `<a href="${href}" class="${active === id ? "active" : ""}">${t(key)}</a>`).join("") +
      (admin ? `<a href="admin.html" class="${active === "admin" ? "active" : ""}">${t("nav_admin")}</a>` : "");

    const userArea = u
      ? `<div class="menu">
           <button class="user-chip" id="user-menu-btn" aria-label="${t("nav_dashboard")}">
             <span class="avatar">${esc((u.displayName || u.email || "?").slice(0, 1).toUpperCase())}</span>
             <span class="tiny">${esc((u.displayName || u.email || "").split("@")[0].slice(0, 14))}</span>
           </button>
           <div class="menu-pop hidden" id="user-menu">
             <a href="dashboard.html">${t("nav_dashboard")}</a>
             <a href="submit.html">${t("add_project")}</a>
             ${admin ? `<a href="admin.html">${t("nav_admin")}</a>` : ""}
             <button id="logout-btn">${t("logout")}</button>
           </div>
         </div>`
      : `<a class="btn ghost sm" href="login.html">${t("login")}</a>
         <a class="btn sm" href="submit.html">${t("add_project")}</a>`;

    return `
      <div class="container header-in">
        <a class="brand" href="index.html">
          <img src="assets/img/logo.svg" alt="AI Saudi">
          <span>${t("brand")}<span class="brand-sub">${t("brandSub")}</span></span>
        </a>
        <nav class="nav" id="main-nav">${navHtml}</nav>
        <div class="header-actions">
          <button class="lang-btn" data-lang-btn onclick="UI.toggleLang()">${lang === "ar" ? "EN" : "العربية"}</button>
          ${userArea}
          <button class="mobile-toggle" id="mobile-toggle" aria-label="menu">☰</button>
        </div>
      </div>`;
  }

  function mountHeader(active) {
    const host = document.getElementById("site-header");
    if (!host) return;
    const render = () => {
      host.innerHTML = headerHtml(active);
      const mb = document.getElementById("mobile-toggle");
      if (mb) mb.onclick = () => document.getElementById("main-nav").classList.toggle("open");
      const umb = document.getElementById("user-menu-btn");
      if (umb) umb.onclick = (e) => { e.stopPropagation(); document.getElementById("user-menu").classList.toggle("hidden"); };
      const lo = document.getElementById("logout-btn");
      if (lo) lo.onclick = async () => { await window.Store.signOut(); location.href = "index.html"; };
      document.addEventListener("click", () => { const m = document.getElementById("user-menu"); if (m) m.classList.add("hidden"); }, { once: true });
    };
    render();
    document.addEventListener("ais:lang", render);
    window.Store.onAuth(render);
  }

  /* --------------------------------------------------------------- footer */
  function mountFooter() {
    const host = document.getElementById("site-footer");
    if (!host) return;
    const render = () => {
      host.className = "site-footer";
      host.innerHTML = `
        <div class="container">
          <div class="cols">
            <div>
              <div class="brand" style="color:#fff;margin-bottom:10px">
                <img src="assets/img/logo.svg" alt=""> <span>${t("brand")}</span>
              </div>
              <p class="small" style="color:#A9B8B2;max-width:34ch">${t("footer_about")}</p>
            </div>
            <div>
              <h4>${t("footer_links")}</h4>
              <a href="index.html">${t("nav_home")}</a>
              <a href="projects.html">${t("nav_projects")}</a>
              <a href="submit.html">${t("nav_add")}</a>
              <a href="login.html">${t("login")}</a>
            </div>
            <div>
              <h4>${t("footer_types")}</h4>
              <a href="projects.html?type=website">${typeLabel("website")}</a>
              <a href="projects.html?type=store">${typeLabel("store")}</a>
              <a href="projects.html?type=mobile">${typeLabel("mobile")}</a>
              <a href="projects.html?type=saas">${typeLabel("saas")}</a>
            </div>
            <div>
              <h4>${t("footer_contact")}</h4>
              <a href="mailto:hello@aisaudi.sa">hello@aisaudi.sa</a>
              <a href="submit.html">${t("add_project")}</a>
            </div>
          </div>
          <div class="bottom">
            <span>© ${new Date().getFullYear()} ${t("brand")} — ${t("rights")}</span>
            <span>${t("brandSub")}</span>
          </div>
        </div>`;
    };
    render();
    document.addEventListener("ais:lang", render);
  }

  /* ---------------------------------------------------------------- cards */
  function projectCard(p) {
    const logo = p.logo ? `<img src="${esc(p.logo)}" alt="${esc(p.name)}" loading="lazy">`
      : `<span class="fallback">${esc((p.name || "?").slice(0, 1))}</span>`;
    return `
      <a class="pcard" href="project.html?id=${encodeURIComponent(p.id)}">
        ${p.featured ? `<span class="badge-featured">${t("featured_badge")}</span>` : ""}
        <div class="thumb">${logo}</div>
        <div class="body">
          <h3>${esc(p.name)}</h3>
          <div class="desc">${esc(p.tagline || p.desc || "")}</div>
          <div class="meta">
            <span class="chip green">${typeInfo(p.type).icon} ${esc(typeLabel(p.type))}</span>
            ${p.city ? `<span class="chip">${esc(p.city)}</span>` : ""}
          </div>
          <div class="visit">
            <span>${fmtNum(p.views || 0)} ${t("views")}</span>
            <span>${fmtDate(p.createdAt)}</span>
          </div>
        </div>
      </a>`;
  }

  function statusChip(s) { const m = statusMeta(s); return `<span class="${m.cls}">${t(m.key)}</span>`; }

  function qs(name) { return new URLSearchParams(location.search).get(name); }

  function debounce(fn, ms) { let h; return (...a) => { clearTimeout(h); h = setTimeout(() => fn(...a), ms); }; }

  window.UI = { t, esc, icon, fmtNum, fmtDate, typeLabel, typeInfo, applyLang, toggleLang, applyStaticText, toast, mountHeader, mountFooter, projectCard, statusChip, qs, debounce, get lang() { return lang; } };

  document.addEventListener("DOMContentLoaded", () => { applyLang(); });
})();
