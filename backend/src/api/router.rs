use axum::{
    Router,
    routing::{delete, get, post, put},
};

use super::handlers::{
    assess_training_plan_save, cancel_active_workout, complete_active_workout,
    confirm_active_workout_set, create_active_workout, create_configurator_station,
    create_exercise, create_exercise_variant, create_gym, create_load_profile,
    create_training_plan, create_workout, delete_configurator_station, delete_exercise,
    delete_exercise_variant, delete_gym, delete_latest_active_workout_set, delete_load_profile,
    get_about_metadata, get_active_workout, get_configurator_exercise_variant_compatibilities,
    get_configurator_station, get_configurator_station_compatibilities, get_exercise,
    get_exercise_variant, get_gym_detail, get_gym_station_detail, get_load_profile,
    get_training_plan, get_workout_detail, get_workout_exercises_performance, get_workout_progress,
    get_workout_summary, list_configurator_stations, list_exercise_variants, list_exercises,
    list_gyms, list_load_profiles, list_training_plan_exercise_variants, list_training_plans,
    list_workouts, postpone_active_workout_exercise,
    reconcile_configurator_exercise_variant_compatibilities,
    reconcile_configurator_station_compatibilities, reopen_active_workout_exercise,
    save_training_plan, select_active_workout_exercise_option, skip_active_workout_exercise,
    update_active_workout, update_configurator_station, update_exercise, update_exercise_variant,
    update_gym, update_load_profile,
};

use super::AppState;
use super::middleware;
use super::strava::{
    delete_strava_settings, get_strava_settings, post_strava_authorization, put_strava_settings,
    share_workout_on_strava, strava_callback,
};
use super::strava_exercise_mappings::{
    delete_strava_exercise_mapping, delete_strava_variant_mapping,
    get_strava_exercise_mapping_coverage, get_strava_exercise_mappings, get_strava_exercise_types,
    put_strava_exercise_mapping, put_strava_variant_mapping,
};
use crate::strava::StravaRuntime;

pub fn app_router(app_state: AppState) -> Router {
    app_router_with_strava(app_state, StravaRuntime::disabled())
}

pub fn app_router_with_strava(app_state: AppState, strava: StravaRuntime) -> Router {
    let api = Router::new()
        .route("/about", get(get_about_metadata))
        .route(
            "/strava/settings",
            get(get_strava_settings)
                .put(put_strava_settings)
                .delete(delete_strava_settings),
        )
        .route("/strava/authorization", post(post_strava_authorization))
        .route("/strava/exercise-types", get(get_strava_exercise_types))
        .route(
            "/strava/exercise-mappings",
            get(get_strava_exercise_mappings),
        )
        .route(
            "/strava/exercise-mappings/coverage",
            get(get_strava_exercise_mapping_coverage),
        )
        .route(
            "/strava/exercise-mappings/exercises/{exercise_id}",
            put(put_strava_exercise_mapping).delete(delete_strava_exercise_mapping),
        )
        .route(
            "/strava/exercise-mappings/variants/{variant_id}",
            put(put_strava_variant_mapping).delete(delete_strava_variant_mapping),
        )
        .route("/gyms", get(list_gyms).post(create_gym))
        .route(
            "/gyms/{gym_id}",
            get(get_gym_detail).patch(update_gym).delete(delete_gym),
        )
        .route(
            "/gyms/{gym_id}/stations/{station_id}",
            get(get_gym_station_detail),
        )
        .route(
            "/gyms/{gym_id}/configurator-stations",
            get(list_configurator_stations).post(create_configurator_station),
        )
        .route(
            "/gyms/{gym_id}/configurator-stations/{station_id}",
            get(get_configurator_station)
                .patch(update_configurator_station)
                .delete(delete_configurator_station),
        )
        .route(
            "/gyms/{gym_id}/configurator-stations/{station_id}/compatibilities",
            get(get_configurator_station_compatibilities)
                .put(reconcile_configurator_station_compatibilities),
        )
        .route(
            "/exercises/{exercise_id}/variants/{variant_id}/compatibilities",
            get(get_configurator_exercise_variant_compatibilities)
                .put(reconcile_configurator_exercise_variant_compatibilities),
        )
        .route(
            "/load-profiles",
            get(list_load_profiles).post(create_load_profile),
        )
        .route(
            "/load-profiles/{load_profile_id}",
            get(get_load_profile)
                .patch(update_load_profile)
                .delete(delete_load_profile),
        )
        .route("/exercises", get(list_exercises).post(create_exercise))
        .route(
            "/exercises/{exercise_id}",
            get(get_exercise)
                .patch(update_exercise)
                .delete(delete_exercise),
        )
        .route(
            "/exercises/{exercise_id}/variants",
            get(list_exercise_variants).post(create_exercise_variant),
        )
        .route(
            "/exercises/{exercise_id}/variants/{variant_id}",
            get(get_exercise_variant)
                .patch(update_exercise_variant)
                .delete(delete_exercise_variant),
        )
        .route(
            "/training-plans",
            get(list_training_plans).post(create_training_plan),
        )
        .route(
            "/training-plans/{training_plan_id}/save-impact",
            post(assess_training_plan_save),
        )
        .route(
            "/training-plans/{training_plan_id}",
            get(get_training_plan).put(save_training_plan),
        )
        .route(
            "/training-plans/{training_plan_id}/options",
            get(list_training_plan_exercise_variants),
        )
        .route("/workouts", get(list_workouts).post(create_workout))
        .route("/workouts/progress", get(get_workout_progress))
        .route(
            "/workouts/exercises-performance",
            get(get_workout_exercises_performance),
        )
        .route(
            "/active-workout",
            get(get_active_workout).post(create_active_workout),
        )
        .route(
            "/active-workout/{workout_id}",
            put(update_active_workout).delete(cancel_active_workout),
        )
        .route(
            "/active-workout/{workout_id}/exercises/{exercise_position}/option",
            post(select_active_workout_exercise_option),
        )
        .route(
            "/active-workout/{workout_id}/exercises/{exercise_position}/sets",
            post(confirm_active_workout_set),
        )
        .route(
            "/active-workout/{workout_id}/exercises/{exercise_position}/sets/latest",
            delete(delete_latest_active_workout_set),
        )
        .route(
            "/active-workout/{workout_id}/exercises/{exercise_position}/skip",
            post(skip_active_workout_exercise),
        )
        .route(
            "/active-workout/{workout_id}/postpone",
            post(postpone_active_workout_exercise),
        )
        .route(
            "/active-workout/{workout_id}/reopen",
            post(reopen_active_workout_exercise),
        )
        .route(
            "/active-workout/{workout_id}/complete",
            post(complete_active_workout),
        )
        .route(
            "/workouts/{workout_id}/strava-share",
            post(share_workout_on_strava),
        )
        .route("/workouts/{workout_id}/summary", get(get_workout_summary))
        .route("/workouts/{workout_id}", get(get_workout_detail));

    Router::new()
        .route("/health", get(|| async { "ok" }))
        .route("/ready", get(super::ready::ready))
        .route("/auth/login", post(super::auth::login))
        .route("/auth/password", post(super::auth::update_password_handler))
        .route("/auth/logout", post(super::auth::logout))
        .route(
            "/auth/session",
            get(super::auth::session).patch(super::auth::update_session),
        )
        .route(
            "/auth/session/side-menu-middle-clicks",
            post(super::auth::increment_side_menu_middle_click),
        )
        .route("/auth/strava/callback", get(strava_callback))
        .nest(
            "/api",
            api.layer(axum::middleware::from_fn_with_state(
                app_state.clone(),
                middleware::require_session,
            )),
        )
        .layer(axum::Extension(strava))
        .with_state(app_state)
}
