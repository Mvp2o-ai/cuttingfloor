import { PricingView, pricingMetadata } from './view.tsx';

// /pricing in English; the other site languages are app/[lang]/pricing.

export const metadata = pricingMetadata('en');

export default function Pricing() {
  return <PricingView lang="en" />;
}
