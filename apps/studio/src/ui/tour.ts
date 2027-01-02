import { initial, rescue } from '../../../../packages/protocol/src/index.ts';
import { createMission } from '../mission.ts';
import { MapView } from '../render/map.ts';
import { traceLength, traceSvg } from '../render/trace.ts';
import { button, coordinate, element, input, robotName } from './format.ts';

/** A separate pair of missions lets a presenter walk the class through a known case
 * without destroying the operator's edits or moving the replay cursor. */
export function presentation(pause: () => void): void {
  const dialog = element<HTMLDialogElement>('presentation');
  const canvas = element<HTMLCanvasElement>('tour-map');
  const display = new MapView(canvas);
  const stage = element('tour-trace');
  const step = input('tour-step');
  let chapter = 0;
  let render: () => void;
  function open() {
    pause();
    chapter = 0;
    const search = createMission(initial);
    const response = createMission(rescue);
    for (let i = 0; i < 24; i++) {
      search.step();
      response.step();
    }
    const survey = search.snapshot(12);
    const team = response.snapshot(11);
    const route = survey.focus.comparison!;
    const goal = coordinate(survey.focus.decision!.goal!, survey.width);
    const { metrics: m, rules, events } = team;
    const call = events.find(e => e.kind === 'radio')!;
    const pick = team.focus.decision!.candidates!.find(row => row.cell === team.focus.decision!.goal)!;
    const weight = rules.weights;
    const chapters = [
      {
        heading: 'Where should sixteen responders search?',
        line: 'The district has blocked streets and sixteen hidden survivors. Each robot senses nearby streets and remembers what it sees. The team view combines observations for the operator.',
        fact: 'Tick 24   ·   ' + m.found + ' located   ·   ' + m.carried + ' on board   ·   ' + m.safe + ' evacuated',
      },
      {
        heading: 'A robot ranks the edge of its map',
        line: 'A-12 scores known streets beside unknown cells. Its model-based memory supplies the map. Its utility function rewards new information and penalizes distance, recent traces and nearby crowds.',
        fact: 'A-12   ·   ' + coordinate(pick.cell, team.width) + '   ·   ' + (weight.gain * pick.gain).toFixed(2) + ' − ' +
          (weight.travel * pick.travel).toFixed(2) + ' − ' + (weight.trail * pick.trail).toFixed(2) + ' − ' +
          (weight.crowd * pick.crowd).toFixed(2) + ' = ' + pick.utility.toFixed(2),
      },
      {
        heading: 'How does the swarm coordinate?',
        line: 'Recent movement leaves a local trace that fades by 12% each tick. Blue links show who can relay a pickup report within twelve cells. A report shares a location, while each agent keeps its own map.',
        fact: 'Tick ' + call.tick + '   ·   ' + robotName(call.agent!) + ' to ' + robotName(call.peer!) +
          '   ·   ' + call.detail + ' at ' + coordinate(call.cell, team.width),
      },
      {
        heading: 'A* and BFS reach the same goal',
        line: 'In the survey example, A-13 moves from (36, 20) to ' + goal + '. Each cardinal step costs one. BFS searches by depth. A* adds Manhattan distance to the cost so far. Drag to compare expansions.',
        fact: 'Cost ' + route.astar.cost + ' for both   ·   A* expanded ' + route.astar.expanded.length +
          ' cells   ·   BFS expanded ' + route.bfs.expanded.length,
      },
      {
        heading: 'A sighting starts a rescue',
        line: 'An agent must enter the survivor’s cell, then carry one passenger back to the blue clinic or a neighboring street. If the carrier fails, dispatch sends a new pickup request at the last position.',
        fact: 'Amber responders carry passengers. Mint responders search for the next person.',
      },
      {
        heading: 'Did cooperation help?',
        line: 'In ten paired survey maps with a 100-tick budget, the swarm located everyone eight times. Independent teams did so six times. The small sample leaves room for other outcomes. Try the same comparison in Experiments.',
        fact: 'Survey study   ·   Seeds 1–10   ·   16 agents   ·   A*   ·   Three-cell sensors',
      },
    ];
    dialog.showModal();
    step.max = String(traceLength(survey));
    step.value = step.max;
    step.oninput = () => { stage.innerHTML = traceSvg(survey, step.valueAsNumber); };
    render = () => {
      const page = chapters[chapter];
      element('tour-page').textContent = 'AIE111   /   ' + (chapter + 1) + ' of ' + chapters.length;
      element('tour-heading').textContent = page.heading;
      element('tour-copy').textContent = page.line;
      element('tour-fact').textContent = page.fact;
      button('tour-back').disabled = chapter === 0;
      button('tour-next').textContent = chapter === chapters.length - 1 ? 'Return to Studio' : 'Next';
      stage.hidden = step.hidden = chapter !== 3;
      canvas.hidden = chapter === 3;
      if (chapter === 3) stage.innerHTML = traceSvg(survey, step.valueAsNumber);
      else {
        display.orient(chapter === 0 || chapter === 4);
        display.render(chapter === 4 ? response.snapshot(12) : team,
          chapter === 1 ? 'private' : chapter === 2 ? 'radio' : chapter === 5 ? 'scent' : 'team');
      }
      dialog.scrollTop = 0;
    };
    render();
  }
  button('present').onclick = open;
  button('tour-next').onclick = () => {
    if (chapter === 5) dialog.close();
    else { chapter++; render(); }
  };
  button('tour-back').onclick = () => { if (chapter) { chapter--; render(); } };
  dialog.onkeydown = event => {
    if (event.target === step) return;
    if (event.key === 'ArrowRight') button('tour-next').click();
    if (event.key === 'ArrowLeft') button('tour-back').click();
  };
}
