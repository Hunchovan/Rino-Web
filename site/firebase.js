import { getApp, getApps, initializeApp } from "firebase/app";
import { getAuth } from "firebase/auth";
import { getFirestore } from "firebase/firestore";
import { getFunctions, httpsCallable } from "firebase/functions";
import config from "../firebase.web.json";
import { dateOf, firebaseProjectId } from "./subscription.mjs";

export { activeSubscription, dateOf, hasMediaSubscription } from "./subscription.mjs";

const app = getApps().length ? getApp() : initializeApp({
  apiKey: config.RINO_FIREBASE_API_KEY,
  appId: config.RINO_FIREBASE_APP_ID,
  authDomain: config.RINO_FIREBASE_AUTH_DOMAIN,
  projectId: firebaseProjectId,
});

export const auth = getAuth(app);
export const db = getFirestore(app);
const functions = getFunctions(app, "us-central1");
const checkout = "https://summary-rino.vercel.app";
const summaryMediaEndpoint = "/api/resumos/read-url";
export const termsPath = "/summary-subscriptions.html";
export const purchaseUrl = id => `${checkout}/checkout?${new URLSearchParams({ selected: id })}`;
export async function subscriptionPayment(request) {
  const result = await httpsCallable(functions, "mpesaSubscription", { timeout: 95000 })(request);
  return result.data;
}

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
    uploadedAudio: data.hasUploadedAudio === true,
    uploadedEpub: data.hasUploadedEpub === true,
    audioDuration: Number(data.audioDuration) || 0,
    audioDurationSeconds: Number(data.audioDurationSeconds) || 0,
    narrator: str(data, "audioNarrator"),
    readingTime: typeof data.estimatedReadingMinutes === "number" ? data.estimatedReadingMinutes / 60
      : Number(first(data, "estimatedReadingTime", "readingTime")) || 0,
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

export function normalizePlanId(plan) {
  const normalized = String(plan || "").trim().toLowerCase();
  const aliases = { monthly: "mensal", quarterly: "trimestral", annual: "anual", yearly: "anual" };
  return Object.hasOwn(aliases, normalized) ? aliases[normalized] : normalized;
}

export function supportsPlan(item, plan) {
  const plans = (item.plans || []).map(normalizePlanId).filter(Boolean);
  return !plans.length || plans.includes(normalizePlanId(plan));
}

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

export function audioSource(item, books) {
  if (item.type === "livro") return item.uploadedAudio ? { bookId: item.documentId, book: item } : { path: item.audio };
  if (item.hasAudio || (item.audio && !item.audio.startsWith("assets/"))) {
    return { summaryId: item.id };
  }

  const book = (item.related && books.find(book => [book.id, book.documentId].includes(item.related)))
    || books.find(book => book.title === item.title);
  if (book?.uploadedAudio) return { bookId: book.documentId, book };
  const bookAudio = book?.audio;
  if (bookAudio && (!item.audio || !bookAudio.startsWith("assets/"))) return { path: bookAudio, book };
  return { path: item.audio };
}

async function catalogRequest(action, data) {
  const token = await auth.currentUser?.getIdToken();
  const backend = (process.env.NEXT_PUBLIC_RINO_BACKEND_ORIGIN || "").replace(/\/$/, "");
  const response = await fetch(`${backend}/api/catalog-media/${action}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...(token && { Authorization: `Bearer ${token}` }) },
    body: JSON.stringify({ data }),
  });
  const body = await response.json().catch(() => null);
  if (!response.ok || !body?.result) {
    const error = new Error(body?.error?.message || "Catalog media request failed");
    error.details = body?.error?.details;
    error.code = response.status === 503 ? "media-unavailable" : undefined;
    throw error;
  }
  return body.result;
}

export async function uploadBookFiles(bookId, files, collection) {
  const results = await Promise.all(Object.entries(files).map(async ([kind, file]) => {
    const extension = file.name.split(".").pop().toLowerCase();
    const data = await catalogRequest("prepareBookUpload", { bookId, collection, kind, extension, size: file.size });
    const body = new FormData();
    for (const [field, value] of Object.entries(data.fields)) body.append(field, value);
    body.append("file", file);
    const result = await fetch(data.url, { method: "POST", body });
    if (!result.ok) throw new Error("Upload failed");
    return [kind, data.key];
  }));
  return Object.fromEntries(results);
}

export const attachBookFiles = (bookId, files, changes, create, collection) =>
  catalogRequest("attachBookFiles", { bookId, files, changes, create, collection });

export async function getCatalogFile(bookId, kind, collection = "books") {
  const result = await catalogRequest("getBookMedia", { bookId, kind, collection });
  return sourceUrl(result.url);
}

export async function mediaUrl(item, type, user, t, audio) {
  const bookId = type === "audio" ? audio.bookId : item.type === "livro" && item.uploadedEpub && item.documentId;
  const uploadedSummary = item.type === "resumo" && (type === "audio" ? item.uploadedAudio : item.uploadedEpub);
  if (bookId || uploadedSummary) {
    const url = await getCatalogFile(bookId || item.documentId, type === "audio" ? "audio" : "epub",
      bookId ? "books" : "resumos");
    if (!url) throw new Error(t("media.invalidResponse"));
    return url;
  }
  if (type === "audio" && !audio.summaryId) return sourceUrl(audio.path);
  if (type === "pdf" && (item.type === "livro" || item.file.startsWith("assets/"))) {
    return sourceUrl(item.file);
  }
  if (!user) throw new Error("Inicie sessão para abrir o resumo.");
  const query = new URLSearchParams({ id: type === "audio" ? audio.summaryId : item.id, type });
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
