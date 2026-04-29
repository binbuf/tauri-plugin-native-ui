// SPDX-License-Identifier: MIT OR Apache-2.0

//! Plugin error type.
//!
//! Errors cross the IPC boundary as strings via the [`Serialize`] impl. The TS
//! side maps known prefixes to typed errors in `@native-ui/tauri`. See
//! `docs/design/02-rust-plugin.md#errors`.

use serde::{Serialize, Serializer};

#[derive(Debug, thiserror::Error)]
pub enum PluginError {
    #[error("window {0:?} not found")]
    WindowNotFound(String),

    #[error("operation not supported on this platform: {0}")]
    Unsupported(&'static str),

    #[error("invalid argument: {0}")]
    InvalidArgument(String),

    #[error("platform call failed: {0}")]
    Platform(String),

    #[error("private API required but disabled")]
    PrivateApiRequired,

    #[error(transparent)]
    Tauri(#[from] tauri::Error),

    #[error(transparent)]
    Serde(#[from] serde_json::Error),
}

impl Serialize for PluginError {
    fn serialize<S: Serializer>(&self, ser: S) -> std::result::Result<S::Ok, S::Error> {
        ser.serialize_str(&self.to_string())
    }
}

pub type Result<T> = std::result::Result<T, PluginError>;
