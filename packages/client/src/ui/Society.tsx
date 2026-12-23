import { calendarAt, type PeopleView, type ExodusRouteView } from '@qh/contracts';
import { phrase, sentence } from './words.js';

export function Society({ group: g, peoples }: { group: PeopleView; peoples: PeopleView[] }) {
  const identity = g.identity;
  const name = (id: number) => peoples.find((p) => p.id === id)?.name ?? 'another people';
  return (
    <>
      {(identity || !!g.specializations?.length) && (
        <details className="qh-custom" data-testid="customs">
          <summary>Daily life and customs</summary>
          {identity && (
            <>
              {identity.values.length > 0 && <p>Values · {identity.values.map(phrase).join(', ')}</p>}
              {identity.customs.length > 0 && <p>Customs · {identity.customs.map(phrase).join(', ')}</p>}
              <p>
                Laws · {identity.lawCount} · Institutions · {identity.institutions}
              </p>
              <p>
                Words · {identity.languageWords} · Written records · {identity.writtenRecords}
              </p>
            </>
          )}
          {!!g.specializations?.length && (
            <p>
              {g.specializations.map((s) => sentence(phrase(s.occupation)) + ' × ' + s.count).join(' · ')}
            </p>
          )}
        </details>
      )}
      {(!!g.tradeLinks?.length || !!g.territorialDisputes?.length) && (
        <details className="qh-custom">
          <summary>Trade and territory</summary>
          {g.tradeLinks?.map((t) => (
            <p key={t.id}>
              {t.aSettlementName || name(t.aPeopleId)} ↔ {t.bSettlementName || name(t.bPeopleId)} ·{' '}
              {t.exchanges} exchanges · Last in year {calendarAt(t.lastTick).year}
            </p>
          ))}
          {g.territorialDisputes?.map((d) => (
            <p key={d.id}>
              Dispute with {name(d.aPeopleId === g.id ? d.bPeopleId : d.aPeopleId)} ·{' '}
              {d.resolvedTick == null
                ? 'ongoing'
                : (d.resolution ? phrase(d.resolution) : 'resolved') +
                  ' in year ' +
                  calendarAt(d.resolvedTick).year}
            </p>
          ))}
        </details>
      )}
    </>
  );
}
export function Journeys({
  routes,
  visit,
}: {
  routes: ExodusRouteView[];
  visit: (x: number, y: number) => void;
}) {
  if (!routes.length) return null;
  return (
    <article>
      <h3>Journeys</h3>
      {routes.map((r) => (
        <div key={r.id}>
          <p>
            {r.leaderName || 'A travelling group'} · {r.memberIds.length} people
            {r.goatHerdIds?.length ? ' · Goat herds ' + r.goatHerdIds.length : ''} ·{' '}
            {r.arrived ? 'Arrived' : 'On the move'}
          </p>
          <button className="qh-small" onClick={() => visit(r.fromX, r.fromY)}>
            Departure{r.startedTick != null ? ' · Year ' + calendarAt(r.startedTick).year : ''}
          </button>
          <button className="qh-small" onClick={() => visit(r.toX, r.toY)}>
            Destination{r.arrivedTick != null ? ' · Year ' + calendarAt(r.arrivedTick).year : ''}
          </button>
        </div>
      ))}
    </article>
  );
}
