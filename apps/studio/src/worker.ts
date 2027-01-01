import type { Command } from '../../../packages/protocol/src/index.ts';
import { createSession } from './session.ts';

const dispatch = createSession(event => self.postMessage(event));
self.onmessage = (message: MessageEvent<Command>) => dispatch(message.data);
