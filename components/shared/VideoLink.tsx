import { PlayCircle } from "lucide-react";
import { cn } from "@/lib/utils";

interface VideoLinkProps {
  url: string | null | undefined;
  // "boton" = con texto, para la fila del ejercicio. "icono" = sólo el ícono,
  // para listas apretadas (sustitutos, resultados de búsqueda).
  variante?: "boton" | "icono";
  className?: string;
}

// "Ver técnica": abre el video del ejercicio en otra pestaña. Sin video no se
// pinta nada — un botón que no lleva a ningún lado es peor que ninguno.
export function VideoLink({ url, variante = "boton", className }: VideoLinkProps) {
  if (!url) return null;
  return (
    <a
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      // La fila entera es tocable para expandir; esto no debe expandirla.
      onClick={(e) => e.stopPropagation()}
      aria-label="Ver técnica"
      className={cn(
        "flex shrink-0 items-center justify-center gap-1 rounded-full border border-primary/40 bg-primary/10 text-primary active:bg-primary/20",
        variante === "boton" ? "h-11 px-3 text-xs font-medium" : "h-11 w-11",
        className
      )}
    >
      <PlayCircle className="size-5" />
      {variante === "boton" && <span>Ver técnica</span>}
    </a>
  );
}
