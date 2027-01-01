import { initial, sample, type Command, type Response } from '../../../packages/protocol/src/index.ts';
import { compare, createMission } from './mission.ts';

export function createSession(send: (event: Response) => void): (command: Command) => void {
  let mission = createMission(initial);
  let focus = 0;
  let timer: number | undefined;
  let history = [sample(mission.metrics)];

  function stop(): void {
    clearInterval(timer);
    timer = undefined;
  }

  function publish(): void {
    if (mission.phase !== 'searching') stop();
    send({ type: 'frame', snapshot: mission.snapshot(focus), playing: timer !== undefined, history });
  }

  function advance(): void {
    if (mission.phase !== 'searching') return;
    mission.step();
    history.push(sample(mission.metrics));
  }

  function dispatch(command: Command): void {
    switch (command.type) {
      case 'load':
        stop();
        mission = createMission(command.config);
        history = [sample(mission.metrics)];
        focus = Math.min(command.config.count - 1, 12);
        for (let i = 0; i < command.preview && mission.phase === 'searching'; i++) advance();
        break;
      case 'step':
        stop();
        advance();
        break;
      case 'play':
        stop();
        timer = setInterval(() => {
          safely(() => { advance(); publish(); });
        }, 200 / command.speed);
        break;
      case 'pause':
        stop();
        break;
      case 'focus':
        focus = command.id;
        break;
      case 'disable':
        mission.disable(0.5);
        history[history.length - 1] = sample(mission.metrics);
        break;
      case 'compare':
        stop();
        publish();
        send({ type: 'comparison', config: command.config, trials: compare(command.config) });
        return;
      default:
        command satisfies never;
        throw new Error('Unrecognized command');
    }
    publish();
  }

  function safely(task: () => void): void {
    try {
      task();
    } catch (error) {
      stop();
      send({ type: 'error', message: error instanceof Error ? error.message : 'Simulation failed' });
    }
  }

  return command => safely(() => dispatch(command));
}
