"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { ArrowLeft, BookOpen, Compass, Contrast, FileText, Headphones, Heart, Library, LogOut, Menu, Search, UserRound, Award, Shield, X } from "lucide-react";
import { browserLocalPersistence, browserSessionPersistence, createUserWithEmailAndPassword, GoogleAuthProvider, onAuthStateChanged, sendPasswordResetEmail, setPersistence, signInWithEmailAndPassword, signInWithPopup, signOut, updateProfile } from "firebase/auth";
import { collection, doc, getDoc, onSnapshot, serverTimestamp, setDoc } from "firebase/firestore";
import { activeSubscription, auth, catalogItem, db, purchaseIds, purchaseUrl, subscriptionUrl, supportsPlan, termsPath } from "./firebase";
import Detail from "./detail";
import Cover from "./cover";
import Admin from "./admin";
import { demoBook } from "./demo";

const navigation = [
  ["Descobrir", "/", Compass], ["Pesquisa", "/pesquisa", Search],
  ["Meus livros", "/biblioteca", Library], ["Resumos", "/resumos", FileText],
  ["Audiolivros", "/audiolivros", Headphones], ["Favoritos", "/favoritos", Heart],
  ["Planos", "/planos", Award], ["Perfil", "/perfil", UserRound],
];
const paths = new Set(navigation.map(([, path]) => path.slice(1)));
const accountPaths = new Set(["/biblioteca", "/favoritos", "/perfil"]);
const itemPath = item => `/${item.type}/${encodeURIComponent(item.id)}`;
const loginPath = path => `/login?voltar=${encodeURIComponent(path)}`;
const money = value => new Intl.NumberFormat("pt-MZ", { maximumFractionDigits: 2 }).format(value) + " MZN";
const emptyAccount = { uid: null, profile: {}, purchases: { books: new Set(), summaries: new Set() }, loaded: false };

function Brand({ onClick }) {
  return (
    <Link href="/" className="brand" onClick={onClick} aria-label="Rino — página inicial">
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
  useEffect(() => {
    setLocalTest(["localhost", "127.0.0.1", "[::1]"].includes(window.location.hostname));
    setTheme(localStorage.getItem("rino-web-theme") || (window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light"));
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
    const profile = onSnapshot(doc(db, "Usuarios", user.uid), result => update({ profile: result.data() || {} }), () => update({ profile: {} }));
    const purchases = onSnapshot(collection(db, "Usuarios", user.uid, "compras"),
      result => update({ purchases: purchaseIds(result.docs), loaded: true }), () => update({ loaded: true }));
    return () => { active = false; profile(); purchases(); };
  }, [user]);
  const toggleTheme = () => {
    const next = theme === "dark" ? "light" : "dark";
    localStorage.setItem("rino-web-theme", next);
    setTheme(next);
  };
  const current = user && account.uid === user.uid ? account : emptyAccount;
  const books = catalog.books?.items || [];
  const role = String(current.profile.role || "").trim().toLowerCase();
  const canAdmin = Boolean(user) && (
    (claims?.uid === user.uid && claims.admin)
    || ["admin", "administrador", "manager", "gestor", "super_admin", "super administrador", "super-administrador", "super admin"].includes(role)
    || [true, "true", "Full-admin"].includes(current.profile.permitionFull)
  );
  const allSummaries = catalog.resumos?.items || [];
  const canAccess = item => Boolean(user) && (item.type === "livro"
    ? (item.price === 0 || current.purchases.books.has(item.id) || current.purchases.books.has(item.documentId))
    : current.purchases.summaries.has(item.id) || current.purchases.summaries.has(item.related)
      || activeSubscription(current.profile, "fullAccess")
      || (activeSubscription(current.profile, "resumo") && supportsPlan(item, current.profile.resumoSubscriptionPlan)));
  return { user, ...current, books, summaries: allSummaries.filter(item => item.public), upcoming: allSummaries.filter(item => item.upcoming),
    loading: !catalog.books || !catalog.resumos, error: Boolean(catalog.books?.error || catalog.resumos?.error),
    theme, toggleTheme, canAccess, canAdmin, localTest };
}

export default function Rino({ route }) {
  const [section = "", id] = route;
  const site = useSite();
  const router = useRouter();
  const [menu, setMenu] = useState(false);
  const [message, setMessage] = useState("");
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  useEffect(() => { setMenu(false); setMessage(""); setQuery(new URLSearchParams(location.search).get("q") || ""); }, [section, id]);
  useEffect(() => {
    if (!menu) return;
    const closeOnEscape = event => {
      if (event.key === "Escape") setMenu(false);
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [menu]);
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
    catch { setMessage("Não foi possível terminar a sessão."); }
  };

  if (["login", "cadastro", "recuperar"].includes(section)) {
    return <div data-theme={site.theme}><AuthScreen mode={section} site={site} /></div>;
  }
  return <div className={`workspace ${detail ? "detail-workspace" : ""}`} data-theme={site.theme}>
    {menu && <button className="menu-shade" aria-label="Fechar menu" onClick={() => setMenu(false)} />}
    <aside id="site-menu" className={`sidebar ${menu ? "menu-open" : ""}`}>
      {menu && <button className="icon-button drawer-close" aria-label="Fechar menu" onClick={() => setMenu(false)}><X size={19} /></button>}
      <Brand onClick={() => setMenu(false)} />
      <nav aria-label="Navegação principal">{navigation.filter(([, path]) => !accountPaths.has(path) || site.user).map(([label, path, Icon]) => <Link key={path} href={path} onClick={() => setMenu(false)}
        aria-current={section === path.slice(1) || (detail && path === "/") ? "page" : undefined}><Icon size={20} />{label}</Link>)}</nav>
      {site.user && <button className="logout" onClick={logout}><LogOut size={20} />Terminar sessão</button>}
    </aside>
    <div className="workspace-main">
      <header className="topbar">
        <button className="icon-button menu-button" aria-label={menu ? "Fechar menu" : "Abrir menu"}
          aria-expanded={menu} aria-controls="site-menu" onClick={() => setMenu(!menu)}><Menu size={20} /></button>
        {detail ? <Link href="/" className="back"><ArrowLeft size={18} />Voltar ao catálogo</Link>
          : <form className="search-bar" onSubmit={submitSearch}><Search size={19} /><input aria-label="Pesquisar" value={search}
            onChange={event => setSearch(event.target.value)} placeholder="Pesquisar livros, autores e resumos" /></form>}
        <div className="topbar-actions">
          {site.canAdmin && <Link className="icon-button" href="/admin" aria-label="Administração"><Shield size={19} /></Link>}
          <button className="icon-button" aria-label="Alternar tema" onClick={site.toggleTheme}><Contrast size={20} /></button>
          {site.user ? <Link className="account" href="/perfil" aria-label="Perfil">
            {site.user.photoURL ? <img src={site.user.photoURL} alt="" /> : <UserRound size={20} />}
            <span>{site.user.displayName || "Perfil"}{activeSubscription(site.profile, "resumo") && <small>{site.profile.resumoSubscriptionPlan}</small>}</span>
          </Link> : <Link href={loginPath(`/${route.map(encodeURIComponent).join("/")}`)}>Entrar</Link>}
        </div>
      </header>
      {message && <p className="notice" role="alert">{message}</p>}
      {detail ? item ? <Detail key={`${item.type}/${item.id}`} item={item} site={site} />
        : <p className="notice">{site.loading ? "A carregar…" : "Título indisponível."}</p>
        : section === "admin" ? <Admin allowed={site.canAdmin} />
          : section === "planos" ? <Plans site={site} />
          : section === "perfil" ? <Profile site={site} />
            : paths.has(section) ? <Catalogue key={section} section={section} query={query} site={site} />
              : <p className="notice">Página indisponível.</p>}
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
  const all = [...site.books, ...site.summaries];
  const items = all.filter(item => {
    if (section === "resumos") return item.type === "resumo";
    if (section === "audiolivros") return item.audio || item.hasAudio;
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
  if (privatePage && !site.user) return <div className="notice">
    <h1>{navigation.find(([, path]) => path === `/${section}`)?.[0]}</h1>
    <Link className="button primary" href={loginPath(`/${section}`)}>Iniciar sessão</Link>
  </div>;
  return <div className={`catalog-layout ${discover && selected ? "with-preview" : ""}`}>
    <main className="catalog">
      {discover ? <section className="hero">
        <div><span className="accent">Curadoria da Semana</span><h1>O próximo capítulo da sua jornada literária</h1>
          <p>Explore e-books completos, audiolivros narrados e resumos objetivos para ler em qualquer lugar.</p>
          <div className="actions"><button className="button brown" onClick={() => showShelf()}>Explorar catálogo</button>
            <button className="plain accent" onClick={() => showShelf(true)}>Resumos disponíveis</button>
            {site.localTest && <Link className="button neutral" href="/demonstracao">Testar leitura e áudio</Link>}</div>
        </div>
        <div className="hero-covers">{recommended.slice(0, 3).map(item => <Cover key={identify(item)} item={item} />)}</div>
      </section> : <h1>{navigation.find(([, path]) => path === `/${section}`)?.[0]}</h1>}
      {section === "pesquisa" && <input className="search-input" value={term} onChange={event => setTerm(event.target.value)} placeholder="Pesquisar no catálogo" aria-label="Pesquisar no catálogo" />}
      {site.loading && <p role="status">A carregar o catálogo…</p>}
      {site.error && <p role="alert">Parte do catálogo está indisponível. <button onClick={() => location.reload()}>Tentar novamente</button></p>}
      {discover && recommended.length > 0 && <section className="shelf">
        <div className="section-title"><h2>Recomendados para si</h2><button className="plain accent" onClick={() => showShelf()}>Ver tudo</button></div>
        <div className="cards">{recommended.map(item => <CatalogCard key={identify(item)} item={item} selected={selected === item} featured onPreview={() => setPreview(identify(item))} />)}</div>
      </section>}
      <section id="estante" className="shelf"><h2>Explorar por categoria</h2>
        <div className="filters"><button aria-pressed={!category && !onlyAvailable} onClick={() => { setCategory(""); setOnlyAvailable(false); }}>Todos</button>
          {genres.map(genre => <button key={genre} aria-pressed={category === genre} onClick={() => { setCategory(genre); setOnlyAvailable(false); }}>{genre}</button>)}</div>
        {!site.loading && !matching.length && <p>Nenhum conteúdo disponível nesta seleção.</p>}
        <div className="cards">{matching.map(item => <CatalogCard key={identify(item)} item={item} onPreview={discover ? () => setPreview(identify(item)) : undefined} />)}</div>
      </section>
      {discover && site.upcoming.length > 0 && <section className="shelf"><h2>Próximos lançamentos</h2>
        <div className="cards">{site.upcoming.map(item => <article className="book-card" key={identify(item)}><Cover item={item} /><strong>{item.title}</strong><small>{item.author}</small></article>)}</div></section>}
    </main>
    {discover && selected && <aside className="preview" key={identify(selected)}>
      <div><Cover item={selected} /><h2>{selected.title}</h2><p>{selected.author}</p>
        {selected.rating > 0 && <p className="rating">★★★★★ {selected.rating.toFixed(1)}</p>}
        {selected.pages && <p className="preview-facts">{selected.pages} páginas</p>}
        <p className="preview-description">{selected.description}</p>
      </div><Link className="button gold" href={itemPath(selected)}><BookOpen size={18} />Ver detalhes</Link>
    </aside>}
  </div>;
}

function CatalogCard({ item, featured, selected, onPreview }) {
  return <Link href={itemPath(item)} className={`book-card ${selected ? "selected" : ""}`} onMouseEnter={onPreview} onFocus={onPreview}>
    <Cover item={item} /><strong>{item.title}</strong><small>{item.author}</small>
    {featured && <div className="card-meta"><span>{item.rating > 0 ? `${item.rating.toFixed(1)} ★` : ""}</span>
      {item.type === "livro" && item.price === 0 ? <span className="free">Gratuito</span> : <span className="accent">
        {item.type === "resumo" ? "Resumo" : item.audio ? "Audiolivro" : "E-book"}</span>}</div>}
  </Link>;
}

function AuthScreen({ mode, site }) {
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
      if (reset) { setStatus("Se a conta existir, receberá um e-mail para redefinir a palavra-passe."); return; }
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
      setStatus(error.code === "auth/popup-closed-by-user" ? "A autenticação foi cancelada."
        : error.code === "auth/weak-password" ? "Use pelo menos seis caracteres."
          : "Não foi possível concluir o pedido. Verifique os dados e tente novamente.");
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
      <blockquote>“Um leitor vive mil vidas antes de morrer. Aquele que nunca lê vive apenas uma.”</blockquote>
    </div>
    <div className="auth-panel"><button className="icon-button auth-theme" aria-label="Alternar tema" onClick={site.toggleTheme}><Contrast size={20} /></button>
      <div className="auth-form"><Brand />
        <h1>{reset ? "Recuperar palavra-passe" : isNew ? "Criar conta" : "Iniciar sessão"}</h1>
        {!reset && <p>Aceda à sua biblioteca de e-books, resumos e audiolivros.</p>}
        <form onSubmit={submit}>
          {isNew && <label>Nome<input required name="name" autoComplete="name" /></label>}
          <label>E-mail<input required name="email" type="email" placeholder="leitor@rino.pt" autoComplete="email" /></label>
          {!reset && <label>Palavra-passe<input required name="password" type="password" minLength={6}
            autoComplete={isNew ? "new-password" : "current-password"} /></label>}
          {!reset && !isNew && <div className="auth-links"><label><input type="checkbox" name="remember" />Lembrar sessão</label>
            <Link href="/recuperar">Esqueceu-se da palavra-passe?</Link></div>}
          <button disabled={busy} className="button auth-submit">{busy ? "Aguarde…" : reset ? "Enviar e-mail" : isNew ? "Criar conta" : "Entrar na conta"}</button>
        </form>
        {status && <p role="status">{status}</p>}
        {mode === "login" ? <><p>Ainda não tem conta? <Link href="/cadastro">Criar conta</Link></p>
          <div className="social"><small>ou</small><button className="button google-button"
            disabled={busy} onClick={() => run(() => signInWithPopup(auth, new GoogleAuthProvider()), true, "google")}>
            <img src="/assets/images/google.svg" width={20} height={20} alt="" />
            Continuar com Google
          </button></div></>
          : <Link href="/login">Iniciar sessão</Link>}
      </div>
    </div>
  </main>;
}

function Plans({ site }) {
  const [config, setConfig] = useState(undefined);
  const [target, setTarget] = useState("");
  useEffect(() => {
    setTarget(new URLSearchParams(location.search).get("resumo") || "");
    return onSnapshot(doc(db, "subscription_config", "settings"), result => setConfig(result.data() || null), () => setConfig(null));
  }, []);
  const summary = site.summaries.find(item => item.id === target);
  const periods = {
    mensal: { duration: "1 mês", months: 1 },
    trimestral: { duration: "3 meses", months: 3 },
    anual: { duration: "12 meses", months: 12 },
  };
  const plans = Object.entries(config?.precos || {})
    .filter(([key, value]) =>
      (typeof value === "number" || (typeof value === "string" && value.trim() !== "")) &&
      Number.isFinite(Number(value)) && Number(value) >= 0 &&
      (!summary || supportsPlan(summary, key)))
    .map(([key, value]) => ({
      key,
      label: key.charAt(0).toUpperCase() + key.slice(1),
      price: Number(value),
      discount: Number(config.descontos?.[key]) || 0,
      ...periods[key],
    }))
    .sort((a, b) => (a.months ?? Infinity) - (b.months ?? Infinity) || a.label.localeCompare(b.label, "pt"));
  return <main className="plans detail-main">
    <span className="accent">Subscrições RINO</span><h1>Escolha o plano ideal para a sua leitura</h1>
    <p>{summary ? `Opções de acesso a ${summary.title}` : "Compare os períodos e veja os resumos incluídos em cada plano."}</p>
    {config?.freeDays > 0 && <p>Período experimental de {config.freeDays} dias.</p>}
    {summary?.standalone > 0 && <p><a className="button primary" href={site.user ? purchaseUrl(summary.id) : loginPath(`/planos?resumo=${encodeURIComponent(summary.id)}`)}>Compra avulsa · {money(summary.standalone)}</a></p>}
    {config === undefined ? <p>A carregar os planos…</p> : config === null ? <p>Não foi possível carregar os planos.</p>
      : plans.length === 0 ? <p>Nenhum plano disponível.</p> : <div className="plan-grid">
      {plans.map(({ key, label, duration, price, discount }) => <section key={key} className={`panel ${key === "trimestral" ? "highlight-plan" : ""}`}>
        <div className="plan-price">
          <h2>{label}</h2><strong>{money(price)}</strong>
          {duration && <p>por {duration}</p>}
          {discount > 0 && <p>Desconto de {discount}%</p>}
        </div>
        <details><summary>{site.summaries.filter(item => supportsPlan(item, key)).length} resumos incluídos</summary>
          {site.summaries.filter(item => supportsPlan(item, key)).map(item => <p key={item.id}><Link href={itemPath(item)}>{item.title}</Link></p>)}</details>
        <a className={`button plan-action ${key === "trimestral" ? "gold" : "primary"}`} href={site.user ? subscriptionUrl(site.user.uid, key) : loginPath(summary ? `/planos?resumo=${encodeURIComponent(summary.id)}` : "/planos")}>{site.user ? "Continuar para pagamento" : "Entrar para pagar"}</a>
      </section>)}
    </div>}
    <a href={termsPath}>Informações sobre subscrições</a>
  </main>;
}

function Profile({ site }) {
  const [feedback, setFeedback] = useState("");
  const [name, setName] = useState("");
  useEffect(() => setName(site.user?.displayName || ""), [site.user]);
  if (!site.user) return <div className="notice"><Link className="button primary" href={loginPath("/perfil")}>Iniciar sessão</Link></div>;
  return <main className="detail-main"><section className="panel profile"><h1>Perfil</h1><p>{site.user.email}</p>
    <form onSubmit={async event => {
      event.preventDefault();
      try {
        const displayName = name.trim();
        await updateProfile(site.user, { displayName });
        await setDoc(doc(db, "Usuarios", site.user.uid), { name: displayName, displayName }, { merge: true });
        setFeedback("Perfil atualizado.");
      }
      catch { setFeedback("Não foi possível atualizar o perfil."); }
    }}><label>Nome<input value={name} required onChange={event => setName(event.target.value)} /></label>
      <button className="button primary">Guardar</button></form>
    {feedback && <p role="status">{feedback}</p>}
    <Link className="button neutral" href="/planos">Gerir subscrição</Link>
    <button className="button neutral" onClick={async () => {
      try { await sendPasswordResetEmail(auth, site.user.email); setFeedback("Verifique o seu e-mail."); }
      catch { setFeedback("Não foi possível enviar o e-mail."); }
    }}>Alterar palavra-passe</button>
  </section></main>;
}
