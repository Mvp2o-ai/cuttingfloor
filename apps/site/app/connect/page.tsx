import { ConnectView, connectMetadata } from './view.tsx';

// /connect in English; the other site languages are app/[lang]/connect.

export const metadata = connectMetadata('en');

export default function ConnectPage() {
  return <ConnectView lang="en" />;
}
