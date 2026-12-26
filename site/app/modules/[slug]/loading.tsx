export default function Loading() {
  return (
    <main className="flex flex-1 flex-col" aria-label="Loading simulation module">
      <section className="section-grid relative pb-16 pt-32">
        <div className="mx-auto max-w-6xl px-6">
          <div className="h-4 w-32 rounded bg-white/[0.06]" />
          <div className="mt-8 h-12 max-w-xl rounded-lg bg-white/[0.07]" />
          <div className="mt-5 h-5 max-w-2xl rounded bg-white/[0.05]" />
          <div className="mt-3 h-5 max-w-3xl rounded bg-white/[0.05]" />
        </div>
      </section>
      <section className="section-grid relative py-8">
        <div className="mx-auto grid max-w-6xl gap-5 px-6 md:grid-cols-2 lg:grid-cols-3">
          {[0, 1, 2].map((index) => (
            <div
              key={index}
              className="aspect-video rounded-2xl border border-white/[0.08] bg-white/[0.035]"
            />
          ))}
        </div>
      </section>
    </main>
  );
}
