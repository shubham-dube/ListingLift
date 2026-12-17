import type { Metadata } from 'next';
import { RunView } from '@/components/run-view';

export const metadata: Metadata = { title: 'Optimization' };

export default async function RunPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <RunView id={id} />;
}
