"use client";

import Link from "next/link";
import Image from "next/image";
import { useParams, useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowLeft, BookOpen, Compass, Contrast, FileText, Headphones, Heart, Languages, Library, LogOut, Menu, Pencil, Search, UserRound, Award, Shield, X } from "lucide-react";
import { browserLocalPersistence, browserSessionPersistence, createUserWithEmailAndPassword, GoogleAuthProvider, onAuthStateChanged, sendPasswordResetEmail, setPersistence, signInWithEmailAndPassword, signInWithPopup, signOut, updateProfile } from "firebase/auth";
import { collection, doc, getDoc, onSnapshot, serverTimestamp, setDoc } from "firebase/firestore";
import { activeSubscription, audioSource, auth, catalogItem, db, hasMediaSubscription, normalizePlanId, purchaseIds, purchaseUrl, subscriptionUrl, supportsPlan, termsPath } from "./firebase";
import { supportedLanguages, translate } from "./i18n";
import Detail from "./detail";
import Cover from "./cover";
import Admin from "./admin";
import { demoBook } from "./demo";
import booksIllustration from "../assets/books.png";
import subscriptionIllustration from "../assets/sub.png";

const navigation = [
  ["nav.discover", "/", Compass], ["nav.search", "/pesquisa", Search],
  ["nav.library", "/biblioteca", Library], ["nav.summaries", "/resumos", FileText],
  ["nav.audiobooks", "/audiolivros", Headphones], ["nav.favorites", "/favoritos", Heart],
  ["nav.plans", "/planos", Award], ["nav.profile", "/perfil", UserRound],
];
const paths = new Set(navigation.map(([, path]) => path.slice(1)));
const accountPaths = new Set(["/biblioteca", "/favoritos", "/perfil"]);
const itemPath = item => `/${item.type}/${encodeURIComponent(item.id)}`;
const loginPath = path => `/login?voltar=${encodeURIComponent(path)}`;
const money = (value, language) => new Intl.NumberFormat(language, { maximumFractionDigits: 2 }).format(value) + " MZN";
const emptyAccount = { uid: null, profile: {}, profileLoaded: false, purchases: { books: new Set(), summaries: new Set() }, loaded: false };

function Brand({ onClick, t }) {
  return (
    <Link href="/" className="brand" onClick={onClick} aria-label={t("brand.home")}>
      <img src="/assets/images/rinob.png" alt="" width={421} height={593} />
    </Link>
  );
}

function useSite() {
  const [user, setUser] = useState(undefined);
  const [catalog, setCatalog] = useState({});
  const [account, setAccount] = useState(emptyAccount);
  const [theme, setTheme] = useState("light");
  const [claims, setClaims] = useState(null);
  const [localTest, setLocalTest] = useState(false);
  const [language, setLanguage] = useState("pt");
  useEffect(() => {
    setLocalTest(["localhost", "127.0.0.1", "[::1]"].includes(window.location.hostname));
    setTheme(localStorage.getItem("rino-web-theme") || (window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light"));
    const savedLanguage = localStorage.getItem("rino-web-language");
    if (supportedLanguages.some(({ code }) => code === savedLanguage)) setLanguage(savedLanguage);
    navigator.serviceWorker?.getRegistrations().then(registrations => {
      for (const registration of registrations) {
        const worker = registration.active || registration.waiting || registration.installing;
        if (worker && new URL(worker.scriptURL).pathname === "/flutter_service_worker.js") {
          registration.unregister();
        }
      }
    }).catch(() => {});
    return onAuthStateChanged(auth, setUser);
  }, []);
  useEffect(() => {
    const stops = [["books", "livro"], ["resumos", "resumo"]].map(([key, type]) =>
      onSnapshot(collection(db, key), result => {
        const items = result.docs.map(entry => catalogItem(entry, type)).filter(item => item.title)
          .sort((a, b) => b.date - a.date);
        setCatalog(current => ({ ...current, [key]: { items } }));
      }, () => setCatalog(current => ({ ...current, [key]: { items: [], error: true } }))));
    return () => stops.forEach(stop => stop());
  }, []);
  useEffect(() => {
    if (!user) return;
    let active = true;
    user.getIdTokenResult().then(result => {
      if (active) setClaims({ uid: user.uid, admin: result.claims.admin === true });
    }).catch(() => {});
    const update = change => setAccount(current => ({ ...(current.uid === user.uid ? current : emptyAccount), uid: user.uid, ...change }));
    const profile = onSnapshot(doc(db, "Usuarios", user.uid),
      result => update({ profile: result.data() || {}, profileLoaded: true }),
      () => update({ profile: {}, profileLoaded: true }));
    const purchases = onSnapshot(collection(db, "Usuarios", user.uid, "compras"),
      result => update({ purchases: purchaseIds(result.docs), loaded: true }), () => update({ loaded: true }));
    return () => { active = false; profile(); purchases(); };
  }, [user]);
  const toggleTheme = () => {
    const next = theme === "dark" ? "light" : "dark";
    localStorage.setItem("rino-web-theme", next);
    setTheme(next);
  };
  const changeLanguage = code => {
    if (!supportedLanguages.some(({ code: supportedCode }) => supportedCode === code)) return;
    localStorage.setItem("rino-web-language", code);
    setLanguage(code);
  };
  const t = useCallback((key, values) => translate(language, key, values), [language]);
  const current = user && account.uid === user.uid ? account : emptyAccount;
  const books = catalog.books?.items || [];
  const role = String(current.profile.role || "").trim().toLowerCase();
  const canAdmin = Boolean(user) && (
    (claims?.uid === user.uid && claims.admin)
    || ["admin", "administrador", "manager", "gestor", "super_admin", "super administrador", "super-administrador", "super admin"].includes(role)
    || [true, "true", "Full-admin"].includes(current.profile.permitionFull)
  );
  const allSummaries = catalog.resumos?.items || [];
  const subscribed = Boolean(user) && hasMediaSubscription(current.profile);
  const canAccess = item => subscribed && (item.type === "livro"
      || current.purchases.summaries.has(item.id) || current.purchases.summaries.has(item.related)
      || activeSubscription(current.profile, "fullAccess")
      || (activeSubscription(current.profile, "resumo") && supportsPlan(item, current.profile.resumoSubscriptionPlan)));
  return { user, ...current, books, summaries: allSummaries.filter(item => item.public), upcoming: allSummaries.filter(item => item.upcoming),
    loading: !catalog.books || !catalog.resumos, error: Boolean(catalog.books?.error || catalog.resumos?.error),
    theme, toggleTheme, canAccess, subscribed, canAdmin, localTest, language, changeLanguage, t };
}

export default function Rino() {
  const { route = [] } = useParams();
  const [section = "", id] = route;
  const site = useSite();
  const router = useRouter();
  const [menu, setMenu] = useState(false);
  const [message, setMessage] = useState("");
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const menuButton = useRef(null);
  const drawerClose = useRef(null);
  const closeMenu = useCallback(() => {
    setMenu(false);
    requestAnimationFrame(() => menuButton.current?.focus({ preventScroll: true }));
  }, []);
  useEffect(() => { setMenu(false); setMessage(""); setQuery(new URLSearchParams(location.search).get("q") || ""); }, [section, id]);
  useEffect(() => {
    if (!menu) return;
    drawerClose.current?.focus({ preventScroll: true });
    const desktop = window.matchMedia("(width > 900px)");
    const closeOnDesktop = event => { if (event.matches) setMenu(false); };
    const closeOnEscape = event => {
      if (event.key === "Escape") closeMenu();
    };
    window.addEventListener("keydown", closeOnEscape);
    desktop.addEventListener("change", closeOnDesktop);
    return () => {
      window.removeEventListener("keydown", closeOnEscape);
      desktop.removeEventListener("change", closeOnDesktop);
    };
  }, [menu, closeMenu]);
  const demoRoute = section === "demonstracao";
  const detail = section === "livro" || section === "resumo" || demoRoute;
  const item = demoRoute ? (site.localTest ? demoBook : null)
    : detail ? (section === "livro" ? site.books : site.summaries).find(entry => entry.id === id || entry.documentId === id) : null;
  const submitSearch = event => {
    event.preventDefault();
    const term = search.trim();
    setQuery(term);
    router.push(`/pesquisa?${new URLSearchParams({ q: term })}`);
  };
  const logout = async () => {
    try { await signOut(auth); router.push("/"); }
    catch { setMessage(site.t("common.loginError")); }
  };

  if (["login", "cadastro", "recuperar"].includes(section)) {
    return <div data-theme={site.theme} lang={site.language} dir={site.language === "ar" ? "rtl" : "ltr"}><AuthScreen key={section} mode={section} site={site} /></div>;
  }
  return <div className={`workspace ${detail ? "detail-workspace" : ""}`} data-theme={site.theme} lang={site.language} dir={site.language === "ar" ? "rtl" : "ltr"}>
    {menu && <button className="menu-shade" tabIndex={-1} aria-label={site.t("nav.closeMenu")} onClick={closeMenu} />}
    <aside id="site-menu" className={`sidebar ${menu ? "menu-open" : ""}`}>
      {menu && <button ref={drawerClose} className="icon-button drawer-close" aria-label={site.t("nav.closeMenu")} onClick={closeMenu}><X size={19} /></button>}
      <Brand onClick={() => setMenu(false)} t={site.t} />
      <nav aria-label={site.t("nav.primary")}>{navigation.filter(([, path]) => !accountPaths.has(path) || site.user).map(([label, path, Icon]) => <Link key={path} href={path} onClick={() => setMenu(false)}
        aria-current={section === path.slice(1) || (detail && path === "/") ? "page" : undefined}><Icon size={20} />{site.t(label)}</Link>)}</nav>
      {site.user && <button className="logout" onClick={logout}><LogOut size={20} />{site.t("nav.signOut")}</button>}
    </aside>
    <div className="workspace-main" inert={menu}>
      <header className="topbar">
        <button ref={menuButton} className="icon-button menu-button" aria-label={menu ? site.t("nav.closeMenu") : site.t("nav.openMenu")}
          aria-expanded={menu} aria-controls="site-menu" onClick={() => setMenu(!menu)}><Menu size={20} /></button>
        {detail ? <Link href="/" className="back"><ArrowLeft size={18} />{site.t("nav.backToCatalog")}</Link>
          : <form className="search-bar" onSubmit={submitSearch}>
            <button type="submit" aria-label={site.t("nav.search")}><Search size={19} aria-hidden="true" /></button>
            <input type="search" enterKeyHint="search" aria-label={site.t("nav.search")} value={search}
              onChange={event => setSearch(event.target.value)} placeholder={site.t("search.placeholder")} />
          </form>}
        <div className="topbar-actions">
          {site.canAdmin && <Link className="icon-button" href="/admin" aria-label={site.t("nav.admin")}><Shield size={19} /></Link>}
          <label className="language-control">
            <span className="sr-only">{site.t("language")}</span>
            <select aria-label={site.t("language")} value={site.language} onChange={event => site.changeLanguage(event.target.value)}>
              {supportedLanguages.map(({ code, name }) => <option key={code} value={code}>{name}</option>)}
            </select>
          </label>
          <button className="icon-button" aria-label={site.t("nav.theme")} onClick={site.toggleTheme}><Contrast size={20} /></button>
            {site.user ? <Link className="account" href="/perfil" aria-label={site.t("nav.profile")}>
              {site.user.photoURL ? <img src={site.user.photoURL} alt="" /> : <UserRound size={20} />}
              <span>{site.user.displayName || site.t("nav.profile")}{activeSubscription(site.profile, "resumo") && <small>{site.profile.resumoSubscriptionPlan}</small>}</span>
          </Link> : <Link href={loginPath(`/${route.map(encodeURIComponent).join("/")}`)}>{site.t("nav.signIn")}</Link>}
        </div>
      </header>
      {message && <p className="notice" role="alert">{message}</p>}
      {detail ? item ? <Detail key={`${item.type}/${item.id}/${site.user?.uid ?? ""}`} item={item} site={site} />
        : <p className="notice">{site.loading ? site.t("catalog.pageLoading") : site.t("catalog.unavailable")}</p>
        : section === "admin" ? <Admin allowed={site.canAdmin} t={site.t} />
          : section === "planos" ? <Plans site={site} />
          : section === "perfil" ? <Profile key={site.user?.uid} site={site} logout={logout} />
            : paths.has(section) ? <Catalogue key={section} section={section} query={query} site={site} />
              : <p className="notice">{site.t("catalog.unavailable")}</p>}
    </div>
  </div>;
}

function Catalogue({ section, query, site }) {
  const [category, setCategory] = useState("");
  const [onlyAvailable, setOnlyAvailable] = useState(false);
  const [preview, setPreview] = useState(null);
  const [term, setTerm] = useState(query);
  useEffect(() => setTerm(query), [query]);
  const favoriteIds = new Set(site.profile.favoriteBooks || []);
  const summaryIds = new Set(site.profile.resumosBiblioteca || []);
  const identify = item => `${item.type}/${item.id}`;
  const discover = !section;
  const privatePage = section === "favoritos" || section === "biblioteca";
  const library = section === "biblioteca";
  const loading = site.loading || (library && (!site.loaded || !site.profileLoaded));
  const all = [...site.books, ...site.summaries];
  const items = all.filter(item => {
    if (section === "resumos") return item.type === "resumo";
    if (section === "audiolivros") {
      const audio = audioSource(item, site.books);
      return Boolean(audio.path || audio.summaryId);
    }
    if (section === "favoritos") return favoriteIds.has(item.id) || favoriteIds.has(identify(item));
    if (section === "biblioteca") return item.type === "livro"
      ? site.purchases.books.has(item.id) || site.profile.livrosBiblioteca?.includes(item.id)
      : summaryIds.has(item.id) || site.purchases.summaries.has(item.id);
    return true;
  });
  const genres = [...new Set(items.map(item => item.genre).filter(Boolean))];
  const matching = items.filter(item => (!category || item.genre === category)
    && (!onlyAvailable || (item.type === "resumo" && site.canAccess(item)))
    && (!term || `${item.title} ${item.author} ${item.genre}`.toLocaleLowerCase().includes(term.toLocaleLowerCase().trim())));
  const recommended = [...items].sort((a, b) => b.rating - a.rating).slice(0, 4);
  const selected = items.find(item => identify(item) === preview) || recommended[2] || recommended[0];
  const showShelf = (available = false) => {
    setCategory(""); setOnlyAvailable(available);
    document.getElementById("estante")?.scrollIntoView({ behavior: "smooth" });
  };
  if (library && site.user === undefined) return <p className="notice" role="status">{site.t("catalog.loading")}</p>;
  if (privatePage && !site.user) return <div className="notice">
    <h1>{site.t(navigation.find(([, path]) => path === `/${section}`)?.[0])}</h1>
    <Link className="button primary" href={loginPath(`/${section}`)}>{site.t("nav.signInToContinue")}</Link>
  </div>;
  if (library && !loading && !site.error && !items.length) {
    return <main className="catalog library-empty-page">
      <h1>{site.t("nav.library")}</h1>
      <section className="library-empty">
        <Image src={booksIllustration} alt="" sizes="(max-width: 480px) 60vw, 260px" />
        <h2>{site.t("library.emptyTitle")}</h2>
        <p>{site.t("library.emptyInstructions")}</p>
        <Link className="button primary" href="/">{site.t("catalog.explore")}</Link>
      </section>
    </main>;
  }
  return <div className={`catalog-layout ${discover && selected ? "with-preview" : ""}`}>
    <main className="catalog">
      {discover ? <section className="hero">
        <div><span className="accent">{site.t("catalog.heroEyebrow")}</span><h1>{site.t("catalog.heroTitle")}</h1>
          <p>{site.t("catalog.heroDescription")}</p>
          <div className="actions"><button className="button brown" onClick={() => showShelf()}>{site.t("catalog.explore")}</button>
            <button className="plain accent" onClick={() => showShelf(true)}>{site.t("catalog.availableSummaries")}</button>
            {site.localTest && site.subscribed && <Link className="button neutral" href="/demonstracao">{site.t("catalog.tryReader")}</Link>}</div>
        </div>
        <div className="hero-covers">{recommended.slice(0, 3).map(item => <Cover key={identify(item)} item={item} />)}</div>
      </section> : <h1>{site.t(navigation.find(([, path]) => path === `/${section}`)?.[0])}</h1>}
      {section === "pesquisa" && <input className="search-input" value={term} onChange={event => setTerm(event.target.value)} placeholder={site.t("search.placeholder")} aria-label={site.t("search.placeholder")} />}
      {loading && <p role="status">{site.t("catalog.loading")}</p>}
      {site.error && <p role="alert">{site.t("catalog.error")} <button onClick={() => location.reload()}>{site.t("catalog.retry")}</button></p>}
      {discover && recommended.length > 0 && <section className="shelf">
        <div className="section-title"><h2>{site.t("catalog.recommended")}</h2><button className="plain accent" onClick={() => showShelf()}>{site.t("catalog.viewAll")}</button></div>
        <div className="cards">{recommended.map(item => <CatalogCard key={identify(item)} item={item} selected={selected === item} featured t={site.t} onPreview={() => setPreview(identify(item))} />)}</div>
      </section>}
      <section id="estante" className="shelf"><h2>{site.t("catalog.exploreCategories")}</h2>
        <div className="filters"><button aria-pressed={!category && !onlyAvailable} onClick={() => { setCategory(""); setOnlyAvailable(false); }}>{site.t("catalog.all")}</button>
          {genres.map(genre => <button key={genre} aria-pressed={category === genre} onClick={() => { setCategory(genre); setOnlyAvailable(false); }}>{genre}</button>)}</div>
        {!loading && !matching.length && <p>{site.t("catalog.empty")}</p>}
        <div className="cards">{matching.map(item => <CatalogCard key={identify(item)} item={item} t={site.t} onPreview={discover ? () => setPreview(identify(item)) : undefined} />)}</div>
      </section>
      {discover && site.upcoming.length > 0 && <section className="shelf"><h2>{site.t("catalog.upcoming")}</h2>
        <div className="cards">{site.upcoming.map(item => <article className="book-card" key={identify(item)}><Cover item={item} /><strong>{item.title}</strong><small>{item.author}</small></article>)}</div></section>}
    </main>
    {discover && selected && <aside className="preview" key={identify(selected)}>
      <div><Cover item={selected} /><h2>{selected.title}</h2><p>{selected.author}</p>
        {selected.rating > 0 && <p className="rating">★★★★★ {selected.rating.toFixed(1)}</p>}
        {selected.pages && <p className="preview-facts">{site.t("catalog.pages", { count: selected.pages })}</p>}
        {(selected.type === "livro" || site.canAccess(selected)) && <p className="preview-description">{selected.description}</p>}
      </div><Link className="button gold" href={itemPath(selected)}><BookOpen size={18} />{site.t("catalog.details")}</Link>
    </aside>}
  </div>;
}

function CatalogCard({ item, featured, selected, onPreview, t }) {
  return <Link href={itemPath(item)} className={`book-card ${selected ? "selected" : ""}`} onMouseEnter={onPreview} onFocus={onPreview}>
    <Cover item={item} /><strong>{item.title}</strong><small>{item.author}</small>
    {featured && <div className="card-meta"><span>{item.rating > 0 ? `${item.rating.toFixed(1)} ★` : ""}</span>
      {item.type === "livro" && item.price === 0 ? <span className="free">{t("catalog.free")}</span> : <span className="accent">
        {item.type === "resumo" ? t("catalog.summary") : item.audio ? t("catalog.audiobook") : t("catalog.ebook")}</span>}</div>}
  </Link>;
}

function AuthScreen({ mode, site }) {
  const t = site.t;
  const router = useRouter();
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const isNew = mode === "cadastro";
  const reset = mode === "recuperar";
  const returnTo = () => {
    const path = new URLSearchParams(location.search).get("voltar");
    return path?.startsWith("/") && !path.startsWith("//") && !path.includes("\\") ? path : "/";
  };
  const run = async (action, keep = false, formMode = mode) => {
    setBusy(true); setStatus("");
    try {
      await setPersistence(auth, keep ? browserLocalPersistence : browserSessionPersistence);
      const result = await action();
      if (reset) { setStatus(t("auth.resetSent")); return; }
      if (formMode !== "login") {
        const user = result.user;
        const ref = doc(db, "Usuarios", user.uid);
        if (!(await getDoc(ref)).exists()) await setDoc(ref, {
          uid: user.uid, name: user.displayName || "", displayName: user.displayName || "",
          email: user.email || "", photoURL: user.photoURL || "", photoPerfil: user.photoURL || "",
          telefone: user.phoneNumber || "", favoriteBooks: [], createdAt: serverTimestamp(),
        });
      }
      router.push(returnTo());
    } catch (error) {
      setStatus(error.code === "auth/popup-closed-by-user" ? t("auth.cancelled")
        : error.code === "auth/weak-password" ? t("auth.weakPassword")
          : t("auth.failure"));
    } finally { setBusy(false); }
  };
  const submit = event => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const email = data.get("email").trim();
    const password = data.get("password");
    run(async () => {
      if (reset) return sendPasswordResetEmail(auth, email);
      if (!isNew) return signInWithEmailAndPassword(auth, email, password);
      const credential = await createUserWithEmailAndPassword(auth, email, password);
      await updateProfile(credential.user, { displayName: data.get("name").trim() });
      return credential;
    }, data.has("remember"));
  };
  return <main className="auth-layout">
    <div className="auth-photo">
      <blockquote>{t("auth.quote")}</blockquote>
    </div>
    <div className="auth-panel">
      <label className="language-control auth-language">
        <span className="sr-only">{t("language")}</span>
        <select aria-label={t("language")} value={site.language} onChange={event => site.changeLanguage(event.target.value)}>
          {supportedLanguages.map(({ code, name }) => <option key={code} value={code}>{name}</option>)}
        </select>
      </label>
      <button className="icon-button auth-theme" aria-label={t("nav.theme")} onClick={site.toggleTheme}><Contrast size={20} /></button>
      <div className="auth-form"><Brand t={t} />
        <h1>{reset ? t("auth.recover") : isNew ? t("auth.createAccount") : t("auth.signIn")}</h1>
        {!reset && <p>{t("auth.description")}</p>}
        <form onSubmit={submit}>
          {isNew && <label>{t("auth.name")}<input required name="name" autoComplete="name" /></label>}
          <label>{t("auth.email")}<input required name="email" type="email" placeholder={t("auth.emailPlaceholder")} autoComplete="email" /></label>
          {!reset && <label>{t("auth.password")}<input required name="password" type="password" minLength={6}
            autoComplete={isNew ? "new-password" : "current-password"} /></label>}
          {!reset && !isNew && <div className="auth-links"><label><input type="checkbox" name="remember" />{t("auth.remember")}</label>
            <Link href="/recuperar">{t("auth.forgotPassword")}</Link></div>}
          <button disabled={busy} className="button auth-submit">{busy ? t("auth.wait") : reset ? t("auth.resetEmail") : isNew ? t("auth.createAccount") : t("auth.openAccount")}</button>
        </form>
        {status && <p role="status">{status}</p>}
        {mode === "login" ? <><p>{t("auth.noAccount")} <Link href="/cadastro">{t("auth.createAccount")}</Link></p>
          <div className="social"><small>{t("auth.or")}</small><button className="button google-button"
            disabled={busy} onClick={() => run(() => signInWithPopup(auth, new GoogleAuthProvider()), true, "google")}>
            <img src="/assets/images/google.svg" width={20} height={20} alt="" />
            {t("auth.continueGoogle")}
          </button></div></>
          : <Link href="/login">{t("auth.signIn")}</Link>}
      </div>
    </div>
  </main>;
}

function Plans({ site }) {
  const t = site.t;
  const [config, setConfig] = useState(undefined);
  const [target, setTarget] = useState("");
  useEffect(() => {
    setTarget(new URLSearchParams(location.search).get("resumo") || "");
    return onSnapshot(doc(db, "subscription_config", "settings"), result => setConfig(result.data() || null), () => setConfig(null));
  }, []);
  const summary = site.summaries.find(item => item.id === target);
  const periods = {
    mensal: { label: t("plans.monthly"), duration: t("plans.month"), months: 1 },
    trimestral: { label: t("plans.quarterly"), duration: t("plans.threeMonths"), months: 3 },
    anual: { label: t("plans.annual"), duration: t("plans.year"), months: 12 },
  };
  const summarySubscription = activeSubscription(site.profile, "resumo");
  const fullAccessSubscription = activeSubscription(site.profile, "fullAccess");
  const currentPlan = summarySubscription ? normalizePlanId(site.profile.resumoSubscriptionPlan) : "";
  const summaryPlanLabel = periods[currentPlan]?.label || currentPlan || t("plans.eyebrow");
  const plans = Object.entries(config?.precos || {})
    .filter(([key, value]) =>
      (typeof value === "number" || (typeof value === "string" && value.trim() !== "")) &&
      Number.isFinite(Number(value)) && Number(value) >= 0 &&
      (!summary || supportsPlan(summary, key)))
    .map(([key, value]) => ({
      key,
      label: periods[key]?.label || key,
      price: Number(value),
      discount: Number(config.descontos?.[key]) || 0,
      isCurrent: (summarySubscription && Boolean(currentPlan) && currentPlan === normalizePlanId(key)) ||
        (fullAccessSubscription && /^full[-_ ]?access$/i.test(key)),
      ...periods[key],
    }))
    .sort((a, b) => (a.months ?? Infinity) - (b.months ?? Infinity) || a.label.localeCompare(b.label, "pt"));
  const unlistedCurrentPlans = [
    summarySubscription && !plans.some(plan => plan.isCurrent && normalizePlanId(plan.key) === currentPlan)
      && { key: "summary-subscription", label: summaryPlanLabel },
    fullAccessSubscription && !plans.some(plan => plan.isCurrent && /^full[-_ ]?access$/i.test(plan.key))
      && { key: "full-access-subscription", label: t("plans.fullAccess") },
  ].filter(Boolean);
  return <main className="plans detail-main">
    <header className="plans-hero">
      <div className="plans-intro">
        <span className="accent">{t("plans.eyebrow")}</span><h1>{t("plans.title")}</h1>
        <p>{summary ? t("plans.optionsFor", { title: summary.title }) : t("plans.compare")}</p>
        {config?.freeDays > 0 && <p>{t("plans.trialDays", { count: config.freeDays })}</p>}
        {site.subscribed && summary?.standalone > 0 && <p><a className="button primary" href={purchaseUrl(summary.id)}>{t("plans.buyOnce")} · {money(summary.standalone, site.language)}</a></p>}
      </div>
      <Image src={subscriptionIllustration} alt="" sizes="(max-width: 700px) 85vw, 380px" />
    </header>
    {config === undefined ? <p>{t("plans.loading")}</p> : config === null ? <p>{t("plans.error")}</p>
      : plans.length === 0 && !unlistedCurrentPlans.length ? <p>{t("plans.empty")}</p> : null}
    {(plans.length > 0 || unlistedCurrentPlans.length > 0) && <div className="plan-grid">
      {plans.map(({ key, label, duration, price, discount, isCurrent }) => <section key={key}
        className={`panel ${isCurrent ? "current-plan" : key === "trimestral" ? "highlight-plan" : ""}`}>
        <div className="plan-price">
          <h2>{label}</h2><strong>{money(price, site.language)}</strong>
          {duration && <p>{t("plans.per", { duration })}</p>}
          {discount > 0 && <p>{t("plans.discount", { count: discount })}</p>}
        </div>
        <details><summary>{t("plans.summariesIncluded", { count: site.summaries.filter(item => supportsPlan(item, key)).length })}</summary>
          {site.summaries.filter(item => supportsPlan(item, key)).map(item => <p key={item.id}><Link href={itemPath(item)}>{item.title}</Link></p>)}</details>
        {isCurrent ? <button type="button" className="button neutral plan-action" disabled>{t("plans.current")}</button>
          : <a className={`button plan-action ${key === "trimestral" ? "gold" : "primary"}`} href={site.user ? subscriptionUrl(site.user.uid, key) : loginPath(summary ? `/planos?resumo=${encodeURIComponent(summary.id)}` : "/planos")}>{site.user ? t("plans.continuePayment") : t("plans.signInToPay")}</a>}
      </section>)}
      {unlistedCurrentPlans.map(({ key, label }) => <section key={key} className="panel current-plan">
        <h2>{label}</h2>
        <button type="button" className="button neutral plan-action" disabled>{t("plans.current")}</button>
      </section>)}
    </div>}
    <a href={termsPath}>{t("plans.information")}</a>
  </main>;
}

function Profile({ site, logout }) {
  const t = site.t;
  const [profileFeedback, setProfileFeedback] = useState("");
  const [passwordFeedback, setPasswordFeedback] = useState("");
  const [pending, setPending] = useState("");
  const [name, setName] = useState(null);
  if (site.user === undefined) return <p className="notice" role="status">{t("catalog.pageLoading")}</p>;
  if (!site.user) return <div className="notice"><Link className="button primary" href={loginPath("/perfil")}>{t("nav.signInToContinue")}</Link></div>;
  const { user } = site;
  const displayName = user.displayName || site.profile.displayName || site.profile.name || "";
  const initials = (displayName || user.email || "").trim().split(/\s+/).slice(0, 2)
    .map(part => Array.from(part)[0]).join("").toLocaleUpperCase(site.language);

  const saveName = async event => {
    event.preventDefault();
    const updatedName = name?.trim();
    if (pending || !updatedName) return;
    setPending("profile");
    setProfileFeedback("");
    try {
      await updateProfile(user, { displayName: updatedName });
      await setDoc(doc(db, "Usuarios", user.uid), { name: updatedName, displayName: updatedName }, { merge: true });
      setName(null);
      setProfileFeedback(t("profile.updated"));
    } catch { setProfileFeedback(t("profile.updateError")); }
    finally { setPending(""); }
  };
  const resetPassword = async () => {
    if (pending || !user.email) return;
    setPending("password");
    setPasswordFeedback("");
    try { await sendPasswordResetEmail(auth, user.email); setPasswordFeedback(t("profile.checkEmail")); }
    catch { setPasswordFeedback(t("profile.emailError")); }
    finally { setPending(""); }
  };

  return <main className="detail-main profile-page">
    <header className="profile-hero">
      <div className="profile-avatar" aria-hidden="true">
        {user.photoURL ? <img src={user.photoURL} alt="" /> : initials || <UserRound size={32} />}
      </div>
      <div className="profile-identity">
        <h1>{t("nav.profile")}</h1>
        {name === null ? <div className="profile-name">
          {displayName && <p>{displayName}</p>}
          <button className="button profile-edit" type="button" disabled={Boolean(pending)} onClick={() => {
            setProfileFeedback("");
            setName(displayName);
          }}><Pencil size={16} aria-hidden="true" />{t("profile.editName")}</button>
        </div> : <form className="profile-name-form" onSubmit={saveName}>
          <label>{t("auth.name")}<input autoFocus autoComplete="name" value={name} required
            disabled={pending === "profile"} onChange={event => setName(event.target.value)} /></label>
          <div className="profile-actions">
            <button className="button neutral" disabled={Boolean(pending) || !name.trim()}>{t("profile.save")}</button>
            <button className="button profile-edit" type="button" disabled={Boolean(pending)} onClick={() => {
              setName(null);
              setProfileFeedback("");
            }}>{t("profile.cancelEdit")}</button>
          </div>
        </form>}
        {user.email && <p dir="auto">{user.email}</p>}
        {profileFeedback && <p role="status">{profileFeedback}</p>}
      </div>
    </header>
    <div className="profile-grid">
      <div className="profile-stack">
        <section className="panel profile-section">
          <h2><Languages size={22} aria-hidden="true" />{t("language")}</h2>
          <select className="profile-language" aria-label={t("language")} value={site.language}
            onChange={event => site.changeLanguage(event.target.value)}>
            {supportedLanguages.map(({ code, name }) => <option key={code} value={code}>{name}</option>)}
          </select>
        </section>
      </div>
      <div className="profile-stack">
        <section className="panel profile-section">
          <h2><Award size={22} aria-hidden="true" />{t("plans.eyebrow")}</h2>
          <Link className="button neutral" href="/planos">{t("profile.manageSubscription")}</Link>
        </section>
        <section className="panel profile-section">
          <h2><Shield size={22} aria-hidden="true" />{t("profile.security")}</h2>
          <div className="profile-actions">
            {user.email && <button className="button neutral" disabled={Boolean(pending)} onClick={resetPassword}>{t("profile.changePassword")}</button>}
            <button className="button neutral" disabled={Boolean(pending)} onClick={logout}><LogOut size={18} aria-hidden="true" />{t("nav.signOut")}</button>
          </div>
          {passwordFeedback && <p role="status">{passwordFeedback}</p>}
        </section>
      </div>
    </div>
    <nav className="profile-shortcuts" aria-label={t("profile.shortcuts")}>
      <Link className="panel" href="/biblioteca"><Library size={22} aria-hidden="true" />{t("nav.library")}</Link>
      <Link className="panel" href="/favoritos"><Heart size={22} aria-hidden="true" />{t("nav.favorites")}</Link>
    </nav>
  </main>;
}
