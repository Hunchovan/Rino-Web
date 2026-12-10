"use client";

import { ChevronLeft, ChevronRight, Pause, Play } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { collection, onSnapshot, query, where } from "firebase/firestore";
import { db, sourceUrl } from "./firebase";

const localized = (values, language) => {
  const value = values?.[language];
  return (typeof value === "string" && value.trim()) || values.en.trim();
};

export default function CatalogQuotes({ language, t }) {
  const [quotes, setQuotes] = useState([]);
  const [index, setIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const section = useRef(null);

  useEffect(() => {
    const reference = query(collection(db, "citacoes"), where("active", "==", true));
    return onSnapshot(reference, snapshot => {
      const entries = snapshot.docs.map(doc => ({ ...doc.data(), id: doc.id }))
        .filter(quote => typeof quote.text?.en === "string" && quote.text.en.trim() &&
          typeof quote.author?.en === "string" && quote.author.en.trim() &&
          typeof quote.imageUrl === "string" && Number.isInteger(quote.order))
        .sort((a, b) => a.order - b.order || a.id.localeCompare(b.id));
      setQuotes(entries);
    }, () => setQuotes([]));
  }, []);

  useEffect(() => {
    const preference = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setPlaying(!preference.matches);
    update();
    preference.addEventListener("change", update);
    return () => preference.removeEventListener("change", update);
  }, []);

  useEffect(() => {
    if (!playing || quotes.length < 2) return;
    const timer = window.setInterval(() => {
      if (!section.current?.matches(":hover, :focus-within")) {
        setIndex(current => (current + 1) % quotes.length);
      }
    }, 6000);
    return () => window.clearInterval(timer);
  }, [playing, quotes.length]);

  if (!quotes.length) return null;
  const displayed = index % quotes.length;
  const quote = quotes[displayed];
  const image = sourceUrl(quote.imageUrl);
  const step = direction => setIndex((displayed + direction + quotes.length) % quotes.length);
  return <section className="shelf catalog-quotes" ref={section} aria-label={t("quotes.title")}>
    <div className="section-title">
      <h2>{t("quotes.title")}</h2>
      {quotes.length > 1 && <div className="quote-controls">
        <button type="button" className="icon-button quote-direction" aria-label={t("media.previous")} onClick={() => step(-1)}>
          <ChevronLeft size={18} aria-hidden="true" />
        </button>
        <button type="button" className="icon-button" aria-label={t(playing ? "quotes.pause" : "quotes.play")} onClick={() => setPlaying(!playing)}>
          {playing ? <Pause size={16} aria-hidden="true" /> : <Play size={16} aria-hidden="true" />}
        </button>
        <button type="button" className="icon-button quote-direction" aria-label={t("media.next")} onClick={() => step(1)}>
          <ChevronRight size={18} aria-hidden="true" />
        </button>
      </div>}
    </div>
    <figure className="catalog-quote" aria-live={playing ? "off" : "polite"}>
      {image && <img src={image} alt="" loading="lazy" />}
      <blockquote>{localized(quote.text, language)}</blockquote>
      <figcaption>{localized(quote.author, language)}</figcaption>
    </figure>
  </section>;
}
