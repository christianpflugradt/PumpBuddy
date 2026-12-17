import type {
  ActiveWorkoutResponse,
  AboutMetadata,
  CompleteActiveWorkoutRequest,
  ConfirmActiveWorkoutSetRequest,
  ConfiguratorStation,
  ConfiguratorStationCompatibilityResponse,
  ConfiguratorStationCompatibilitySelectionRequest,
  ConfiguratorExerciseVariantCompatibilityResponse,
  ConfiguratorExerciseVariantCompatibilitySelectionRequest,
  ConfiguratorStationCreateRequest,
  ConfiguratorStationUpdateRequest,
  CreateActiveWorkoutRequest,
  LoadProfileCreateRequest,
  LoadProfileDetailResponse,
  LoadProfileUpdateRequest,
  ErrorResponse,
  ExerciseCreateRequest,
  ConfiguratorExerciseVariant,
  ConfiguratorExerciseVariantCreateRequest,
  ConfiguratorExerciseVariantUpdateRequest,
  ExerciseSummary,
  ExerciseUpdateRequest,
  CreateWorkoutRequest,
  GymDetailResponse,
  GymCreateRequest,
  GymUpdateRequest,
  GymStationDetailResponse,
  GymSummary,
  LoadProfileSummary,
  ReopenActiveWorkoutExerciseRequest,
  PostponeActiveWorkoutExerciseRequest,
  SelectActiveWorkoutExerciseOptionRequest,
  ShareWorkoutOnStravaRequest,
  SkipActiveWorkoutExerciseRequest,
  StravaShare,
  TrainingPlanDetailResponse,
  TrainingPlanDefinitionRequest,
  TrainingPlanSaveResponse,
  TrainingPlanSaveImpactResponse,
  TrainingPlanExerciseVariantsResponse,
  TrainingPlanSummary,
  WorkoutDetailResponse,
  WorkoutExercisesPerformanceResponse,
  UpdateActiveWorkoutRequest,
  WorkoutHistoryListResponse,
  WorkoutProgressResponse,
  WorkoutSummary,
} from './workout-contract'
import {
  parseAboutMetadata,
  parseActiveWorkoutResponse,
  parseConfiguratorStations,
  parseConfiguratorStation,
  parseConfiguratorStationCompatibilityResponse,
  parseConfiguratorExerciseVariantCompatibilityResponse,
  parseExerciseSummary,
  parseErrorResponsePayload,
  parseExerciseSummaries,
  parseConfiguratorExerciseVariant,
  parseConfiguratorExerciseVariants,
  parseGymDetailResponse,
  parseGymSummary,
  parseGymStationDetailResponse,
  parseGymSummaries,
  parseLoadProfileDetailResponse,
  parseLoadProfileSummary,
  parseLoadProfileSummaries,
  parseStravaShare,
  parseTrainingPlanDetailResponse,
  parseTrainingPlanSaveResponse,
  parseTrainingPlanSaveImpactResponse,
  parseTrainingPlanOptionsResponse,
  parseTrainingPlanSummaries,
  parseWorkoutDetailResponse,
  parseWorkoutExercisesPerformanceResponse,
  parseWorkoutHistoryListResponse,
  parseWorkoutProgressResponse,
  parseWorkoutSummary,
  serializeCompleteActiveWorkoutRequest,
  serializeConfirmActiveWorkoutSetRequest,
  serializeCreateActiveWorkoutRequest,
  serializeLoadProfileCreateRequest,
  serializeLoadProfileUpdateRequest,
  serializeCreateWorkoutRequest,
  serializeGymCreateRequest,
  serializeGymUpdateRequest,
  serializeConfiguratorStationCreateRequest,
  serializeConfiguratorStationCompatibilitySelectionRequest,
  serializeConfiguratorExerciseVariantCompatibilitySelectionRequest,
  serializeConfiguratorStationUpdateRequest,
  serializeExerciseCreateRequest,
  serializeExerciseUpdateRequest,
  serializeConfiguratorExerciseVariantCreateRequest,
  serializeConfiguratorExerciseVariantUpdateRequest,
  serializeReopenActiveWorkoutExerciseRequest,
  serializePostponeActiveWorkoutExerciseRequest,
  serializeSelectActiveWorkoutExerciseOptionRequest,
  serializeShareWorkoutOnStravaRequest,
  serializeSkipActiveWorkoutExerciseRequest,
  serializeUpdateActiveWorkoutRequest,
  serializeTrainingPlanDefinitionRequest,
} from './openapi-contract'

export type FetchJson = <T>(input: string) => Promise<T>

export type ActiveWorkoutApi = {
  createWorkout?: (payload: CreateWorkoutRequest) => Promise<WorkoutSummary>
  createActiveWorkout: (
    payload: CreateActiveWorkoutRequest,
  ) => Promise<ActiveWorkoutResponse>
  updateActiveWorkout: (
    workoutId: string,
    payload: UpdateActiveWorkoutRequest,
  ) => Promise<ActiveWorkoutResponse>
  selectActiveWorkoutExerciseOption: (
    workoutId: string,
    exercisePosition: number,
    payload: SelectActiveWorkoutExerciseOptionRequest,
  ) => Promise<ActiveWorkoutResponse>
  confirmActiveWorkoutSet: (
    workoutId: string,
    exercisePosition: number,
    payload: ConfirmActiveWorkoutSetRequest,
  ) => Promise<ActiveWorkoutResponse>
  deleteLatestActiveWorkoutSet: (
    workoutId: string,
    exercisePosition: number,
  ) => Promise<ActiveWorkoutResponse>
  skipActiveWorkoutExercise: (
    workoutId: string,
    exercisePosition: number,
    payload: SkipActiveWorkoutExerciseRequest,
  ) => Promise<ActiveWorkoutResponse>
  reopenActiveWorkoutExercise: (
    workoutId: string,
    payload: ReopenActiveWorkoutExerciseRequest,
  ) => Promise<ActiveWorkoutResponse>
  postponeActiveWorkoutExercise: (
    workoutId: string,
    payload: PostponeActiveWorkoutExerciseRequest,
  ) => Promise<ActiveWorkoutResponse>
  cancelActiveWorkout: (workoutId: string) => Promise<void>
  completeActiveWorkout: (
    workoutId: string,
    payload: CompleteActiveWorkoutRequest,
  ) => Promise<WorkoutSummary>
  shareWorkoutOnStrava: (
    workoutId: string,
    payload: ShareWorkoutOnStravaRequest,
  ) => Promise<StravaShare>
}

export class RequestError extends Error {
  readonly status: number
  readonly body: ErrorResponse | null

  constructor(status: number, body: ErrorResponse | null) {
    super(
      typeof body?.message === 'string' && body.message.length > 0
        ? body.message
        : `Request failed with status ${status}`,
    )
    this.status = status
    this.body = body
  }
}

const parseErrorResponse = async (
  response: Response,
): Promise<ErrorResponse | null> => {
  if (response.status === 204) {
    return null
  }

  const getHeader = response.headers?.get?.bind(response.headers)
  const contentLength = getHeader ? getHeader('content-length') : null
  if (contentLength === '0') {
    return null
  }

  try {
    return parseErrorResponsePayload(await response.json())
  } catch {
    return null
  }
}

const dispatchUnauthorized = (): void => {
  try {
    if (
      typeof window !== 'undefined' &&
      typeof window.dispatchEvent === 'function'
    ) {
      window.dispatchEvent(new CustomEvent('pb-unauthorized'))
    }
  } catch {
    // best-effort: ignore errors when dispatching in non-browser environments
  }
}

export const createFetchJson =
  (fetchImpl: typeof fetch = fetch): FetchJson =>
  async <T>(input: string): Promise<T> => {
    const response = await fetchImpl(input, { credentials: 'same-origin' })

    if (!response.ok) {
      if (response.status === 401) {
        dispatchUnauthorized()
      }
      throw new RequestError(
        response.status,
        await parseErrorResponse(response),
      )
    }

    return (await response.json()) as T
  }

export const loadGymSummaries = async (
  fetchJson: FetchJson,
): Promise<GymSummary[]> =>
  parseGymSummaries(await fetchJson<unknown>('/api/gyms'))

export const loadLoadProfileSummaries = async (
  fetchJson: FetchJson,
): Promise<LoadProfileSummary[]> =>
  parseLoadProfileSummaries(await fetchJson<unknown>('/api/load-profiles'))

export const loadExerciseSummaries = async (
  fetchJson: FetchJson,
): Promise<ExerciseSummary[]> =>
  parseExerciseSummaries(await fetchJson<unknown>('/api/exercises'))

export const loadConfiguratorExerciseVariants = async (
  fetchJson: FetchJson,
  exerciseId: string,
): Promise<ConfiguratorExerciseVariant[]> =>
  parseConfiguratorExerciseVariants(
    await fetchJson<unknown>(
      `/api/exercises/${encodeURIComponent(exerciseId)}/variants`,
    ),
  )

export const loadLoadProfileDetail = async (
  fetchJson: FetchJson,
  loadProfileId: string,
): Promise<LoadProfileDetailResponse> =>
  parseLoadProfileDetailResponse(
    await fetchJson<unknown>(
      `/api/load-profiles/${encodeURIComponent(loadProfileId)}`,
    ),
  )

export const loadGymDetail = async (
  fetchJson: FetchJson,
  gymId: string,
): Promise<GymDetailResponse> =>
  parseGymDetailResponse(
    await fetchJson<unknown>(`/api/gyms/${encodeURIComponent(gymId)}`),
  )

export const loadConfiguratorStations = async (
  fetchJson: FetchJson,
  gymId: string,
): Promise<ConfiguratorStation[]> =>
  parseConfiguratorStations(
    await fetchJson<unknown>(
      `/api/gyms/${encodeURIComponent(gymId)}/configurator-stations`,
    ),
  )

export const loadConfiguratorStationCompatibilities = async (
  fetchJson: FetchJson,
  gymId: string,
  stationId: string,
): Promise<ConfiguratorStationCompatibilityResponse> =>
  parseConfiguratorStationCompatibilityResponse(
    await fetchJson<unknown>(
      `/api/gyms/${encodeURIComponent(gymId)}/configurator-stations/${encodeURIComponent(stationId)}/compatibilities`,
    ),
  )

export const loadConfiguratorExerciseVariantCompatibilities = async (
  fetchJson: FetchJson,
  exerciseId: string,
  variantId: string,
): Promise<ConfiguratorExerciseVariantCompatibilityResponse> =>
  parseConfiguratorExerciseVariantCompatibilityResponse(
    await fetchJson<unknown>(
      `/api/exercises/${encodeURIComponent(exerciseId)}/variants/${encodeURIComponent(variantId)}/compatibilities`,
    ),
  )

export const loadStationDetail = async (
  fetchJson: FetchJson,
  gymId: string,
  stationId: string,
): Promise<GymStationDetailResponse> =>
  parseGymStationDetailResponse(
    await fetchJson<unknown>(
      `/api/gyms/${encodeURIComponent(gymId)}/stations/${encodeURIComponent(stationId)}`,
    ),
  )

export const loadTrainingPlanSummaries = async (
  fetchJson: FetchJson,
): Promise<TrainingPlanSummary[]> =>
  parseTrainingPlanSummaries(await fetchJson<unknown>('/api/training-plans'))

export const createTrainingPlan = async (
  payload: TrainingPlanDefinitionRequest,
  fetchImpl: typeof fetch = fetch,
): Promise<TrainingPlanSaveResponse> =>
  submitLoadProfileRequest(
    fetchImpl,
    '/api/training-plans',
    'POST',
    serializeTrainingPlanDefinitionRequest(payload),
    parseTrainingPlanSaveResponse,
  )

export const updateTrainingPlan = async (
  trainingPlanId: string,
  payload: TrainingPlanDefinitionRequest,
  fetchImpl: typeof fetch = fetch,
): Promise<TrainingPlanSaveResponse> =>
  submitLoadProfileRequest(
    fetchImpl,
    `/api/training-plans/${encodeURIComponent(trainingPlanId)}`,
    'PUT',
    serializeTrainingPlanDefinitionRequest(payload),
    parseTrainingPlanSaveResponse,
  )

export const assessTrainingPlanSave = async (
  trainingPlanId: string,
  payload: TrainingPlanDefinitionRequest,
  fetchImpl: typeof fetch = fetch,
): Promise<TrainingPlanSaveImpactResponse> =>
  submitLoadProfileRequest(
    fetchImpl,
    `/api/training-plans/${encodeURIComponent(trainingPlanId)}/save-impact`,
    'POST',
    serializeTrainingPlanDefinitionRequest(payload),
    parseTrainingPlanSaveImpactResponse,
  )

export const loadStartScreenData = async (
  fetchJson: FetchJson,
): Promise<{
  trainingPlans: TrainingPlanSummary[]
  gyms: GymSummary[]
}> => {
  const [trainingPlans, gyms] = await Promise.all([
    loadTrainingPlanSummaries(fetchJson),
    loadGymSummaries(fetchJson),
  ])

  return {
    trainingPlans,
    gyms,
  }
}

export const loadTrainingPlanDetail = async (
  fetchJson: FetchJson,
  trainingPlanId: string,
  gymId?: string | null,
  versionNumber?: number | null,
): Promise<TrainingPlanDetailResponse> => {
  const encodedPlanId = encodeURIComponent(trainingPlanId)
  const normalizedGymId = gymId?.trim() ?? ''
  const query: string[] = []
  if (normalizedGymId.length > 0) {
    query.push(`gymId=${encodeURIComponent(normalizedGymId)}`)
  }
  if (Number.isInteger(versionNumber) && (versionNumber ?? 0) > 0) {
    query.push(`versionNumber=${versionNumber}`)
  }
  return parseTrainingPlanDetailResponse(
    await fetchJson<unknown>(
      `/api/training-plans/${encodedPlanId}${query.length > 0 ? `?${query.join('&')}` : ''}`,
    ),
  )
}

export const loadTrainingPlanOptions = async (
  fetchJson: FetchJson,
  trainingPlanId: string,
  gymId: string,
  activeWorkoutId?: string | null,
): Promise<TrainingPlanExerciseVariantsResponse> => {
  const query = [`gymId=${encodeURIComponent(gymId)}`]
  const normalizedActiveWorkoutId = activeWorkoutId?.trim() ?? ''
  if (normalizedActiveWorkoutId.length > 0) {
    query.push(
      `activeWorkoutId=${encodeURIComponent(normalizedActiveWorkoutId)}`,
    )
  }

  return parseTrainingPlanOptionsResponse(
    await fetchJson<unknown>(
      `/api/training-plans/${encodeURIComponent(trainingPlanId)}/options?${query.join('&')}`,
    ),
  )
}

const isNotFoundRequestError = (error: unknown): boolean =>
  (error instanceof RequestError && error.status === 404) ||
  (error instanceof Error && error.message.includes('status 404'))

export const loadActiveWorkout = async (
  fetchJson: FetchJson,
): Promise<ActiveWorkoutResponse | null> => {
  try {
    return parseActiveWorkoutResponse(
      await fetchJson<unknown>('/api/active-workout'),
    )
  } catch (error) {
    if (isNotFoundRequestError(error)) {
      return null
    }

    throw error
  }
}

export const loadAboutMetadata = async (
  fetchJson: FetchJson,
): Promise<AboutMetadata> =>
  parseAboutMetadata(await fetchJson<unknown>('/api/about'))

export const loadWorkoutHistory = async (
  fetchJson: FetchJson,
): Promise<WorkoutHistoryListResponse> =>
  parseWorkoutHistoryListResponse(await fetchJson<unknown>('/api/workouts'))

export const loadWorkoutProgress = async (
  fetchJson: FetchJson,
): Promise<WorkoutProgressResponse> =>
  parseWorkoutProgressResponse(
    await fetchJson<unknown>('/api/workouts/progress'),
  )

export const loadWorkoutExercisesPerformance = async (
  fetchJson: FetchJson,
): Promise<WorkoutExercisesPerformanceResponse> =>
  parseWorkoutExercisesPerformanceResponse(
    await fetchJson<unknown>('/api/workouts/exercises-performance'),
  )

export const loadWorkoutSummary = async (
  fetchJson: FetchJson,
  workoutId: string,
): Promise<WorkoutSummary> =>
  parseWorkoutSummary(
    await fetchJson<unknown>(
      `/api/workouts/${encodeURIComponent(workoutId)}/summary`,
    ),
  )

export const loadWorkoutDetail = async (
  fetchJson: FetchJson,
  workoutId: string,
): Promise<WorkoutDetailResponse> =>
  parseWorkoutDetailResponse(
    await fetchJson<unknown>(`/api/workouts/${encodeURIComponent(workoutId)}`),
  )

const submitJson = async (
  fetchImpl: typeof fetch,
  input: string,
  method: string,
  payload: unknown,
): Promise<unknown> => {
  const response = await fetchImpl(input, {
    method,
    headers: {
      'content-type': 'application/json',
    },
    body: JSON.stringify(payload),
    credentials: 'same-origin',
  })

  if (!response.ok) {
    if (response.status === 401) {
      dispatchUnauthorized()
    }
    throw new RequestError(response.status, await parseErrorResponse(response))
  }

  return await response.json()
}

const submitWithoutBody = async (
  fetchImpl: typeof fetch,
  input: string,
  method: string,
): Promise<void> => {
  const response = await fetchImpl(input, {
    method,
    credentials: 'same-origin',
  })

  if (!response.ok) {
    if (response.status === 401) {
      dispatchUnauthorized()
    }
    throw new RequestError(response.status, await parseErrorResponse(response))
  }
}

const submitWithoutBodyJson = async (
  fetchImpl: typeof fetch,
  input: string,
  method: string,
): Promise<unknown> => {
  const response = await fetchImpl(input, {
    method,
    credentials: 'same-origin',
  })

  if (!response.ok) {
    if (response.status === 401) {
      dispatchUnauthorized()
    }
    throw new RequestError(response.status, await parseErrorResponse(response))
  }

  return await response.json()
}

const shareWorkoutOnStrava = async (
  fetchImpl: typeof fetch,
  workoutId: string,
  payload: ShareWorkoutOnStravaRequest,
): Promise<StravaShare> => {
  const response = await fetchImpl(
    `/api/workouts/${encodeURIComponent(workoutId)}/strava-share`,
    {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(serializeShareWorkoutOnStravaRequest(payload)),
      credentials: 'same-origin',
    },
  )
  // 409 answers with the existing share instead of an error.
  if (response.ok || response.status === 409) {
    return parseStravaShare(await response.json())
  }
  if (response.status === 401) {
    dispatchUnauthorized()
  }
  throw new RequestError(response.status, await parseErrorResponse(response))
}

const createActiveWorkoutExerciseApi = (
  fetchImpl: typeof fetch,
): Pick<
  ActiveWorkoutApi,
  | 'selectActiveWorkoutExerciseOption'
  | 'confirmActiveWorkoutSet'
  | 'deleteLatestActiveWorkoutSet'
  | 'skipActiveWorkoutExercise'
  | 'reopenActiveWorkoutExercise'
  | 'postponeActiveWorkoutExercise'
> => ({
  selectActiveWorkoutExerciseOption: async (
    workoutId,
    exercisePosition,
    payload,
  ) =>
    parseActiveWorkoutResponse(
      await submitJson(
        fetchImpl,
        `/api/active-workout/${workoutId}/exercises/${exercisePosition}/option`,
        'POST',
        serializeSelectActiveWorkoutExerciseOptionRequest(payload),
      ),
    ),
  confirmActiveWorkoutSet: async (workoutId, exercisePosition, payload) =>
    parseActiveWorkoutResponse(
      await submitJson(
        fetchImpl,
        `/api/active-workout/${workoutId}/exercises/${exercisePosition}/sets`,
        'POST',
        serializeConfirmActiveWorkoutSetRequest(payload),
      ),
    ),
  deleteLatestActiveWorkoutSet: async (workoutId, exercisePosition) =>
    parseActiveWorkoutResponse(
      await submitWithoutBodyJson(
        fetchImpl,
        `/api/active-workout/${workoutId}/exercises/${exercisePosition}/sets/latest`,
        'DELETE',
      ),
    ),
  skipActiveWorkoutExercise: async (workoutId, exercisePosition, payload) =>
    parseActiveWorkoutResponse(
      await submitJson(
        fetchImpl,
        `/api/active-workout/${workoutId}/exercises/${exercisePosition}/skip`,
        'POST',
        serializeSkipActiveWorkoutExerciseRequest(payload),
      ),
    ),
  reopenActiveWorkoutExercise: async (workoutId, payload) =>
    parseActiveWorkoutResponse(
      await submitJson(
        fetchImpl,
        `/api/active-workout/${workoutId}/reopen`,
        'POST',
        serializeReopenActiveWorkoutExerciseRequest(payload),
      ),
    ),
  postponeActiveWorkoutExercise: async (workoutId, payload) =>
    parseActiveWorkoutResponse(
      await submitJson(
        fetchImpl,
        `/api/active-workout/${workoutId}/postpone`,
        'POST',
        serializePostponeActiveWorkoutExerciseRequest(payload),
      ),
    ),
})

export const createActiveWorkoutApi = (
  fetchImpl: typeof fetch = fetch,
): ActiveWorkoutApi => ({
  createWorkout: async (payload) =>
    parseWorkoutSummary(
      await submitJson(
        fetchImpl,
        '/api/workouts',
        'POST',
        serializeCreateWorkoutRequest(payload),
      ),
    ),
  createActiveWorkout: async (payload) =>
    parseActiveWorkoutResponse(
      await submitJson(
        fetchImpl,
        '/api/active-workout',
        'POST',
        serializeCreateActiveWorkoutRequest(payload),
      ),
    ),
  updateActiveWorkout: async (workoutId, payload) =>
    parseActiveWorkoutResponse(
      await submitJson(
        fetchImpl,
        `/api/active-workout/${workoutId}`,
        'PUT',
        serializeUpdateActiveWorkoutRequest(payload),
      ),
    ),
  ...createActiveWorkoutExerciseApi(fetchImpl),
  cancelActiveWorkout: async (workoutId) =>
    await submitWithoutBody(
      fetchImpl,
      `/api/active-workout/${workoutId}`,
      'DELETE',
    ),
  completeActiveWorkout: async (workoutId, payload) =>
    parseWorkoutSummary(
      await submitJson(
        fetchImpl,
        `/api/active-workout/${workoutId}/complete`,
        'POST',
        serializeCompleteActiveWorkoutRequest(payload),
      ),
    ),
  shareWorkoutOnStrava: (workoutId, payload) =>
    shareWorkoutOnStrava(fetchImpl, workoutId, payload),
})

const submitLoadProfileRequest = async <T>(
  fetchImpl: typeof fetch,
  input: string,
  method: string,
  payload: unknown,
  parse: (json: unknown) => T,
): Promise<T> => {
  const response = await fetchImpl(input, {
    method,
    headers: {
      'content-type': 'application/json',
    },
    credentials: 'same-origin',
    body: JSON.stringify(payload),
  })

  if (!response.ok) {
    if (response.status === 401) {
      dispatchUnauthorized()
    }
    throw new RequestError(response.status, await parseErrorResponse(response))
  }

  return parse(await response.json())
}

export const createLoadProfile = async (
  payload: LoadProfileCreateRequest,
  fetchImpl: typeof fetch = fetch,
): Promise<LoadProfileSummary> =>
  submitLoadProfileRequest(
    fetchImpl,
    '/api/load-profiles',
    'POST',
    serializeLoadProfileCreateRequest(payload),
    parseLoadProfileSummary,
  )

export const updateLoadProfile = async (
  loadProfileId: string,
  payload: LoadProfileUpdateRequest,
  fetchImpl: typeof fetch = fetch,
): Promise<LoadProfileSummary> =>
  submitLoadProfileRequest(
    fetchImpl,
    `/api/load-profiles/${encodeURIComponent(loadProfileId)}`,
    'PATCH',
    serializeLoadProfileUpdateRequest(payload),
    parseLoadProfileSummary,
  )

export const deleteLoadProfile = async (
  loadProfileId: string,
  fetchImpl: typeof fetch = fetch,
): Promise<void> => {
  const response = await fetchImpl(
    `/api/load-profiles/${encodeURIComponent(loadProfileId)}`,
    {
      method: 'DELETE',
      credentials: 'same-origin',
    },
  )

  if (!response.ok) {
    if (response.status === 401) {
      dispatchUnauthorized()
    }
    throw new RequestError(response.status, await parseErrorResponse(response))
  }
}

export const createGym = async (
  payload: GymCreateRequest,
  fetchImpl: typeof fetch = fetch,
): Promise<GymSummary> =>
  submitLoadProfileRequest(
    fetchImpl,
    '/api/gyms',
    'POST',
    serializeGymCreateRequest(payload),
    parseGymSummary,
  )

export const updateGym = async (
  gymId: string,
  payload: GymUpdateRequest,
  fetchImpl: typeof fetch = fetch,
): Promise<GymSummary> =>
  submitLoadProfileRequest(
    fetchImpl,
    `/api/gyms/${encodeURIComponent(gymId)}`,
    'PATCH',
    serializeGymUpdateRequest(payload),
    parseGymSummary,
  )

export const deleteGym = async (
  gymId: string,
  fetchImpl: typeof fetch = fetch,
): Promise<void> => {
  const response = await fetchImpl(`/api/gyms/${encodeURIComponent(gymId)}`, {
    method: 'DELETE',
    credentials: 'same-origin',
  })
  if (!response.ok) {
    if (response.status === 401) {
      dispatchUnauthorized()
    }
    throw new RequestError(response.status, await parseErrorResponse(response))
  }
}

export const createExercise = async (
  payload: ExerciseCreateRequest,
  fetchImpl: typeof fetch = fetch,
): Promise<ExerciseSummary> =>
  submitLoadProfileRequest(
    fetchImpl,
    '/api/exercises',
    'POST',
    serializeExerciseCreateRequest(payload),
    parseExerciseSummary,
  )

export const updateExercise = async (
  exerciseId: string,
  payload: ExerciseUpdateRequest,
  fetchImpl: typeof fetch = fetch,
): Promise<ExerciseSummary> =>
  submitLoadProfileRequest(
    fetchImpl,
    `/api/exercises/${encodeURIComponent(exerciseId)}`,
    'PATCH',
    serializeExerciseUpdateRequest(payload),
    parseExerciseSummary,
  )

export const deleteExercise = async (
  exerciseId: string,
  fetchImpl: typeof fetch = fetch,
): Promise<void> => {
  const response = await fetchImpl(
    `/api/exercises/${encodeURIComponent(exerciseId)}`,
    { method: 'DELETE', credentials: 'same-origin' },
  )

  if (!response.ok) {
    if (response.status === 401) {
      dispatchUnauthorized()
    }
    throw new RequestError(response.status, await parseErrorResponse(response))
  }
}

export const createConfiguratorExerciseVariant = async (
  exerciseId: string,
  payload: ConfiguratorExerciseVariantCreateRequest,
  fetchImpl: typeof fetch = fetch,
): Promise<ConfiguratorExerciseVariant> =>
  submitLoadProfileRequest(
    fetchImpl,
    `/api/exercises/${encodeURIComponent(exerciseId)}/variants`,
    'POST',
    serializeConfiguratorExerciseVariantCreateRequest(payload),
    parseConfiguratorExerciseVariant,
  )

export const updateConfiguratorExerciseVariant = async (
  exerciseId: string,
  variantId: string,
  payload: ConfiguratorExerciseVariantUpdateRequest,
  fetchImpl: typeof fetch = fetch,
): Promise<ConfiguratorExerciseVariant> =>
  submitLoadProfileRequest(
    fetchImpl,
    `/api/exercises/${encodeURIComponent(exerciseId)}/variants/${encodeURIComponent(variantId)}`,
    'PATCH',
    serializeConfiguratorExerciseVariantUpdateRequest(payload),
    parseConfiguratorExerciseVariant,
  )

export const deleteConfiguratorExerciseVariant = async (
  exerciseId: string,
  variantId: string,
  fetchImpl: typeof fetch = fetch,
): Promise<void> => {
  const response = await fetchImpl(
    `/api/exercises/${encodeURIComponent(exerciseId)}/variants/${encodeURIComponent(variantId)}`,
    { method: 'DELETE', credentials: 'same-origin' },
  )
  if (!response.ok) {
    if (response.status === 401) {
      dispatchUnauthorized()
    }
    throw new RequestError(response.status, await parseErrorResponse(response))
  }
}

export const createConfiguratorStation = async (
  gymId: string,
  payload: ConfiguratorStationCreateRequest,
  fetchImpl: typeof fetch = fetch,
): Promise<ConfiguratorStation> =>
  submitLoadProfileRequest(
    fetchImpl,
    `/api/gyms/${encodeURIComponent(gymId)}/configurator-stations`,
    'POST',
    serializeConfiguratorStationCreateRequest(payload),
    parseConfiguratorStation,
  )
export const updateConfiguratorStation = async (
  gymId: string,
  stationId: string,
  payload: ConfiguratorStationUpdateRequest,
  fetchImpl: typeof fetch = fetch,
): Promise<ConfiguratorStation> =>
  submitLoadProfileRequest(
    fetchImpl,
    `/api/gyms/${encodeURIComponent(gymId)}/configurator-stations/${encodeURIComponent(stationId)}`,
    'PATCH',
    serializeConfiguratorStationUpdateRequest(payload),
    parseConfiguratorStation,
  )
export const deleteConfiguratorStation = async (
  gymId: string,
  stationId: string,
  fetchImpl: typeof fetch = fetch,
): Promise<void> => {
  const response = await fetchImpl(
    `/api/gyms/${encodeURIComponent(gymId)}/configurator-stations/${encodeURIComponent(stationId)}`,
    { method: 'DELETE', credentials: 'same-origin' },
  )
  if (!response.ok) {
    if (response.status === 401) {
      dispatchUnauthorized()
    }
    throw new RequestError(response.status, await parseErrorResponse(response))
  }
}
export const reconcileConfiguratorStationCompatibilities = async (
  gymId: string,
  stationId: string,
  payload: ConfiguratorStationCompatibilitySelectionRequest,
  fetchImpl: typeof fetch = fetch,
): Promise<ConfiguratorStationCompatibilityResponse> =>
  submitLoadProfileRequest(
    fetchImpl,
    `/api/gyms/${encodeURIComponent(gymId)}/configurator-stations/${encodeURIComponent(stationId)}/compatibilities`,
    'PUT',
    serializeConfiguratorStationCompatibilitySelectionRequest(payload),
    parseConfiguratorStationCompatibilityResponse,
  )

export const reconcileConfiguratorExerciseVariantCompatibilities = async (
  exerciseId: string,
  variantId: string,
  payload: ConfiguratorExerciseVariantCompatibilitySelectionRequest,
  fetchImpl: typeof fetch = fetch,
): Promise<ConfiguratorExerciseVariantCompatibilityResponse> =>
  submitLoadProfileRequest(
    fetchImpl,
    `/api/exercises/${encodeURIComponent(exerciseId)}/variants/${encodeURIComponent(variantId)}/compatibilities`,
    'PUT',
    serializeConfiguratorExerciseVariantCompatibilitySelectionRequest(payload),
    parseConfiguratorExerciseVariantCompatibilityResponse,
  )
