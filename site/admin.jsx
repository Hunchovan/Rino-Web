"use client";

import { useEffect, useState } from "react";
import { addDoc, collection, doc, limit, onSnapshot, query, serverTimestamp, updateDoc } from "firebase/firestore";
import { db } from "./firebase";

const sections = [
  ["books", "admin.books", { title: "admin.titleField", author: "admin.author", description: "admin.description", image: "admin.cover" }],
  ["resumos", "admin.summaries", { bookTitle: "admin.titleField", author: "admin.author", coverImage: "admin.cover" }],
  ["resumos_rascunhos", "admin.drafts", { bookTitle: "admin.titleField", author: "admin.author", coverImage: "admin.cover" }],
  ["category", "admin.categories", { name: "admin.nameField", description: "admin.description" }],
  ["Usuarios", "admin.accounts"], ["Pedidos", "admin.orders"], ["Pagamentos", "admin.payments"], ["Cupons", "admin.coupons"],
];

export default function Admin({ allowed, t }) {
  if (!allowed) return <p className="notice">{t("admin.reserved")}</p>;
  return <Records t={t} />;
}

function Records({ t }) {
  const [selected, setSelected] = useState(0);
  const [count, setCount] = useState(30);
  const [records, setRecords] = useState(null);
  const [filter, setFilter] = useState("");
  const [record, setRecord] = useState(null);
  const [message, setMessage] = useState("");
  const [saving, setSaving] = useState(false);
  const [path, label, fields] = sections[selected];
  useEffect(() => onSnapshot(query(collection(db, path), limit(count)),
    result => setRecords({ path, entries: result.docs.map(entry => ({ id: entry.id, data: entry.data() })) }),
    () => setRecords({ path, error: true, entries: [] })), [path, count]);
  const current = records?.path === path ? records : null;
  const save = async event => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const changes = Object.fromEntries(Object.keys(fields).map(field => [field, form.get(field).trim()]));
    if (!changes[Object.keys(fields)[0]]) return;
    setSaving(true);
    try {
      if (record.id) await updateDoc(doc(db, path, record.id), changes);
      else await addDoc(collection(db, path), {
        ...changes, createdAt: serverTimestamp(),
        ...(path === "resumos_rascunhos" ? { isDraft: true, published: false } : {}),
      });
      setRecord(null); setMessage(t("admin.saved"));
    } catch { setMessage(t("admin.saveError")); }
    finally { setSaving(false); }
  };
  return (
    <main className="detail-main">
      <h1>{t("admin.title")}</h1>
      <nav className="filters" aria-label={t("admin.sections")}>
        {sections.map(([, titleKey], index) => (
          <button key={titleKey} disabled={saving} aria-pressed={index === selected} onClick={() => {
            setSelected(index); setCount(30); setFilter(""); setRecord(null); setMessage("");
          }}>{t(titleKey)}</button>
        ))}
      </nav>
      <section className="panel">
        <div className="section-title">
          <h2>{t(label)}</h2>
          {fields && <button className="button primary" onClick={() => setRecord({ data: {} })}>{t("admin.create")}</button>}
        </div>
        <label>{t("admin.filter")}<input value={filter} onChange={event => setFilter(event.target.value)} /></label>
        {message && <p role="status">{message}</p>}
        {record && <form className="review-form" onSubmit={save} key={record.id || "new"}>
          <h3>{record.id ? t("admin.edit") : t("admin.create")}</h3>
          {Object.entries(fields).map(([key, labelKey], index) => <label key={key}>{t(labelKey)}
            {key === "description" ? <textarea name={key} defaultValue={record.data[key] || ""} />
              : <input name={key} required={index === 0} defaultValue={record.data[key] || ""} />}
          </label>)}
          <div className="actions">
            <button className="button primary" disabled={saving}>{t("admin.save")}</button>
            <button className="button neutral" disabled={saving} type="button" onClick={() => setRecord(null)}>{t("admin.cancel")}</button>
          </div>
        </form>}
        {!current ? <p>{t("admin.loading")}</p> : current.error ? <p>{t("admin.loadError")}</p> :
          <ul className="admin-records">
            {current.entries.map(entry => {
              const data = entry.data;
              const title = data.title || data.bookTitle || data.name || data.displayName || data.email || data.code || entry.id;
              const facts = [data.author, data.status, data.paymentStatus, data.total ?? data.amount].filter(value => ["number", "string"].includes(typeof value));
              if (!`${title} ${facts.join(" ")}`.toLocaleLowerCase().includes(filter.toLocaleLowerCase().trim())) return null;
              return <li key={entry.id}>
                <div><strong>{title}</strong>{facts.length > 0 && <p>{facts.join(" · ")}</p>}</div>
                {fields && <button className="button neutral" onClick={() => setRecord(entry)}>{t("admin.edit")}</button>}
              </li>;
            })}
          </ul>}
        {current?.entries.length === count && <button className="button neutral" onClick={() => setCount(count + 30)}>{t("admin.loadMore")}</button>}
      </section>
    </main>
  );
}
