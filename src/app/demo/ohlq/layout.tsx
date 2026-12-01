import type { Metadata } from 'next';
import localFont from 'next/font/local';
import './ohlq.css';

// Oswald (SIL Open Font License, see fonts/OFL.txt), self-hosted so builds never depend on Google Fonts.
// One variable file covers weights 400-600, Latin only (same subset the demo used from Google).
const oswald = localFont({
  src: './fonts/Oswald-latin-400-600.woff2',
  weight: '400 600',
  style: 'normal',
  display: 'swap',
  variable: '--font-oswald',
  fallback: ['Arial Narrow', 'sans-serif'],
});

// OHLQ Ops concept demo. Not linked from the CRM; never indexed.
export const metadata: Metadata = {
  title: 'OHLQ Ops — Concept Demo',
  description: 'Concept demo prepared by High Bank Distillery. Not an official OHLQ system.',
  robots: { index: false, follow: false, nocache: true, googleBot: { index: false, follow: false } },
};

export default function OhlqDemoLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className={`ohlq ${oswald.variable}`}>
      <div className="ohlq-ribbon" data-demo-ribbon>
        Concept demo prepared by <b>High Bank Distillery</b> · Not an official OHLQ system · Sample data
      </div>
      {children}
    </div>
  );
}
