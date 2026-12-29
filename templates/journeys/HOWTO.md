# Finishing the journeys setup

1. Add Playwright at the version the workflow image uses, and commit the lockfile:
   `npm install -D @playwright/test@1.66.1`
2. Check `command` and `url` in `playwright.journeys.config.ts`.
3. Run `npm run test:journeys`.
4. Replace `tests/journeys/home.spec.js` with what a real user does. Tag each test
   with `@feature:<id>`.

Contract: https://github.com/nitsuah/.github/blob/main/journeys/STANDARD.md
