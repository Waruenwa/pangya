import WelcomePreview from '@/components/onboarding/WelcomePreview';

export const metadata = {
  title: 'Fairway Club | Welcome',
  description: 'Step onto the fairway and get ready to play.',
};

export const viewport = { width: 'device-width', initialScale: 1, viewportFit: 'cover' };

export default function Home() {
  return <WelcomePreview />;
}
