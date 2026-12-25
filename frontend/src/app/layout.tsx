import type { Metadata } from 'next';
import { Inter, Space_Grotesk, JetBrains_Mono } from 'next/font/google';
import { CuraProvider, CuraShell } from '@/components/cura/provider';
import { BackendStatusProvider } from '@/components/backend-status-provider';
import './globals.css';
import '@/components/cura/cura.css';
import '@/components/cura/workflows.css';
import '@/components/cura/veya.css';
import '@/components/cura/conversation.css';

const inter = Inter({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-app-sans',
  display: 'swap',
});

const spaceGrotesk = Space_Grotesk({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-app-display',
  display: 'swap',
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  weight: ['400', '500', '600'],
  variable: '--font-app-mono',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'Veya — Calm voice-first clinic appointments',
  description:
    'Book a clinic visit by voice in Hindi, Hinglish, or English, or pick a live slot directly with our physicians in Indiranagar.',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={`${inter.variable} ${spaceGrotesk.variable} ${jetbrainsMono.variable}`}>
      <body>
        <BackendStatusProvider>
          <CuraProvider>
            <CuraShell>{children}</CuraShell>
          </CuraProvider>
        </BackendStatusProvider>
      </body>
    </html>
  );
}
