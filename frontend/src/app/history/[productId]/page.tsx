import type { Metadata } from 'next';
import { ProductHistory } from '@/components/product-history';

export const metadata: Metadata = { title: 'Product history' };

export default async function ProductHistoryPage({ params }: { params: Promise<{ productId: string }> }) {
  const { productId } = await params;
  return <ProductHistory id={productId} />;
}
