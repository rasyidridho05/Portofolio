use axum::{extract::State, http::StatusCode};
use axum_extra::extract::cookie::CookieJar;
use serde::Deserialize;
use uuid::Uuid;
use validator::Validate;

use crate::{
    auth::{AuthUser, issue_token, session_cookie, verify_password},
    error::{ApiResult, AppError},
    extract::ValidJson,
    response::Data,
    routes::AppState,
};

#[derive(Deserialize, Validate)]
#[serde(deny_unknown_fields)]
pub struct LoginInput {
    #[validate(email)]
    email: String,
    #[validate(length(min = 1, max = 128))]
    password: String,
}

pub async fn login(
    State(state): State<AppState>,
    jar: CookieJar,
    ValidJson(input): ValidJson<LoginInput>,
) -> ApiResult<(CookieJar, Data<AuthUser>)> {
    let row: Option<(Uuid, String)> =
        sqlx::query_as("SELECT id, password_hash FROM users WHERE email = $1 AND role = 'admin'")
            .bind(input.email.trim().to_lowercase())
            .fetch_optional(&state.db)
            .await?;

    let (user_id, hash) = match row {
        Some((id, hash)) => (Some(id), hash),
        None => (None, state.dummy_hash.to_string()),
    };
    let password = input.password;
    let valid = tokio::task::spawn_blocking(move || verify_password(&password, &hash))
        .await
        .map_err(anyhow::Error::from)?;
    let user_id = user_id.filter(|_| valid).ok_or(AppError::Unauthorized)?;

    let user =
        sqlx::query_as::<_, AuthUser>("SELECT id, email, full_name, role FROM users WHERE id = $1")
            .bind(user_id)
            .fetch_one(&state.db)
            .await?;
    let token = issue_token(user.id, &state.config.jwt_secret)?;
    Ok((
        jar.add(session_cookie(token, &state.config)),
        Data::new(user),
    ))
}

pub async fn logout(State(state): State<AppState>, jar: CookieJar) -> (CookieJar, StatusCode) {
    let mut cookie = session_cookie(String::new(), &state.config);
    cookie.make_removal();
    (jar.add(cookie), StatusCode::NO_CONTENT)
}

pub async fn me(user: AuthUser) -> Data<AuthUser> {
    Data::new(user)
}
