import type { ReactNode } from 'react';

// Avviso privato a tutto schermo: copre la schermata finché non viene toccato. Serve per la balla segnalata dal
// narratore, per quella rifiutata perché troppo simile e per i punti doppi.
type Props = { kicker: string; title: string; cta: string; onClose: () => void; children: ReactNode };

export default function FlagAlert({ kicker, title, cta, onClose, children }: Props) {
  return (
    <div className="flag-alert" role="alertdialog" aria-modal="true" aria-labelledby="flag-alert-t" onClick={onClose}>
      <div className="flag-alert-card">
        <span className="kicker">{kicker}</span>
        <h2 id="flag-alert-t">{title}</h2>
        <p>{children}</p>
        <button className="btn primary" autoFocus>{cta}</button>
      </div>
    </div>
  );
}
