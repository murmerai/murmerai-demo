import type { Command, Response } from '../../../packages/protocol/src/index.ts';
import { createSession } from './session.ts';

/** Some file viewers reject module workers. Replay only commands queued before
 * the very first response. Restarting mid-mission would silently lose state. */
export function connect(url: string, receive: (event: Response) => void): (command: Command) => void {
  let pending: Command[] | null = [];
  let worker: Worker | undefined;
  let local: ((command: Command) => void) | undefined;

  function fallback(): void {
    worker?.terminate();
    worker = undefined;
    if (!pending) {
      receive({ type: 'error', message: 'The simulation worker stopped. Reload to start a new run.' });
      return;
    }
    local = createSession(event => receive(structuredClone(event)));
    for (const command of pending) local(command);
    pending = null;
  }

  try {
    worker = new Worker(url, { type: 'module' });
    worker.onmessage = (message: MessageEvent<Response>) => {
      pending = null;
      receive(message.data);
    };
    worker.onerror = event => {
      event.preventDefault();
      fallback();
    };
  } catch {
    fallback();
  }

  return command => {
    if (local) local(command);
    else {
      pending?.push(command);
      worker?.postMessage(command);
    }
  };
}
