import { Link } from 'react-router'
import { EventMeta } from '../components/events'
import { ArrowRight } from '../components/icons'
import { DateBadge, PageHero } from '../components/ui'
import { dayMonth, pages } from '../content'
import { useEvents, usePage } from '../content/live'

const { empty } = pages.eventos

export default function Eventos() {
  const { events: upcoming, loading } = useEvents()
  const { hero } = usePage('eventos')

  return (
    <>
      <PageHero {...hero} />

      <section className="wrap flex flex-col gap-5 pt-7 pb-14 lg:pt-16 lg:pb-24">
        <div className="flex items-baseline justify-between">
          <h2 className="m-0 font-display text-[30px]/none font-extrabold uppercase lg:text-5xl">Próximos</h2>
          <span className="text-sm text-muted">
            {loading ? '' : `${upcoming.length} ${upcoming.length === 1 ? 'evento' : 'eventos'}`}
          </span>
        </div>
        {loading && <div className="ph h-[320px] border border-line" aria-label="A carregar eventos" />}
        {!loading && upcoming.length === 0 && (
          <div className="border border-dashed border-line2 px-5 py-7 text-center text-muted">{empty}</div>
        )}
        <div className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3">
          {upcoming.map((ev) => {
            const { day, month } = dayMonth(ev.date)
            return (
              <Link
                key={ev.slug}
                to={`/eventos/${ev.slug}`}
                className="group block border border-line bg-card text-text no-underline hover:border-accent hover:text-text"
              >
                <div className="ph relative h-[190px] lg:h-[220px]">
                  {ev.cover && <img src={ev.cover} alt="" loading="lazy" className="absolute inset-0 size-full object-cover" />}
                  <DateBadge day={day} month={month} />
                </div>
                <div className="flex flex-col gap-2 px-[18px] pt-[18px] pb-5">
                  <h3 className="m-0 font-display text-[28px]/none font-extrabold uppercase">{ev.title}</h3>
                  <EventMeta event={ev} stacked />
                  <span className="mt-1.5 flex items-center gap-2 font-display text-[17px]/none font-bold tracking-[0.08em] text-accent uppercase group-hover:text-accent-hover">
                    Ler mais <ArrowRight size={18} />
                  </span>
                </div>
              </Link>
            )
          })}
        </div>
      </section>

    </>
  )
}
