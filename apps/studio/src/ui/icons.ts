const shapes = {
  follow: '<path d="M9 3H4a1 1 0 0 0-1 1v5M15 3h5a1 1 0 0 1 1 1v5M3 15v5a1 1 0 0 0 1 1h5m6 0h5a1 1 0 0 0 1-1v-5"/><path d="m15.5 7-1 9-3-3-4-1z"/>',
  radio: '<circle cx="12" cy="12" r="2"/><path d="M8 7a6.5 6.5 0 0 0 0 10M16 7a6.5 6.5 0 0 1 0 10M5 4a11 11 0 0 0 0 16M19 4a11 11 0 0 1 0 16"/>',
  sound: '<path d="M3 9h4l5-5v16l-5-5H3zM16 8a6 6 0 0 1 0 8M19 5a10 10 0 0 1 0 14"/>',
  globe: '<circle cx="12" cy="12" r="9"/><ellipse cx="12" cy="12" rx="4" ry="9"/><path d="M3 12h18"/>',
  cursor: '<path d="m4 3 5 17 3-7 7-3zM12 13l7 7"/>',
  block: '<path d="M3 7l9-5 9 5v10l-9 5-9-5zM3 7l9 5 9-5M12 12v10"/>',
  erase: '<path d="m3 14 11-11 7 7-10 10H8zM7 10l8 7M9 20h12"/>',
  clinic: '<rect x="3" y="3" width="18" height="18" rx="4"/><path d="M7 12h10m-5-5v10" stroke-width="2.7"/>',
  lift: '<path d="M3 15v5h18v-5M12 16V3M7 8l5-5 5 5"/>',
  orbit: '<ellipse cx="12" cy="12" rx="10" ry="5"/><path d="M12 2v20M18 5l3 3-4 1"/>',
  map: '<path d="M3 5l6-2 6 2 6-2v16l-6 2-6-2-6 2zM9 3v16m6-14v16"/>',
  chart: '<path d="M3 3v18h18M6 15l5-6 4 3 6-8"/>',
  book: '<path d="M12 6C9 3 5 3 2 4v15q6-2 10 1 4-3 10-1V4Q16 2 12 6v14"/>',
  download: '<path d="M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5"/>',
  radar: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><path d="m12 12 8-8"/>',
  reset: '<path d="M3 5v6h6M3 11a9 9 0 1 1 2 7"/>',
  step: '<path d="M5 4v16l11-8zM19 4v16"/>',
  down: '<path d="m6 9 6 6 6-6"/>',
  play: '<path fill="currentColor" stroke="none" d="M5 3a1 1 0 0 1 1.5-.85L21 11a1.2 1.2 0 0 1 0 2L6.5 21.85A1 1 0 0 1 5 21z"/>',
  pause: '<path stroke-width="4.5" d="M7.5 5v14m9-14v14"/>',
  layers: '<path d="m12 3 10 5-10 5L2 8zM2 12l10 5 10-5M2 16l10 5 10-5"/>',
  timer: '<circle cx="12" cy="14" r="8"/><path d="M12 10v4l3 1M10 2h4m-2 0v3m6 3 2-2"/>',
  expand: '<path d="M3 9V3h6m6 0h6v6M3 15v6h6m6 0h6v-6"/>',
  close: '<path d="m5 5 14 14M5 19 19 5"/>',
  agent: '<path fill="currentColor" stroke="none" d="M21 2 14 22l-3.4-9L2 9.5Z"/>',
  target: '<circle cx="12" cy="12" r="9"/><path d="M8 12h8M12 8v8" stroke-width="2.4"/>',
  moves: '<path d="M6 16v-5q0-7 7-7h6m-4-3 4 3-4 4M11 19h9m-3-3 3 3-3 3"/><circle cx="6" cy="19" r="3"/>',
  repeat: '<path d="M4 11V9q0-4 4-4h12l-3-3m3 3-3 3M20 13v2q0 4-4 4H4l3 3m-3-3 3-3"/>',
  pulse: '<path d="M2 12h5l3-9 4 18 3-9h5"/>',
  settings: '<path d="M3 6h4m4 0h10M3 18h10m4 0h4M3 12h10m4 0h4"/><circle cx="9" cy="6" r="2"/><circle cx="15" cy="12" r="2"/><circle cx="15" cy="18" r="2"/>',
  route: '<rect x="3" y="3" width="6" height="6" rx="1"/><rect x="15" y="15" width="6" height="6" rx="1"/><path d="M9 6h6q3 0 3 3v6M6 9v6q0 3 3 3h6"/>',
  bolt: '<path d="M14 2 4 14h7l-1 8 10-12h-7z"/>',
};

export function icon(key: keyof typeof shapes): string {
  return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + shapes[key] + '</svg>';
}

export function mountIcons(): void {
  for (const element of document.querySelectorAll<HTMLElement>('[data-icon]')) {
    element.innerHTML = icon(element.dataset.icon as keyof typeof shapes);
  }
}
