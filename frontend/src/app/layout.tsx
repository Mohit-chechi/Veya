import type { Metadata } from 'next';
import { CuraProvider, CuraShell } from '@/components/cura/provider';
import { BackendStatusProvider } from '@/components/backend-status-provider';
import './globals.css';
import '@/components/cura/cura.css';
import '@/components/cura/workflows.css';
import '@/components/cura/veya.css';
import '@/components/cura/conversation.css';

export const metadata: Metadata = {
  title: 'Veya — Clinic appointments and support',
  description:
    'Book a clinic visit by voice or by hand, and track your appointments and requests in one place.',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body>
        <BackendStatusProvider>
          <CuraProvider><CuraShell>{children}</CuraShell></CuraProvider>
        </BackendStatusProvider>
      </body>
    </html>
  );
}
