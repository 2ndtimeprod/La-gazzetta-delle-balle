// Avviso a tutto schermo per chi riceve la segnalazione "troppo simile" del narratore: copre la schermata
// finché non viene toccato. Non dice se la balla somiglia alla vera o a un'altra.
// `what`: "la tua balla" (una censura), "la censura 2", "le censure 1, 2 e 3".
export default function FlagAlert({ what, onClose }: { what: string; onClose: () => void }) {
  return (
    <div className="flag-alert" role="alertdialog" aria-modal="true" aria-labelledby="flag-alert-t" onClick={onClose}>
      <div className="flag-alert-card">
        <span className="kicker">Dal narratore</span>
        <h2 id="flag-alert-t">Cambia {what}</h2>
        <p>Somiglia troppo a un'altra risposta. Finché non la cambi la balla non è consegnata.</p>
        <button className="btn primary" autoFocus onClick={onClose}>Ho capito, la cambio</button>
      </div>
    </div>
  );
}
