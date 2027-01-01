# ADR 0001 · A deterministic TypeScript core and a portable first release

**Status** Accepted for phase one.

## Context

An instructor needs to inspect individual decisions and replay a mission without reliable connectivity. Contributors need a small dependency graph and a way to test algorithms independently of graphics.

## Decision

Use strict, erasable TypeScript in a pnpm workspace. Keep a four-neighbor grid, unit movement cost, discrete ticks, seeded map generation and an injected policy. Use a dedicated module worker with typed messages and a Canvas 2D adapter. Author charts as inline SVG. Use Node's test runner and type stripping for the dependency-free local build. Run the TypeScript compiler separately.

The build emits regular ES modules and a portable HTML document. The document creates one blob URL per module in dependency order. Local fonts and their licenses are included. A worker startup failure can fall back to a local session.

## Consequences

The normal build and simulation need no package registry, GPU-specific API, service or database. The build supports a small static-module subset. The checking and packaging scripts depend on Node's TypeScript transformation and VM module APIs, which can produce experimental warnings. The standalone document requires JavaScript, blob modules and a modern browser. Strict content security policies can prevent this. A hosted deployment can use the ordinary module build.

React, PixiJS, Vite and orchestration tooling remain possible choices for a larger Studio. They are not dependencies of this version. Replace the packaging script with a standard bundler before adding third-party runtime imports, JSX or code splitting. Keep the engine tests independent of that choice.
