"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { addDoc, collection, doc, getCountFromServer, getDocFromServer, onSnapshot, or, query, runTransaction, serverTimestamp, updateDoc, where } from "firebase/firestore";
import { ArrowLeft, BookOpen, ChartNoAxesCombined, CircleDollarSign, LayoutDashboard, LogOut, Menu, Quote, Settings2, Shield, UsersRound, X } from "lucide-react";
import { attachBookFiles, catalogItem, dateOf, db, getCatalogFile, normalizePlanId, supportsPlan, uploadBookFiles } from "./firebase";
import Cover from "./cover";
import { accountSubscriptions, paymentAmount, paymentCurrency, paymentDate, paymentStatus, paymentTotals, planLabel } from "./admin-data.mjs";
import { PlanSettings, RecordEditor, recordFields } from "./admin-editor";
import PaymentCharts from "./payment-charts";

const navigation = [
  ["overview", "", "admin.overview", LayoutDashboard],
  ["Pagamentos", "pagamentos", "admin.payments", CircleDollarSign],
  ["Pedidos", "pedidos", "admin.orders", CircleDollarSign],
  ["refund_requests", "reembolsos", "admin.refunds", CircleDollarSign],
  ["subscriptions", "subscritores", "admin.subscribers", UsersRound],
  ["Usuarios", "contas", "admin.accounts", UsersRound],
  ["books", "livros", "admin.books", BookOpen],
  ["resumos", "resumos", "admin.summaries", BookOpen],
  ["resumos_rascunhos", "rascunhos", "admin.drafts", BookOpen],
  ["category", "categorias", "admin.categories", BookOpen],
  ["citacoes", "citacoes", "admin.quotes", Quote],
  ["Cupons", "cupoes", "admin.coupons", CircleDollarSign],
  ["settings", "planos", "admin.planSettings", Settings2],
];
const adminPath = slug => slug ? "/admin/" + slug : "/admin";
const recordEditPath = (slug, id) => adminPath(slug) + "/editar/" + encodeURIComponent(id);
const ledgerPaths = new Set(["Pagamentos", "Pedidos", "refund_requests"]);
const catalogPaths = new Set(["books", "resumos", "resumos_rascunhos"]);
const pageSize = 25;

function useRecords(path, activeOnly = false, enabled = true) {
  const [snapshot, setSnapshot] = useState(undefined);
  useEffect(() => {
    if (!enabled) return;
    const source = collection(db, path);
    const reference = activeOnly ? query(source, or(
      where("hasResumoSubscription", "==", true),
      where("hasFullAccessSubscription", "==", true),
      where("hasChatSubscription", "==", true),
    )) : source;
    return onSnapshot(reference, { includeMetadataChanges: true }, result => {
      if (result.metadata.fromCache) return;
      setSnapshot(result.docs.map(entry => ({ id: entry.id, data: entry.data() })));
    }, () => setSnapshot(null));
  }, [path, activeOnly, enabled]);
  return snapshot;
}

function useCatalogCounts() {
  const [counts, setCounts] = useState({});
  useEffect(() => {
    let mounted = true;
    for (const path of ["books", "resumos"]) {
      getCountFromServer(collection(db, path)).then(result => {
        if (mounted) setCounts(current => ({ ...current, [path]: result.data().count }));
      }).catch(() => {
        if (mounted) setCounts(current => ({ ...current, [path]: null }));
      });
    }
    return () => { mounted = false; };
  }, []);
  return counts;
}

function money(amount, currency, language) {
  return /^[A-Z]{3}$/.test(currency)
    ? new Intl.NumberFormat(language, { style: "currency", currency }).format(amount)
    : new Intl.NumberFormat(language).format(amount) + " " + currency;
}

function dateLabel(date, language) {
  return date && Number.isFinite(date.getTime()) ? new Intl.DateTimeFormat(language).format(date) : "";
}

function ReadState({ rows, t }) {
  if (rows === undefined) return <p role="status">{t("admin.loading")}</p>;
  if (rows === null) return <p role="alert">{t("admin.loadError")}</p>;
  return <p>{t("admin.empty")}</p>;
}

function adminCatalogItem(path, entry) {
  return catalogItem({ id: entry.id, data: () => entry.data }, path === "books" ? "livro" : "resumo");
}

function PackageDetails({ path, item, t }) {
  const [configured, setConfigured] = useState(undefined);
  const book = path === "books";
  const summaries = useRecords("resumos", false, book);
  useEffect(() => onSnapshot(doc(db, "subscription_config", "settings"), result => {
    setConfigured(Object.keys(result.data()?.precos || {}));
  }, () => setConfigured(null)), []);

  const packages = summary => {
    if (summary.plans.length) {
      const explicit = [...new Set(summary.plans.map(normalizePlanId).filter(Boolean))];
      if (explicit.length) return explicit.map(plan => planLabel(plan, t)).join(" · ");
    }
    const names = configured?.filter(plan => supportsPlan(summary, plan)).map(plan => planLabel(plan, t));
    return names?.length ? names.join(" · ") : t("admin.allConfiguredPlans");
  };
  const related = summaries?.map(entry => adminCatalogItem("resumos", entry))
    .filter(summary => summary.public && summary.title && summary.related && [item.id, item.documentId].includes(summary.related));

  return <section className="admin-stack admin-package-details">
    <h3>{t("admin.catalogPackages")}</h3>
    {!book ? <p>{packages(item)}</p> : <>
      <p>{t("admin.configuredPlans")}: {packages(item)}</p>
      {related?.length ? <ul className="admin-catalog-packages">
        {related.map(summary => <li key={summary.documentId}><strong>{summary.title}</strong><p>{packages(summary)}</p></li>)}
      </ul> : summaries == null ? <ReadState rows={summaries} t={t} />
        : <p>{t("admin.noLinkedSummaryPlans")}</p>}
    </>}
  </section>;
}

function CatalogRecordDialog({ entry, path, t, onClose, editHref }) {
  const dialog = useRef(null);
  const item = adminCatalogItem(path, entry);
  const [draftCover, setDraftCover] = useState("");
  useEffect(() => {
    const element = dialog.current;
    if (!element.open) element.showModal();
  }, []);
  useEffect(() => {
    if (item.public || !entry.data.hasUploadedCover) return;
    let current = true;
    getCatalogFile(entry.id, "cover", path).then(url => { if (current) setDraftCover(url); }).catch(() => {});
    return () => { current = false; };
  }, [entry.id, entry.data.hasUploadedCover, item.public, path]);
  const facts = [
    ["admin.author", item.author], ["admin.genre", item.genre], ["language", item.language],
    ["detail.publisher", item.publisher], ["admin.isbn", item.isbn], ["admin.pages", item.pages],
    ["admin.bookId", path !== "books" && item.related],
  ].filter(([, value]) => value);
  return <dialog ref={dialog} className="media-dialog admin-catalog-dialog" aria-labelledby="admin-catalog-title" onClose={onClose}>
    <header>
      <h2 id="admin-catalog-title">{item.title || entry.id}</h2>
      <button type="button" className="icon-button" aria-label={t("media.close")} onClick={() => dialog.current.close()}>
        <X size={20} aria-hidden="true" />
      </button>
    </header>
    <div className="admin-catalog-detail">
      <Cover item={draftCover ? { ...item, cover: draftCover } : item} />
      <div className="admin-stack">
        <dl className="admin-catalog-facts">
          {facts.map(([label, value]) => <div key={label}><dt>{t(label)}</dt><dd>{value}</dd></div>)}
        </dl>
        {item.description && <details><summary>{t("admin.description")}</summary><p>{item.description}</p></details>}
        <PackageDetails path={path} item={item} t={t} />
      </div>
    </div>
    <div className="actions admin-catalog-actions">
      <Link className="button primary" href={editHref}>{t("admin.edit")}</Link>
    </div>
  </dialog>;
}

export default function Admin({ site, subsection, editorRoute = [], logout, login, menu }) {
  const [saved, setSaved] = useState("");
  const { user, profileLoaded, canAdmin, language, t } = site;
  const dir = language === "ar" ? "rtl" : "ltr";
  const loading = user === undefined || Boolean(user && !profileLoaded);
  if (!canAdmin) return <main className="detail-main admin-entry" lang={language} dir={dir}>
    <h1>{t("admin.title")}</h1>
    <p role={loading ? "status" : undefined}>{t(loading ? "admin.loading" : "admin.reserved")}</p>
    <div className="actions">
      {user === null && <Link className="button primary" href={login}>{t("nav.signIn")}</Link>}
      <Link className="button neutral" href="/"><ArrowLeft size={18} aria-hidden="true" />{t("nav.backToCatalog")}</Link>
    </div>
  </main>;

  const [selected, slug, label] = navigation.find(([, slug]) => slug === subsection) || navigation[0];
  if (editorRoute.length) {
    const [action, id] = editorRoute;
    const back = adminPath(slug);
    const recordEditor = recordFields[selected] && (
      (action === "novo" && selected !== "Usuarios" && editorRoute.length === 1) ||
      (action === "editar" && editorRoute.length === 2 && id && !id.includes("/"))
    );
    const planEditor = selected === "settings" && editorRoute.length === 1 && ["precos", "destaques"].includes(action);
    return <main className="detail-main admin-edit-page" lang={language} dir={dir}>
      <Link className="back admin-editor-back" href={back} onClick={() => setSaved("")}>
        <ArrowLeft size={18} aria-hidden="true" />{t(label)}
      </Link>
      {recordEditor ? <RecordEditPage key={selected + "/" + (id ?? "new")} path={selected} id={id} back={back}
        language={language} t={t} onSaved={() => setSaved(selected)} />
        : planEditor ? <section key={action} className="panel admin-stack">
          <h1>{t(action === "precos" ? "admin.pricing" : "admin.highlights")}</h1>
          <PlanSettings t={t} mode={action === "precos" ? "pricing" : "highlights"} />
        </section> : <p role="alert">{t("catalog.unavailable")}</p>}
    </main>;
  }
  return <div className="workspace admin-workspace" lang={language} dir={dir}>
    {menu.open && <button className="menu-shade" tabIndex={-1} aria-label={t("nav.closeMenu")} onClick={menu.close} />}
    <aside id="admin-menu" className={`sidebar admin-sidebar ${menu.open ? "menu-open" : ""}`}>
      {menu.open && <button ref={menu.drawerClose} className="icon-button drawer-close" aria-label={t("nav.closeMenu")}
        onClick={menu.close}><X size={19} /></button>}
      <Link className="admin-brand" href="/admin" onClick={() => menu.setOpen(false)}>
        <Shield size={21} aria-hidden="true" />{t("admin.title")}
      </Link>
      <nav aria-label={t("admin.sections")}>
        {navigation.map(([key, slug, name, Icon]) => <Link key={key} href={adminPath(slug)}
          aria-current={selected === key ? "page" : undefined} onClick={() => menu.setOpen(false)}>
          <Icon size={18} aria-hidden="true" />{t(name)}
        </Link>)}
      </nav>
      <button className="logout" onClick={logout}><LogOut size={18} aria-hidden="true" />{t("nav.signOut")}</button>
    </aside>
    <div className="workspace-main" inert={menu.open}>
      <header className="topbar admin-topbar">
        <button ref={menu.menuButton} className="icon-button menu-button" aria-label={t("nav.openMenu")}
          aria-expanded={menu.open} aria-controls="admin-menu" onClick={() => menu.setOpen(true)}>
          <Menu size={20} aria-hidden="true" />
        </button>
        <Link className="button neutral admin-return" href="/"><ArrowLeft size={18} aria-hidden="true" />{t("nav.backToCatalog")}</Link>
      </header>
      <main className="detail-main admin-page">
        <h1>{t(label)}</h1>
        {selected === "overview" ? <Overview t={t} language={language} />
          : <section className="panel admin-stack" aria-label={t(label)}>
            {saved === selected && <p role="status">{t("admin.saved")}</p>}
            {selected === "settings" ? <div className="actions">
              <Link className="button neutral" href={adminPath(slug) + "/precos"}>{t("admin.pricing")}</Link>
              <Link className="button neutral" href={adminPath(slug) + "/destaques"}>{t("admin.highlights")}</Link>
            </div> : <Records key={selected} section={selected} slug={slug} language={language} t={t} />}
          </section>}
      </main>
    </div>
  </div>;
}

function RecordEditPage({ path, id, back, language, t, onSaved }) {
  const router = useRouter();
  const [record, setRecord] = useState(undefined);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [uploading, setUploading] = useState(false);
  useEffect(() => {
    if (!id) return;
    let active = true;
    getDocFromServer(doc(db, path, id)).then(result => {
      if (active) setRecord(result.exists() ? { id: result.id, data: result.data() } : null);
    }).catch(() => {
      if (active) setError(t("admin.loadError"));
    });
    return () => { active = false; };
  }, [path, id, t]);

  const save = async (values, files) => {
    const hasFiles = catalogPaths.has(path) && Object.keys(files).length > 0;
    setSaving(true);
    setError("");
    try {
      if (hasFiles || (catalogPaths.has(path) && values.published === true)) {
        const bookId = id || doc(collection(db, path)).id;
        setUploading(hasFiles);
        const uploaded = hasFiles ? await uploadBookFiles(bookId, files, path) : {};
        await attachBookFiles(bookId, uploaded, values, !id, path);
      } else if (id) {
        if (Object.keys(values).length) await updateDoc(doc(db, path, id), {
          ...values, updatedAt: serverTimestamp(),
          ...(path === "resumos_rascunhos" ? { isDraft: true, published: false } : {}),
        });
      } else if (path === "Cupons") {
        const coupon = doc(db, path, values.codigoCup);
        await runTransaction(db, async transaction => {
          if ((await transaction.get(coupon)).exists()) throw new Error("Coupon code already exists");
          transaction.set(coupon, { ...values, createdAt: serverTimestamp() });
        });
      } else {
        await addDoc(collection(db, path), {
          ...values, createdAt: serverTimestamp(),
          ...(path === "resumos_rascunhos" ? { isDraft: true, published: false } : {}),
        });
      }
      onSaved();
      router.replace(back);
    } catch (error) {
      setError(t(error.details === "publication-files" ? "admin.publicationFiles" :
        error.code === "media-unavailable" ? "admin.mediaUnavailable" :
          hasFiles ? "admin.catalogUploadError" : "admin.saveError"));
      setSaving(false);
    } finally {
      setUploading(false);
    }
  };
  const data = record?.data;
  const title = path === "citacoes" ? data?.text?.[language] || data?.text?.en
    : data?.title || data?.bookTitle || data?.displayName || data?.name || data?.codigoCup || data?.email;
  return <section className="panel admin-stack">
    <h1>{t(id ? "admin.edit" : "admin.create")}</h1>
    {title && <p>{title}</p>}
    {error && <p role="alert">{error}</p>}
    {uploading && <p role="status">{t("admin.uploadingBookFiles")}</p>}
    {id && !record ? !error && (record === null ? <p>{t("catalog.unavailable")}</p>
      : <p role="status">{t("admin.loading")}</p>)
      : <RecordEditor path={path} record={record ?? { data: {} }} saving={saving} onSave={save}
        onCancel={() => router.replace(back)} t={t} />}
  </section>;
}

function Period({ days, setDays, t }) {
  return <label>{t("admin.period")}
    <select value={days} onChange={event => setDays(Number(event.target.value))}>
      <option value={0}>{t("admin.allTime")}</option>
      {[7, 30, 90].map(value => <option key={value} value={value}>{t("admin.lastDays", { count: value })}</option>)}
    </select>
  </label>;
}

function Overview({ language, t }) {
  const payments = useRecords("Pagamentos");
  const accounts = useRecords("Usuarios", true);
  const counts = useCatalogCounts();
  const [days, setDays] = useState(0);
  const totals = payments && paymentTotals(payments, days);
  const subscriptions = accounts && accounts.filter(({ data }) => accountSubscriptions(data).length > 0);
  const formatCount = value => value == null ? "—" : new Intl.NumberFormat(language).format(value);
  const formatTotals = values => {
    if (!values) return "—";
    return values.size ? [...values].map(([currency, cents]) => money(cents / 100, currency, language)).join(" · ")
      : totals.missingAmount ? "—" : money(0, "MZN", language);
  };
  const cards = [
    ["admin.revenue", formatTotals(totals?.currencies), "Pagamentos", ChartNoAxesCombined],
    ["admin.confirmedSales", formatCount(totals?.confirmed), "Pagamentos", CircleDollarSign],
    ["admin.subscribers", formatCount(subscriptions?.length), "subscriptions", UsersRound],
    ["admin.books", formatCount(counts.books), "books", BookOpen],
    ["admin.summaries", formatCount(counts.resumos), "resumos", BookOpen],
  ];
  return <div className="admin-stack">
    <div className="admin-toolbar">
      <Period days={days} setDays={setDays} t={t} />
    </div>
    {(payments === null || accounts === null || counts.books === null || counts.resumos === null) &&
      <p role="alert">{t("admin.partialData")}</p>}
    <div className="admin-metrics">
      {cards.map(([label, value, target, Icon]) => <Link key={label} className="panel admin-metric"
        href={adminPath(navigation.find(([key]) => key === target)[1])}>
        <span><Icon size={19} aria-hidden="true" />{t(label)}</span><strong>{value}</strong>
      </Link>)}
    </div>
    <PaymentCharts rows={payments} days={days} language={language} t={t} />
    <section className="panel admin-stack">
      <h2>{t("admin.packageRevenue")}</h2>
      {totals && <strong className="admin-revenue-total">{formatTotals(totals.packageCurrencies)}</strong>}
      <p>{t("admin.revenueBasis")}</p>
      {totals?.missingAmount > 0 && <p role="status">{t("admin.missingAmount", { count: totals.missingAmount })}</p>}
      {totals?.packages.length > 0 ? <ul className="admin-records">
        {totals.packages.map(({ plan, currency, count, cents }) => <li key={plan + ":" + currency}>
          <div><strong>{plan.startsWith("plans.") || plan.startsWith("admin.") ? t(plan) : plan}</strong>
            <p>{t("admin.paymentCount", { count })}</p></div>
          <strong>{money(cents / 100, currency, language)}</strong>
        </li>)}
      </ul> : <ReadState rows={totals?.packages ?? payments} t={t} />}
    </section>
  </div>;
}

function Records({ section, slug, language, t }) {
  const subscribers = section === "subscriptions";
  const path = subscribers ? "Usuarios" : section;
  const rows = useRecords(path, subscribers);
  const [count, setCount] = useState(pageSize);
  const [days, setDays] = useState(30);
  const [filter, setFilter] = useState("");
  const [detailId, setDetailId] = useState(null);
  const fields = recordFields[path];
  const ledger = ledgerPaths.has(path);
  const payments = path === "Pagamentos";
  const now = Date.now();
  const catalog = catalogPaths.has(path);
  const selectedDetail = detailId && rows?.find(entry => entry.id === detailId);
  const matched = rows?.flatMap(entry => {
    const { data, id } = entry;
    const plans = path === "Usuarios" ? accountSubscriptions(data) : [];
    if (subscribers && !plans.length) return [];
    const title = path === "citacoes" ? data.text?.[language] || data.text?.en || id
      : data.title || data.bookTitle || data.displayName || data.name || data.nome || data.email || data.codigoCup || id;
    const currency = paymentCurrency(data);
    const amount = ledger ? paymentAmount(data) : null;
    const date = ledger ? paymentDate(data) : dateOf(data.createdAt);
    if (payments && days && (!date || date.getTime() < now - days * 86400000 || date.getTime() > now)) return [];
    const status = ledger ? paymentStatus(data)
      : path === "citacoes" || path === "Cupons" ? t((data.active || data.estadoCup === "ativo") ? "admin.active" : "admin.inactive")
      : data.status;
    const facts = [
      path === "citacoes" ? data.author?.[language] || data.author?.en : data.author,
      data.email !== title ? data.email : null, data.role, status, data.userId, data.transactionId,
      dateLabel(date, language), amount === null ? null : money(amount, currency, language),
      ...plans.map(plan => plan.plan ? planLabel(plan.plan, t) : t(plan.label)),
    ].filter(value => ["number", "string"].includes(typeof value) && value !== "");
    return [title, id, ...facts].join(" ").toLocaleLowerCase(language).includes(filter.trim().toLocaleLowerCase(language))
      ? [{ ...entry, title, facts, plans, date }] : [];
  }).sort((a, b) => path === "citacoes"
    ? (Number(a.data.order) || 0) - (Number(b.data.order) || 0) || a.id.localeCompare(b.id)
    : ledger ? (b.date?.getTime() || 0) - (a.date?.getTime() || 0) || a.id.localeCompare(b.id)
      : String(a.title).localeCompare(String(b.title), language));

  return <>
    {payments && <>
      <div className="admin-toolbar"><Period days={days} setDays={value => { setDays(value); setCount(pageSize); }} t={t} /></div>
      <PaymentCharts rows={rows} days={days} language={language} t={t} showVolume />
    </>}
    <div className="admin-toolbar">
      <label>{t("admin.filter")}<input type="search" value={filter} onChange={event => { setFilter(event.target.value); setCount(pageSize); }} /></label>
      {fields && path !== "Usuarios" && <Link className="button primary" href={adminPath(slug) + "/novo"}>{t("admin.create")}</Link>}
    </div>
    {selectedDetail && <CatalogRecordDialog key={selectedDetail.id} entry={selectedDetail} path={path} t={t}
      onClose={() => setDetailId(null)} editHref={recordEditPath(slug, selectedDetail.id)} />}
    {!matched?.length ? <ReadState rows={rows} t={t} /> : <>
      <p>{t("admin.recordCount", { count: matched.length })}</p>
      <ul className="admin-records">
        {matched.slice(0, count).map(({ id, data, title, facts, plans }) => <li key={id}>
          <div className={catalog ? "admin-catalog-row" : undefined}>
            {catalog && <button type="button" className="admin-cover-button" aria-haspopup="dialog" aria-label={t("catalog.details") + " · " + title}
              onClick={() => setDetailId(id)}><Cover item={adminCatalogItem(path, { id, data })} /></button>}
            <div>
              {path === "citacoes" && /^https:\/\//i.test(data.imageUrl || "") &&
                <img className="admin-quote-image" src={data.imageUrl} alt="" loading="lazy" />}
              <strong>{title}</strong>{facts.length > 0 && <p>{facts.join(" · ")}</p>}
              {path === "citacoes" && <p>{t("admin.quoteOrder")}: {data.order ?? "—"}</p>}
              {plans.length > 0 && <ul className="admin-subscriptions">
                {plans.map(plan => <li key={plan.kind}>{t(plan.label)}{plan.plan && " · " + planLabel(plan.plan, t)} · {t("admin.until", { date: dateLabel(plan.end, language) })}</li>)}
              </ul>}
              <small>{id}</small>
            </div>
          </div>
          {fields && !subscribers && <Link className="button neutral" href={recordEditPath(slug, id)}>{t("admin.edit")}</Link>}
        </li>)}
      </ul>
    </>}
    {matched?.length > count && <button className="button neutral" onClick={() => setCount(count + pageSize)}>{t("admin.loadMore")}</button>}
  </>;
}
