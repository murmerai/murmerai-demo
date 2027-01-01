
import { overpass, type Bounds, type Drawing } from './vector.ts';

/** A user-initiated neighborhood query. Neither file contents, marker
 * coordinates nor the entire imported boundary leave the device. */
export function districtBounds(lat: number, lon: number, km: number): Bounds {
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 85 ||
      Math.abs(lon) >= 179.7 || ![0.5, 1, 2, 4].includes(km)) {
    throw new Error('Choose a neighborhood with valid latitude and longitude');
  }
  const dy = km / 222.64;
  const dx = dy / Math.cos(lat * Math.PI / 180);
  return { left: lon - dx, right: lon + dx, top: lat + dy, bottom: lat - dy };
}

export async function fetchStreets(area: Bounds, signal: AbortSignal): Promise<Drawing> {
  const box = [area.bottom, area.left, area.top, area.right].map(n => n.toFixed(6)).join(',');
  const data = '[out:json][timeout:18];way["highway"~"^(motorway|trunk|primary|secondary|' +
    'tertiary|unclassified|residential|living_street|service|road|track)(_link)?$"](' + box + ');out geom;';
  const response = await fetch('https://overpass-api.de/api/interpreter', {
    method: 'POST', body: new URLSearchParams({ data }), signal, credentials: 'omit', referrerPolicy: 'no-referrer',
  });
  if (!response.ok || !response.body) throw new Error('Street service unavailable. Import a local street file instead.');
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let text = '', bytes = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    bytes += value.byteLength;
    if (bytes > 10 * 1024 * 1024) {
      await reader.cancel();
      throw new Error('Street data exceeds 10 MB. Choose a smaller neighborhood.');
    }
    text += decoder.decode(value, { stream: true });
  }
  const drawing = overpass(JSON.parse(text + decoder.decode()));
  if (!drawing.streets.length) throw new Error('No mapped roads in this square. Pick another center or a larger area.');
  return drawing;
}
