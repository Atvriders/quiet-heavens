import type { SignObjectView } from '@qh/contracts';
export function SignPicture({ object: o }: { object: SignObjectView }) {
  const idol = o.label.includes('idol'),
    stone = o.kind === 'node',
    tablet = o.label.includes('tablet');
  return (
    <svg aria-hidden="true" viewBox="0 0 64 64" className="qh-sign-picture">
      <circle cx="32" cy="32" r="31" fill="#284854" />
      <ellipse cx="32" cy="51" rx="21" ry="5" fill="#142e34" />
      {stone ? (
        <g>
          <path fill="#afbac1" d="M9 43 19 23 40 18 54 33 51 44 35 50 18 48Z" />
          <path fill="#728697" d="m19 23 11 10 24 0-3 11-16 6-17-2-9-5 13-4Z" />
          <path stroke="#374754" fill="none" strokeWidth="2" d="M38 19 33 29 39 34 32 42" />
        </g>
      ) : idol ? (
        <g fill="#d9a652">
          <path d="M15 51 24 32 16 26 18 22 31 30 48 22 50 26 40 34 48 51Z" />
          <circle cx="32" cy="20" r="9" />
          <circle fill="#704525" cx="29" cy="19" r="1.6" />
          <circle fill="#704525" cx="35" cy="19" r="1.6" />
        </g>
      ) : (
        <g>
          <rect
            x={tablet ? 13 : 20}
            y={tablet ? 18 : 9}
            width={tablet ? 38 : 24}
            height={tablet ? 28 : 43}
            rx="5"
            fill={tablet ? '#e39258' : '#c6b994'}
          />
          <path d="m26 25 5 4 6-5m-4 0v14m-7-4h12" fill="none" stroke="#694f31" strokeWidth="2" />
        </g>
      )}
    </svg>
  );
}
