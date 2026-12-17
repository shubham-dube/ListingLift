import type { Metadata } from 'next';
import { ProductList } from '@/components/product-list';

export const metadata: Metadata = { title: 'History' };

export default function HistoryPage() {
  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-5">
      <header>
        <h1 className="text-2xl font-semibold tracking-tight">History</h1>
        <p className="muted mt-1 text-sm">Every product you have optimized, with its latest score. Open one to see all its runs.</p>
      </header>
      <ProductList />
    </div>
  );
}
