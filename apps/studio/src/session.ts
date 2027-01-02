import { historyLimit, initial, sample, tickPeriod, type Command, type Response } from '../../../packages/protocol/src/index.ts';
import type { Edit } from '../../../packages/core/src/index.ts';
import { compare, createMission } from './mission.ts';

export function createSession(send: (event: Response) => void): (command: Command) => void {
  let config = initial;
  let mission = createMission(config);
  let focus = 0;
  let end = 0;
  let timer: number | undefined;
  const currentSample = () => sample(mission.metrics, config, mission.rules);
  let history = [currentSample()];
  const actions = new Map<number, Edit[]>();

  function stop(): void {
    clearInterval(timer);
    timer = undefined;
  }

  function publish(stream = false): void {
    if (mission.phase !== 'searching') stop();
    const snapshot = mission.snapshot(focus);
    const playing = timer !== undefined;
    // Replays, loads and pauses are self-contained. During playback the
    // receiver already owns the older samples, including the CSV window.
    if (stream && playing) send({ type: 'frame', snapshot, playing, history: history.slice(-1), delta: true, end });
    else send({ type: 'frame', snapshot, playing, history, end });
  }

  function recordedEdits(): void {
    for (const edit of actions.get(mission.metrics.tick) ?? []) mission.edit(edit);
    history[history.length - 1] = currentSample();
  }

  function advance(): void {
    if (mission.phase !== 'searching') return;
    mission.step();
    history.push(currentSample());
    if (history.length > historyLimit) history.shift();
    end = Math.max(end, mission.metrics.tick);
    recordedEdits();
  }

  function change(edit: Edit): void {
    const { tick } = mission.metrics;
    mission.edit(edit);
    // An edit in the past branches the replay. Merely seeking leaves future commands intact.
    for (const key of actions.keys()) if (key > tick) actions.delete(key);
    actions.set(tick, [...(actions.get(tick) ?? []), edit]);
    end = tick;
    history[history.length - 1] = currentSample();
  }

  function dispatch(command: Command): void {
    switch (command.type) {
      case 'load':
        stop();
        mission = createMission(command.config);
        config = command.config;
        actions.clear();
        end = 0;
        history = [currentSample()];
        focus = Math.min(config.count - 1, 12);
        for (let i = 0; i < command.preview && mission.phase === 'searching'; i++) advance();
        break;
      case 'seek': {
        stop();
        const target = Math.max(0, Math.min(command.tick, end));
        if (target < mission.metrics.tick) {
          mission = createMission(config);
          history = [currentSample()];
          recordedEdits();
        }
        while (mission.metrics.tick < target && mission.phase === 'searching') advance();
        focus = Math.min(mission.snapshot().robots.length - 1, focus);
        break;
      }
      case 'edit': change(command.edit); break;
      case 'step': stop(); advance(); break;
      case 'play':
        stop();
        timer = setInterval(() => {
          safely(() => { advance(); publish(true); });
        }, tickPeriod(command.speed));
        break;
      case 'pause': stop(); break;
      case 'focus': focus = command.id; break;
      case 'disable': change({ kind: 'half' }); break;
      case 'compare':
        stop();
        publish();
        send({ type: 'comparison', config: command.config, trials: compare(command.config, 100, true),
          start: createMission(command.config).snapshot() });
        return;
      default:
        command satisfies never;
        throw new Error('Unrecognized command');
    }
    publish(timer !== undefined);
  }

  function safely(task: () => void): void {
    try {
      task();
    } catch (error) {
      if (error instanceof RangeError) {
        send({ type: 'notice', message: error.message });
        return;
      }
      stop();
      send({ type: 'error', message: error instanceof Error ? error.message : 'Simulation failed' });
    }
  }
  return command => safely(() => dispatch(command));
}
