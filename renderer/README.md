# Renderer

## Fixture preview

`npm run preview:fixtures` serves the renderer with stubbed API responses. It
needs no backend and no login.

```bash
npm run preview:fixtures
```

Open `http://localhost:41735/__fixture/<state>` to show the exercise step in
that state; `http://localhost:41735/__fixture` lists the states. Set
`FIXTURE_PREVIEW_PORT` to use another port.

| State                | Shows                                                                                |
| -------------------- | ------------------------------------------------------------------------------------ |
| `first-exercise`     | First exercise; Back is disabled                                                     |
| `middle-exercise`    | Middle exercise, one-sided load, no set completed yet                                |
| `right-side-pending` | Middle exercise after the left side; Next is disabled                                |
| `last-exercise`      | Last exercise, timed; Finish Workout replaces Next                                   |
| `long-name`          | First exercise with a long exercise, variant and Station name                        |
| `fallback-selection` | First exercise with three Variant options to choose from                             |
| `saving`             | First exercise; completing a set never gets an answer, so the controls stay disabled |

Phone width and theme are browser settings: use the device toolbar of the
browser's developer tools (for example 390 × 844) and emulate
`prefers-color-scheme: dark` for the dark theme.

The preview reuses the stubbed responses of the happy-path smoke test from
`ui-smoke/hpp-stubs.js`. To add a state, add an entry to `STATES` in
`scripts/serve-fixture-preview.mjs` and a row to the table above. Write requests
are answered with the unchanged workout, so a state does not change by
interaction.
