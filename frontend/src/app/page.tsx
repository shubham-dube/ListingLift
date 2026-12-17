import { FileSearch, Gauge, History, ShieldCheck, Sparkles } from 'lucide-react';
import Link from 'next/link';
import { AsinForm } from '@/components/asin-form';
import { ProductList } from '@/components/product-list';

const STEPS = [
  { icon: FileSearch, title: 'Fetch', text: 'Reads the live title, bullets and description from the Amazon product page.' },
  { icon: Sparkles, title: 'Rewrite', text: 'The AI rewrites the copy within Amazon’s style rules and suggests 3–5 keywords.' },
  { icon: ShieldCheck, title: 'Validate', text: 'Checks length limits and prohibited claims, flags facts not in the original, and repairs anything that breaks a rule.' },
  { icon: Gauge, title: 'Score & save', text: 'Scores before and after on a fixed rubric and saves every run to history.' },
];

export default function HomePage() {
  return (
    <div className="flex flex-col gap-14">
      <section className="mx-auto flex w-full max-w-2xl flex-col items-center pt-10 text-center sm:pt-16">
        <span className="mb-4 inline-flex items-center gap-1.5 rounded-full border border-indigo-200 bg-indigo-50 px-3 py-1 text-xs font-medium text-indigo-700 dark:border-indigo-400/30 dark:bg-indigo-500/10 dark:text-indigo-300">
          <Sparkles className="size-3" /> AI listing optimizer for Amazon sellers
        </span>
        <h1 className="text-3xl font-semibold tracking-tight text-balance sm:text-5xl">
          Turn any Amazon listing into a <span className="text-indigo-600 dark:text-indigo-400">better one</span>.
        </h1>
        <p className="muted mt-4 max-w-xl text-base text-balance sm:text-lg">
          Paste an ASIN or product link. Get a compliant, keyword-rich title, bullets and description, side by side with the
          original, scored and saved.
        </p>
        <div className="mt-8 w-full text-left">
          <AsinForm />
        </div>
      </section>

      <section aria-labelledby="how" className="mx-auto w-full max-w-4xl">
        <h2 id="how" className="label mb-4 text-center">
          How it works
        </h2>
        <ol className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {STEPS.map(({ icon: Icon, title, text }, i) => (
            <li key={title} className="card p-4">
              <div className="flex items-center gap-2">
                <span className="grid size-7 place-items-center rounded-lg bg-indigo-50 text-indigo-600 dark:bg-indigo-500/15 dark:text-indigo-300">
                  <Icon className="size-4" />
                </span>
                <span className="muted font-mono text-xs">0{i + 1}</span>
              </div>
              <p className="mt-3 text-sm font-semibold">{title}</p>
              <p className="muted mt-1 text-sm leading-relaxed">{text}</p>
            </li>
          ))}
        </ol>
      </section>

      <section aria-labelledby="recent" className="mx-auto w-full max-w-4xl">
        <div className="mb-3 flex items-center justify-between">
          <h2 id="recent" className="label">
            Recent products
          </h2>
          <Link href="/history" className="inline-flex items-center gap-1 text-sm text-indigo-600 hover:underline dark:text-indigo-400">
            <History className="size-3.5" /> All history
          </Link>
        </div>
        <ProductList searchable={false} limit={5} showMore={false} />
      </section>
    </div>
  );
}
