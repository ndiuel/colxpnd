import type { Metadata, Viewport } from 'next';
import { Dosis } from 'next/font/google';
import './globals.css';
import { WalletProvider } from '@/components/wallet-provider';
import { SiteHeader } from '@/components/site-header';
import { SiteFooter } from '@/components/site-footer';
import { MobileNavProvider } from '@/components/mobile-nav';

const dosis = Dosis({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700', '800'],
  variable: '--font-dosis',
  display: 'swap',
});

export const metadata: Metadata = {
  title: {
    default: 'COLXPND — Hold More. Do More.',
    template: '%s · COLXPND',
  },
  description:
    'Unlock spending power from your digital assets without selling them. Borrow USDC against Blend collateral and pay merchants atomically on Stellar.',
  applicationName: 'COLXPND',
  metadataBase: new URL(process.env.APP_URL || 'http://localhost:3000'),
  openGraph: {
    title: 'COLXPND — Hold More. Do More.',
    description: 'Borrow USDC against your collateral and pay merchants atomically on Stellar.',
    type: 'website',
  },
};

export const viewport: Viewport = {
  themeColor: '#103D2F',
  width: 'device-width',
  initialScale: 1,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={dosis.variable} suppressHydrationWarning>
      <head>
        <script
          dangerouslySetInnerHTML={{
            __html: `try{if(localStorage.getItem('colxpnd-theme')==='dark')document.documentElement.classList.add('dark')}catch(e){}`,
          }}
        />
      </head>
      <body className="font-sans antialiased">
        <WalletProvider>
          <MobileNavProvider>
            <SiteHeader />
            <main className="flex-1 overflow-x-clip pb-8 md:pb-12">{children}</main>
            <SiteFooter />
          </MobileNavProvider>
        </WalletProvider>
      </body>
    </html>
  );
}
