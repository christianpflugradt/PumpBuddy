import { createRequire } from 'node:module'
import { createServer } from 'vite'

const require = createRequire(import.meta.url)
const {
  trainingPlans: TRAINING_PLANS,
  gyms: GYMS,
  planOptions: PLAN_OPTIONS,
  buildStartWorkoutPayload,
  buildWorkoutResponse,
} = require('../ui-smoke/hpp-stubs.js')

const port = Number.parseInt(process.env.FIXTURE_PREVIEW_PORT ?? '41735', 10)
const LONG_NAME =
  'Single-Arm Cable Crossover Press With Rotational Hold And Slow Eccentric Tempo'

const SINGLE_OPTION_PLAN = {
  ...PLAN_OPTIONS,
  exercise_variants: PLAN_OPTIONS.exercise_variants.filter(
    (option, index, options) =>
      options.findIndex(
        ({ training_plan_exercise_id }) =>
          training_plan_exercise_id === option.training_plan_exercise_id,
      ) === index,
  ),
}

const workoutAt = (currentExercisePosition, adjust = (workout) => workout) =>
  adjust(
    buildWorkoutResponse({
      payload: buildStartWorkoutPayload({
        training_plan_id: 'plan-1',
        gym_id: 'gym-2',
      }),
      currentExercisePosition,
    }),
  )

const withExercise = (position, changes) => (response) => ({
  workout: {
    ...response.workout,
    exercises: response.workout.exercises.map((exercise) =>
      exercise.position === position ? { ...exercise, ...changes } : exercise,
    ),
  },
})

// Add a state here: give it a name and the active workout the stub serves.
// `options` replaces the plan options (default: one option per exercise);
// `holdWrites` makes every write hang, which shows the saving state.
const STATES = {
  'fallback-selection': {
    description: 'First exercise with three Variant options to choose from',
    workout: workoutAt(1),
    options: PLAN_OPTIONS,
  },
  'first-exercise': {
    description: 'First exercise: Previous is disabled',
    workout: workoutAt(1),
  },
  'middle-exercise': {
    description: 'Middle exercise, unilateral, no set completed yet',
    workout: workoutAt(2),
  },
  'right-side-pending': {
    description:
      'Middle exercise after the left side: forward navigation is disabled',
    workout: workoutAt(
      2,
      withExercise(2, {
        completed_sets: [
          {
            set_index: 1,
            set_side: 'LEFT',
            load_value: 40,
            load_value_per_side: 20,
            repetition_kind: 'REPS',
            repetition_value: 8,
            reps: 8,
          },
        ],
        suggested_set: {
          set_index: 1,
          set_side: 'RIGHT',
          suggested_load_input_kg: 20,
          suggested_load_total_kg: 20,
          repetition_kind: 'REPS',
          repetition_value: 8,
          reps: 8,
        },
        next_set: { set_index: 1, set_side: 'RIGHT' },
      }),
    ),
  },
  'last-exercise': {
    description: 'Last exercise, timed: Finish Workout replaces Next',
    workout: workoutAt(3),
  },
  'long-name': {
    description:
      'First exercise with a long exercise, variant and Station name',
    workout: workoutAt(
      1,
      withExercise(1, {
        exercise_name: LONG_NAME,
        selected_variant_name: `${LONG_NAME} (Wide Grip)`,
        selected_station_name: `${LONG_NAME} Station`,
      }),
    ),
  },
  saving: {
    description: 'First exercise; complete a set and the save never answers',
    workout: workoutAt(1),
    holdWrites: true,
  },
}

const fixtureStatePath = /^\/__fixture\/([^/]+)$/u
let activeState = 'first-exercise'

const sendJson = (response, status, body) => {
  response.statusCode = status
  response.setHeader('Content-Type', 'application/json')
  response.end(JSON.stringify(body))
}

const stubApi = (request, response, next) => {
  const { pathname } = new URL(request.url, 'http://localhost')
  const state = STATES[activeState]

  const stateName = pathname.match(fixtureStatePath)?.[1]
  if (stateName && STATES[stateName]) {
    activeState = stateName
    response.statusCode = 302
    response.setHeader('Location', '/')
    response.end()
    return
  }
  if (pathname === '/__fixture') {
    sendJson(
      response,
      200,
      Object.fromEntries(
        Object.entries(STATES).map(([name, { description }]) => [
          name,
          description,
        ]),
      ),
    )
    return
  }
  if (pathname === '/auth/session') {
    sendJson(response, 200, { user: { name: 'Dev User' } })
    return
  }
  if (request.method === 'GET' && pathname === '/api/training-plans') {
    sendJson(response, 200, TRAINING_PLANS)
    return
  }
  if (request.method === 'GET' && pathname === '/api/gyms') {
    sendJson(response, 200, GYMS)
    return
  }
  if (request.method === 'GET' && pathname.endsWith('/options')) {
    sendJson(response, 200, state.options ?? SINGLE_OPTION_PLAN)
    return
  }
  if (pathname === '/api/active-workout' && request.method === 'GET') {
    sendJson(response, 200, state.workout)
    return
  }
  if (pathname.startsWith('/api/active-workout')) {
    if (!state.holdWrites) {
      sendJson(response, 200, state.workout)
    }
    return
  }
  if (pathname.startsWith('/api/')) {
    sendJson(response, 404, { message: 'Not stubbed by the fixture preview' })
    return
  }
  next()
}

const server = await createServer({
  server: { port, strictPort: true },
  plugins: [
    {
      name: 'fixture-preview-api',
      configureServer: (devServer) => {
        devServer.middlewares.use(stubApi)
      },
    },
  ],
})
await server.listen()
process.stdout.write(
  `Fixture preview: http://localhost:${port}/__fixture lists the states; open /__fixture/<state> to select one.\n`,
)
