
import { openWorld, type Adapter } from '../world/import.ts';
import { vectorWorld, type StreetOptions } from '../world/network.ts';
import { districtBounds, fetchStreets } from '../world/overpass.ts';
import type { Bounds, Drawing } from '../world/vector.ts';
import { button, element, input, select } from './format.ts';

export function streetLayers(refresh: () => void) {
  const status = element('road-status');
  const preview = element<HTMLCanvasElement>('preview');
  let overlay: Drawing | undefined;
  let crop: Bounds | undefined;
  let fit: ReturnType<typeof vectorWorld>['fit'] | undefined;
  let pending: AbortController | undefined;
  function cancel() {
    pending?.abort();
    pending = undefined;
    button('get-streets').disabled = false;
  }
  function reset() {
    cancel();
    overlay = crop = fit = undefined;
    status.textContent = '';
    input('road-file').value = '';
    input('latitude').value = input('longitude').value = '';
    element('layer-summary').textContent = '';
    button('whole').hidden = true;
  }
  function center(lon: number, lat: number) {
    input('latitude').value = lat.toFixed(6);
    input('longitude').value = lon.toFixed(6);
  }
  function area() {
    if (!input('latitude').value.trim() || !input('longitude').value.trim()) throw new Error('Enter the neighborhood center');
    return districtBounds(Number(input('latitude').value), Number(input('longitude').value), Number(select('km').value));
  }
  function read(reader: Adapter) {
    const size = Number(select('resolution').value);
    if (reader.kind !== 'vector') return reader.read({
      threshold: input('threshold').valueAsNumber, size, invert: input('invert').checked,
    });
    const result = vectorWorld(reader.name, reader.drawing, {
      size, overlay, crop, streetWidth: Number(select('street-width').value),
      polygons: select('polygon-role').value as StreetOptions['polygons'],
      travel: select('travel').value as StreetOptions['travel'],
    });
    fit = result.fit;
    if (!input('latitude').value) center(...fit.unproject(fit.width / 2, fit.height / 2));
    element('layer-summary').textContent = result.info;
    return result.map;
  }
  preview.onclick = e => {
    if (preview.dataset.placementTool !== 'none' || !fit || element('vector-options').hidden) return;
    const rect = preview.getBoundingClientRect();
    const scale = Math.min(rect.width / fit.width, rect.height / fit.height);
    const x = (e.clientX - rect.left - rect.width / 2) / scale + fit.width / 2;
    const y = (e.clientY - rect.top - rect.height / 2) / scale + fit.height / 2;
    if (x < 0 || y < 0 || x >= fit.width || y >= fit.height) return;
    center(...fit.unproject(x, y));
    element<HTMLDetailsElement>('osm-options').open = true;
  };
  async function load(file?: File) {
    cancel();
    const job = new AbortController();
    pending = job;
    const timeout = setTimeout(() => job.abort(), 24000);
    button('get-streets').disabled = true;
    button('apply').disabled = true;
    status.textContent = 'Reading streets…';
    try {
      const bounds = file ? undefined : area();
      const data = file ? await openWorld(file) : undefined;
      const layer = bounds ? await fetchStreets(bounds, job.signal) : data?.kind === 'vector' ? data.drawing : undefined;
      if (pending !== job) return;
      if (!layer?.streets.length) throw new Error('Choose a file containing street lines');
      overlay = layer;
      crop = bounds;
      status.textContent = file?.name ?? 'OpenStreetMap streets';
      button('whole').hidden = false;
    } catch (error) {
      if (job === pending) status.textContent = error instanceof TypeError || job.signal.aborted ?
        'Street download failed. Add a local GeoJSON or OSM layer.' : String(error);
    } finally {
      clearTimeout(timeout);
      if (pending === job) { cancel(); refresh(); }
    }
  }
  button('whole').onclick = () => { reset(); refresh(); };
  button('crop').onclick = () => {
    try {
      cancel();
      crop = area();
      button('whole').hidden = false;
      status.textContent = 'Local neighborhood';
      refresh();
    } catch (error) { status.textContent = String(error); }
  };
  button('get-streets').onclick = () => void load();
  input('road-file').onchange = () => {
    const file = input('road-file').files?.[0];
    if (file) void load(file);
  };
  return { read, reset, cancel, busy: () => !!pending };
}
