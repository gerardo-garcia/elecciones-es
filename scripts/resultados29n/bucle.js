/**
 * Lee los resultados provisionales del Congreso (una petición cada 2 min) desde la propia página de
 * resultados.29neleccionesgenerales.es y los envía al receptor local. Si el sitio responde con un bloqueo o una casilla no
 * se insiste: espera 2 min, luego 10 y después 20 entre intentos. Una instancia por página.
 */
(() => {
  if (window !== window.top || window.bucle29n) return;
  window.bucle29n = true;
  const RECEPTOR = 'http://127.0.0.1:8767';
  const API = 'https://resultados.29neleccionesgenerales.es/backend-difu/';
  const red = typeof content !== 'undefined' && content && typeof content.fetch === 'function' ? content.fetch.bind(content) : fetch;
  const pausar = (ms) => new Promise((r) => setTimeout(r, ms));
  const log = (t) => red(`${RECEPTOR}/registro`, { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: t }).catch(() => {});
  const leer = async (ruta) => {
    const r = await red(API + ruta);
    const texto = await r.text();
    if (r.status !== 200 || texto.trimStart().startsWith('<')) throw new Error(`${ruta}: estado ${r.status}`);
    return texto;
  };
  (async () => {
    log('bucle cargado');
    let partidos = null;
    let fallos = 0;
    await pausar(15000);
    for (;;) {
      let espera = 120000;
      try {
        if (!partidos) partidos = await leer('nomenclator/getPartidosColorAgrup');
        const home = await leer('scope/data/getHome/2');
        fallos = 0;
        try {
          const r = await red(`${RECEPTOR}/captura`, { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify({ home, partidos }) });
          if (!r.ok) {
            log(`el receptor lo rechaza: ${r.status}`);
            partidos = null; // por si hay candidaturas nuevas
          }
        } catch (e) {
          log(`el receptor no responde: ${e.message}`);
        }
      } catch (e) {
        fallos += 1;
        espera = [120000, 600000, 1200000][Math.min(fallos, 3) - 1];
        log(`fallo ${fallos}: ${e.message}; espero ${espera / 60000} min`);
      }
      await pausar(espera);
    }
  })();
})();
