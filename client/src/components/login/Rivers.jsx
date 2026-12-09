// Two streams — sky (trust) and marigold (service) — draw in from the edges and meet just above the sign-in card;
// one stream flows on behind it. Points of light keep travelling along them. Drawn in screen pixels from the card's
// position, so the meeting point sits above the logo on every screen size.
import { useEffect, useId, useState } from 'react';

function shape(stage, card) {
  if (!stage || !card) return null;
  const W = stage.clientWidth; const H = stage.clientHeight;
  const cx = card.offsetLeft + card.offsetWidth / 2;
  const top = card.offsetTop; const bottom = top + card.offsetHeight;
  const my = Math.max(26, top - 44);
  const reach = Math.min(W * 0.32, 360);
  return {
    W, H, mx: cx, my,
    r1: `M -20 ${Math.max(8, my - 70)} C ${W * 0.22} ${my - 90}, ${cx - reach} ${my + 6}, ${cx} ${my}`,
    r2: `M ${W + 20} ${Math.max(8, my - 54)} C ${W * 0.78} ${my - 96}, ${cx + reach} ${my + 6}, ${cx} ${my}`,
    r3: `M ${cx} ${my} C ${cx - 40} ${top + (bottom - top) * 0.45}, ${cx + card.offsetWidth * 0.75} ${bottom - 40}, ${cx + card.offsetWidth * 0.35} ${Math.max(H, bottom) + 30}`,
  };
}

export default function Rivers({ stageRef, cardRef, focus, busy }) {
  const id = useId().replace(/:/g, '');
  const [g, setG] = useState(null);
  useEffect(() => {
    const measure = () => setG(shape(stageRef.current, cardRef.current));
    measure();
    const ro = new ResizeObserver(measure);
    if (stageRef.current) ro.observe(stageRef.current);
    if (cardRef.current) ro.observe(cardRef.current);
    return () => ro.disconnect();
  }, [stageRef, cardRef]);
  if (!g) return null;
  const spark = (path, cls, r, dur, begin) => (
    <circle className={`spark ${cls}`} r={r}>
      <animateMotion dur={`${dur}s`} begin={`${begin}s`} repeatCount="indefinite"><mpath href={`#${id}${path}`} /></animateMotion>
    </circle>
  );
  return (
    <svg className={`lg-rivers${focus ? ` f-${focus}` : ''}`} width={g.W} height={g.H} viewBox={`0 0 ${g.W} ${g.H}`} aria-hidden="true">
      <path id={`${id}a`} className="rv r1" pathLength="1" d={g.r1} />
      <path id={`${id}b`} className="rv r2" pathLength="1" d={g.r2} />
      <path id={`${id}c`} className="rv r3" pathLength="1" d={g.r3} />
      {spark('a', 's1', 3, busy ? 1.2 : 3.4, 2.2)}
      {spark('a', 's1', 2.4, busy ? 1.2 : 3.4, 3.9)}
      {spark('b', 's2', 3, busy ? 1.3 : 3.8, 2.6)}
      {spark('b', 's2', 2.4, busy ? 1.3 : 3.8, 4.5)}
      {spark('c', 's3', 3.4, busy ? 1.6 : 5, 3.0)}
      {spark('c', 's3', 3.4, busy ? 1.6 : 5, 5.5)}
      <circle className="ripple" cx={g.mx} cy={g.my} r="5" />
      <circle className="meet" cx={g.mx} cy={g.my} r="5" />
    </svg>
  );
}
