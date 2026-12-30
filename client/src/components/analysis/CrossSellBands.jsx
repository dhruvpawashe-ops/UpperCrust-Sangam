// Cross-sell by client size: share of profiled clients holding each product, per AUM band. Low cells in the big bands
// are the richest cross-sell gaps.
import Spinner from '../ui/Spinner';
import HeatGrid from '../ui/HeatGrid';
import { ChartCard } from '../ui/Charts';
import { api } from '../../lib/api';
import { useApi } from '../../lib/useApi';
import { pct } from '../../lib/formatters';

export default function CrossSellBands() {
  const { data: d } = useApi(() => api.get('/api/crosssell/bands'), []);
  if (!d) return <Spinner />;
  if (!d.cells.length) return null;
  const at = (code, band) => d.cells.find((c) => c.code === code && c.band === band);
  return (
    <ChartCard title="Who holds what, by client size" sub="% of profiled clients in each AUM band who hold the product. Pale cells in the big bands are the gaps worth chasing; — means nobody in that band was asked." height="auto">
      <HeatGrid rows={d.products.map((p) => [p.code, p.name])} cols={d.bands.map((b) => [b, b])} hue={150}
        value={(code, band) => at(code, band)?.pct ?? null} format={(v) => pct(v, 0)} empty="—" showZero />
    </ChartCard>
  );
}
