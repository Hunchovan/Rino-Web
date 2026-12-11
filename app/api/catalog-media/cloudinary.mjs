import { createHash } from "node:crypto";

const resources = { cover: "image", epub: "raw", audio: "video" };

export function cloudinaryStorage({ cloudName, apiKey, apiSecret }) {
  const base = `https://api.cloudinary.com/v1_1/${encodeURIComponent(cloudName)}`;
  const authorization = `Basic ${Buffer.from(`${apiKey}:${apiSecret}`).toString("base64")}`;

  function sign(params) {
    const payload = Object.keys(params).sort().map(key => `${key}=${params[key]}`).join("&");
    return { ...params, api_key: apiKey, signature: createHash("sha256").update(payload + apiSecret).digest("hex") };
  }

  function asset(kind, key) {
    const extension = key.split(".").at(-1);
    const publicId = kind === "epub" ? key : key.slice(0, -(extension.length + 1));
    return { resource: resources[kind], extension, publicId };
  }

  return {
    prepare(kind, key) {
      const { resource, extension, publicId } = asset(kind, key);
      const fields = sign({
        allowed_formats: extension === "jpeg" ? "jpg,jpeg" : extension,
        overwrite: "false",
        public_id: publicId,
        timestamp: Math.floor(Date.now() / 1000),
        type: "authenticated",
      });
      return { url: `${base}/${resource}/upload`, key, fields };
    },

    async inspect(kind, key) {
      const { resource, extension, publicId } = asset(kind, key);
      const url = `${base}/resources/${resource}/authenticated/${encodeURIComponent(publicId)}?media_metadata=true`;
      const response = await fetch(url, { headers: { Authorization: authorization }, cache: "no-store", signal: AbortSignal.timeout(8000) });
      if (response.status === 404) return null;
      if (!response.ok) throw new Error(`Cloudinary asset lookup failed (${response.status})`);
      const info = await response.json();
      const formatMatches = kind === "epub" || info.format === extension ||
        (extension === "jpeg" && info.format === "jpg");
      if (!formatMatches || info.public_id !== publicId || info.type !== "authenticated" || info.resource_type !== resource) return null;
      return info;
    },

    download(kind, key, expiresIn) {
      const { resource, extension, publicId } = asset(kind, key);
      const timestamp = Math.floor(Date.now() / 1000);
      const query = new URLSearchParams(sign({
        format: extension === "jpeg" ? "jpg" : extension,
        public_id: publicId,
        type: "authenticated",
        timestamp,
        expires_at: timestamp + expiresIn,
      }));
      return `${base}/${resource}/download?${query}`;
    },
  };
}
