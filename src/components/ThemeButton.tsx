import { useTheme } from '../lib/theme';

// Cambio di edizione, in alto a destra su ogni schermata. Con `label` (home) c'è anche il nome.
export default function ThemeButton({ label }: { label?: boolean }) {
  const { theme, toggle } = useTheme();
  return (
    <button className={`theme-btn${label ? '' : ' solo'}`} onClick={toggle} aria-label="Cambia edizione">
      {theme === 'sera'
        ? <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z" /></svg>
        : <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M2 12h2M20 12h2" /></svg>}
      {label && (theme === 'sera' ? 'Ed. della sera' : 'Il Quotidiano')}
    </button>
  );
}
