import type { Sex } from '@qh/contracts';

/** The simulation chooses the final appearance at creation. A cut-paper profile
 * and the seven outer marks show just the choices the player can make now. */
export function ShapingPortrait({
  name,
  sex,
  age,
  traits,
}: {
  name: string;
  sex: Sex;
  age: number;
  traits?: Record<string, number>;
}) {
  const height = age / 12;
  return (
    <div className="qh-identity qh-shaping">
      <svg data-testid="shaping-portrait" aria-hidden="true" viewBox="0 0 100 100" width="92" height="92">
        <circle fill="#163746" cx="50" cy="50" r="49" />
        <circle fill="#336469" stroke="#c7aa6a" cx="50" cy="50" r="39" />
        <g transform={`translate(0 ${3 - height})`} fill="#f4d293">
          <path d="M24 78Q25 69 39 65L41 52Q26 26 50 22Q65 21 66 39L71 47L66 49Q66 61 58 59L57 65Q74 70 76 78A38 38 0 0 1 24 78Z" />
          <path
            fill="#1f4146"
            d={
              sex === 'F'
                ? 'M27 62Q17 54 30 46C22 17 54 10 65 30L52 33L42 45L39 61Z'
                : 'M31 44L30 30Q36 17 56 22L66 30L62 34L49 31L43 44L40 56Z'
            }
          />
          <path fill="none" stroke="#b99752" strokeWidth="2" d="M32 70 50 81 68 70" />
          <path fill="#23464c" d="m56 42 7-1-3 3z" />
        </g>
        {Array.from({ length: 7 }, (_, i) => (
          <circle
            key={i}
            cx="50"
            cy="6"
            transform={`rotate(${(i * 360) / 7} 50 50)`}
            fill="#fbe1a6"
            r={traits ? 1 + (3 * (Object.values(traits)[i] ?? 50)) / 100 : 1.7}
          />
        ))}
      </svg>
      <div>
        <strong>{name || 'A new person'}</strong>
        <p>{age} years</p>
        <small>Their face and colours appear when you create them.</small>
      </div>
    </div>
  );
}
