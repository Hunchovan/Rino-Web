import { S3Client } from "@aws-sdk/client-s3";
import { cert, getApps, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore } from "firebase-admin/firestore";
import { catalogMedia, MediaError } from "../media.mjs";

export const runtime = "nodejs";

const statusCodes = {
  unauthenticated: 401,
  "permission-denied": 403,
  "invalid-argument": 400,
  "not-found": 404,
  "failed-precondition": 409,
  unavailable: 503,
};
const actions = new Set(["prepareBookUpload", "attachBookFiles", "getBookMedia"]);
const headers = { "Cache-Control": "no-store" };
let backend;

function getBackend() {
  if (backend) return backend;
  const { FIREBASE_SERVICE_ACCOUNT_JSON, R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET_NAME } = process.env;
  if (!FIREBASE_SERVICE_ACCOUNT_JSON || !R2_ACCOUNT_ID || !R2_ACCESS_KEY_ID || !R2_SECRET_ACCESS_KEY || !R2_BUCKET_NAME) {
    throw new MediaError("unavailable", "O serviço de ficheiros precisa de configuração no servidor.");
  }
  const name = "rino-catalog-media";
  const app = getApps().find(candidate => candidate.name === name) ??
    initializeApp({ credential: cert(JSON.parse(FIREBASE_SERVICE_ACCOUNT_JSON)) }, name);
  const r2 = new S3Client({
    region: "auto",
    endpoint: `https://${R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
    credentials: { accessKeyId: R2_ACCESS_KEY_ID, secretAccessKey: R2_SECRET_ACCESS_KEY },
    requestChecksumCalculation: "WHEN_REQUIRED",
  });
  backend = { app, db: getFirestore(app), bucket: () => R2_BUCKET_NAME, storage: () => r2 };
  return backend;
}

function failure(error) {
  if (!(error instanceof MediaError)) {
    console.error("Catalog media request failed", error.name, error.code);
    error = new MediaError("unavailable", "O serviço de ficheiros está temporariamente indisponível.");
  }
  return Response.json({ error: { message: error.message, details: error.details } },
    { status: statusCodes[error.code], headers });
}

export async function POST(request, { params }) {
  const { action } = await params;
  if (!actions.has(action)) return new Response(null, { status: 404 });
  try {
    const token = /^Bearer (\S+)$/i.exec(request.headers.get("authorization") || "")?.[1];
    if (!token) throw new MediaError("unauthenticated", "Inicia sessão para continuar.");
    const config = getBackend();
    const decoded = await getAuth(config.app).verifyIdToken(token).catch(error => {
      if (["auth/argument-error", "auth/invalid-id-token", "auth/id-token-expired"].includes(error.code)) {
        throw new MediaError("unauthenticated", "A sessão expirou. Inicia sessão novamente.");
      }
      throw error;
    });
    const body = await request.json().catch(() => null);
    const origin = new URL(process.env.CATALOG_MEDIA_ORIGIN || request.url).origin;
    const result = await catalogMedia({ ...config, origin })[action]({
      auth: { uid: decoded.uid, token: decoded },
      data: body?.data,
    });
    return Response.json({ result }, { headers });
  } catch (error) {
    return failure(error);
  }
}

export async function GET(request, { params }) {
  const { action } = await params;
  if (action !== "catalogCover") return new Response(null, { status: 404 });
  try {
    return await catalogMedia(getBackend()).catalogCover(request);
  } catch (error) {
    return failure(error);
  }
}

export const HEAD = GET;
