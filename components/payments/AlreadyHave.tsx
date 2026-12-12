import Link from 'next/link';

/** A show's checkout or sign-up: the person already has tickets for it — a warning, not a refusal. */
export default function AlreadyHave({ text, link }: { text: string; link?: string }) {
  return (
    <p
      role="status"
      className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 rounded-2xl border border-gold bg-gold/25 px-4 py-3 text-[15px] font-semibold text-ink"
    >
      <span>{text}</span>
      {link && (
        <Link href="/fiokom" className="link text-teal">
          {link}
        </Link>
      )}
    </p>
  );
}
