// Modalità creatore: chi conosce già le risposte può saltare il voto. Si accende una volta per dispositivo
// aprendo il sito con /?creatore e si spegne dalla home. Non è un segreto: saltare il voto non dà vantaggi.
const KEY = 'balle:creatore';

export function creatore(): boolean {
  try {
    if (new URLSearchParams(location.search).has('creatore')) localStorage.setItem(KEY, '1');
    return localStorage.getItem(KEY) === '1';
  } catch { return false; }
}

export function spegniCreatore() {
  try { localStorage.removeItem(KEY); } catch { /* ignora */ }
  const u = new URL(location.href);
  u.searchParams.delete('creatore');
  history.replaceState(null, '', u);
}
