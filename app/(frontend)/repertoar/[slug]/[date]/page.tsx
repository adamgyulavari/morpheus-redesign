import type { Metadata } from 'next';
import { ProductionPage, productionMetadata } from '../production-page';

/** The production page with one of its dates in the hero card: /repertoar/az-egerfogo/2027-02-06-dunakeszi. */
export const revalidate = 86400;

export function generateStaticParams() {
  return [];
}

type Props = { params: Promise<{ slug: string; date: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug, date } = await params;
  return productionMetadata(slug, date);
}

export default async function Page({ params }: Props) {
  const { slug, date } = await params;
  return <ProductionPage slug={slug} date={date} />;
}
