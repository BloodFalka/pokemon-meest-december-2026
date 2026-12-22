const paths = {
  cards: 'M7 4H5a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h10m-4-3h7a2 2 0 0 0 2-2V4a2 2 0 0 0-2-2h-7a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2Zm2-8 2-3 2 3-2 3-2-3Z',
  sets: 'M4.5 2.75h15l-1.1 3.6v11.3l1.1 3.6h-15l1.1-3.6V6.35l-1.1-3.6Zm1.1 3.6h12.8M5.6 17.65h12.8M8.75 12a3.25 3.25 0 1 0 6.5 0 3.25 3.25 0 0 0-6.5 0Zm0 0h2m2.5 0h2m-3.25-.4v.8',
};

export function CatalogIcon({page}: {page: keyof typeof paths}) {
  return <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.65"
    strokeLinecap="round" strokeLinejoin="round"><path d={paths[page]} /></svg>;
}
