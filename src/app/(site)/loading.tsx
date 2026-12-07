/** Shown at once when a visitor clicks a link, while the next page is being prepared, so the click never feels ignored. */
export default function Loading() {
  return (
    <div role="status" aria-label="Loading the page" className="min-h-[70vh] bg-neutral-50">
      <div className="h-1 w-full overflow-hidden bg-gold-100"><span className="loader-bar relative block h-full w-1/2 bg-gradient-to-r from-transparent via-gold-500 to-transparent" /></div>
      <div className="h-56 animate-pulse bg-neutral-950" />
      <div className="mx-auto grid max-w-[1200px] gap-5 px-5 py-10 sm:grid-cols-2 sm:px-8 lg:grid-cols-3 lg:px-10">
        {[0, 1, 2, 3, 4, 5].map((i) => <div key={i} className="h-64 animate-pulse rounded-3xl bg-neutral-200/60" />)}
      </div>
    </div>
  );
}
