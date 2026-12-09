// Signed in: a circle of light grows from the button until it fills the screen.
export default function Bloom({ from }) {
  if (!from) return null;
  const far = Math.hypot(Math.max(from.x, window.innerWidth - from.x), Math.max(from.y, window.innerHeight - from.y));
  return <div className="lg-bloom" style={{ left: from.x, top: from.y, '--s': Math.ceil((far * 2) / 40) + 1 }} aria-hidden="true" />;
}
