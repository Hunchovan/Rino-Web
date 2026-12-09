import "./site.css";
import Rino from "../site/rino";

export const metadata = {
  title: "RINO — Livros, resumos e audiolivros",
  description: "Descubra o catálogo e aceda à sua biblioteca Rino.",
  icons: { icon: "/favicon.png" },
};

export default function Layout({ children }) {
  return <html lang="pt"><body><Rino />{children}</body></html>;
}
