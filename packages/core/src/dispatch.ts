
import { search } from '../../search/src/index.ts';
import type { Decision, Perception, Robot, Scenario } from './model.ts';
import { navigation, type Memory } from './perception.ts';
import { markLane } from './world.ts';

/** A control-room task can override autonomous exploration. It only supplies
 * the corridor to a reported pickup, never a hidden target or trace. */
export function intervention(
  robot: Robot, world: Scenario, memory: Memory, view: Perception,
): Decision | null {
  if (robot.service) {
    return { purpose: robot.service.kind, goal: null, utility: null, route: { path: [], cost: null, expanded: [] } };
  }
  const goal = robot.assignment;
  if (goal === null) return null;
  const problem = navigation(view, goal);
  let route = search(problem, view.planner);
  if (route.cost === null && !view.occupied.has(goal)) {
    markLane(world, memory, robot.at, goal, view.occupied);
    route = search(problem, view.planner);
  }
  return { purpose: 'assigned', goal, utility: null, route };
}
