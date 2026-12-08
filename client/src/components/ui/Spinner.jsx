export default function Spinner({ fullPage = false }) {
  return (
    <div style={fullPage ? { minHeight: '100vh', background: 'var(--bg)', display: 'grid', placeItems: 'center' } : { display: 'grid', placeItems: 'center', padding: 56 }}>
      <div className="spin" />
    </div>
  );
}
