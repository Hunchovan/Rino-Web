import { getApp, getApps, initializeApp } from "firebase/app";
import { getAuth } from "firebase/auth";
import { getFirestore } from "firebase/firestore";
import config from "../firebase.web.json";

const app = getApps().length ? getApp() : initializeApp({
  apiKey: config.RINO_FIREBASE_API_KEY,
  appId: config.RINO_FIREBASE_APP_ID,
  authDomain: config.RINO_FIREBASE_AUTH_DOMAIN,
  projectId: "bookzone-544d0",
});

export const auth = getAuth(app);
export const db = getFirestore(app);
const checkout = "https://summary-rino.vercel.app";
const summaryMediaEndpoint = "/api/resumos/read-url";
export const termsPath = "/summary-subscriptions.html";
export const purchaseUrl = id => `${checkout}/checkout?${new URLSearchParams({ selected: id })}`;
export const subscriptionUrl = (uid, plan) =>
  `${checkout}/subscription?${new URLSearchParams(plan ? { uid, plan } : { uid })}`;

export const dateOf = value => value?.toDate?.() ?? (value ? new Date(value) : null);
const first = (data, ...names) => names.map(key => data[key]).find(value => value != null && value !== "");
const str = (data, ...names) => String(first(data, ...names) ?? "").trim();
const list = value => Array.isArray(value) ? value : [];
const parsePrice = value => typeof value === "number" || (typeof value === "string" && value.trim())
  ? Number(value)
  : NaN;

export function catalogItem(snapshot, type) {
  const data = snapshot.data();
  const id = str(data, "id", type === "livro" ? "bookId" : "summaryId") || snapshot.id;
  const digitalPrice = parsePrice(first(data, "digitalPrice", "price", "preco", "precoDigital"));
  return {
    id, documentId: snapshot.id, type,
    title: str(data, "title", "bookTitle", "name", "nome", "titulo"),
    author: str(data, "author", "autor"),
    cover: str(data, "coverImage", "image", "cover", "imageUrl"),
    description: str(data, ...(type === "resumo"
      ? ["content", "summary", "resumo", "description", "texto", "text", "fullContent"]
      : ["description", "descricao", "summary", "content"])),
    genre: str(data, "genre", "bookGenre", "categoria"),
    pages: str(data, "pages", "pageCount", "paginas"),
    language: str(data, "language", "idioma"),
    publisher: str(data, "publisher", "editora"),
    year: str(data, "year", "ano"),
    isbn: str(data, "isbn"),
    rating: Number(data.rating) || 0,
    price: digitalPrice || 0,
    audioPrice: parsePrice(first(data, "audioPrice", "precoAudio")),
    hasDigitalPrice: Number.isFinite(digitalPrice),
    standalone: Number(data.precoAvulso) || 0,
    plans: list(first(data, "planoIds", "planIds")).map(plan => String(plan).trim().toLowerCase()),
    related: str(data, "bookId", "idLivro"),
    audio: str(data, "audioPath", "audioUrl", "audioFile", "urlAudio"),
    audioDuration: Number(data.audioDuration) || 0,
    narrator: str(data, "audioNarrator"),
    readingTime: Number(first(data, "estimatedReadingTime", "readingTime")) || 0,
    file: str(data, "pdfPath", "pdfUrl", "epubPath", "epubUrl", "filePath", "fileUrl", "downloadUrl", "bookFile"),
    hasAudio: Boolean(data.hasAudio),
    hasFile: Boolean(data.hasPdf || data.fileKey || data.r2Key),
    highlights: list(first(data, "keyPoints", "highlights")),
    public: !data.isLaunch ? data.published !== false : Boolean(data.scheduledAt && dateOf(data.scheduledAt) <= new Date()),
    upcoming: Boolean(data.isLaunch && dateOf(data.scheduledAt) > new Date()),
    date: dateOf(first(data, "addedDate", "createdAt"))?.getTime() || 0,
  };
}

export function purchaseIds(documents) {
  const books = new Set();
  const summaries = new Set();
  for (const snapshot of documents) {
    const record = snapshot.data();
    if (!["paid", "completed"].includes(str(record, "paymentStatus", "status").toLowerCase())) continue;
    for (const item of Array.isArray(record.items) ? record.items : [record]) {
      const book = item && str(item, "bookId", "livroId", "productId");
      const summary = item && str(item, "summaryId", "resumoId");
      if (book) books.add(book);
      if (summary) summaries.add(summary);
    }
  }
  return { books, summaries };
}

export function supportsPlan(item, plan) {
  const normalized = String(plan || "").trim().toLowerCase();
  const aliases = { monthly: "mensal", quarterly: "trimestral", annual: "anual", yearly: "anual" };
  return !item.plans.length || item.plans.includes(aliases[normalized] || normalized);
}
export const activeSubscription = (profile, kind) =>
  profile[`has${kind[0].toUpperCase()}${kind.slice(1)}Subscription`] === true &&
  String(profile[`${kind}SubscriptionStatus`]).toLowerCase() === "active" &&
  dateOf(profile[`${kind}SubscriptionEnd`]) > new Date();

export function sourceUrl(path) {
  if (!path) return "";
  if (path.startsWith("assets/")) return `/${path}`;
  try {
    const url = new URL(path);
    return url.protocol === "https:" || url.protocol === "http:" ? url.href : "";
  } catch {
    return "";
  }
}

export async function mediaUrl(item, type, user, t) {
  const path = type === "audio" ? item.audio : item.file;
  if (item.type === "livro" || path.startsWith("assets/")) return sourceUrl(path);
  if (!user) throw new Error("Inicie sessão para abrir o resumo.");
  const query = new URLSearchParams({ id: item.id, type });
  const token = await user.getIdToken();
  let response;
  try {
    response = await fetch(`${summaryMediaEndpoint}?${query}`, {
      headers: { Authorization: `Bearer ${token}`, Accept: "application/json" },
      signal: AbortSignal.timeout(30000),
    });
  } catch (error) {
    if (error?.name === "TimeoutError" || error?.name === "AbortError") {
      throw new Error(t("media.timeout"));
    }
    throw new Error(t("media.contactError"));
  }
  const result = await response.json().catch(() => null);
  if (!response.ok) {
    if (result?.error?.code === "SERVICE_UNAVAILABLE") throw new Error(t("media.unavailable"));
    if (result?.error?.code === "INVALID_RESPONSE") throw new Error(t("media.invalidResponse"));
    throw new Error(result?.error?.message || (typeof result?.error === "string" && result.error) || t("media.openError"));
  }
  if (!sourceUrl(result?.url)) throw new Error(t("media.invalidResponse"));
  return sourceUrl(result.url);
}
