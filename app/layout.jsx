import "./site.css";

export const metadata = {
  title: "RINO — Livros, resumos e audiolivros",
  description: "Descubra o catálogo e aceda à sua biblioteca Rino.",
  icons: { icon: "/favicon.png" },
};

export default function Layout({ children }) {
  return <html lang="pt"><body>{children}</body></html>;
}
