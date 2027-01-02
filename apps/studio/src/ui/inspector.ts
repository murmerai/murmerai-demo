import type { Snapshot } from '../../../../packages/core/src/index.ts';
import type { Config, Sample } from '../../../../packages/protocol/src/index.ts';
import {
  action, button, coordinate, element, formatNumber, historyPlot, percent, plannerName, robotName, select, strategyName,
} from './format.ts';
import { explain, network } from './decisions.ts';
import { icon } from './icons.ts';

function inspect(frame: Snapshot, config: Config): void {
  const { focus, robots, width } = frame;
  const robot = robots[focus.id];
  const { decision, comparison } = focus;
  const plan = frame.traffic.find(p => p.id === robot.id);
  const traffic = element('traffic-status');
  traffic.hidden = !plan;
  if (plan) {
    const label = { clear: 'Clear', wait: 'Waiting', yield: 'Giving way', hold: 'Holding bay',
      detour: 'Adjusted route', blocked: 'No safe progress' }[plan.mode];
    const peer = plan.peer === undefined ? '' : ' · ' + robotName(plan.peer);
    traffic.textContent = label + peer + ' · Priority ' + plan.priority + ' · Wait ' + plan.age;
    traffic.dataset.mode = plan.mode;
  }
  button('trace').disabled = !comparison;
  const picker = select('robot');
  if (picker.options.length !== robots.length) {
    picker.replaceChildren(...robots.map(r => new Option(robotName(r.id), String(r.id))));
  }
  picker.value = String(focus.id);
  element('position').textContent = coordinate(robot.at, width);
  element('goal').textContent = decision?.goal == null ? '—' : coordinate(decision.goal, width);
  element('action').textContent = robot.service ? (robot.service.end - frame.metrics.tick) + ' ticks left'
    : robot.active ? action(robot.at, plan?.path[1] ?? decision?.route.path[1], width) : 'Offline';
  const release = button('release');
  release.hidden = robot.assignment === null;
  element('tracked').textContent = robotName(robot.id) + '  ·  ' +
    (robot.service ? (robot.service.kind === 'boarding' ? 'Boarding' : 'Handoff') + ' · ' +
      (robot.service.end - frame.metrics.tick) + ' ticks' : !robot.active ? 'Offline' :
      plan?.mode === 'yield' ? 'Giving way' : plan?.mode === 'hold' ? 'Holding bay' :
      robot.assignment !== null ? 'Priority pickup' : robot.cargo !== null ? 'To clinic' :
      decision?.purpose === 'collect' ? 'To pickup' : decision?.purpose === 'explore' ? 'Searching' :
      decision?.purpose === 'yield' ? 'Giving way' : 'Stopped');
  element('utility').textContent = decision?.utility?.toFixed(2) ?? '—';
  element('routes').innerHTML = (['astar', 'bfs'] as const).map(key => {
    const route = comparison?.[key];
    return `<tr class="${config.planner === key ? 'selected' : ''}">
      <td>${plannerName(key)}</td><td>${route?.cost ?? '—'}</td><td>${route?.expanded.length ?? '—'}</td></tr>`;
  }).join('');
}

export function updatePanels(frame: Snapshot, config: Config, playing: boolean, series: Sample[]): void {
  const m = frame.metrics;
  const done = frame.phase !== 'searching';
  const status = element('status');
  status.classList.toggle('live', playing);
  status.textContent = frame.phase === 'blocked' ? 'Blocked' : frame.phase === 'timeout' ? 'Budget pause' : done ? 'Finished' : playing ? 'Running' : 'Paused';
  button('play').disabled = false;
  button('review').hidden = !done || !m.tick;
  button('step').disabled = done;
  button('disable').disabled = done;
  button('export').disabled = false;
  const label = frame.phase === 'timeout' ? 'Continue' : done ? 'Run again' : playing ? 'Pause' : 'Run simulation';
  if (button('play').textContent !== label) button('play').innerHTML = icon(playing ? 'pause' : 'play') + label;
  element('coverage').textContent = percent(100 * m.covered / m.accessible);
  element('history').innerHTML = historyPlot(series);
  element('found').innerHTML = `${m.found}<small> / ${m.total}</small>`;
  element('moves').textContent = formatNumber(m.moves);
  element('repeat').textContent = percent(m.moves ? m.revisits * 100 / m.moves : 0);
  element('finish').hidden = !done;
  const notice = { blocked: 'Single lane blocked · Clear a side cell or move the clinic', evacuated: 'Everyone evacuated · Add a survivor to reopen', located: 'All survivors located', offline: 'All agents offline', timeout: 'Budget reached · Continue to remove the limit', searching: '' };
  element('finish').textContent = notice[frame.phase];
  element('world-name').textContent = frame.name;
  element('mode').textContent = frame.base === null ? 'Search only' : 'Search & rescue';
  element('street-key').hidden = !frame.geography?.lines;
  element('osm-credit').hidden = !frame.geography?.osm;
  element('size').textContent = frame.width + ' × ' + frame.height;
  element('active').textContent = m.active + ' / ' + frame.robots.length;
  element('safe').textContent = m.safe + ' / ' + m.total;
  element('carried').textContent = String(m.carried);
  document.body.classList.toggle('survey', frame.base === null);
  element('configuration').textContent = [strategyName(config.strategy),
    plannerName(frame.rules.planner), 'Seed ' + frame.seed, frame.rules.limit ? frame.rules.limit + ' ticks' : 'No limit'].join(' · ');
  inspect(frame, { ...config, planner: frame.rules.planner });
  explain(frame);
  network(frame, config.strategy !== 'independent');
}
