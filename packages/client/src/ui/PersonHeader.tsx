import { useContext } from 'react';
import { calendarAt, DEATH_NEWS, type HumanDetail, type PeopleView } from '@qh/contracts';
import { actions, roles, phrase, sentence } from './words.js';
import { Portrait, Village } from './Portrait.js';

export function feelings(mood: number) {
  return mood < 25
    ? 'distressed'
    : mood < 40
      ? 'low in spirits'
      : mood < 60
        ? 'calm'
        : mood < 80
          ? 'content'
          : 'joyful';
}
function Death({ detail: d }: { detail: HumanDetail }) {
  const cal = d.deathTick == null ? null : calendarAt(d.deathTick);
  return (
    <p className="qh-loss" data-testid="person-death">
      {d.name} {d.deathCause ? DEATH_NEWS[d.deathCause] : 'has died'}
      {cal ? ' · Year ' + cal.year + ' · ' + sentence(cal.season) + ' · Day ' + cal.dayOfSeason : ''}
    </p>
  );
}
export function PersonHeader({
  detail: d,
  peoples,
  following,
  onFollow,
  onTalk,
}: {
  detail: HumanDetail;
  peoples: PeopleView[];
  following: boolean;
  onFollow: (id: number | null) => void;
  onTalk: () => void;
}) {
  const { box } = useContext(Village);
  const unread =
    box &&
    [...box.threads.values()].some(
      (t) => t.participants.length === 1 && t.participants[0]?.id === d.id && box.unread(t.id),
    );

  const work = d.roles.map((id) => roles[id]);
  if (d.occupation && d.occupation !== 'generalist' && !work.includes(d.occupation))
    work.push(phrase(d.occupation));
  const role = work.join(', ');
  const why = d.plan?.summary ?? d.recentThoughts.at(-1)?.text;
  return (
    <header className="qh-person-header">
      <div className="qh-identity">
        <Portrait person={d} mood={d.mood} size={82} />
        <div>
          <h2 data-testid="inspector-name">{d.name}</h2>
          <p className="qh-sub" data-testid="person-age">
            {d.ageYears} {d.ageYears === 1 ? 'year' : 'years'} · {d.stage}
            {role ? ' · ' + role : ''}
          </p>
          {d.alive && (
            <p data-testid="inspector-action">
              {d.action ? sentence(actions[d.action]) : 'At ease'} · {feelings(d.mood)}
            </p>
          )}
        </div>
      </div>
      {d.religiousAffiliationName && <p>Follows {d.religiousAffiliationName}</p>}
      {d.alive ? why && <p className="qh-motive">{phrase(why)}</p> : <Death detail={d} />}
      {d.status && d.status !== 'free' && (
        <p data-testid="inspector-status">
          {d.status === 'servant' ? 'servant' : 'temple servant'}
          {d.servantToKingdomId != null
            ? ' · ' + (peoples.find((p) => p.id === d.servantToKingdomId)?.name ?? 'the kingdom')
            : ''}
        </p>
      )}
      {d.kingdom && (
        <p data-testid="inspector-kingdom">
          kingdom · king {d.kingdom.kingName ?? 'unknown'}
          {d.kingdom.divineRight ? ' (divine right)' : ''}
        </p>
      )}
      {d.alive && (
        <div className="qh-person-actions">
          <button type="button" data-testid="person-talk" onClick={onTalk}>
            Talk {unread && <i className="qh-fresh" role="img" aria-label="New" />}
          </button>
          <button type="button" onClick={() => onFollow(following ? null : d.id)}>
            {following ? 'Stop following' : 'Follow'}
          </button>
        </div>
      )}
    </header>
  );
}
