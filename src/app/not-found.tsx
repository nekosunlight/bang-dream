import Link from "next/link";

export default function NotFound() {
  return (
    <div className="mx-auto mt-16 max-w-md text-center">
      <h1 className="text-2xl font-bold">This page does not exist</h1>
      <p className="mt-2 text-soft">Check the address, or go back to your teams.</p>
      <Link href="/" className="mt-5 inline-flex min-h-11 items-center rounded-control bg-violet px-4 font-semibold text-on-violet">Open Dashboard</Link>
    </div>
  );
}
