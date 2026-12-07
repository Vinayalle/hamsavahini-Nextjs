import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { FaArrowRight } from "react-icons/fa";
import { LuCircleCheck } from "react-icons/lu";
import { Reveal } from "@/components/web/motion";
import { ButtonLink, CtaBand, PageHero, SectionHeading, badge, bodyFont, container, headingFont } from "@/components/web/ui";
import { MINERAL_GALLERY } from "@/content/photos";
import { MINERAL_CATEGORIES, categoryBySlug, mineralBySlug } from "@/content/site";
import { pageMeta } from "@/content/seo";

type Params = { params: Promise<{ category: string }> };

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const c = categoryBySlug((await params).category);
  return c ? pageMeta(c.title, c.short, `/minerals/category/${c.slug}`) : {};
}

export default async function MineralCategoryPage({ params }: Params) {
  const category = categoryBySlug((await params).category);
  if (!category) notFound();
  const others = MINERAL_CATEGORIES.filter((c) => c.slug !== category.slug);
  const quote = `/request-a-quote?mineral=${encodeURIComponent(category.title)}`;

  return (
    <div className={`${bodyFont} text-neutral-800`}>
      <PageHero eyebrow="Minerals & Commodities" title={category.title} description={category.short} crumbs={[{ label: "Minerals & Commodities", href: "/minerals" }, { label: category.title }]}>
        <ButtonLink href={quote}>Request a quote</ButtonLink>
      </PageHero>

      <section aria-labelledby="overview" className="bg-white">
        <div className={`${container} grid gap-10 py-10 md:grid-cols-[1.2fr_0.8fr] md:gap-16 md:py-14`}>
          <Reveal variant="left">
            <h2 id="overview" className={`${headingFont} mb-5 text-[28px] leading-tight text-neutral-900 md:text-[38px]`}>About this range</h2>
            <p className="text-lg leading-8 text-neutral-600">{category.intro}</p>
          </Reveal>
          <Reveal variant="right" delay={120}>
            <div className="rounded-3xl border border-neutral-200 bg-white p-7 shadow-xl shadow-neutral-900/5">
              <div aria-hidden className={`${badge} mb-5 size-14`}><category.icon className="size-7" /></div>
              <ul className="space-y-3.5">
                {category.points.map((p) => (
                  <li key={p} className="flex items-start gap-3 text-neutral-700"><LuCircleCheck className="mt-1 size-5 shrink-0 text-gold-600" aria-hidden />{p}</li>
                ))}
              </ul>
            </div>
          </Reveal>
        </div>
      </section>

      <section aria-labelledby="items-title" className="bg-neutral-50">
        <div className={`${container} py-10 md:py-14`}>
          <SectionHeading id="items-title" eyebrow="What we supply" title={`${category.title} in our range`} center />
          <ul className="flex flex-wrap justify-center gap-5">
            {category.items.map((item, i) => {
              const photo = MINERAL_GALLERY[item.slug]?.[0];
              const mineral = mineralBySlug(item.slug);
              return (
                <Reveal key={item.slug + item.label} as="li" variant="scale" delay={(i % 3) * 100} className="w-full sm:w-[calc(50%-0.625rem)] lg:w-[calc(33.333%-0.84rem)]">
                  <Link href={`/minerals/${item.slug}`} className="group flex h-full flex-col overflow-hidden rounded-3xl border border-neutral-200 bg-white shadow-lg shadow-neutral-900/5 transition duration-300 hover:-translate-y-1.5 hover:border-gold-300 hover:shadow-2xl hover:shadow-gold-500/15">
                    {photo && (
                      <span className="block aspect-square overflow-hidden bg-neutral-900">
                        <img src={photo.src} alt={photo.alt} loading="lazy" decoding="async" className="size-full object-cover transition-transform duration-700 group-hover:scale-105" />
                      </span>
                    )}
                    <span className="flex flex-1 flex-col p-6">
                      <span className="text-xl font-bold leading-snug text-neutral-900">{item.label}</span>
                      {mineral && <span className="mt-2 flex-1 text-base leading-7 text-neutral-600">{mineral.short}</span>}
                      <span className="mt-5 inline-flex items-center gap-2 text-sm font-bold text-gold-700">View details <FaArrowRight className="size-3.5 transition-transform duration-300 group-hover:translate-x-1" aria-hidden /></span>
                    </span>
                  </Link>
                </Reveal>
              );
            })}
          </ul>
        </div>
      </section>

      <section aria-labelledby="others-title" className="bg-white">
        <div className={`${container} py-10 md:py-14`}>
          <SectionHeading id="others-title" title="Other categories" center />
          <ul className="flex flex-wrap justify-center gap-3">
            {others.map((c) => (
              <li key={c.slug}><Link href={`/minerals/category/${c.slug}`} className="group inline-flex items-center gap-2.5 rounded-full border border-neutral-200 bg-white px-5 py-3 text-base font-bold text-neutral-800 transition hover:border-gold-300 hover:text-gold-700 hover:shadow-lg"><c.icon className="size-5 text-gold-700" aria-hidden />{c.title}</Link></li>
            ))}
          </ul>
        </div>
      </section>

      <CtaBand title={`Looking for ${category.title.toLowerCase()}?`} primary={{ label: "Request a quote", href: quote }} />
    </div>
  );
}
