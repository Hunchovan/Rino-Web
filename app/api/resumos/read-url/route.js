const mediaTypes = new Set(["pdf", "audio"]);
const upstreamEndpoint = process.env.SUMMARY_MEDIA_ENDPOINT
  || "https://summary-rino.vercel.app/api/resumos/read-url";

const jsonResponse = (body, status) => Response.json(body, {
  status,
  headers: { "Cache-Control": "no-store" },
});

export async function GET(request) {
  const authorization = request.headers.get("authorization");
  if (!/^Bearer\s+\S+$/i.test(authorization || "")) {
    return jsonResponse({ error: { message: "Inicie sessão para abrir este resumo." } }, 401);
  }

  const requestUrl = new URL(request.url);
  const id = requestUrl.searchParams.get("id")?.trim();
  const type = requestUrl.searchParams.get("type");
  if (!id || id.length > 256 || !mediaTypes.has(type)) {
    return jsonResponse({ error: { message: "Pedido de ficheiro inválido." } }, 400);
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
      signal: AbortSignal.timeout(25000),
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
