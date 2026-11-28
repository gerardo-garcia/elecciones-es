/**
 * Ficha de cada circunscripción en los mapas: escaños de cada formación. Con ratón aparece al pasar por encima; en el
 * móvil, al tocar la circunscripción (y se cierra tocando fuera, desplazando la página o con Escape). El contenido de
 * cada ficha viene ya dibujado en el propio mapa (`[data-detalle]`, lib/recuento/mapas.ts), así que sigue al día cuando
 * llegan datos nuevos.
 */
const MARGEN = 14;

let ficha: HTMLDivElement | null = null;
let activa: { mapa: Element; codigo: string } | null = null;
let fijada = false;

function crearFicha(): HTMLDivElement {
  if (ficha) return ficha;
  ficha = document.createElement('div');
  ficha.className = 'mapa-ficha';
  ficha.hidden = true;
  ficha.setAttribute('role', 'status');
  document.body.append(ficha);
  return ficha;
}

function resaltar(mapa: Element | null, codigo: string | null) {
  document.querySelectorAll('.mapa .activa').forEach((n) => n.classList.remove('activa'));
  if (mapa && codigo) mapa.querySelectorAll(`[data-circ="${CSS.escape(codigo)}"]`).forEach((n) => n.classList.add('activa'));
}

function colocar(f: HTMLDivElement, x: number, y: number) {
  const { width, height } = f.getBoundingClientRect();
  const izquierda = x + MARGEN + width > window.innerWidth - 8 ? x - MARGEN - width : x + MARGEN;
  const arriba = y + MARGEN + height > window.innerHeight - 8 ? y - MARGEN - height : y + MARGEN;
  f.style.left = `${Math.max(8, izquierda)}px`;
  f.style.top = `${Math.max(8, arriba)}px`;
}

function mostrar(objetivo: Element, x: number, y: number) {
  const mapa = objetivo.closest('[data-mapa]');
  const codigo = objetivo.getAttribute('data-circ');
  const detalle = codigo ? mapa?.querySelector(`[data-detalle="${CSS.escape(codigo)}"]`) : null;
  if (!mapa || !codigo || !detalle) return ocultar();
  const f = crearFicha();
  if (!activa || activa.mapa !== mapa || activa.codigo !== codigo) {
    f.innerHTML = detalle.innerHTML;
    activa = { mapa, codigo };
    resaltar(mapa, codigo);
  }
  f.hidden = false;
  colocar(f, x, y);
}

function ocultar() {
  if (ficha) ficha.hidden = true;
  activa = null;
  fijada = false;
  resaltar(null, null);
}

const circunscripcion = (e: Event) => (e.target instanceof Element ? e.target.closest('[data-mapa] [data-circ]') : null);

document.addEventListener('pointermove', (e) => {
  if (e.pointerType !== 'mouse' || fijada) return;
  const objetivo = circunscripcion(e);
  if (objetivo) mostrar(objetivo, e.clientX, e.clientY);
  else if (activa) ocultar();
});

document.addEventListener('click', (e) => {
  const objetivo = circunscripcion(e);
  if (objetivo) {
    mostrar(objetivo, e.clientX, e.clientY);
    // Con el dedo no hay «pasar por encima»: la ficha queda abierta hasta tocar fuera.
    fijada = (e as PointerEvent).pointerType !== 'mouse';
  } else if (activa) ocultar();
});

window.addEventListener('scroll', () => activa && ocultar(), { passive: true });
document.addEventListener('keydown', (e) => e.key === 'Escape' && activa && ocultar());

// Si el mapa se vuelve a dibujar con datos nuevos, la ficha abierta ya no corresponde a lo que se ve.
const observador = new MutationObserver(() => activa && !document.contains(activa.mapa) && ocultar());
observador.observe(document.body, { childList: true, subtree: true });
