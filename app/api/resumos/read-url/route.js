import { firebaseProjectId, hasMediaSubscription } from "../../../../site/subscription.mjs";

const mediaTypes = new Set(["pdf", "audio"]);
const upstreamEndpoint = process.env.SUMMARY_MEDIA_ENDPOINT
  || "https://summary-rino.vercel.app/api/resumos/read-url";

const jsonResponse = (body, status) => Response.json(body, {
  status,
  headers: { "Cache-Control": "no-store" },
});

function tokenUid(token) {
  try {
    const { sub } = JSON.parse(Buffer.from(token.split(".")[1], "base64url").toString());
    return typeof sub === "string" && sub.length > 0 && sub.length <= 128 && !sub.includes("/") ? sub : null;
  } catch {
    return null;
  }
}

export async function GET(request) {
  const authorization = request.headers.get("authorization");
  const token = authorization?.match(/^Bearer\s+(\S+)$/i)?.[1];
  const uid = token && tokenUid(token);
  if (!uid) {
    return jsonResponse({ error: { message: "Inicie sessão para abrir este resumo." } }, 401);
  }

  const requestUrl = new URL(request.url);
  const id = requestUrl.searchParams.get("id")?.trim();
  const type = requestUrl.searchParams.get("type");
  if (!id || id.length > 256 || !mediaTypes.has(type)) {
    return jsonResponse({ error: { message: "Pedido de ficheiro inválido." } }, 400);
  }

  const subscriptionRequired = () => jsonResponse({
    error: { code: "SUBSCRIPTION_REQUIRED", message: "É necessária uma subscrição ativa." },
  }, 403);
  try {
    // Firestore validates the Firebase ID token and applies the profile's read rules.
    const profileUrl = `https://firestore.googleapis.com/v1/projects/${firebaseProjectId}/databases/(default)/documents/Usuarios/${encodeURIComponent(uid)}`;
    const profileResponse = await fetch(profileUrl, {
      headers: { Authorization: authorization },
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(5000),
    });
    if ([401, 403, 404].includes(profileResponse.status)) return subscriptionRequired();
    if (!profileResponse.ok) throw new Error("Profile lookup failed");
    const { fields = {} } = await profileResponse.json();
    const profile = Object.fromEntries(Object.entries(fields).map(([key, value]) => [
      key, value.booleanValue ?? value.timestampValue ?? value.stringValue ??
        (value.integerValue === undefined ? undefined : Number(value.integerValue)),
    ]));
    if (!hasMediaSubscription(profile)) return subscriptionRequired();
  } catch {
    return jsonResponse({
      error: { message: "Não foi possível verificar a subscrição. Tente novamente." },
    }, 503);
  }

  const upstreamUrl = new URL(upstreamEndpoint);
  upstreamUrl.searchParams.set("id", id);
  upstreamUrl.searchParams.set("type", type);

  let upstream;
  try {
    upstream = await fetch(upstreamUrl, {
      headers: { Authorization: authorization, Accept: "application/json" },
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(24000),
    });
  } catch (error) {
    const timedOut = error?.name === "TimeoutError";
    return jsonResponse({
      error: {
        code: "SERVICE_UNAVAILABLE",
        message: timedOut
          ? "A ligação ao serviço de ficheiros expirou. Tente novamente."
          : "Não foi possível contactar o serviço de ficheiros. Tente novamente.",
      },
    }, timedOut ? 504 : 502);
  }

  let result;
  try {
    result = await upstream.json();
  } catch {
    const unavailable = upstream.status >= 500;
    return jsonResponse({
      error: {
        ...(unavailable ? { code: "SERVICE_UNAVAILABLE" } : {}),
        message: unavailable
          ? "O serviço de ficheiros está temporariamente indisponível."
          : "O serviço de ficheiros devolveu uma resposta inválida.",
      },
    }, unavailable ? 503 : 502);
  }

  if (!upstream.ok && upstream.status >= 500) {
    return jsonResponse({
      error: {
        code: "SERVICE_UNAVAILABLE",
        message: "O serviço de ficheiros está temporariamente indisponível.",
      },
    }, 503);
  }
  if (!upstream.ok) return jsonResponse(result, upstream.status);
  if (typeof result?.url !== "string" || !result.url) {
    return jsonResponse({
      error: { code: "INVALID_RESPONSE", message: "O serviço não devolveu o ficheiro do resumo." },
    }, 502);
  }

  return jsonResponse({ url: result.url }, 200);
}
