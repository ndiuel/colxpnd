import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { ApiError } from '@/lib/errors';
import { getPublicPaymentIntent } from '@/lib/services/payments';
import { HostedPayment } from '@/components/hosted-payment';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Hosted checkout',
  description: 'Pay a COLXPND merchant with borrowed USDC or your own USDC balance through a hosted payment link.',
};

export default async function HostedPaymentPage({ params }: { params: Promise<{ paymentId: string }> }) {
  const { paymentId } = await params;
  let payment;
  try {
    payment = getPublicPaymentIntent(decodeURIComponent(paymentId));
  } catch (err) {
    if (err instanceof ApiError && err.status === 404) notFound();
    throw err;
  }
  return <HostedPayment payment={payment} />;
}
