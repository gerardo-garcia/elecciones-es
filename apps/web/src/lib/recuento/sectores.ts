import type { VistaRecuento } from '@elecciones/engine';
import { COLOR_SIN_DATOS, colorFormacion, colorGrupo } from './colores';
import { esc, numero, r1 } from './html';

/** Un sector del diagrama: una formación (o un grupo) con sus escaños. */
export interface Trozo {
  clave: string;
  nombre: string;
  escanos: number;
  color: string;
  /** Qué partidos suma, si agrupa partidos distintos (ver `incluye` en data/config/agrupaciones.json). */
  nota?: string;
  /** true para los escaños de circunscripciones que aún no dan datos. */
  pendiente?: boolean;
}

/** Las dos circunscripciones canarias: sus colegios cierran una hora más tarde que los demás. */
export const CANARIAS: readonly string[] = ['35', '38'];

/** true si hay datos de alguna circunscripción y las únicas que faltan son canarias. */
export function soloFaltaCanarias(vista: VistaRecuento): boolean {
  const faltan = vista.circunscripciones.filter((c) => c.estado === 'sin-datos');
  return faltan.length > 0 && faltan.every((c) => CANARIAS.includes(c.codigo));
}

function conPendientes(trozos: Trozo[], vista: VistaRecuento): Trozo[] {
  const pendientes = vista.escanosPendientes;
  const nombre = soloFaltaCanarias(vista) ? 'Canarias (pendientes)' : 'Sin datos todavía';
  return pendientes > 0
    ? [...trozos, { clave: 'pendiente', nombre, escanos: pendientes, color: COLOR_SIN_DATOS, pendiente: true }]
    : trozos;
}

/** Escaños por candidatura, sin agrupar. Si dos comparten grupo, la segunda se pinta más clara. */
export function trozosFormaciones(vista: VistaRecuento): Trozo[] {
  const vistas = new Map<string, number>();
  const trozos = vista.formaciones.map((f) => {
    const indice = vistas.get(f.grupoId) ?? 0;
    vistas.set(f.grupoId, indice + 1);
    return { clave: f.siglas, nombre: f.siglas, escanos: f.escanos, color: colorFormacion(f.grupoId, indice) };
  });
  return conPendientes(trozos, vista);
}

/** Escaños por grupo: las formaciones territoriales de un mismo partido, sumadas. */
export function trozosGrupos(vista: VistaRecuento): Trozo[] {
  const trozos = vista.grupos.map((g) => ({
    clave: g.id,
    nombre: g.nombre,
    escanos: g.escanos,
    color: colorGrupo(g.id),
    ...(g.incluye === undefined ? {} : { nota: g.incluye }),
  }));
  return conPendientes(trozos, vista);
}

const CX = 100;
const CY = 100;
const R = 92;
const r = 58;

const punto = (radio: number, angulo: number) => `${r1(CX + radio * Math.cos(angulo))} ${r1(CY + radio * Math.sin(angulo))}`;

/** Trazo de un sector de corona entre dos ángulos (en radianes, desde las 12 en punto y en sentido horario). */
function sector(desde: number, hasta: number): string {
  const grande = hasta - desde > Math.PI ? 1 : 0;
  return `M${punto(R, desde)}A${R} ${R} 0 ${grande} 1 ${punto(R, hasta)}L${punto(r, hasta)}A${r} ${r} 0 ${grande} 0 ${punto(r, desde)}Z`;
}

/** Corona completa (un solo sector con todo): un arco de 360° no se puede trazar, se hacen dos mitades. */
function corona(): string {
  const aro = (radio: number, barrido: number) =>
    `M${r1(CX - radio)} ${CY}A${radio} ${radio} 0 1 ${barrido} ${r1(CX + radio)} ${CY}A${radio} ${radio} 0 1 ${barrido} ${r1(CX - radio)} ${CY}Z`;
  return aro(R, 1) + aro(r, 0);
}

/** Escaños de un grupo en las elecciones anteriores: con el nombre de entonces y el grupo actual con el que se compara. */
export interface ReferenciaGrupo {
  id: string;
  nombre: string;
  escanos: number;
}

/** Con menos censo escrutado que esto, el reparto de una circunscripción canaria aún no dice nada y se estima con el anterior. */
export const MINIMO_CANARIAS = 0.05;

/**
 * Circunscripciones canarias pendientes (sin votos o con menos del 5 % escrutado) y la suma de lo que repartieron en las elecciones anteriores, de más a menos
 * escaños. null si las dos han llegado al mínimo, si aún no hay ninguno en el resto de España o si no hay referencia.
 */
export function canariasPendientes(vista: VistaRecuento, anterior: Anterior | undefined) {
  if (!vista.circunscripciones.some((c) => c.estado !== 'sin-datos')) return null;
  const faltan = vista.circunscripciones.filter((c) => CANARIAS.includes(c.codigo) && (c.estado === 'sin-datos' || c.porcentajeCenso < MINIMO_CANARIAS));
  const referencia = (anterior?.canarias ?? []).filter((r) => faltan.some((c) => c.codigo === r.codigo));
  if (faltan.length === 0 || referencia.length !== faltan.length) return null;
  const suma = new Map<string, ReferenciaGrupo>();
  for (const g of referencia.flatMap((r) => r.escanos)) {
    suma.set(g.nombre, { ...g, escanos: (suma.get(g.nombre)?.escanos ?? 0) + g.escanos });
  }
  return {
    codigos: faltan.map((c) => c.codigo),
    nombres: referencia.map((r) => r.nombre),
    /** Escaños de esas circunscripciones que el recuento ya reparte con muy pocos votos. */
    yaRepartidos: faltan.reduce((s, c) => s + c.escanos.reduce((n, e) => n + e.escanos, 0), 0),
    escanos: faltan.reduce((s, c) => s + c.escanosTotales, 0),
    grupos: [...suma.values()].sort((a, b) => b.escanos - a.escanos),
  };
}

/**
 * Escaños por grupo si en las circunscripciones canarias pendientes se repitiera el reparto anterior, en lugar de lo que
 * el recuento reparta ya allí (los demás pendientes siguen en gris).
 */
export function trozosConCanarias(vista: VistaRecuento, { codigos, grupos }: { codigos: string[]; grupos: ReferenciaGrupo[] }): Trozo[] {
  const trozos = trozosGrupos(vista).filter((t) => !t.pendiente);
  const propios = vista.circunscripciones.filter((c) => codigos.includes(c.codigo));
  for (const e of propios.flatMap((c) => c.escanos)) {
    const t = trozos.find((x) => x.clave === e.grupoId);
    if (t) t.escanos -= e.escanos;
  }
  for (const g of grupos) {
    const t = trozos.find((x) => x.clave === g.id);
    if (t) t.escanos += g.escanos;
    else trozos.push({ clave: g.id, nombre: g.nombre, escanos: g.escanos, color: colorGrupo(g.id) });
  }
  trozos.sort((a, b) => b.escanos - a.escanos);
  const quedan = vista.escanosPendientes - propios.filter((c) => c.estado === 'sin-datos').reduce((s, c) => s + c.escanosTotales, 0);
  return quedan > 0
    ? [...trozos, { clave: 'pendiente', nombre: 'Sin datos todavía', escanos: quedan, color: COLOR_SIN_DATOS, pendiente: true }]
    : trozos;
}

/**
 * Escaños de cada grupo en las elecciones anteriores, para la diferencia de la leyenda. Solo están los grupos que se
 * presentaron (con o sin escaños): si un grupo no está, no se compara, porque no hay con qué.
 */
export interface Anterior {
  /** «julio de 2023»: se lee «3 más que en julio de 2023». */
  cuando: string;
  escanos: Record<string, number>;
  /** Reparto de las circunscripciones canarias en esas elecciones, como referencia mientras no haya votos de ellas. */
  canarias?: { codigo: string; nombre: string; escanos: ReferenciaGrupo[] }[];
  /** Grupos que se comparan con otro distinto (Sumar con FA+COMP+UPC): llevan asterisco y esta aclaración. */
  notas?: Record<string, string>;
}

const mayuscula = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/**
 * Nota al pie de un grupo: qué formaciones incluye y cómo se compara con las elecciones anteriores, en una sola nota.
 * Vacía si no hay nada que aclarar.
 */
function textoNota(t: Trozo, anterior: Anterior | undefined): string {
  const partes = [t.nota ? `incluye ${t.nota}` : '', anterior?.notas?.[t.clave] ?? ''].filter(Boolean);
  return partes.map((p, i) => `${i === 0 ? p : mayuscula(p)}.`).join(' ');
}

/** Llamada de cada grupo con nota, en el orden de la leyenda: *, **, ***… */
function marcas(trozos: Trozo[], anterior: Anterior | undefined): Map<string, string> {
  const conNota = trozos.filter((t) => !t.pendiente && textoNota(t, anterior) !== '');
  return new Map(conNota.map((t, i) => [t.clave, '*'.repeat(i + 1)]));
}

/** Las notas, juntas al pie de la leyenda. */
function notasAlPie(trozos: Trozo[], anterior: Anterior | undefined, marca: Map<string, string>): string[] {
  return trozos.filter((t) => marca.has(t.clave)).map((t) => `${marca.get(t.clave)} ${esc(t.nombre)}: ${esc(textoNota(t, anterior))}`);
}

/** Pie de la leyenda: con qué se comparan las flechas y una nota por cada grupo con llamada. */
function pie(anterior: Anterior | undefined, notas: string[]): string {
  const lineas = [anterior ? `Las flechas comparan con las generales de ${esc(anterior.cuando)}.` : '', ...notas].filter(Boolean);
  return lineas.length > 0 ? `<p class="nota-suave leyenda-nota">${lineas.join('<br>')}</p>` : '';
}

/** Lee el `data-anterior` que deja la página. Si falta o no es válido, no hay comparación (nunca impide pintar). */
export function leerAnterior(texto: string | undefined): Anterior | undefined {
  if (!texto) return undefined;
  try {
    const a = JSON.parse(texto) as Partial<Anterior>;
    if (typeof a.cuando !== 'string' || typeof a.escanos !== 'object' || a.escanos === null) return undefined;
    const escanos = Object.fromEntries(Object.entries(a.escanos).filter(([, n]) => Number.isInteger(n) && (n as number) >= 0));
    const notas = Object.fromEntries(
      Object.entries(typeof a.notas === 'object' && a.notas !== null ? a.notas : {}).filter(([, t]) => typeof t === 'string'),
    );
    const canarias = (Array.isArray(a.canarias) ? a.canarias : []).filter(
      (c) => typeof c?.codigo === 'string' && typeof c.nombre === 'string' && Array.isArray(c.escanos),
    );
    return {
      cuando: a.cuando,
      escanos,
      ...(Object.keys(notas).length > 0 ? { notas } : {}),
      ...(canarias.length > 0 ? { canarias } : {}),
    };
  } catch {
    return undefined;
  }
}

export interface OpcionesSectores {
  titulo: string;
  /** Total de escaños en juego (350): se muestra en el centro. */
  escanosTotales: number;
  anterior?: Anterior;
}

/**
 * Diferencia con las elecciones anteriores, junto a los escaños. Sin color de partido (azul y rojo sugerirían PP y PSOE):
 * la flecha dice si sube o baja.
 */
export function renderDiferencia(escanos: number, clave: string, anterior: Anterior | undefined): string {
  if (anterior === undefined) return '';
  const previos = anterior.escanos[clave];
  if (previos === undefined) return '<span class="diferencia" aria-hidden="true"></span>';
  const d = escanos - previos;
  const n = Math.abs(d);
  const unidad = n === 1 ? 'escaño' : 'escaños';
  if (d === 0) {
    const nota = anterior.notas?.[clave];
    const texto = `Los mismos que en ${anterior.cuando}${nota ? ` (${nota})` : ''}`;
    return `<span class="diferencia diferencia--igual" title="${esc(texto)}"><span aria-hidden="true">=</span><span class="solo-lectores">${esc(texto)}</span></span>`;
  }
  const sube = d > 0;
  const nota = anterior.notas?.[clave];
  const texto = `${numero(n)} ${unidad} ${sube ? 'más' : 'menos'} que en ${anterior.cuando}${nota ? ` (${nota})` : ''}`;
  return (
    `<span class="diferencia diferencia--${sube ? 'sube' : 'baja'}" title="${esc(texto)}">` +
    `<span aria-hidden="true"><span class="diferencia-flecha">${sube ? '▲' : '▼'}</span>${numero(n)}</span>` +
    `<span class="solo-lectores">${esc(texto)}</span></span>`
  );
}

/** Diagrama de sectores (en corona) con su leyenda. Los escaños sin datos aparecen en gris. */
export function renderSectores(trozos: Trozo[], { titulo, escanosTotales, anterior }: OpcionesSectores): string {
  const visibles = trozos.filter((t) => t.escanos > 0);
  const suma = visibles.reduce((s, t) => s + t.escanos, 0);
  const asignados = visibles.filter((t) => !t.pendiente).reduce((s, t) => s + t.escanos, 0);

  let acumulado = 0;
  const trazos = visibles.map((t) => {
    const desde = -Math.PI / 2 + (acumulado / suma) * 2 * Math.PI;
    acumulado += t.escanos;
    const hasta = -Math.PI / 2 + (acumulado / suma) * 2 * Math.PI;
    const d = visibles.length === 1 ? corona() : sector(desde, hasta);
    const rotulo = `${t.nombre}: ${numero(t.escanos)} ${t.escanos === 1 ? 'escaño' : 'escaños'}`;
    return `<path d="${d}" fill="${t.color}" fill-rule="evenodd" stroke="var(--fondo)" stroke-width="1.5"><title>${esc(rotulo)}</title></path>`;
  });
  if (visibles.length === 0) {
    trazos.push(`<path d="${corona()}" fill="${COLOR_SIN_DATOS}" fill-rule="evenodd"/>`);
  }

  const marca = marcas(visibles, anterior);
  const resumen = visibles.map((t) => `${t.nombre} ${t.escanos}`).join(', ');
  const etiqueta = `${titulo}. ${asignados} de ${escanosTotales} escaños asignados${resumen ? `: ${resumen}` : ''}`;
  const leyenda = visibles
    .map(
      (t) =>
        `<li><span class="muestra" style="background:${t.color}" aria-hidden="true"></span>` +
        `<span class="nombre">${esc(t.nombre)}${marca.has(t.clave) ? `<span class="llamada" aria-hidden="true">${marca.get(t.clave)}</span>` : ''}</span>` +
        `<strong>${numero(t.escanos)}</strong>${renderDiferencia(t.escanos, t.pendiente ? '' : t.clave, anterior)}</li>`,
    )
    .join('');

  return (
    `<figure class="sectores">` +
    `<svg viewBox="0 0 200 200" role="img" aria-label="${esc(etiqueta)}">${trazos.join('')}` +
    `<text x="100" y="98" text-anchor="middle" class="sectores-valor">${numero(asignados)}</text>` +
    `<text x="100" y="118" text-anchor="middle" class="sectores-texto">de ${numero(escanosTotales)} escaños</text></svg>` +
    `<div class="sectores-leyenda"><ul class="leyenda${anterior ? ' leyenda--diferencias' : ''}">${leyenda}</ul>` +
    pie(anterior, notasAlPie(visibles, anterior, marca)) +
    `</div></figure>`
  );
}

/** Color de cada formación (por siglas), el mismo que en el diagrama: sirve para el mapa de escaños. */
export function coloresFormaciones(vista: VistaRecuento): Map<string, string> {
  return new Map(trozosFormaciones(vista).filter((t) => !t.pendiente).map((t) => [t.clave, t.color] as const));
}
