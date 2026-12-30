"use client";

export default function ErrorPage({ error, reset }: { error: Error; reset: () => void }) {
  return (
    <div role="alert" className="panel mx-auto mt-12 max-w-xl p-6">
      <h1 className="text-xl font-semibold">This page stopped working</h1>
      <p className="mt-2 text-soft">Your saved data has not been changed.</p>
      <p className="mt-3 break-words rounded-control bg-bg p-3 text-sm">{error.message}</p>
      <button type="button" onClick={reset} className="mt-4 min-h-11 rounded-control bg-violet px-4 font-semibold text-on-violet">Try again</button>
    </div>
  );
}
