import type { ReactNode } from 'react';
import ThemeButton from './ThemeButton';
import Title from './Title';

const oggi = () => new Date().toLocaleDateString('it-IT', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }).replace(/\./g, '');

// Testata comune alle due edizioni. In home (`big`) c'è anche la data; il cambio di edizione è sempre in alto a destra.
export default function Masthead({ meta, big }: { meta?: ReactNode; big?: boolean }) {
  return (
    <header className={`mast${big ? ' big' : ''}`}>
      {big && <div className="dateline">
        <span>{oggi()}</span>
        <ThemeButton label />
      </div>}
      <div className="mast-bar">
        {big
          ? <div className="mast-title" data-mast-title><Title /></div>
          : <><span className="mast-name">Sotto <em>Censura</em></span><span className="mast-side">{meta && <span className="mast-meta">{meta}</span>}<ThemeButton /></span></>}
      </div>
      {big && <div className="motto"><i /><b /><span>Il quotidiano delle verità improbabili</span><b /><i /></div>}
    </header>
  );
}
