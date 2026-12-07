"use client";

import { BookOpen } from "lucide-react";
import { useState } from "react";
import { sourceUrl } from "./firebase";

export default function Cover({ item, className = "" }) {
  const src = sourceUrl(item.cover);
  const [failedSource, setFailedSource] = useState("");
  return (
    <div className={`cover ${className}`}>
      {src && failedSource !== src ? (
        <img src={src} alt={`Capa de ${item.title}`} onError={() => setFailedSource(src)} />
      ) : (
        <BookOpen aria-hidden />
      )}
    </div>
  );
}
