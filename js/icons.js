// Small line icons, one per asset class. Drawn here so that there are no image files or packages.
const PATHS = {
  stocks: 'M4 20V13M10 20V9M16 20V12M3 8l6-4 5 3 7-5M17 2h4v4',
  mf: 'M3 10h18l-2 10H5zM7 10l4-7M17 10l-4-7M9 14v2M15 14v2',
  gold: 'M8 11l1.5-5h5L16 11zM2 20l1.5-5h6L11 20zM13 20l1.5-5h6L22 20z',
  bitcoin: 'M7 5h7a3.5 3.5 0 010 7H7zM7 12h8a3.5 3.5 0 010 7H7zM5 5h2M5 19h2M10 2v3M14 2v3M10 19v3M14 19v3',
};

export function icon(cls) {
  const make = (name, attrs) => {
    const el = document.createElementNS('http://www.w3.org/2000/svg', name);
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
    return el;
  };
  const svg = make('svg', { viewBox: '0 0 24 24', class: 'icon', 'aria-hidden': 'true' });
  svg.append(make('path', { d: PATHS[cls] ?? '' }));
  return svg;
}
