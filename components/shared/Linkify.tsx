import { Fragment } from "react";

// Corta la URL antes de la puntuación de cierre que casi nunca es parte de
// ella: "mira https://youtu.be/abc." no debe enlazar el punto final.
const URL_RE = /https?:\/\/\S+/g;
const COLA = /[.,;:!?)\]}'"»]+$/;

// Vuelve tocable cualquier URL dentro de un texto plano (notas de ejercicio,
// nota de la semana). El coach pone ahí links de técnica y antes se pintaban
// como texto: en el gym no se podían abrir (Bloque 4, §1.3).
export function Linkify({ text }: { text: string }) {
  const partes: React.ReactNode[] = [];
  let cursor = 0;
  for (const m of text.matchAll(URL_RE)) {
    const inicio = m.index ?? 0;
    const url = m[0].replace(COLA, "");
    if (inicio > cursor) partes.push(text.slice(cursor, inicio));
    partes.push(
      <a
        key={inicio}
        href={url}
        target="_blank"
        rel="noopener noreferrer"
        onClick={(e) => e.stopPropagation()}
        className="break-all text-primary underline underline-offset-2"
      >
        {url}
      </a>
    );
    cursor = inicio + url.length;
  }
  if (cursor < text.length) partes.push(text.slice(cursor));
  return (
    <>
      {partes.map((p, i) => (
        <Fragment key={i}>{p}</Fragment>
      ))}
    </>
  );
}
