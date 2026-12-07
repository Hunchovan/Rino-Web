"use client";

import { useEffect, useState } from "react";
import { addDoc, collection, doc, limit, onSnapshot, query, serverTimestamp, updateDoc } from "firebase/firestore";
import { db } from "./firebase";

const sections = [
  ["books", "Livros", { title: "Título", author: "Autor", description: "Descrição", image: "Capa" }],
  ["resumos", "Resumos", { bookTitle: "Título", author: "Autor", coverImage: "Capa" }],
  ["resumos_rascunhos", "Rascunhos", { bookTitle: "Título", author: "Autor", coverImage: "Capa" }],
  ["category", "Categorias", { name: "Nome", description: "Descrição" }],
  ["Usuarios", "Contas"], ["Pedidos", "Pedidos"], ["Pagamentos", "Pagamentos"], ["Cupons", "Cupões"],
];

export default function Admin({ allowed }) {
  if (!allowed) return <p className="notice">Área reservada às contas com acesso administrativo.</p>;
  return <Records />;
}

function Records() {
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
      setRecord(null); setMessage("Registo guardado.");
    } catch { setMessage("Não foi possível guardar o registo."); }
    finally { setSaving(false); }
  };
  return (
    <main className="detail-main">
      <h1>Administração Rino</h1>
      <nav className="filters" aria-label="Secções administrativas">
        {sections.map(([, title], index) => (
          <button key={title} disabled={saving} aria-pressed={index === selected} onClick={() => {
            setSelected(index); setCount(30); setFilter(""); setRecord(null); setMessage("");
          }}>{title}</button>
        ))}
      </nav>
      <section className="panel">
        <div className="section-title">
          <h2>{label}</h2>
          {fields && <button className="button primary" onClick={() => setRecord({ data: {} })}>Criar registo</button>}
        </div>
        <label>Filtrar registos<input value={filter} onChange={event => setFilter(event.target.value)} /></label>
        {message && <p role="status">{message}</p>}
        {record && <form className="review-form" onSubmit={save} key={record.id || "new"}>
          <h3>{record.id ? "Editar registo" : "Criar registo"}</h3>
          {Object.entries(fields).map(([key, title], index) => <label key={key}>{title}
            {key === "description" ? <textarea name={key} defaultValue={record.data[key] || ""} />
              : <input name={key} required={index === 0} defaultValue={record.data[key] || ""} />}
          </label>)}
          <div className="actions">
            <button className="button primary" disabled={saving}>Guardar</button>
            <button className="button neutral" disabled={saving} type="button" onClick={() => setRecord(null)}>Cancelar</button>
          </div>
        </form>}
        {!current ? <p>A carregar…</p> : current.error ? <p>Não foi possível carregar esta secção.</p> :
          <ul className="admin-records">
            {current.entries.map(entry => {
              const data = entry.data;
              const title = data.title || data.bookTitle || data.name || data.displayName || data.email || data.code || entry.id;
              const facts = [data.author, data.status, data.paymentStatus, data.total ?? data.amount].filter(value => ["number", "string"].includes(typeof value));
              if (!`${title} ${facts.join(" ")}`.toLocaleLowerCase().includes(filter.toLocaleLowerCase().trim())) return null;
              return <li key={entry.id}>
                <div><strong>{title}</strong>{facts.length > 0 && <p>{facts.join(" · ")}</p>}</div>
                {fields && <button className="button neutral" onClick={() => setRecord(entry)}>Editar</button>}
              </li>;
            })}
          </ul>}
        {current?.entries.length === count && <button className="button neutral" onClick={() => setCount(count + 30)}>Carregar mais</button>}
      </section>
    </main>
  );
}
