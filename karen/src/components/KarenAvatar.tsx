import type { Mood } from "../types";

interface Props {
  mood: Mood;
  talking?: boolean;
  walkedOut?: boolean;
  className?: string;
}

const SKIN = "#f6cfa8";
const SKIN_SHADE = "#e9b588";
const HAIR = "#ecc65c";
const HAIR_DARK = "#cfa23a";
const INK = "#2a211b";

/** An original cartoon: blonde asymmetric bob, reading glasses on a chain, lanyard, coffee mug. */
export default function KarenAvatar({ mood, talking = false, walkedOut = false, className = "" }: Props) {
  const outraged = mood === "outraged";
  return (
    <svg
      viewBox="0 0 240 280"
      role="img"
      aria-label={`Karen looks ${mood === "smile" ? "(unnervingly) pleased" : mood}`}
      className={`${className} ${walkedOut ? "k-stormout" : outraged ? "k-rage" : "k-idle"}`}
    >
      {/* office wall */}
      <rect width="240" height="280" rx="24" fill="#f1e6d4" />
      <rect x="20" y="22" width="52" height="38" rx="3" fill="#fff" stroke="#d9cbb3" strokeWidth="2" />
      <path d="M26 54 l12-14 8 9 7-6 13 11z" fill="#cfdccb" />
      <circle cx="58" cy="33" r="4" fill="#f0c36a" />
      <rect x="176" y="26" width="42" height="30" rx="4" fill="#fff" stroke="#d9cbb3" strokeWidth="2" />
      <text x="197" y="38" fontSize="6" textAnchor="middle" fill="#a91a11" fontWeight="700" fontFamily="system-ui">COMPLAINTS</text>
      <text x="197" y="46" fontSize="6" textAnchor="middle" fill="#a91a11" fontWeight="700" fontFamily="system-ui">DEPT.</text>
      <rect x="186" y="49" width="22" height="2" rx="1" fill="#d8261b" />

      {/* hair, back layer: asymmetric bob (long on her left, chin-length on her right) */}
      <path d="M62 108 C54 62 88 28 124 29 C166 30 186 62 178 106 L176 142 C171 150 159 150 154 138 L90 138 L80 196 C70 198 56 190 57 168 Z" fill={HAIR_DARK} />

      {/* blazer + blouse */}
      <path d="M14 280 C14 228 56 206 104 196 L120 222 L136 196 C184 206 226 228 226 280 Z" fill="#2a3b57" />
      <path d="M104 196 L120 232 L136 196 L128 190 L120 200 L112 190 Z" fill="#fff" />
      <path d="M104 196 L120 232 L112 190 Z" fill="#e8e1d6" />

      {/* neck */}
      <path d="M106 160 h28 v36 c-8 8-20 8-28 0z" fill={SKIN_SHADE} />

      {/* lanyard + badge */}
      <path d="M107 194 L118 262" stroke="#d8261b" strokeWidth="5" strokeLinecap="round" />
      <path d="M133 194 L122 262" stroke="#d8261b" strokeWidth="5" strokeLinecap="round" />
      <rect x="102" y="258" width="36" height="26" rx="4" fill="#fff" stroke="#c9bda8" strokeWidth="1.5" />
      <rect x="102" y="258" width="36" height="7" rx="3" fill="#d8261b" />
      <text x="120" y="277" fontSize="7" textAnchor="middle" fontWeight="800" fill={INK} fontFamily="system-ui">KAREN</text>

      {/* head */}
      <ellipse cx="120" cy="108" rx="52" ry="58" fill={SKIN} />
      <ellipse cx="68" cy="116" rx="6" ry="9" fill={SKIN_SHADE} />
      <ellipse cx="172" cy="116" rx="6" ry="9" fill={SKIN_SHADE} />
      <circle cx="68" cy="124" r="2.6" fill="#f0c36a" />
      <circle cx="172" cy="124" r="2.6" fill="#f0c36a" />

      {/* hair, front: side-swept asymmetric fringe */}
      <path d="M66 104 C64 60 94 40 126 41 C160 42 180 64 174 104 C168 84 150 70 128 70 C104 70 86 84 78 108 C73 112 68 110 66 104 Z" fill={HAIR} />
      <path d="M78 96 C88 76 106 66 128 66" stroke={HAIR_DARK} strokeWidth="2" fill="none" strokeLinecap="round" />
      <path d="M96 52 C112 48 132 48 150 56" stroke="#f7dd8f" strokeWidth="3" fill="none" strokeLinecap="round" />
      <path d="M62 112 C58 140 60 168 72 190" stroke={HAIR} strokeWidth="9" fill="none" strokeLinecap="round" />

      {/* cheeks */}
      {(mood === "smile" || outraged) && (
        <>
          <ellipse cx="86" cy="134" rx="9" ry="5.5" fill={outraged ? "#ee7d66" : "#f4a592"} opacity={outraged ? 0.75 : 0.6} />
          <ellipse cx="154" cy="134" rx="9" ry="5.5" fill={outraged ? "#ee7d66" : "#f4a592"} opacity={outraged ? 0.75 : 0.6} />
        </>
      )}

      {/* nose */}
      <path d="M120 116 C116 128 114 130 119 133 C122 134 124 133 126 131" stroke={SKIN_SHADE} strokeWidth="2.4" fill="none" strokeLinecap="round" />

      {/* eyes + brows (per mood) */}
      <Face mood={mood} />

      {/* reading glasses (drawn over the eyes) */}
      <g fill="rgba(190,225,245,.22)" stroke="#3a2e28" strokeWidth="3">
        <rect x="80" y="98" width="34" height="26" rx="10" />
        <rect x="126" y="98" width="34" height="26" rx="10" />
      </g>
      <path d="M114 108 q6 -5 12 0" stroke="#3a2e28" strokeWidth="3" fill="none" />
      <path d="M80 106 L68 104 M160 106 L172 104" stroke="#3a2e28" strokeWidth="3" strokeLinecap="round" />
      <path d="M84 102 l8 -2 M130 102 l8 -2" stroke="#fff" strokeWidth="2" strokeLinecap="round" opacity=".7" />
      {/* glasses chain */}
      <path d="M69 105 C56 150 66 198 108 212" stroke="#d9a93a" strokeWidth="2.6" fill="none" strokeDasharray="1.5 3.5" strokeLinecap="round" />
      <path d="M171 105 C184 150 174 198 132 212" stroke="#d9a93a" strokeWidth="2.6" fill="none" strokeDasharray="1.5 3.5" strokeLinecap="round" />

      {/* mouth */}
      <Mouth mood={mood} talking={talking} />

      {/* anger mark */}
      {outraged && (
        <g stroke="#d8261b" strokeWidth="3.5" strokeLinecap="round" fill="none">
          <path d="M168 62 q6 -2 8 -8 M176 66 q8 0 11 -6 M170 50 q-2 -6 -8 -8 M162 58 q-6 -1 -9 -7" transform="translate(0,0)" />
        </g>
      )}

      {/* coffee mug */}
      <g transform="translate(150 206)">
        <g stroke="#b7a58a" strokeWidth="2.5" fill="none" strokeLinecap="round">
          <path className="k-steam" d="M14 -4 q-5 -7 0 -13 q5 -6 0 -12" />
          <path className="k-steam" d="M26 -4 q-5 -7 0 -13 q5 -6 0 -12" />
          <path className="k-steam" d="M38 -4 q-5 -7 0 -13 q5 -6 0 -12" />
        </g>
        <path d="M6 2 h40 v34 a12 12 0 0 1 -12 12 h-16 a12 12 0 0 1 -12 -12z" fill="#fff" stroke="#d3c5ad" strokeWidth="2" />
        <path d="M46 10 h6 a8 8 0 0 1 0 22 h-6" fill="none" stroke="#d3c5ad" strokeWidth="5" />
        <rect x="9" y="5" width="34" height="5" rx="2.5" fill="#6b4226" />
        <text x="30" y="30" fontSize="8" textAnchor="middle" fontWeight="800" fill="#d8261b" fontFamily="system-ui">#1 BOSS</text>
        <ellipse cx="7" cy="38" rx="7" ry="6" fill={SKIN} />
      </g>
    </svg>
  );
}

function Face({ mood }: { mood: Mood }) {
  const pupil = (cx: number, cy = 112, r = 3.6) => (
    <g className="k-blink">
      <circle cx={cx} cy={cy} r={r} fill={INK} />
      <circle cx={cx + 1.2} cy={cy - 1.4} r={1.1} fill="#fff" />
    </g>
  );
  switch (mood) {
    case "unimpressed":
      return (
        <g>
          {/* half-lidded eyes */}
          {pupil(97, 114)}
          {pupil(143, 114)}
          <path d="M84 112 h28 M130 112 h28" stroke={INK} strokeWidth="3.4" strokeLinecap="round" />
          <path d="M84 96 q14 -5 28 -1" stroke={HAIR_DARK} strokeWidth="3.4" fill="none" strokeLinecap="round" />
          <path d="M128 90 q15 -9 30 -1" stroke={HAIR_DARK} strokeWidth="3.4" fill="none" strokeLinecap="round" />
        </g>
      );
    case "outraged":
      return (
        <g>
          <circle cx="97" cy="111" r="9" fill="#fff" />
          <circle cx="143" cy="111" r="9" fill="#fff" />
          {pupil(97, 112, 4.2)}
          {pupil(143, 112, 4.2)}
          <path d="M82 90 L112 100" stroke={HAIR_DARK} strokeWidth="4.2" strokeLinecap="round" />
          <path d="M158 90 L128 100" stroke={HAIR_DARK} strokeWidth="4.2" strokeLinecap="round" />
        </g>
      );
    case "smile":
      return (
        <g>
          <path d="M89 115 q8 -10 16 0" stroke={INK} strokeWidth="3.6" fill="none" strokeLinecap="round" />
          <path d="M135 115 q8 -10 16 0" stroke={INK} strokeWidth="3.6" fill="none" strokeLinecap="round" />
          <path d="M84 94 q13 -7 27 -2" stroke={HAIR_DARK} strokeWidth="3.4" fill="none" strokeLinecap="round" />
          <path d="M129 92 q13 -5 27 2" stroke={HAIR_DARK} strokeWidth="3.4" fill="none" strokeLinecap="round" />
        </g>
      );
    default:
      return (
        <g>
          {pupil(97)}
          {pupil(143)}
          <path d="M84 94 q13 -5 27 -1" stroke={HAIR_DARK} strokeWidth="3.4" fill="none" strokeLinecap="round" />
          <path d="M129 93 q13 -4 27 1" stroke={HAIR_DARK} strokeWidth="3.4" fill="none" strokeLinecap="round" />
        </g>
      );
  }
}

function Mouth({ mood, talking }: { mood: Mood; talking: boolean }) {
  // While she's talking the mouth opens and shuts; otherwise it's the resting expression.
  if (talking) {
    const w = mood === "outraged" ? 15 : 11;
    return (
      <g>
        <ellipse className="k-talk" cx="120" cy="150" rx={w} ry={mood === "outraged" ? 11 : 8} fill="#7a1f1a" />
        <ellipse className="k-talk" cx="120" cy="154" rx={w * 0.55} ry={3} fill="#e0605a" />
      </g>
    );
  }
  switch (mood) {
    case "unimpressed":
      return <path d="M107 152 q13 -5 26 -1 l4 -3" stroke="#8a3a30" strokeWidth="3.6" fill="none" strokeLinecap="round" />;
    case "outraged":
      return (
        <g>
          <path d="M104 156 q16 -18 32 0 q-16 5 -32 0z" fill="#7a1f1a" />
          <path d="M108 154 q12 -6 24 0" stroke="#fff" strokeWidth="3" fill="none" />
        </g>
      );
    case "smile":
      return (
        <g>
          <path d="M102 146 q18 20 36 0" stroke="#8a3a30" strokeWidth="3.6" fill="#fff" strokeLinejoin="round" />
        </g>
      );
    default:
      return <path d="M109 151 h22" stroke="#8a3a30" strokeWidth="3.6" strokeLinecap="round" />;
  }
}
