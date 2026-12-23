// Loads the static data files. Sample prices are only reachable on localhost with ?sample=1.
export async function loadData() {
  const sample = ['localhost', '127.0.0.1'].includes(location.hostname) &&
    new URLSearchParams(location.search).has('sample');
  const get = async (path) => {
    const res = await fetch(path, { cache: 'no-cache' });
    if (!res.ok) throw new Error(`Could not load ${path} (${res.status})`);
    return res.json();
  };
  const [symbols, prices] = await Promise.all([
    get('./data/symbols.json'),
    get(sample ? './data/prices.sample.json' : './data/prices.json'),
  ]);
  return { symbols, prices };
}
