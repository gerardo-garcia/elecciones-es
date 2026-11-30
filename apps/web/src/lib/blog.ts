/** Artículos del blog, del más reciente al más antiguo. Cada uno es una página en src/pages/blog/<slug>.astro. */
export interface Articulo {
  slug: string;
  titulo: string;
  resumen: string;
  /** AAAA-MM-DD */
  fecha: string;
}

export const ARTICULOS: readonly Articulo[] = [
  {
    slug: 'movimiento-del-voto-29n',
    titulo: 'Cómo se ha movido el voto el 29N',
    resumen: 'Crece la participación, Vox es el que más sube y el espacio de Sumar el que más cae. Qué dicen los datos de los trasvases y qué no pueden decir.',
    fecha: '2026-11-30',
  },
];

export function articulo(slug: string): Articulo {
  const a = ARTICULOS.find((x) => x.slug === slug);
  if (!a) throw new Error(`No hay un artículo con slug ${slug}`);
  return a;
}
