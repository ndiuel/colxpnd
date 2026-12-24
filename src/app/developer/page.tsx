import type { Metadata } from 'next';
import { DeveloperConsole } from '@/components/developer-console';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Developer console',
  description:
    'Self-serve COLXPND merchant onboarding: wallet sign-in, on-chain registration, API key management, payment playground and webhook testing.',
};

export default function DeveloperPage() {
  return <DeveloperConsole />;
}
