//! Bentuk respons sukses: `{ "data": ..., "meta": ... }`.
use axum::{
    Json,
    response::{IntoResponse, Response},
};
use serde::Serialize;
use serde_json::{Value, json};

pub struct Data<T> {
    data: T,
    meta: Value,
}

impl<T: Serialize> Data<T> {
    pub fn new(data: T) -> Self {
        Self {
            data,
            meta: json!({}),
        }
    }
}

impl<T: Serialize> Data<Vec<T>> {
    pub fn list(data: Vec<T>) -> Self {
        let meta = json!({ "total": data.len() });
        Self { data, meta }
    }
}

impl<T: Serialize> IntoResponse for Data<T> {
    fn into_response(self) -> Response {
        Json(json!({ "data": self.data, "meta": self.meta })).into_response()
    }
}
