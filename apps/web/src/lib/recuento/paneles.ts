import type { VistaRecuento } from '@elecciones/engine';
import { leyendaEscanos, leyendaGanador, renderLeyenda, renderMapaEscanos, renderMapaGanador } from './mapas';
import { renderPactometro } from './pactometro';
import { CANARIAS, renderSectores, trozosGrupos, type Anterior } from './sectores';
import { esc, numero, porcentaje } from './html';
import { renderTablaCircunscripciones, renderTablaDisputa, type OpcionesTabla } from './tabla';

/** HTML de cada panel del recuento. La página (o el script de cliente) los coloca en su sitio con `data-panel`. */
export interface Paneles {
  resumen: string;
  sectoresGrupos: string;
  pactometro: string;
  mapaGanador: string;
  mapaEscanos: string;
  disputa: string;
  circunscripciones: string;
}

/**
 * Mientras Canarias no tenga votos escrutados (y el resto sí), dice que sus escaños están pendientes y, solo como
 * referencia, cómo se repartieron en las elecciones anteriores. No se suman a nada.
 */
function avisoCanarias(vista: VistaRecuento, anterior?: Anterior): string {
  if (!anterior?.canarias || !vista.circunscripciones.some((c) => c.estado !== 'sin-datos')) return '';
  const faltan = vista.circunscripciones.filter((c) => c.estado === 'sin-datos' && CANARIAS.includes(c.codigo));
  const referencia = anterior.canarias.filter((r) => faltan.some((c) => c.codigo === r.codigo));
  if (referencia.length === 0) return '';
  const total = faltan.reduce((s, c) => s + c.escanosTotales, 0);
  const aviso =
    `<p><strong>Canarias: ${numero(total)} escaños pendientes.</strong> Allí los colegios cierran una hora más tarde y aún no tenemos votos escrutados de ` +
    `${referencia.map((r) => esc(r.nombre)).join(' ni de ')}.</p>`;
  return (
    `<div class="aviso-canarias">${aviso}<p>Como referencia, el reparto en ${esc(anterior.cuando)} (no se suma al resultado):</p><ul>` +
    referencia.map((r) => `<li><strong>${esc(r.nombre)}:</strong> ${r.escanos.map(([n, e]) => `${esc(n)} ${numero(e)}`).join(', ')}</li>`).join('') +
    `</ul><p>Hasta que lleguen sus votos, las diferencias con ${esc(anterior.cuando)} salen más bajas de lo debido para los grupos que tuvieron escaños en Canarias.</p></div>`
  );
}

function resumen(vista: VistaRecuento, anterior?: Anterior): string {
  const global = vista.porcentajeCensoNacional;
  const con = vista.circunscripciones.filter((c) => c.estado !== 'sin-datos').length;
  const mayoria = Math.floor(vista.escanosTotales / 2) + 1;
  return (
    `<div class="progreso"><p class="progreso-texto"><strong>${porcentaje(global)}</strong> del censo escrutado en toda España</p>` +
    `<div class="barra" role="progressbar" aria-label="Censo escrutado en toda España" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(global * 100)}">` +
    `<span style="width:${(global * 100).toFixed(1)}%"></span></div></div>` +
    `<p class="progreso-detalle">Circunscripciones con datos: <strong>${numero(con)}</strong> de ${numero(vista.circunscripciones.length)}. ` +
    `Escaños asignados: <strong>${numero(vista.escanosAsignados)}</strong> de ${numero(vista.escanosTotales)}` +
    (vista.escanosPendientes > 0 ? ` (${numero(vista.escanosPendientes)} en circunscripciones sin datos)` : '') +
    `. Mayoría absoluta: <strong>${numero(mayoria)}</strong>.</p>` +
    avisoCanarias(vista, anterior)
  );
}

/**
 * `definitivo`: recuento cerrado (histórico). El panel `resumen` (% escrutado, circunscripciones con datos) no tiene
 * sentido y queda vacío; las tablas hablan de lo que habría podido cambiar.
 */
export interface OpcionesPaneles extends OpcionesTabla {
  /** Escaños de las elecciones anteriores: la leyenda de los sectores muestra cuánto sube o baja cada grupo. */
  anterior?: Anterior;
}

export function renderPaneles(vista: VistaRecuento, opciones: OpcionesPaneles = {}): Paneles {
  const total = vista.escanosTotales;
  const definitivo = opciones.definitivo === true;
  return {
    resumen: opciones.definitivo ? '' : resumen(vista, opciones.anterior),
    sectoresGrupos: renderSectores(trozosGrupos(vista), {
      titulo: 'Escaños por partido, agrupando formaciones territoriales',
      escanosTotales: total,
      ...(opciones.anterior ? { anterior: opciones.anterior } : {}),
    }),
    pactometro: renderPactometro(vista),
    mapaGanador: renderMapaGanador(vista, { definitivo }) + renderLeyenda(leyendaGanador(vista)),
    mapaEscanos: renderMapaEscanos(vista, { definitivo }) + renderLeyenda(leyendaEscanos(vista)),
    disputa: renderTablaDisputa(vista.tabla, opciones),
    circunscripciones: renderTablaCircunscripciones(vista, opciones),
  };
}

export const NOMBRES_PANEL: (keyof Paneles)[] = [
  'resumen',
  'sectoresGrupos',
  'pactometro',
  'mapaGanador',
  'mapaEscanos',
  'disputa',
  'circunscripciones',
];
