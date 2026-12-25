import { HowToConnectView, howToConnectMetadata } from './view.tsx';

// /how-to-connect in English; the other site languages are app/[lang]/how-to-connect.

export const metadata = howToConnectMetadata('en');

export default function HowToConnectPage() {
  return <HowToConnectView lang="en" />;
}
