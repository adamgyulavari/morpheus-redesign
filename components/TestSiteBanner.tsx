/**
 * The strip at the top of every page (site and admin) of a copy that isn't the live site, so
 * nobody books, pays or edits there thinking it's real. Inline styles: the admin has none of the
 * site's CSS.
 */
import { testSite } from '@/lib/env';

const TEXT = {
  dev: 'Fejlesztői változat — nem az éles weboldal.',
  staging: 'Tesztoldal — nem az éles weboldal. Az itteni foglalások és fizetések nem valódiak.',
};

export default function TestSiteBanner() {
  const site = testSite();
  if (!site) return null;
  return (
    <div
      role="note"
      style={{
        padding: '6px 16px',
        background: 'repeating-linear-gradient(135deg, #f9c86a 0 14px, #f4b94a 14px 28px)',
        color: '#10292c',
        font: '600 13px/1.4 var(--font-figtree, system-ui, sans-serif)',
        textAlign: 'center',
        borderBottom: '1px solid #c89a3a',
        position: 'relative',
        zIndex: 60,
      }}
    >
      <strong style={{ letterSpacing: '0.12em', marginRight: 8 }}>{site === 'dev' ? 'DEV' : 'TESZT'}</strong>
      {TEXT[site]}
    </div>
  );
}
