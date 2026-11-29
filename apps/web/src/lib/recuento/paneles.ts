import type { VistaRecuento } from '@elecciones/engine';
import { leyendaGanador, renderLeyenda, renderMapaEscanos, renderMapaGanador } from './mapas';
import { renderPactometro } from './pactometro';
import { canariasPendientes, MINIMO_CANARIAS, renderSectores, trozosConCanarias, trozosGrupos, type Anterior } from './sectores';
import { esc, numero, porcentaje } from './html';
import { renderCambiosPorGrupo, renderTablaCircunscripciones, renderTablaDisputa, type OpcionesTabla } from './tabla';

/** HTML de cada panel del recuento. La página (o el script de cliente) los coloca en su sitio con `data-panel`. */
export interface Paneles {
  resumen: string;
  sectoresGrupos: string;
  pactometro: string;
  mapaGanador: string;
  mapaEscanos: string;
  /** Escaños en juego por agrupación. Vacío si no hay ninguno en disputa o el recuento está cerrado. */
  cambios: string;
  disputa: string;
  circunscripciones: string;
}

/**
 * Mientras Canarias no llegue al mínimo escrutado (y haya datos del resto), dice que sus escaños están pendientes y, solo como
 * referencia, cómo se repartieron en las elecciones anteriores. No se suman al recuento.
 */
function avisoCanarias(vista: VistaRecuento, anterior?: Anterior): string {
  const c = canariasPendientes(vista, anterior);
  if (!c || !anterior) return '';
  const cuando = esc(anterior.cuando);
  return (
    `<div class="aviso-canarias"><p><strong>Canarias: ${numero(c.escanos)} escaños ${c.yaRepartidos > 0 ? 'por confirmar' : 'pendientes'}.</strong> Allí los colegios cierran una hora más tarde y aún ${c.yaRepartidos > 0 ? 'hay muy pocos votos escrutados o ninguno en' : 'no tenemos votos escrutados de'} ` +
    `${c.nombres.map(esc).join(c.yaRepartidos > 0 ? ' y ' : ' ni de ')}${c.yaRepartidos > 0 ? ` (menos del ${porcentaje(MINIMO_CANARIAS, 0)} del censo): los ${numero(c.yaRepartidos)} que el recuento ya reparte allí pueden cambiar mucho` : ''}.</p>` +
    `<p>Como referencia, el reparto de esos escaños en ${cuando} (no se suma al recuento): ` +
    `${c.grupos.map((g) => `${esc(g.nombre)}\u00a0${numero(g.escanos)}`).join(', ')}.</p>` +
    (c.yaRepartidos < c.escanos ? `<p>Hasta que lleguen sus votos, las diferencias con ${cuando} salen más bajas de lo debido para los grupos que tuvieron escaños en Canarias.</p>` : '') +
    `</div>`
  );
}

/** Segundo diagrama y su leyenda: el recuento con el reparto anterior en las circunscripciones canarias pendientes. */
function estimacionCanarias(vista: VistaRecuento, anterior?: Anterior): string {
  const c = canariasPendientes(vista, anterior);
  if (!c || !anterior) return '';
  const titulo = `Estimación: si en Canarias se repite el reparto de ${anterior.cuando}`;
  const cambian = c.grupos
    .map((g) => ({ antes: g.nombre, ahora: vista.grupos.find((x) => x.id === g.id)?.nombre ?? g.nombre }))
    .filter((x) => x.antes !== x.ahora)
    .map((x) => ` Los escaños de ${esc(x.antes)} se suman a ${esc(x.ahora)}.`)
    .join('');
  return (
    `<div class="estimacion-canarias"><h3>${esc(titulo)}</h3>` +
    `<p class="nota-suave">No es un dato del escrutinio: son los escaños de arriba, pero con los ${numero(c.escanos)} de ${c.nombres.map(esc).join(' y ')} repartidos como en ${esc(anterior.cuando)}.${cambian}</p>` +
    renderSectores(trozosConCanarias(vista, c), { titulo, escanosTotales: vista.escanosTotales, anterior }) +
    `</div>`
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
    }) + (definitivo ? '' : estimacionCanarias(vista, opciones.anterior)),
    pactometro: renderPactometro(vista),
    mapaGanador: renderMapaGanador(vista, { definitivo }) + renderLeyenda(leyendaGanador(vista)),
    mapaEscanos: renderMapaEscanos(vista, { definitivo }),
    cambios: renderCambiosPorGrupo(vista, opciones),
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
  'cambios',
  'disputa',
  'circunscripciones',
];
