import type { Metadata } from 'next';
import { ProductionPage, productionMetadata } from './production-page';

export const revalidate = 86400;

export function generateStaticParams() {
  return [];
}

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return productionMetadata((await params).slug);
}

export default async function Page({ params }: Props) {
  return <ProductionPage slug={(await params).slug} />;
}
