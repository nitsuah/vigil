# Testing Vigil

Vigil requires Node.js 22. Run npm commands from the repository root.

## Install

```sh
npm ci
```

## Unit and component tests

The `test` script runs Vitest with `config/vitest.config.mjs`. Use `--run` to disable watch mode:

```sh
npm test -- --run
```

To run one test file:

```sh
npx vitest run --config config/vitest.config.mjs path/to/file.test.ts
```

The Vitest configuration includes `*.test.ts`, `*.test.tsx`, and `scripts/**/*.test.mjs`, uses jsdom, and loads `tests/setup-env.ts`.

## Lint and build

```sh
npm run lint
npm run build
```

## Browser journeys

Browser journeys are separate from the Vitest suite. They use the dedicated Playwright configuration:

```sh
npx playwright install chromium
npm run test:journeys
```

Journey tests may require a running application and configured test environment. Tests that call external AI services or require credentials are not part of the default Vitest command; do not place secrets in test files or command history.

## Visual baselines

Do not update generated visual baselines during ordinary test runs. Regenerate them only for an intentional UI change after reviewing the resulting screenshots and diffs.
