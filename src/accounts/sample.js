// Sirf dekhne ke liye FAKE data. orderId "SAMPLE-" se shuru hota hai, taaki baad me sirf ye hata sakein.
const COLORS = ['Black', 'Brown', 'Blue', 'Beige', 'Grey'];
const SIZES = ['S', 'M', 'L', 'XL', '2XL', '3XL', '4XL'];

function rng(seed) {
  return () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function makeSampleOrders(today = new Date(), n = 400) {
  const r = rng(42);
  const pick = (a) => a[Math.floor(r() * a.length)];
  const out = [];
  for (let i = 0; i < n; i++) {
    const d = new Date(today);
    d.setDate(d.getDate() - Math.floor(r() * 45));
    const date = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const platform = r() < 0.55 ? 'meesho' : 'flipkart';
    const sku = r() < 0.2 ? `Khadi Cotton White ${pick(SIZES)}` : `Lycra Palazzo ${pick(COLORS)} ${pick(SIZES)}`;
    const x = r();
    const status = x < 0.68 ? 'delivered' : x < 0.78 ? 'returned' : x < 0.86 ? 'rto' : x < 0.9 ? 'cancelled' : 'pending';
    const amount = 350 + Math.floor(r() * 200);
    const o = { key: `${platform}|SAMPLE-${i}`, platform, orderId: `SAMPLE-${i}`, date, sku, qty: 1, status, amount };
    if (status === 'delivered') o.settlement = Math.round(amount * 0.82);
    if (status === 'returned' || status === 'rto') o.settlement = -Math.round(amount * 0.08);
    out.push(o);
  }
  return out;
}
