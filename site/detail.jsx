"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { BookOpen, FileText, Headphones, Heart, Library, Share2, Star, StarHalf, X } from "lucide-react";
import { arrayRemove, arrayUnion, collection, deleteDoc, doc, increment, onSnapshot, orderBy, query, runTransaction, serverTimestamp, setDoc, updateDoc } from "firebase/firestore";
import { dateOf, db, mediaUrl, purchaseUrl } from "./firebase";
import Cover from "./cover";
import { demoBook } from "./demo";

export default function Detail({ item, site }) {
  const t = site.t;
  const [reviews, setReviews] = useState(null);
  const [reviewError, setReviewError] = useState(false);
  const [feedback, setFeedback] = useState("");
  const [media, setMedia] = useState(null);
  const [busy, setBusy] = useState(false);
  const localSummaryInput = useRef(null);
  const summary = item.type === "resumo";
  const collectionName = summary ? "resumos" : "books";
  const path = `/${item.type}/${encodeURIComponent(item.id)}`;
  const login = `/login?voltar=${encodeURIComponent(path)}`;
  const accessible = !item.demo && (item.type === "livro" || site.canAccess(item));
  const canReadFreeBook = site.localTest && item.type === "livro" && item.hasDigitalPrice && item.price === 0 && Boolean(item.file);
  const canHearFreeBook = site.localTest && item.type === "livro" && item.audioPrice === 0 && Boolean(item.audio);
  const related = summary ? null : site.summaries.find(entry => entry.related && [item.id, item.documentId].includes(entry.related));
  const favoriteId = summary ? `resumo/${item.id}` : item.id;
  const favorite = site.profile.favoriteBooks?.includes(favoriteId) ?? false;
  const saved = site.profile.resumosBiblioteca?.includes(item.id) ?? false;
  const bookSaved = site.profile.livrosBiblioteca?.includes(item.id) ?? false;
  const rating = reviews?.length ? reviews.reduce((total, review) => total + Number(review.rating), 0) / reviews.length : item.rating;
  const canRead = Boolean(item.file || item.hasFile || (summary && item.description));
  const audioAvailable = Boolean(item.audio || item.hasAudio);
  const publicSummaryText = summary && site.localTest && !accessible && Boolean(item.description);
  const facts = [
    [t("detail.publisher"), item.publisher], [t("detail.language"), item.language], [t("detail.publication"), item.year], ["ISBN", item.isbn],
    [t("detail.pages"), item.pages], [t("detail.narrator"), item.narrator], [t("detail.category"), item.genre],
  ].filter(([, value]) => value);
  const plans = `/planos?resumo=${encodeURIComponent(item.id)}`;

  useEffect(() => {
    if (item.demo) return;
    const reference = collection(db, collectionName, item.documentId, "reviews");
    return onSnapshot(query(reference, orderBy("createdAt", "desc")),
      result => setReviews(result.docs.map(entry => ({ ...entry.data(), id: entry.id }))),
      () => { setReviewError(true); setReviews([]); });
  }, [collectionName, item.documentId, item.demo]);
  useEffect(() => {
    if (summary && site.user) {
      updateDoc(doc(db, "resumos", item.documentId), { views: increment(1), lastUpdated: serverTimestamp() }).catch(() => {});
    }
  }, [summary, item.documentId, site.user]);
  useEffect(() => {
    if (media?.localFile) return () => URL.revokeObjectURL(media.url);
  }, [media]);

  const updateLibrary = async (field, id, on) => {
    if (!site.user || busy) return;
    setBusy(true);
    try {
      const userReference = doc(db, "Usuarios", site.user.uid);
      const change = { [field]: on ? arrayUnion(id) : arrayRemove(id) };
      if (summary && field === "favoriteBooks") {
        const summaryReference = doc(db, "resumos", item.documentId);
        await runTransaction(db, async transaction => {
          const user = await transaction.get(userReference);
          const currentSummary = await transaction.get(summaryReference);
          const wasFavorite = user.data()?.favoriteBooks?.includes(id) ?? false;
          if (wasFavorite === on) return;
          transaction.set(userReference, change, { merge: true });
          const count = Number(currentSummary.data()?.likes) || 0;
          if (on || count > 0) {
            transaction.update(summaryReference, { likes: count + (on ? 1 : -1), lastUpdated: serverTimestamp() });
          }
        });
      } else {
        await setDoc(userReference, change, { merge: true });
      }
    } catch {
      setFeedback(t("detail.saveError"));
    } finally { setBusy(false); }
  };
  const openMedia = async type => {
    if (busy || (!accessible && !(type === "audio" ? canHearFreeBook : canReadFreeBook))) return;
    setBusy(true); setFeedback("");
    try {
      if (type === "pdf" && !item.file && !item.hasFile && summary) {
        setMedia({ type: "text" });
      } else {
        const url = await mediaUrl(item, type, site.user, t);
        if (!url) throw new Error(t("detail.fileUnavailable"));
        const readingFormat = (item.file || url).split(/[?#]/)[0].toLowerCase().endsWith(".pdf") ? "pdf" : "epub";
        setMedia({ url, type: type === "audio" ? "audio" : readingFormat });
      }
    } catch (error) { setFeedback(error.message || t("detail.contentError")); }
    finally { setBusy(false); }
  };
  const openDemo = type => {
    if (!site.localTest) return;
    setMedia({
      type,
      url: type === "audio" ? `/${demoBook.audio}` : `/${demoBook.file}`,
      sample: true,
    });
  };
  const openLocalSummary = async event => {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = "";
    if (!site.localTest || !summary || !file) return;
    const extension = file.name.toLowerCase().split(".").pop();
    const header = new Uint8Array(await file.slice(0, 5).arrayBuffer());
    const isPdf = extension === "pdf" && new TextDecoder().decode(header) === "%PDF-";
    const isEpub = extension === "epub" && header[0] === 0x50 && header[1] === 0x4b;
    if (!isPdf && !isEpub) {
      setFeedback(t("detail.invalidFile"));
      return;
    }
    setFeedback("");
    const blob = new Blob([file], { type: isPdf ? "application/pdf" : "application/epub+zip" });
    setMedia({ type: isPdf ? "pdf" : "epub", url: URL.createObjectURL(blob), localFile: true });
  };
  const share = async () => {
    try {
      if (navigator.share) await navigator.share({ title: item.title, url: location.href });
      else { await navigator.clipboard.writeText(location.href); setFeedback(t("detail.copied")); }
    } catch (error) { if (error.name !== "AbortError") setFeedback(t("detail.shareError")); }
  };

  return <main className="detail-main item-detail">
    <section className="panel detail-hero">
      <Cover item={item} />
      <div className="detail-copy">
        <div className="detail-title">
          <div><div className="tags">{item.genre && <span className="tag">{item.genre}</span>}
            {summary && <span className={`tag ${accessible ? "free" : ""}`}>{accessible ? t("detail.summaryAvailable") : t("catalog.summary")}</span>}
            {related && <span className={`tag ${site.canAccess(related) ? "free" : ""}`}>{site.canAccess(related) ? t("detail.summaryAvailable") : t("detail.withSummary")}</span>}</div>
            <h1>{item.title}</h1>{item.author && <p className="byline">por {item.author}</p>}
          </div>
          {!item.demo && (site.user ? <button className={`icon-button favorite ${favorite ? "is-favorite" : ""}`} disabled={busy} aria-pressed={favorite}
            aria-label={favorite ? t("detail.removeFavorite") : t("detail.addFavorite")}
            onClick={() => updateLibrary("favoriteBooks", favoriteId, !favorite)}><Heart size={22} fill={favorite ? "currentColor" : "none"} /></button>
            : <Link className="icon-button favorite" aria-label={t("detail.signInFavorite")} href={login}><Heart size={22} /></Link>)}
        </div>
        <div className="detail-meta">
          {rating > 0 && <span><Star size={20} fill="currentColor" className="rating" /><strong>{rating.toFixed(1)}</strong>
            {reviews !== null && !reviewError && <small>{t("detail.reviewsCount", { count: reviews.length })}</small>}</span>}
          {item.pages && <span>{t("catalog.pages", { count: item.pages })}</span>}
          {item.audioDuration > 0 && <span>{t("detail.audioDuration", { duration: `${Math.floor(item.audioDuration / 60) ? `${Math.floor(item.audioDuration / 60)}h ` : ""}${item.audioDuration % 60}m` })}</span>}
          {summary && item.readingTime > 0 && <span>{t("detail.summaryDuration", { count: Math.max(1, Math.round(item.readingTime * 60)) })}</span>}
        </div>
        {item.description && <p className="detail-description">{summary ? item.description.slice(0, 550) + (item.description.length > 550 ? "…" : "") : item.description}</p>}
        <div className="actions detail-actions">
          {((accessible || canReadFreeBook) && canRead) && <button className="button primary" disabled={busy} onClick={() => openMedia("pdf")}><BookOpen size={20} />{summary ? t("detail.readSummary") : t("detail.readEbook")}</button>}
          {((accessible || canHearFreeBook) && audioAvailable) && <button className="button gold" disabled={busy} onClick={() => openMedia("audio")}><Headphones size={20} />{summary ? t("detail.listenSummary") : t("detail.listenAudiobook")}</button>}
          {item.demo && <>
            <button className="button primary" onClick={() => openDemo("epub")}><BookOpen size={20} />{t("detail.readEbook")}</button>
            <button className="button gold" onClick={() => openDemo("audio")}><Headphones size={20} />{t("detail.listenAudiobook")}</button>
          </>}
          {related && <Link className="button neutral" href={`/resumo/${encodeURIComponent(related.id)}`}><FileText size={20} />{t("detail.readSummary")}</Link>}
          {publicSummaryText && <button className="button primary" onClick={() => setMedia({ type: "text", publicPreview: true })}>
            <FileText size={20} />{t("detail.readPublicText")}
          </button>}
          {summary && site.localTest && !accessible && <>
            <input type="file" hidden ref={localSummaryInput} accept=".epub,.pdf" onChange={openLocalSummary} />
            <button className="button neutral" onClick={() => localSummaryInput.current?.click()}>
              <BookOpen size={20} />{t("detail.openLocalFile")}
            </button>
          </>}
          {!item.demo && !accessible && !canReadFreeBook && (summary
            ? <Link className={`button ${publicSummaryText ? "neutral" : "primary"}`} href={site.user ? plans : login}>
              <BookOpen size={20} />{site.user ? t("detail.accessOptions") : t("detail.signInReadFull")}
            </Link>
            : <a className="button primary" href={!site.user ? login : purchaseUrl(item.id)}><BookOpen size={20} />{!site.user ? t("detail.signInAccess") : t("detail.buyEbook")}</a>)}
          {site.user && accessible && (summary || item.price === 0) && <button className="button neutral" disabled={busy}
            onClick={() => updateLibrary(summary ? "resumosBiblioteca" : "livrosBiblioteca", item.id, !(summary ? saved : bookSaved))}>
            <Library size={18} />{(summary ? saved : bookSaved) ? t("detail.removeLibrary") : t("detail.addLibrary")}</button>}
          {!item.demo && <button className="icon-button" aria-label={t("detail.share")} title={t("detail.share")} onClick={share}><Share2 size={18} /></button>}
        </div>
        {site.localTest && !summary && !item.demo && !accessible && <div className="actions">
          {!canReadFreeBook && <button className="button neutral" onClick={() => openDemo("epub")}><BookOpen size={18} />{t("detail.tryReader")}</button>}
          {!canHearFreeBook && <button className="button neutral" onClick={() => openDemo("audio")}><Headphones size={18} />{t("detail.tryAudio")}</button>}
        </div>}
        {feedback && <p role="status">{feedback}</p>}
      </div>
    </section>
    {!item.demo && <div className="detail-columns">
      <section className="panel reviews"><h2>{t("detail.reviews")}</h2>
        {reviewError ? <p>{t("detail.reviewsError")}</p> : reviews === null ? <p>{t("detail.reviewsLoading")}</p>
          : reviews.length ? reviews.map(review => <Review key={review.id} review={review} item={item} site={site} collectionName={collectionName} login={login} t={t} />)
            : <p>{t("detail.noReviews")}</p>}
        <ReviewForm key={site.user?.uid ?? "visitor"} item={item} collectionName={collectionName} t={t}
          user={site.user} login={login} previous={reviews?.find(review => review.userId === site.user?.uid)} />
      </section>
      <aside className="panel facts"><h2>{t("detail.facts")}</h2>
        {facts.length ? <dl>{facts.map(([name, value]) => <div key={name}><dt>{name}</dt><dd>{value}</dd></div>)}</dl> : <p>{t("detail.factsUnavailable")}</p>}
        {summary && accessible && item.highlights.length > 0 && <><h3>{t("detail.keyPoints")}</h3><ul>{item.highlights.map((point, index) => <li key={index}>{point}</li>)}</ul></>}
      </aside>
    </div>}
    {media && <MediaDialog media={media} item={media.sample ? demoBook : item} userId={site.user?.uid} onClose={() => setMedia(null)} t={t} />}
  </main>;
}

function ReviewForm({ item, collectionName, user, previous, login, t }) {
  const router = useRouter();
  const redirecting = useRef(false);
  const [rating, setRating] = useState(null);
  const [comment, setComment] = useState(null);
  const [status, setStatus] = useState("");
  const [saving, setSaving] = useState(false);
  const kind = item.type === "resumo" ? "summary" : "book";
  const reference = user ? doc(db, collectionName, item.documentId, "reviews", user.uid) : null;
  const startReview = () => {
    if (user) return true;
    if (user === null && !redirecting.current) {
      redirecting.current = true;
      router.push(login);
    }
    return false;
  };
  const submit = async event => {
    event.preventDefault();
    if (!startReview()) return;
    const text = (comment ?? previous?.comment ?? "").trim();
    if (!text) return;
    setSaving(true);
    try {
      await runTransaction(db, async transaction => {
        const current = await transaction.get(reference);
        transaction.set(reference, {
          [`${kind}Id`]: item.documentId, [`${kind}Title`]: item.title,
          userId: user.uid, userName: user.displayName || user.email || t("review.reader"),
          userEmail: user.email, userPhotoUrl: user.photoURL,
          rating: Number(rating ?? previous?.rating ?? 5), comment: text,
          createdAt: current.data()?.createdAt || serverTimestamp(), updatedAt: serverTimestamp(),
        }, { merge: true });
      });
      setStatus(t("review.saved"));
    } catch { setStatus(t("review.saveError")); }
    finally { setSaving(false); }
  };
  return <form className="review-form" onSubmit={submit}><h3>{previous ? t("review.edit") : t("review.write")}</h3>
    <label>{t("review.rating")}<select value={rating ?? previous?.rating ?? 5} onChange={event => setRating(event.target.value)}>
      {[5, 4, 3, 2, 1].map(value => <option key={value} value={value}>{value} ★</option>)}</select></label>
    <label>{t("review.comment")}<textarea required maxLength={1000} placeholder={t("review.placeholder")}
      disabled={user === undefined} value={comment ?? previous?.comment ?? ""} onClick={startReview}
      onBeforeInput={event => { if (!startReview()) event.preventDefault(); }}
      onChange={event => { if (startReview()) setComment(event.target.value); }} /></label>
    <div className="actions"><button className="button primary" disabled={saving || user === undefined}
      onClick={event => { if (!startReview()) event.preventDefault(); }}>{t("review.save")}</button>
      {previous && <button className="button neutral" type="button" disabled={saving} onClick={async () => {
        setSaving(true);
        try { await deleteDoc(reference); setComment(null); setRating(null); setStatus(t("review.removed")); }
        catch { setStatus(t("review.removeError")); }
        finally { setSaving(false); }
      }}>{t("review.remove")}</button>}</div>
    {status && <p role="status">{status}</p>}
  </form>;
}

function Review({ review, item, site, collectionName, login, t }) {
  const [open, setOpen] = useState(false);
  const [replies, setReplies] = useState([]);
  const [feedback, setFeedback] = useState("");
  const reviewDate = dateOf(review.createdAt);
  const score = Math.min(5, Math.max(0, Number(review.rating) || 0));
  const scoreLabel = new Intl.NumberFormat(site.language, { maximumFractionDigits: 1 }).format(score);
  const kind = item.type === "resumo" ? "summary" : "book";
  useEffect(() => {
    if (!open) return;
    return onSnapshot(query(collection(db, collectionName, item.documentId, "reviews", review.id, "replies"), orderBy("createdAt")),
      result => setReplies(result.docs.map(record => ({ ...record.data(), id: record.id }))),
      () => setFeedback(t("review.repliesError")));
  }, [open, collectionName, item.documentId, review.id, t]);
  return <article className="review">
    <div className="review-heading">
      <div className="review-author">
        <strong>{review.userName || t("review.reader")}</strong>
        {reviewDate && Number.isFinite(reviewDate.getTime()) &&
          <time dateTime={reviewDate.toISOString()}>{new Intl.DateTimeFormat(site.language).format(reviewDate)}</time>}
      </div>
      <div className="review-rating" role="img" aria-label={t("detail.ratingLabel", { score: scoreLabel })}>
        <span className="review-stars" aria-hidden="true">
          {[1, 2, 3, 4, 5].map(position => (
            <span className="review-star" key={position}>
              <Star className={position <= score ? "star-filled" : "star-empty"} size={17} />
              {position > score && position - 0.5 <= score &&
                <StarHalf className="star-half" size={17} />}
            </span>
          ))}
        </span>
        <strong aria-hidden="true">{scoreLabel}<small> / 5</small></strong>
      </div>
    </div>
    <p>{review.comment}</p>
    <button className="plain accent" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? t("review.hideReplies") : t("review.showReplies")}</button>
    {open && <div className="replies">
      {replies.map(reply => <p key={reply.id}><strong>{reply.userName || t("review.reader")}</strong> {reply.comment}</p>)}
      {site.user ? <form onSubmit={async event => {
        event.preventDefault();
        const form = event.currentTarget;
        const comment = new FormData(form).get("reply").trim();
        if (!comment) return;
        try {
          const user = site.user;
          const base = collection(db, collectionName, item.documentId, "reviews", review.id, "replies");
          await setDoc(doc(base), {
            reviewId: review.id, [`${kind}Id`]: item.documentId, userId: user.uid,
            userName: user.displayName || user.email || t("review.reader"), userEmail: user.email,
            userPhotoUrl: user.photoURL, comment, createdAt: serverTimestamp(),
          });
          form.reset(); setFeedback("");
        } catch { setFeedback(t("review.replyError")); }
      }}><label>{t("review.reply")}<input name="reply" required maxLength={1000} /></label><button className="button neutral">{t("review.respond")}</button></form>
        : <Link href={login}>{t("review.signInReply")}</Link>}
      {feedback && <p role="status">{feedback}</p>}
    </div>}
  </article>;
}

function MediaDialog({ media, item, userId, onClose, t }) {
  const dialog = useRef(null);
  const reader = useRef(null);
  const rendition = useRef(null);
  const audio = useRef(null);
  const [status, setStatus] = useState("");
  const [timer, setTimer] = useState(null);
  const [marks, setMarks] = useState([]);
  const [speed, setSpeed] = useState(1);
  const audioKey = `rino-audio/${userId}/${item.type}/${item.id}`;
  useEffect(() => {
    dialog.current.showModal();
    if (media.type !== "audio") return;
    try { setMarks(JSON.parse(localStorage.getItem(`${audioKey}/marks`) || "[]")); }
    catch { setMarks([]); }
  }, [media.type, audioKey]);
  useEffect(() => {
    if (!timer) return;
    const timeout = setTimeout(() => { audio.current?.pause(); setTimer(null); }, Math.max(0, timer - Date.now()));
    return () => clearTimeout(timeout);
  }, [timer]);
  useEffect(() => {
    if (media.type !== "epub") return;
    let cancelled = false;
    let book;
    const read = async () => {
      try {
        const { default: epub } = await import("epubjs");
        const response = await fetch(media.url);
        if (!response.ok) throw new Error();
        const bytes = await response.arrayBuffer();
        if (cancelled) return;
        book = epub(bytes);
        rendition.current = book.renderTo(reader.current, { width: "100%", height: "100%", allowScriptedContent: false });
        const key = `rino-position/${userId}/${item.type}/${item.id}`;
        await rendition.current.display(localStorage.getItem(key) || undefined);
        rendition.current.on("relocated", location => localStorage.setItem(key, location.start.cfi));
      } catch { if (!cancelled) setStatus(t("media.ebookError")); }
    };
    read();
    return () => { cancelled = true; book?.destroy(); };
  }, [media, item, userId, t]);
  return <dialog ref={dialog} className="media-dialog" onCancel={onClose}>
    <header><h2>{item.title}</h2><button className="icon-button" aria-label={t("media.close")} onClick={onClose}><X /></button></header>
    {media.type === "audio" && <div className="audio-player">
      <Cover item={item} /><p>{item.author}{item.narrator && ` · Narrado por ${item.narrator}`}</p>
      <audio ref={audio} controls src={media.url} onLoadedMetadata={() => {
        const saved = Number(localStorage.getItem(`${audioKey}/position`));
        if (saved > 0 && saved < audio.current.duration) audio.current.currentTime = saved;
      }} onPause={() => localStorage.setItem(`${audioKey}/position`, audio.current.currentTime)} />
      <div className="actions">
        <button className="button neutral" onClick={() => { audio.current.currentTime = Math.max(0, audio.current.currentTime - 10); }}>−10 s</button>
        <button className="button neutral" onClick={() => { audio.current.currentTime += 30; }}>+30 s</button>
        <label>{t("media.speed")} <select value={speed} onChange={event => { const next = Number(event.target.value); setSpeed(next); audio.current.playbackRate = next; }}>
          {[1, 1.25, 1.5, 1.75, 2].map(value => <option key={value} value={value}>{value}×</option>)}</select></label>
        <button className="button neutral" onClick={() => setTimer(timer ? null : Date.now() + 900000)}>{timer ? t("media.cancelTimer") : t("media.timer")}</button>
        <button className="button neutral" onClick={() => {
          const next = [...new Set([...marks, Math.floor(audio.current.currentTime)])].sort((a, b) => a - b);
          setMarks(next); localStorage.setItem(`${audioKey}/marks`, JSON.stringify(next));
        }}>{t("media.mark")}</button>
      </div>
      {marks.length > 0 && <aside><h3>{t("media.marked")}</h3>{marks.map(mark => <button className="button neutral" key={mark} onClick={() => { audio.current.currentTime = mark; }}>
        {Math.floor(mark / 60)}:{String(mark % 60).padStart(2, "0")}</button>)}</aside>}
    </div>}
    {media.type === "text" && <article className="summary-reader">
      {media.publicPreview && <p className="tag">{t("media.publicText")}</p>}
      {item.description.split(/\n+/).map((paragraph, index) => <p key={index}>{paragraph}</p>)}
    </article>}
    {media.type === "pdf" && <iframe className="reader" src={media.url} title={item.title} />}
    {media.type === "epub" && <><div className="reader" ref={reader} />
      <div className="actions reader-actions"><button className="button neutral" onClick={() => rendition.current?.prev()}>{t("media.previous")}</button>
        <button className="button primary" onClick={() => rendition.current?.next()}>{t("media.next")}</button></div></>}
    {status && <p role="alert">{status}</p>}
  </dialog>;
}
