"use client";

import { useEffect, useState } from "react";
import { collection, doc, onSnapshot, setDoc } from "firebase/firestore";
import { catalogItem, db, normalizePlanId } from "./firebase";
import { supportedLanguages } from "./i18n";
import { planLabel } from "./admin-data.mjs";
import { formatAudioDuration, readAudioDuration } from "./audio-duration.mjs";

const text = (key, label, type = "text", required = false) => ({ key, label, type, required });
const title = key => text(key, "admin.titleField", "text", true);
const author = text("author", "admin.author");
const summaryFields = [
  title("bookTitle"), author,
  text("content", "admin.summaryText", "textarea"), text("bookGenre", "admin.genre"),
  text("language", "language"), text("estimatedReadingMinutes", "admin.readingMinutes", "decimal"),
  text("precoAvulso", "admin.singlePrice", "decimal"),
  text("audioNarrator", "detail.narrator"),
];

export const recordFields = {
  books: [
    title("title"), author, text("description", "admin.description", "textarea"),
    text("genre", "admin.genre"), text("language", "language"), text("publisher", "detail.publisher"),
    text("isbn", "admin.isbn"), text("pages", "admin.pages", "integer"),
    text("audioNarrator", "detail.narrator"),
    text("digitalPrice", "admin.digitalPrice", "decimal"), text("audioPrice", "admin.audioPrice", "decimal"),
    text("physicalPrice", "admin.physicalPrice", "decimal"), text("stockQuantity", "admin.stock", "integer"),
    text("inStock", "admin.inStock", "checkbox"),
  ],
  resumos: summaryFields,
  resumos_rascunhos: summaryFields,
  category: [text("name", "admin.nameField", "text", true), text("description", "admin.description", "textarea"), text("group", "admin.group"), text("icon", "admin.icon")],
  citacoes: [
    text("imageUrl", "admin.quoteImage", "url", true), text("order", "admin.quoteOrder", "integer", true),
    text("active", "admin.active", "checkbox"),
  ],
  Usuarios: [text("displayName", "admin.nameField", "text", true)],
  Cupons: [
    text("codigoCup", "admin.couponCode", "code", true), text("estadoCup", "admin.active", "couponStatus"),
    { ...text("descontoCup", "admin.discountPercent", "decimal", true), min: 5, max: 30 },
    text("quantidadeCup", "admin.quantity", "integer", true),
    text("dataInicioCup", "admin.startDate", "date"), text("dataFimCup", "admin.endDate", "date"),
  ],
};

function initialValue(data, field) {
  if (field.key === "estimatedReadingMinutes" && data.estimatedReadingMinutes == null) {
    const legacy = String(data.estimatedReadingTime ?? data.readingTime ?? "").trim().toLowerCase();
    const time = Number.parseFloat(legacy.replace(",", "."));
    if (!Number.isFinite(time) || time <= 0) return "";
    return String(legacy.includes("min") || (!/hour|hora/.test(legacy) && time > 3) ? time : Number((time * 60).toFixed(2)));
  }
  if (field.type === "checkbox") {
    return data[field.key] === true;
  }
  if (field.type === "couponStatus") return data[field.key] === "ativo";
  if (field.type === "date") {
    const date = data[field.key]?.toDate?.() ?? new Date(data[field.key] ?? NaN);
    return Number.isFinite(date.getTime()) ? date.toISOString().slice(0, 10) : "";
  }
  const value = data[field.key] ?? (field.key === "displayName" ? data.name : undefined);
  return ["string", "number"].includes(typeof value) ? String(value) : "";
}

function converted(value, type, key) {
  if (type === "couponStatus") return value ? "ativo" : "inativo";
  if (type === "checkbox") return value;
  if (type === "integer" || type === "decimal") return value === "" ? null : Number(value);
  if (type === "date") return value ? value + (key === "dataFimCup" ? "T23:59:59.999Z" : "T00:00:00.000Z") : null;
  return type === "code" ? value.toUpperCase() : value;
}

function Field({ field, value, locked, focus, t }) {
  const { key, label, type, required, min = 0, max } = field;
  if (["checkbox", "couponStatus"].includes(type)) return <label className="admin-check">
    <input name={key} type="checkbox" defaultChecked={value} />{t(label)}
  </label>;
  const numeric = type === "integer" || type === "decimal";
  return <label className={type === "textarea" ? "admin-wide" : ""}>{t(label)}
    {type === "textarea" ? <textarea name={key} defaultValue={value} required={required} />
      : <input name={key} autoFocus={focus} type={numeric ? "number" : ["date", "url"].includes(type) ? type : "text"}
        required={required} readOnly={locked} defaultValue={value} min={numeric ? min : undefined}
        max={max} step={numeric ? (type === "integer" ? 1 : "any") : undefined}
        pattern={type === "code" ? "[A-Za-z0-9_.\\-]+" : undefined} />}
  </label>;
}

export function RecordEditor({ path, record, saving, onSave, onCancel, t }) {
  const isNew = !record.id;
  const data = record.data;
  const fields = recordFields[path];
  const quote = path === "citacoes";
  const book = path === "books";
  const summary = path === "resumos" || path === "resumos_rascunhos";
  const usesPlans = book || summary;
  const canPublish = book || path === "resumos";
  const wasPublished = !isNew && data.published !== false;
  const [published, setPublished] = useState(wasPublished);
  const [coverFile, setCoverFile] = useState(null);
  const [coverPreview, setCoverPreview] = useState("");
  const [audioFile, setAudioFile] = useState(null);
  const [audioDuration, setAudioDuration] = useState(undefined);
  useEffect(() => {
    if (audioFile) return readAudioDuration(audioFile, setAudioDuration);
  }, [audioFile]);
  useEffect(() => {
    if (!coverFile) { setCoverPreview(""); return; }
    const url = URL.createObjectURL(coverFile);
    setCoverPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [coverFile]);
  const needsPublicationFiles = canPublish && published && !wasPublished;
  const existingCover = Boolean(data.coverImage || data.image || data.cover || data.imageUrl);
  const existingEpub = data.hasUploadedEpub === true ||
    (book ? [data.pdfPath, data.pdfUrl, data.epubPath, data.epubUrl, data.filePath, data.fileUrl, data.downloadUrl, data.bookFile]
      .some(value => typeof value === "string" && /^[^?#]*\.epub([?#].*)?$/i.test(value.trim()))
      : data.hasPdf === true);
  const existingAudio = data.hasUploadedAudio === true || (book
    ? Boolean(data.audioPath || data.audioUrl || data.audioFile || data.urlAudio) : data.hasAudio === true);
  const existingPlans = data.planoIds ?? data.planIds;
  const initialPlans = Array.isArray(existingPlans) ? [...new Set(existingPlans.map(normalizePlanId).filter(Boolean))] : [];
  const [configuredPlans, setConfiguredPlans] = useState(undefined);
  const [linkedBooks, setLinkedBooks] = useState([]);
  const initialLinkedBook = String(data.bookId ?? data.idLivro ?? "");
  const [selectedLinkedBook, setSelectedLinkedBook] = useState(initialLinkedBook);
  useEffect(() => {
    if (!summary) return;
    return onSnapshot(collection(db, "books"), snapshot => {
      const books = snapshot.docs.map(entry => catalogItem(entry, "livro")).filter(item => item.title)
        .sort((a, b) => a.title.localeCompare(b.title));
      setLinkedBooks(books);
    }, () => setLinkedBooks([]));
  }, [summary]);
  useEffect(() => {
    if (!usesPlans) return;
    return onSnapshot(doc(db, "subscription_config", "settings"), snapshot => {
      const prices = snapshot.data()?.precos || {};
      setConfiguredPlans(Object.keys(prices).map(normalizePlanId).filter(Boolean));
    }, () => setConfiguredPlans(null));
  }, [usesPlans]);
  const plans = [...new Set([...initialPlans, ...(configuredPlans || [])])];
  const submit = event => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const values = {};
    for (const field of fields) {
      const { key, type, required } = field;
      const value = ["checkbox", "couponStatus"].includes(type) ? form.has(key) : String(form.get(key) ?? "").trim();
      if (required && value === "") return;
      if (isNew || value !== initialValue(data, field)) values[key] = converted(value, type, key);
    }
    if (usesPlans) {
      const selected = form.getAll("plans");
      if (selected.length !== initialPlans.length || selected.some(plan => !initialPlans.includes(plan))) values.planoIds = selected;
    }
    if (summary) {
      if (Object.hasOwn(values, "estimatedReadingMinutes")) {
        values.estimatedReadingMinutes ??= 0;
        values.estimatedReadingTime = values.estimatedReadingMinutes / 60;
      }
      const linkedBook = String(form.get("bookId") || "");
      if (linkedBook !== initialLinkedBook) {
        values.bookId = linkedBook;
        if (!linkedBook && data.idLivro) values.idLivro = "";
      }
    }
    if (canPublish && (isNew || published !== wasPublished)) {
      values.published = published;
      if (!published && data.isLaunch) values.isLaunch = false;
    }
    if (quote) {
      const translations = key => Object.fromEntries([
        ...Object.entries(data[key] || {}),
        ...supportedLanguages.map(({ code }) => [code, String(form.get(key + "." + code)).trim()]),
      ]);
      values.text = translations("text");
      values.author = translations("author");
      if (!values.text.en || !values.author.en) return;
    }
    if (path === "Usuarios" && values.displayName) values.name = values.displayName;
    if (path === "Cupons" && isNew && !/^[A-Z0-9_.-]+$/.test(values.codigoCup)) return;
    const files = {};
    if (usesPlans) {
      for (const kind of ["cover", "epub", "audio"]) {
        const file = form.get(kind);
        if (file?.size) files[kind] = file;
      }
    }
    if (files.audio) {
      if (!audioDuration) return;
      values.audioDurationSeconds = audioDuration;
    }
    onSave(values, files);
  };
  return <form className="admin-editor" onSubmit={submit}>
    <fieldset disabled={saving} className="admin-fields">
      {fields.map((field, index) => <Field key={field.key} field={field} value={initialValue(data, field)} t={t} focus={index === 0}
        locked={!isNew && field.type === "code"} />)}
      {summary && <label className="admin-wide">{t("admin.linkedBook")}
        <select name="bookId" value={selectedLinkedBook} onChange={event => setSelectedLinkedBook(event.target.value)}>
          <option value="">{t("admin.noLinkedBook")}</option>
          {initialLinkedBook && !linkedBooks.some(item => item.id === initialLinkedBook || item.documentId === initialLinkedBook) &&
            <option value={initialLinkedBook}>{initialLinkedBook}</option>}
          {linkedBooks.map(item => <option key={item.documentId}
            value={item.documentId === initialLinkedBook ? initialLinkedBook : item.id}>{item.title}</option>)}
        </select>
      </label>}
      {usesPlans && <fieldset className="admin-translation admin-wide">
        <legend>{t("admin.catalogPackages")}</legend>
        <p>{t("admin.choosePlansHint")}</p>
        {configuredPlans === undefined && <p role="status">{t("admin.loading")}</p>}
        {configuredPlans === null && <p role="alert">{t("admin.loadError")}</p>}
        {configuredPlans?.length === 0 && !plans.length && <p>{t("plans.empty")}</p>}
        {plans.map(plan => <label className="admin-check" key={plan}>
          <input type="checkbox" name="plans" value={plan} defaultChecked={initialPlans.includes(plan)} />{planLabel(plan, t)}
        </label>)}
      </fieldset>}
      {usesPlans && <fieldset className="admin-translation admin-wide">
        <legend>{t("admin.catalogFiles")}</legend>
        <p>{t("admin.publicationFiles")}</p>
        <label>{t("admin.uploadCover")}<input name="cover" type="file" accept=".jpg,.jpeg,.png,.webp,.avif"
          onChange={event => setCoverFile(event.target.files?.[0] || null)} required={needsPublicationFiles && !existingCover} /></label>
        {coverPreview && <img className="admin-selected-cover" src={coverPreview} alt="" />}
        {existingCover && <p>{t("admin.coverAttached")}</p>}
        <label>{t("admin.uploadEpub")}<input name="epub" type="file" accept=".epub,application/epub+zip"
          required={needsPublicationFiles && !existingEpub} /></label>
        {existingEpub && <p>{t("admin.epubAttached")}</p>}
        <label>{t("admin.uploadAudio")}<input name="audio" type="file" accept=".mp3,.m4a,.aac,.ogg,.opus,.wav,.flac"
          onChange={event => {
            setAudioDuration(undefined);
            setAudioFile(event.target.files?.[0] || null);
          }} /></label>
        {audioFile ? audioDuration === undefined ? <p role="status">{t("admin.detectingAudioDuration")}</p>
          : audioDuration === null ? <p role="alert">{t("admin.audioDurationError")}</p>
            : <p role="status">{t("detail.audioDuration", { duration: formatAudioDuration(audioDuration) })}</p>
          : existingAudio && <p>{t("admin.audioAttached")}{Number(data.audioDurationSeconds) > 0 &&
            " " + t("detail.audioDuration", { duration: formatAudioDuration(Number(data.audioDurationSeconds)) })}</p>}
        {canPublish && <label className="admin-check">
          <input type="checkbox" name="published" checked={published} onChange={event => setPublished(event.target.checked)} />
          {t("admin.publish")}
        </label>}
      </fieldset>}
      {quote && supportedLanguages.map(({ code, name }) => <fieldset key={code} className="admin-translation admin-wide">
        <legend>{name}</legend>
        {["text", "author"].map(key => <Field key={key} field={text(key + "." + code,
          key === "text" ? "admin.quoteText" : "admin.author", key === "text" ? "textarea" : "text", code === "en")}
          value={data[key]?.[code] || ""} t={t} />)}
      </fieldset>)}
    </fieldset>
    <div className="actions">
      <button className="button primary" disabled={saving || (Boolean(audioFile) && !audioDuration)}>{t("admin.save")}</button>
      <button className="button neutral" type="button" disabled={saving} onClick={onCancel}>{t("admin.cancel")}</button>
    </div>
  </form>;
}

export function PlanSettings({ t, mode }) {
  const [settings, setSettings] = useState(undefined);
  const [highlights, setHighlights] = useState(undefined);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  useEffect(() => {
    const stopSettings = onSnapshot(doc(db, "subscription_config", "settings"),
      result => setSettings(result.data() || {}), () => setSettings(null));
    const stopHighlights = mode === "highlights" ? onSnapshot(doc(db, "homepageHighlights", "summaryPlans"),
      result => setHighlights(result.data() || {}), () => setHighlights(null)) : undefined;
    return () => { stopSettings(); stopHighlights?.(); };
  }, [mode]);
  if (settings === undefined || (mode === "highlights" && highlights === undefined)) return <p role="status">{t("admin.loading")}</p>;
  if (!settings || (mode === "highlights" && !highlights)) return <p role="alert">{t("admin.loadError")}</p>;
  const keys = [...new Set(["mensal", "trimestral", "anual", ...Object.keys(settings.precos || {}),
    ...Object.keys(settings.descontos || {}), ...Object.keys(highlights || {})])];
  const save = async event => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setSaving(true);
    setMessage("");
    try {
      if (event.currentTarget.name === "pricing") {
        const patch = {};
        for (const field of ["precos", "descontos"]) {
          const changed = Object.fromEntries(keys.flatMap(key => {
            const value = form.get(field + "." + key);
            return value !== "" && Number(value) !== Number(settings[field]?.[key]) ? [[key, Number(value)]] : [];
          }));
          if (Object.keys(changed).length) patch[field] = changed;
        }
        const freeDays = form.get("freeDays");
        if (freeDays !== "" && Number(freeDays) !== Number(settings.freeDays)) patch.freeDays = Number(freeDays);
        if (Object.keys(patch).length) await setDoc(doc(db, "subscription_config", "settings"), patch, { merge: true });
      } else {
        const patch = Object.fromEntries(keys.flatMap(key => {
          const value = String(form.get(key)).split(/[\n,]+/).map(id => id.trim()).filter(Boolean);
          return JSON.stringify(value) !== JSON.stringify(highlights[key] ?? []) ? [[key, value]] : [];
        }));
        if (Object.keys(patch).length) await setDoc(doc(db, "homepageHighlights", "summaryPlans"), patch, { merge: true });
      }
      setMessage(t("admin.saved"));
    } catch { setMessage(t("admin.saveError")); }
    finally { setSaving(false); }
  };
  return <div className="admin-stack">
    {mode === "pricing" ? <form name="pricing" className="admin-editor" onSubmit={save}>
      <fieldset disabled={saving} className="admin-fields">
        {keys.map(key => <fieldset key={key} className="admin-translation">
          <legend>{planLabel(key, t)}</legend>
          <label>{t("admin.priceMzn")}<input type="number" min="0" step="0.01" name={"precos." + key} defaultValue={settings.precos?.[key] ?? ""} /></label>
          <label>{t("admin.discountPercent")}<input type="number" min="0" max="100" step="0.01" name={"descontos." + key} defaultValue={settings.descontos?.[key] ?? ""} /></label>
        </fieldset>)}
        <label>{t("admin.trialDays")}<input type="number" min="0" step="1" name="freeDays" defaultValue={settings.freeDays ?? ""} /></label>
      </fieldset>
      <button className="button primary" disabled={saving}>{t("admin.save")}</button>
    </form> : <form name="highlights" className="admin-editor" onSubmit={save}>
      <fieldset disabled={saving} className="admin-fields">
        {keys.map(key => <label key={key}>{planLabel(key, t)} · {t("admin.highlightIds")}
          <textarea name={key} defaultValue={Array.isArray(highlights[key]) ? highlights[key].join("\n") : ""} />
        </label>)}
      </fieldset>
      <button className="button primary" disabled={saving}>{t("admin.save")}</button>
    </form>}
    {message && <p role="status">{message}</p>}
  </div>;
}
