import { useLayoutEffect, useRef } from 'react';

// Un nome lungo si stringe finché entra nella sua riga (minimo 16px). `dep`: il testo e tutto ciò che ne cambia il corpo.
export function useFitText<T extends HTMLElement>(dep: string) {
  const ref = useRef<T>(null);
  useLayoutEffect(() => {
    const fit = () => {
      const el = ref.current; if (!el) return;
      el.style.transition = 'none'; // con meno animazioni attivo, base.css dà a tutto una transizione: si misurerebbe il corpo vecchio
      el.style.fontSize = '';
      const k = el.clientWidth / el.scrollWidth;
      if (k < 1) el.style.fontSize = `${Math.max(16, Math.floor(parseFloat(getComputedStyle(el).fontSize) * k) - 1)}px`;
    };
    fit();
    const el = ref.current; if (!el) return;
    // il carattere può arrivare dopo la prima misura, e così quello dei punti accanto, che cambia lo spazio per il nome
    let vivo = true; let largo = el.clientWidth;
    document.fonts?.load(getComputedStyle(el).font, 'Aa').then(() => { if (vivo) fit(); }, () => {});
    const ro = new ResizeObserver(() => { if (el.clientWidth !== largo) { largo = el.clientWidth; fit(); } });
    ro.observe(el);
    return () => { vivo = false; ro.disconnect(); };
  }, [dep]);
  return ref;
}
