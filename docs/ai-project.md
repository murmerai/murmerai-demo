# AIE111 · Cooperative exploration with heuristic search

This brief describes the reproducible **Course demo** and its locate-only comparison. The default **Rescue** mode extends the mission with passenger transport, local radio and operator interventions. See the [rescue state model and communication rules](rescue-studio.md#agent-and-mission-model).

## Problem and research question

In a damaged district, a search team has limited time to locate people in accessible streets. A complete map and the survivors' positions are unavailable to the robots. Several robots may waste time searching the same streets.

Murmur studies whether short-lived traces of movement and avoidance of local crowds improve discovery within a fixed time budget. A central simulator enforces the rules of the environment. Each agent chooses its own destination.

This survey measures detection only. Rescue mode also simulates transport. Neither mode makes claims about sensor accuracy in rubble or suitability for deployment.

## Intelligent agent design

The robot is a **model-based, utility-based agent**. It maintains its own map, formulates a goal and uses a search algorithm to plan a route. Its decision rule is specified explicitly. No training is required.

| PEAS component | Implementation |
| --- | --- |
| Performance | Distinct survivors located, ticks to completion, surveyed area, successful moves and repeated visits |
| Environment | Discrete 72 × 40 district with walls, free cells, hidden stationary survivors and other search agents |
| Actuators | Move north, east, south or west by one cell, or wait. The simulator deposits a signal on arrival |
| Sensors | Nearby terrain, nearby active agents and local traces. Target detections are recorded by the mission observer |

The task is partially observable, sequential, discrete and cooperative. Occupancy and traces change between ticks. The terrain is static. Other agents affect which moves succeed. Given the engine version, configuration, seed and intervention schedule, execution is deterministic.

## Four stages of problem solving

1. **Formulate a goal.** An agent ranks frontiers. A frontier is a known open cell adjacent to at least one unknown cell.
2. **Formulate the problem.** The agent constructs a unit-cost graph of the open locations it knows, excluding visibly occupied positions.
3. **Search.** The configured planner searches for a path to the highest-ranked reachable frontier. It tries the next candidate after an unreachable one.
4. **Execute.** The robot submits the first move. The environment resolves conflicting proposals, then the agent observes and plans again.

### State space

| Element | Mission level | Individual navigation problem |
| --- | --- | --- |
| Initial state | Seeded terrain, robot positions, traces and initial observations | Current agent coordinate on a frozen private map |
| State | Physical grid, private memories, positions, signals, discoveries and tick | One known, traversable coordinate $(x,y)$ |
| Actions | One proposed action per active agent | Four cardinal moves. Waiting belongs to execution |
| Transition | Resolve intents, commit moves, update the field and sense | A valid move maps $(x,y)$ to an adjacent open cell |
| Goal test | Every survivor has been detected | The current cell equals the selected frontier |
| Cost | Count all successful moves and elapsed ticks separately | Each edge costs 1. A path with $k$ edges costs $k$ |

Reaching a frontier completes a navigation subproblem. The original course preset continues until all survivors are located, the team goes offline or the 500-tick teaching budget is reached. A budget pause can be resumed. New live missions start without a limit. A robot with no reachable frontier waits. There is no guarantee that this local policy will solve every map.

### Frontier utility

For a frontier $c$, let $I(c)$ count unknown cardinal neighbors and $d(c)$ be the Manhattan distance from the robot. Let $P$ be the robot's estimated trace, $N(c)$ the cardinal neighbors and $B$ the positions of visible teammates.

$$
R(c) = P(c) + 0.5\sum_{v\in N(c)} P(v)
       + 0.45\sum_{b\in B}\max(0,4-\lVert c-b\rVert_1)
$$

$$
U_{swarm}(c)=2I(c)-0.8d(c)-3R(c)
$$

The independent policy uses $U_{independent}(c)=2I(c)-0.8d(c)$. Both policies avoid visible occupied cells. Identical utility values are resolved with a deterministic per-agent rank to avoid a shared directional bias. This version uses fixed, hand-chosen weights.

The physical trace starts at 1 on each start cell. At each movement tick it evolves according to

$$
P_{t+1}(c)=\min(3,0.88P_t(c)+D_t(c))
$$

Here $D_t(c)$ is 1 for a successful arrival and 0 otherwise. Outside sensor range the agent estimates decay since the last observation. It cannot know about new deposits there. Indirect coordination through the environment is called **stigmergy**.

### Search algorithm

[The search module](../packages/search/src/index.ts) implements BFS with a FIFO queue and A* with a binary min-heap. A* ranks cells by

$$
f(n)=g(n)+h(n),\qquad h(n)=|x_n-x_g|+|y_n-y_g|.
$$

$g$ is the best known path cost from the start. Each allowed edge reduces Manhattan distance by at most one and costs one. The heuristic is therefore consistent. On this frozen graph both algorithms yield a shortest path when a route exists. Unseen shortcuts and future occupancy can change the next problem.

A cell counts as expanded when the planner examines its neighbors. The goal and stale heap entries are excluded. BFS and A* may return different paths of equal cost. The inspector compares both on a single frozen problem, even though only the selected planner supplies the next intent.

### Worked example

At tick 24 on seed 111, A-13 wants to move from $(36,20)$ to $(36,23)$. Its route has three southward moves. At the start, $g=0$, $h=3$ and $f=3$. One step south gives $g=1$, $h=2$ and $f=3$. Both algorithms return cost 3. A* expands 3 cells and BFS expands 17. The [test fixture](../tests/adapters.test.mjs) verifies these values.

![Expansion order from the live search implementations on the tick-24 private map](assets/search-trace.svg)

In Studio, open **Trace search** and move the slider. The start is expansion 1. The goal is removed from the queue without expanding it.

## Evaluation

The [runner](../benchmarks/run.mjs) compares a swarm and an independent team on each of ten paired seeds, 1 through 10, with 16 robots, 16 targets, sensor radius 3 and A*. Both teams receive the same initial deployment and terrain. Each run stops at completion or tick 100. No failures are injected in this study.

| Quantity | Definition |
| --- | --- |
| Coverage | Unique open cells ever sensed by the team divided by open cells reachable from the initial deployment |
| Detection rate | Distinct targets detected divided by the 16 targets |
| Moves | Successful cell transitions across the team, used as an effort proxy |
| Revisit rate | Arrivals on previously occupied cells divided by moves, with starting cells counted as visited |
| Conflicts | Proposed transitions rejected by the simulator |

In the [reference output](../benchmarks/reference.csv), the swarm completed 8 of 10 missions and the independent policy completed 6. The mean endpoint coverage was 89.59% and 90.47%, respectively. Early stopping means coverage and total moves can differ simply because teams search for different durations. The small sample cannot establish general superiority. The comparison changes both repulsion terms together. Separate ablations would be needed to attribute an effect to pheromones alone.

## Demonstration and assessment

| Course requirement | Evidence |
| --- | --- |
| Real problem and proposed solution | Problem statement and identical seeded district trials |
| Intelligent agent | PEAS table, [perception](../packages/core/src/perception.ts), [utility function](../packages/behaviors/src/index.ts) and Agent memory layer |
| State space | Navigation table, goal coordinate and route in the inspector |
| Search | A* and BFS source, the worked example and [search tests](../tests/search.test.mjs) |
| Working demonstration | Studio, step controls, failure injection, paired experiment and [Arabic demo notes](demo-ar.md) |
