const normalize = value => String(value ?? "").normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase().trim();

export function searchCatalog(items, input) {
  const query = normalize(input).replace(/\s+/g, " ");
  if (!query) return items;
  const words = query.split(" ");
  return items.flatMap(item => {
    const title = normalize(item.title);
    const keywords = [title, item.author, item.genre, item.isbn].map(normalize).join(" ");
    if (!words.every(word => keywords.includes(word))) return [];
    const rank = title === query ? 0 : title.startsWith(query) ? 1 : title.includes(query) ? 2 : 3;
    return [{ item, rank }];
  }).sort((a, b) => a.rank - b.rank).map(({ item }) => item);
}
