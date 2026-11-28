/**
 * Pactómetro interactivo (el HTML lo dibuja lib/recuento/pactometro.ts). El visitante pone cada grupo en el bloque A, en
 * el B o en ninguno, y las barras suman los escaños de ese momento. La elección se guarda en esta pestaña
 * (sessionStorage) y se mantiene cuando llegan datos nuevos y el panel se vuelve a dibujar.
 */
import { renderBarras, type Bloque, type GrupoPacto } from '../lib/recuento/pactometro';

const CLAVE = 'pactometro';
let asignacion: Record<string, Bloque> = {};
try {
  asignacion = JSON.parse(sessionStorage.getItem(CLAVE) ?? '{}') as Record<string, Bloque>;
} catch {
  asignacion = {};
}

const guardar = () => {
  try {
    sessionStorage.setItem(CLAVE, JSON.stringify(asignacion));
  } catch {
    // Sin almacenamiento (modo privado estricto): la elección dura hasta recargar.
  }
};

function grupos(raiz: Element): GrupoPacto[] {
  return [...raiz.querySelectorAll<HTMLElement>('[data-grupo]')].map((li) => ({
    id: li.dataset.grupo ?? '',
    nombre: li.dataset.nombre ?? '',
    escanos: Number(li.dataset.escanos ?? 0),
    color: li.dataset.color ?? '',
  }));
}

/** Marca las opciones según la asignación guardada y redibuja las barras. */
function pintar(raiz: HTMLElement) {
  for (const li of raiz.querySelectorAll<HTMLElement>('[data-grupo]')) {
    const valor = asignacion[li.dataset.grupo ?? ''] ?? '';
    const opcion = li.querySelector<HTMLInputElement>(`input[value="${valor}"]`);
    if (opcion) opcion.checked = true;
  }
  const barras = raiz.querySelector('[data-pacto-barras]');
  if (barras) barras.innerHTML = renderBarras(grupos(raiz), asignacion, Number(raiz.dataset.total ?? 350));
}

const pintarTodos = (ambito: ParentNode = document) => ambito.querySelectorAll<HTMLElement>('[data-pactometro]').forEach(pintar);

document.addEventListener('change', (e) => {
  const input = e.target as HTMLInputElement;
  const raiz = input.closest<HTMLElement>('[data-pactometro]');
  const id = input.closest<HTMLElement>('[data-grupo]')?.dataset.grupo;
  if (!raiz || !id || input.type !== 'radio') return;
  if (input.value === 'a' || input.value === 'b') asignacion[id] = input.value;
  else delete asignacion[id];
  guardar();
  pintar(raiz);
});

document.addEventListener('click', (e) => {
  const boton = (e.target as Element).closest?.('[data-pacto-vaciar]');
  const raiz = boton?.closest<HTMLElement>('[data-pactometro]');
  if (!raiz) return;
  asignacion = {};
  guardar();
  pintar(raiz);
});

// Cuando llegan datos nuevos, el panel se sustituye entero: se vuelve a aplicar la elección.
const observador = new MutationObserver((cambios) => {
  for (const c of cambios) if (c.target instanceof HTMLElement) pintarTodos(c.target);
});
document.querySelectorAll('[data-panel="pactometro"]').forEach((panel) => observador.observe(panel, { childList: true }));
pintarTodos();
