import type { Snapshot } from '../../../../packages/core/src/index.ts';
import { button, coordinate, element, robotName } from './format.ts';

export function explain(frame: Snapshot): void {
  const { focus, rules, robots, width } = frame;
  const { decision, id, contacts } = focus;
  const w = rules.weights;
  const current = robots[id];
  const plan = frame.traffic.find(p => p.id === id);
  const state = !current.active ? 'Offline' : decision ? ({
    boarding: 'Boarding', handoff: 'Clinic handoff', assigned: 'Priority pickup',
    collect: 'Approaching pickup', return: 'Carrying to clinic', explore: 'Exploring', yield: 'Clearing a lane', wait: 'Waiting',
  } as const)[decision.purpose ?? 'wait'] : 'Mission stopped';
  element('purpose').textContent = plan && !current.service && current.cargo !== null ? 'Carrying to clinic' : state;
  element('decision-agent').textContent = robotName(id) + ' / ' + state;
  const rows = decision?.candidates ?? [];
  const copy = !current.active ? 'This agent is offline. Select a live responder to inspect its decisions.'
    : !decision ? 'Scrub Replay back one tick to inspect the final approach.'
    : current.service ? 'The responder is stopped for a passenger transfer. It can leave at tick ' + current.service.end + '.'
    : plan && current.cargo !== null ? 'Delivering the passenger takes priority. The traffic planner schedules the approach.'
    : plan && decision.purpose === 'wait' ? 'The local route is blocked or idle. The traffic planner checks for a shared way through.'
    : decision.purpose === 'assigned' ? 'Dispatch supplied a route to this confirmed pickup. The local planner avoids nearby traffic. Release the order to restore autonomous search.'
    : decision.purpose === 'return' ? 'A passenger is on board. The nearest reachable clinic entrance takes priority over exploration.'
    : decision.purpose === 'collect' ? 'A reported survivor is reachable on this private map. The agent checks nearby reports first.'
    : decision.purpose === 'yield' ? 'The agent is clearing a blocked lane to let nearby traffic through.'
    : decision.purpose === 'wait' ? 'No reachable frontier or pickup. Change a road or dispatch help.'
    : 'The agent takes the highest-ranked reachable frontier. Each score adds expected information and subtracts movement, traces and crowding.';
  const summary = document.createElement('p');
  summary.textContent = copy + (frame.base !== null ? ' Open reports in memory: ' + contacts.length + '.' : '');
  element('factors').replaceChildren(summary);
  if (plan) {
    const detail = document.createElement('p');
    const peer = plan.peer === undefined ? 'another responder' : robotName(plan.peer);
    const reason = {
      clear: 'No conflicting reservations.',
      wait: 'Waiting for ' + peer + ' to clear the next slot.',
      blocked: 'No progress in this five-tick plan. If this persists, open a side street.',
      yield: 'Moving aside for ' + peer + '.',
      hold: 'Keeping the lane open for ' + peer + '.',
      detour: 'Adjusted the schedule to avoid ' + peer + '.',
    }[plan.mode];
    detail.textContent = (plan.cycle ? 'Wait cycle detected. ' : '') + (plan.looping ? 'Repeated moves. ' : '') +
      reason + ' Next five ticks · ' + plan.path.slice(1).map((cell, i) =>
        cell === plan.path[i] ? 'Wait' : coordinate(cell, width)).join(' → ');
    element('factors').append(detail);
  }
  const list = element('candidates');
  list.replaceChildren();
  if (rows.length) {
    const table = document.createElement('table');
    const head = table.createTHead().insertRow();
    for (const label of ['Goal', 'Gain', 'Distance', 'Trace', 'Crowd', 'Score']) {
      const th = document.createElement('th');
      th.textContent = label;
      head.append(th);
    }
    const body = table.createTBody();
    for (const candidate of rows) {
      const { cell, gain, travel, trail, crowd, utility, blocked } = candidate;
      const row = body.insertRow();
      if (cell === decision?.goal) row.className = 'selected';
      const values = [coordinate(cell, width), '+' + (w.gain * gain).toFixed(2),
        '−' + (w.travel * travel).toFixed(2), '−' + (w.trail * trail).toFixed(2),
        '−' + (w.crowd * crowd).toFixed(2), blocked ? 'Blocked' : utility.toFixed(2)];
      for (const v of values) row.insertCell().textContent = v;
    }
    list.append(table);
  } else if (!plan && decision?.route.path.length) {
    const path = document.createElement('p');
    path.textContent = 'Route · ' + decision.route.path.slice(0, 8).map(c => coordinate(c, width)).join(' · ') +
      (decision.route.path.length > 8 ? ' …' : '');
    list.append(path);
  }
  button('why').onclick = () => {
    const modal = element<HTMLDialogElement>('reason');
    const detail = element('explain');
    detail.replaceChildren(...[...element('factors').childNodes, ...list.childNodes].map(n => n.cloneNode(true)));
    modal.showModal();
  };
}

const feedKeys = new WeakMap<HTMLElement, string>();

export function network(frame: Snapshot, cooperative: boolean): void {
  const { links, rules, metrics, events, width } = frame;
  const count = links.filter(pair => pair.includes(frame.focus.id)).length;
  element('network').textContent = !cooperative ? 'Independent search · No peer messages or trail avoidance.'
    : frame.base === null ? 'Survey · Coordination uses local traces and nearby agents.'
    : !rules.radio ? 'Radio off · Responders still sense nearby traces.'
    : rules.radio + ' cells · ' + count + ' peers in range of ' + robotName(frame.focus.id) +
      ' · ' + metrics.messages + ' updates exchanged';
  const feed = element('feed');
  const entries = events.slice(0, 20);
  const key = JSON.stringify([width, entries]);
  if (feedKeys.get(feed) === key) return;
  feedKeys.set(feed, key);
  feed.replaceChildren(...entries.map(event => {
    const item = document.createElement('li');
    const badge = document.createElement('span');
    badge.textContent = 'T' + String(event.tick).padStart(3, '0');
    const from = event.agent === null ? 'Control' : robotName(event.agent);
    const peer = event.peer === undefined ? '' : ' to ' + robotName(event.peer);
    const location = event.cell === -1 ? '' : ' ' + coordinate(event.cell, width);
    const line = document.createElement('span');
    line.textContent = from + peer + ' · ' + event.detail + location;
    item.className = event.kind;
    item.append(badge, line);
    return item;
  }));
  if (!feed.childElementCount) feed.textContent = 'Waiting for the first field report.';
}
