import Link from 'next/link';

export default function NotFound() {
  return (
    <div className="mx-auto mt-20 max-w-md text-center">
      <p className="font-mono text-sm text-indigo-600">404</p>
      <h1 className="mt-2 text-2xl font-semibold">Page not found</h1>
      <Link href="/" className="mt-4 inline-block text-sm text-indigo-600 hover:underline dark:text-indigo-400">
        Go to the optimizer
      </Link>
    </div>
  );
}
