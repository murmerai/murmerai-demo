# Rescue Studio

Murmur lets a class observe how robots explore, coordinate and recover from a failed delivery. Run `npm run dev` with Node 24.12 or newer. For an offline classroom, open the generated `dist/Murmur-Studio.html` in a browser with JavaScript enabled.

## Passing Lane

Studio starts in Coordinated mode. Choose Worlds → Passing Lane and step twice. Check A-03 in Why this move? and compare the three rescue strategies in Experiments. The spatial trace explains the original planner. The coordination layer shows the scheduled movements. Mint marks the selected route, amber marks a yielding unit and coral rings mark conflicts.

Robots select tasks locally. The simulator schedules five ticks of intent, reserves occupied cells through departure, and executes only the first tick. Timed A* allows waits. DFS flags cycles in first-step dependencies. Waiting raises priority, passing agreements hold a bay briefly, and stalled requests can displace a chain of up to four peers. Edits discard agreements. These bounded plans can still stall. On a single unbranched path, the simulator pauses if the last carrier cannot reach a handoff cell without overtaking. Open a side street or relocate the clinic to resume.

Run `node benchmarks/traffic.mjs` for the matched comparisons. CSV cycle counts are agent-ticks in wait rings. Rejections count moves blocked by the final safety check. A zero rejection count alone cannot prove progress.

## A first mission

The default case opens at tick 24 with 16 robots on Harbor District, seed 111. Eleven people have been located. Six are aboard and two have reached the clinic. The remaining three known locations are waiting for pickup. Five people are still hidden.

| Operator action | What changes |
| --- | --- |
| **Present** | Opens six interactive teaching scenes in separate missions. The current timeline stays intact. |
| **Why this move?** | Shows the selected agent’s decision and weighted alternatives when exploring. |
| **Trace search** | Compares A* and BFS for one start and goal on the same private graph. |
| **Follow** | Press C to center the camera on the selected unit. Pan or fit the world to leave tracking. Zoom in to see vehicle markings and a sensor-clipped lamp. |
| **Dispatch** | Select an empty unit, then choose an amber pickup. The operator supplies a route to that reported location. Assign it again or use the inspector to release it. |
| **Worlds** | Starts a fresh mission. Choose a terrain, upload a map, set the number of survivors and agents, or switch to a locate-only survey. |
| **Live controls** | Changes the planner, range, evaporation, weights or time budget at the current tick. |
| **Block** and **Clear** | Paint a closure or reopen a road. Use 2D when editing narrow streets. |
| **Survivor** | Issues a distress call to all active units in rescue mode. Adds a hidden person in survey mode. |
| **Agent** and **Disable** | Add a responder or disable a specific robot. A failed carrier leaves a waiting passenger at its last cell. |
| **Clinic** | Moves the handoff point and refreshes the escape lanes. |
| **Radio links** | Shows sender range. Field communications lists the actual report changes, participants, tick and location. |
| **Sound** | Starts optional motor ambience and event cues for detection, messages, boarding and handoff. |
| **Save map** | Saves current streets, walls and clinic to JSON. Loading it creates a fresh deployment. |

Use Inspect to drag the camera. Shift-drag or select Rotate to orbit the 3D view. Use the zoom buttons and Fit world to return to the full district. The 3D renderer projects extruded terrain with an orthographic camera. Navigation stays on a ground grid with four neighbors. Building heights are schematic.

## Street Rescue drill

Choose **Worlds → Street Rescue** with the default sensor range. At 1× the selected fifth responder reaches a pickup at tick 3, boards for five ticks, and starts the clinic handoff at tick 36. With no edits the swarm completes all eight deliveries at tick 146. **Handling** applies to new transfers. Other presets default to zero handling time.

The worker advances five decisions per second at 1×. The renderer follows the display clock and smooths confirmed moves, with a small buffer for timing jitter. The inspector reports committed state. Pause, step and replay show exact cells. Choose **Live controls → Motion** to follow system preferences, force continuous motion or use discrete steps. On the radio layer moving pulses represent report changes. Very dense views draw links only for the selected unit.

## Why a mission stops

Rescue ends when all passengers reach the clinic. A survey ends on the last detection. Both pause if the entire team goes offline. An operator can add responders or report another case. In Worlds the default time budget is zero, which means unlimited. At a positive budget, **Continue** clears the limit without resetting the map, tick, history or passengers.

**Replay** reconstructs a tick from the seed, original deployment and the operator actions recorded at each tick. **Latest** restores the end of the recorded run. Editing the past discards subsequent interventions. Replay is held in memory until a reset or reload. The live chart and CSV retain the most recent 1,200 samples. The event feed displays 20 recent entries.

**Experiments** uses a separate 100-tick comparison budget. The strategies receive the original terrain and deployment with the current sensor, navigation and policy settings. Interventions are excluded. To compare edited terrain, save and reimport it first. Play all or drag the shared clock. A finished team holds its last position.

## Agent and mission model

A mission contains terrain, private memories, robot positions, passenger state, shared traces, local report records and the clock. Per-tick movement is at most one cardinal cell. Waiting costs a tick and no movement. Collision resolution still uses frozen occupancy and rotating priority.

| Passenger state | Transition |
| --- | --- |
| Hidden | A sensor reaches the person and logs a sighting. |
| Waiting | An empty responder enters that cell. A single passenger can board. |
| On board | The carrier reaches the clinic or a cardinal neighbor, or fails and returns the passenger to waiting. |
| Safe | Terminal. A delivered passenger cannot board twice. |

The invariant is `located = waiting + aboard + safe`. Each responder has local terrain memory and a pre-briefed escape lane to the clinic. The simulator can refresh that lane after a closure or persistent congestion. Lanes supply traversable coordinates only. They never provide unseen signals or survivor locations.

Responders prioritize delivery, then reachable reported pickups, then exploration. The utility table shows the signed contribution of information gain, travel distance, recent traces and nearby crowds. A blocked high-scoring frontier is skipped. Idle or repeatedly oscillating units may move aside. These rules can still stall in a narrow corridor. Open a bypass, move the clinic or deploy another responder.

### Communication

- **Environmental traces.** A successful arrival reinforces the physical field. By default each tick removes 12 percent of the previous signal. An agent estimates decay outside its sensor range.
- **Radio.** In cooperative rescue, active peers within Manhattan range exchange time-stamped pickup reports and corrections. Each exchange reads a frozen outbox. Reports can propagate across several exchanges. They do not contain a full map. Set radio range to zero to isolate the effect of messages.
- **Dispatch.** Operator calls, evacuation lanes and failed-carrier alerts use simulator support. The environment resolves simultaneous moves. Destination choices are made separately by each policy.
- **Independent baseline.** These agents receive operator interventions and use the same clinic, sensors and route planners. They ignore peer reports and repulsion terms.

The radio is simulated in a single worker. Range ignores buildings. No physical network, transport time calibration, trained model or multi-floor movement is implied.

## World adapters

Select **Worlds**, then **Import a world**. Files are parsed locally. A country outline often contains no streets. Check the line and street-cell counts in the preview. Choose **Area boundary** to disambiguate untagged polygons. The map clips travel to the interior and preserves holes.

1. For offline use, add a second GeoJSON, KML or OSM file under **Add a street layer**. Use a small area with the same coordinate system. A local network can also be embedded in the original GeoJSON.
2. Alternatively, click the preview or enter the WGS84 latitude and longitude. Choose a 500 m to 4 km square. **Zoom locally** uses your file. **Get OSM streets** sends the chosen bounding box and road query to the public Overpass API. This optional request needs internet access and can fail or be rate-limited. [© OpenStreetMap contributors, ODbL](https://www.openstreetmap.org/copyright).
3. Pick **Streets only** to constrain movement or **Open terrain** to retain roads as a visual overlay. Check intersections at 160 cells. A one-cell width preserves more separation between nearby streets. Wider streets allow passing. **Save map** retains the raster and street classification.

For the Fukushima center shown in the import panel, use the sample [Fukushima streets GeoJSON](examples/fukushima-streets.geojson) as the **Add a street layer** file after importing your boundary. It contains local OpenStreetMap road features and their attribution; road ways can extend beyond the queried square.

The resolution controls the longer map axis. The preview marks walls in slate, disconnected streets in red, survivor pins in amber and a specified clinic in blue.

| Input | Interpretation |
| --- | --- |
| Google My Maps KML | Export an uncompressed KML with the geometry included. Use polygons for obstacles, lines for roads and points for survivors. A link, a network-only KML or a compressed KMZ must first be converted to a local drawing. |
| GeoJSON | Boundaries, tagged obstacles, road lines, points and multi-geometry variants. Coordinates use longitude then latitude. |
| OSM XML and Overpass JSON | Local building ways and highway ways with included nodes. Large extracts, multipolygon relations and tile servers are beyond this adapter. |
| PNG, JPEG, WebP | Image luminance becomes a binary obstacle mask. Check the preview, adjust the threshold or invert the mask. Use a high-contrast floor plan for best results. |
| Murmur JSON | A rectangular grid with a name, width, height and row-major cells. Street is 1 and wall is 2. Optional starts, targets and base use zero-based cell indices. |

A vector drawing is fitted with a local latitude correction and a margin. **Streets only** restricts travel to rasterized lines. Markers must be distinct in the largest connected road component. Deployment uses a seeded shuffle and rejects insufficient space. Geometry and lengths are approximations. Review intersections and edit missing connections before using a real drawing.

Try the small [KML example](examples/courtyard.kml) or [editable JSON world](examples/clinic.json). Both are synthetic.

## Reference runs

In rescue mode with seed 111, 16 agents, default weights, radio range 12 and A*, the original Swarm strategy delivers 15 people in the first 100 ticks. The independent team delivers 14. With the default unlimited clock the original Swarm strategy delivers the sixteenth person at tick 115. Three responders on the same seed with BFS finish at tick 468. These cases illustrate behavior under specific settings. The [ten-map study](ai-project.md#evaluation) separately evaluates detection only.
