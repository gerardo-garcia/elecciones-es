import type { VistaRecuento } from '@elecciones/engine';
import { esc, numero, r1 } from './html';
import { trozosGrupos } from './sectores';

/**
 * Pactómetro: dos bloques en barras horizontales a los que el visitante añade grupos (agrupaciones de formaciones) para
 * ver si sumarían mayoría absoluta con los escaños de ese momento. Ningún grupo empieza en un bloque: la web no
 * propone pactos. El HTML se dibuja aquí (en el build y en el navegador) y `scripts/pactometro.ts` lo hace interactivo.
 */

export type Bloque = 'a' | 'b';
export const BLOQUES: Bloque[] = ['a', 'b'];
export const NOMBRE_BLOQUE: Record<Bloque, string> = { a: 'Bloque A', b: 'Bloque B' };

export interface GrupoPacto {
  id: string;
  nombre: string;
  escanos: number;
  color: string;
}

/** Grupos con algún escaño ahora mismo, de más a menos escaños. */
export function gruposPacto(vista: VistaRecuento): GrupoPacto[] {
  return trozosGrupos(vista)
    .filter((t) => !t.pendiente && t.escanos > 0)
    .map((t) => ({ id: t.clave, nombre: t.nombre, escanos: t.escanos, color: t.color }))
    .sort((a, b) => b.escanos - a.escanos);
}

export const mayoriaAbsoluta = (escanosTotales: number): number => Math.floor(escanosTotales / 2) + 1;

/** Lo que suma cada bloque con la asignación dada (los grupos que ya no tienen escaños no cuentan). */
export function sumarBloques(grupos: GrupoPacto[], asignacion: Record<string, Bloque | undefined>): Record<Bloque, { escanos: number; grupos: GrupoPacto[] }> {
  const suma = { a: { escanos: 0, grupos: [] as GrupoPacto[] }, b: { escanos: 0, grupos: [] as GrupoPacto[] } };
  for (const g of grupos) {
    const bloque = asignacion[g.id];
    if (bloque !== 'a' && bloque !== 'b') continue;
    suma[bloque].escanos += g.escanos;
    suma[bloque].grupos.push(g);
  }
  return suma;
}

function estado(escanos: number, mayoria: number): string {
  if (escanos === 0) return 'Sin grupos';
  if (escanos >= mayoria) return 'Mayoría absoluta';
  const faltan = mayoria - escanos;
  return `Le ${faltan === 1 ? 'falta' : 'faltan'} ${numero(faltan)}`;
}

/** Las dos barras, con la marca de la mayoría absoluta. */
export function renderBarras(grupos: GrupoPacto[], asignacion: Record<string, Bloque | undefined>, escanosTotales: number): string {
  const mayoria = mayoriaAbsoluta(escanosTotales);
  const suma = sumarBloques(grupos, asignacion);
  const marca = r1((mayoria / escanosTotales) * 100);
  const filas = BLOQUES.map((b) => {
    const { escanos, grupos: del } = suma[b];
    const tramos = del
      .map((g) => `<span class="pacto-tramo" style="width:${r1((g.escanos / escanosTotales) * 100)}%;background:${g.color}"></span>`)
      .join('');
    const detalle = del.map((g) => `${g.nombre} ${g.escanos}`).join(', ');
    const etiqueta = `${NOMBRE_BLOQUE[b]}: ${escanos} ${escanos === 1 ? 'escaño' : 'escaños'}${detalle ? ` (${detalle})` : ''}. ${estado(escanos, mayoria)}.`;
    const clase = escanos >= mayoria ? ' pacto-bloque--mayoria' : '';
    return (
      `<div class="pacto-bloque${clase}">` +
      `<p class="pacto-cabecera"><span class="pacto-nombre">${NOMBRE_BLOQUE[b]}</span>` +
      `<strong class="pacto-total">${numero(escanos)}</strong>` +
      `<span class="pacto-estado">${esc(estado(escanos, mayoria))}</span></p>` +
      `<div class="pacto-barra" role="img" aria-label="${esc(etiqueta)}">${tramos}` +
      `<span class="pacto-marca" style="left:${marca}%" aria-hidden="true"></span></div></div>`
    );
  }).join('');
  return `${filas}<p class="pacto-escala" aria-hidden="true"><span style="left:${marca}%">${numero(mayoria)}</span></p>`;
}

/** El pactómetro completo, con todos los grupos fuera de los bloques. */
export function renderPactometro(vista: VistaRecuento): string {
  const total = vista.escanosTotales;
  const grupos = gruposPacto(vista);
  const mayoria = mayoriaAbsoluta(total);
  if (grupos.length === 0) {
    return `<p class="nota-suave">Cuando haya escaños asignados, aquí se podrán sumar grupos en dos bloques para ver si llegan a la mayoría absoluta (${numero(mayoria)}).</p>`;
  }
  const filas = grupos
    .map((g) => {
      const nombre = `pacto-${esc(g.id)}`;
      const opcion = (valor: string, texto: string, marcada = false) =>
        `<label><input type="radio" name="${nombre}" value="${valor}"${marcada ? ' checked' : ''}><span>${texto}</span></label>`;
      return (
        `<li data-grupo="${esc(g.id)}" data-nombre="${esc(g.nombre)}" data-escanos="${g.escanos}" data-color="${esc(g.color)}">` +
        `<span class="muestra" style="background:${g.color}" aria-hidden="true"></span>` +
        `<span class="nombre">${esc(g.nombre)}</span><strong>${numero(g.escanos)}</strong>` +
        `<fieldset class="pacto-elige"><legend class="solo-lectores">Bloque de ${esc(g.nombre)}</legend>` +
        opcion('a', 'A') +
        opcion('', 'Ninguno', true) +
        opcion('b', 'B') +
        `</fieldset></li>`
      );
    })
    .join('');
  const pendientes =
    vista.escanosPendientes > 0
      ? ` Quedan ${numero(vista.escanosPendientes)} escaños en circunscripciones sin datos, que aún no son de nadie.`
      : '';
  return (
    `<div class="pactometro" data-pactometro data-total="${total}">` +
    `<div class="pacto-barras" data-pacto-barras aria-live="polite">${renderBarras(grupos, {}, total)}</div>` +
    `<p class="nota-suave">Elige en qué bloque pones cada grupo. Mayoría absoluta: ${numero(mayoria)} de ${numero(total)} escaños.${pendientes}</p>` +
    `<ul class="pacto-grupos">${filas}</ul>` +
    `<button type="button" class="boton boton--secundario" data-pacto-vaciar>Vaciar los dos bloques</button>` +
    `</div>`
  );
}
