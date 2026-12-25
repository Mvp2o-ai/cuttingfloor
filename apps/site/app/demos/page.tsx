import { DemosView, demosMetadata } from './view.tsx';

// /demos in English; the other site languages are app/[lang]/demos.

export const metadata = demosMetadata('en');

export default function Demos() {
  return <DemosView lang="en" />;
}
