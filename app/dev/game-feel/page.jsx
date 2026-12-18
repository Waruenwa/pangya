import { notFound } from 'next/navigation';
import Lab from './Lab';

export const metadata = { title: 'Game Feel Lab · Fairway Club', robots: { index: false } };

export default function Page() {
  if (process.env.NODE_ENV !== 'development') notFound();
  return <Lab />;
}
