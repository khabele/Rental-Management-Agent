import './globals.css';
import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Rental Manager',
  description: 'Rental property management with an AI assistant',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="bg-slate-50 text-slate-800 antialiased">{children}</body>
    </html>
  );
}
