import { initial, rescue } from '../../../../packages/protocol/src/index.ts';
import { passingLane } from '../../../../packages/scenarios/src/index.ts';
import { compare, createMission } from '../mission.ts';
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
    const drill = { ...rescue, count: 3, total: 1, map: passingLane() };
    const lane = createMission({ ...drill, strategy: 'coordinated' });
    lane.step();
    lane.step();
    const [baseline, , scheduled] = compare(drill);
    const chapters = [
      {
        heading: 'Where should sixteen responders search?',
        line: 'The district has blocked streets and sixteen hidden survivors. This dynamic environment is partially observable. Each robot senses nearby cells (percepts), remembers them and chooses an action. The team view combines observations for the operator.',
        fact: 'Tick 24   ·   ' + m.found + ' located   ·   ' + m.carried + ' on board   ·   ' + m.safe + ' evacuated',
      },
      {
        heading: 'How does a utility-based agent choose a goal?',
        line: 'A frontier is a known street beside unexplored cells. A-12 scores each frontier. Its model-based memory supplies the map. Its utility function rewards new information and penalizes distance, recent traces and nearby crowds.',
        fact: 'A-12   ·   ' + coordinate(pick.cell, team.width) + '   ·   ' + (weight.gain * pick.gain).toFixed(2) + ' − ' +
          (weight.travel * pick.travel).toFixed(2) + ' − ' + (weight.trail * pick.trail).toFixed(2) + ' − ' +
          (weight.crowd * pick.crowd).toFixed(2) + ' = ' + pick.utility.toFixed(2),
      },
      {
        heading: 'How does the swarm coordinate?',
        line: 'Stigmergy means coordination through the environment. Movement leaves a local trace that fades by 12% each tick. Blue links show who can relay a pickup report within twelve cells. A report shares a location, while each agent keeps its own map.',
        fact: 'Tick ' + call.tick + '   ·   ' + robotName(call.agent!) + ' to ' + robotName(call.peer!) +
          '   ·   ' + call.detail + ' at ' + coordinate(call.cell, team.width),
      },
      {
        heading: 'A* and BFS reach the same goal',
        line: 'In the survey example, A-13 moves from (36, 20) to ' + goal + '. Each cardinal step costs one. BFS searches by depth. A* uses f = g + h. The path cost g counts moves. The heuristic h adds horizontal and vertical distance to the goal. Drag to compare expansions.',
        fact: 'Cost ' + route.astar.cost + ' for both   ·   A* expanded ' + route.astar.expanded.length +
          ' cells   ·   BFS expanded ' + route.bfs.expanded.length,
      },
      {
        heading: 'State transitions and the goal test',
        line: 'Initially all robots are empty. Detection, pickup and delivery change a survivor’s state from hidden to waiting to on board to safe. The mission succeeds when everyone is safe.',
        fact: 'Amber responders carry passengers. Mint responders search for the next person.',
      },
      {
        heading: 'Deadlock or livelock?',
        line: 'In deadlock, robots wait on each other. In livelock, they keep moving without making progress. Here A-03 gives way in a side bay. Robots choose goals locally and a shared scheduler reserves cells for five ticks.',
        fact: 'Passing Lane · Swarm made ' + baseline.samples.at(-1)!.moves + ' moves in 100 ticks with no delivery. Coordinated delivered at tick ' + scheduled.samples.at(-1)!.tick + '.',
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
        display.render(chapter === 5 ? lane.snapshot(2) : chapter === 4 ? response.snapshot(12) : team,
          chapter === 1 ? 'private' : chapter === 2 ? 'radio' : chapter === 5 ? 'traffic' : 'team');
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
