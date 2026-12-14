//! Docker over the socket (M5-17): state, health and restarts of the containers from the Docker
//! API – also Podman's compatible API. Read only: the module sends three kinds of request, all
//! `GET` (the client knows no other method): the list of all containers, the inspection of one
//! by its checked ID and – only for containers named in `logs` – its output.
//!
//! Whoever may use the socket is root on the host (O4). The veto keeps `docker.sock`,
//! `podman.sock` and `containerd.sock` closed until `allow_docker_socket = true` in `agent.toml`;
//! the socket is checked at every request. The cgroup module `docker` (M5-16) needs no socket.
//!
//! | Metric | Labels | Unit |
//! |---|---|---|
//! | `sermon_docker_socket_up` | – | 1 if the API answered, 0 if not |
//! | `sermon_docker_socket_containers` | `state` | containers by state, all of them |
//! | `sermon_docker_socket_truncated` | – | 1: more containers than reported (`max_containers`) |
//! | `sermon_docker_socket_running` | `container`, `name` | 1 if running |
//! | `sermon_docker_socket_healthy` | `container`, `name` | with a health check: 1 healthy, 0 unhealthy (not while starting) |
//! | `sermon_docker_socket_restarts` | `container`, `name` | restarts by its restart policy (`RestartCount`) |
//! | `sermon_docker_socket_oom_killed` | `container`, `name` | 1 if the OOM killer ended it last |
//! | `sermon_docker_socket_log_gaps` | – | with `logs`: followed containers whose output lost lines this run |
//! | `sermon_docker_socket_watched_up` | `name` | per entry of `watch`: 1 if a matching container runs, 0 if none (also if none exists) |
//!
//! `container` is the short ID of `docker ps` (as in the module `docker`), `name` its name.
//!
//! With `logs` (name patterns), the output of up to 16 of the reported containers goes to the
//! agent's log pipeline (M5-21, [`logs`]): a third read path, `/containers/<id>/logs`.
//!
//! With `watch` (name patterns, V1.1-06), each entry says from the list alone whether a matching
//! container runs – a stopped or removed one is what a rule can't see otherwise. Watched
//! containers are reported first; their samples take room from `max_containers` if needed.

pub mod logs;

use std::collections::BTreeMap;
use std::path::PathBuf;
use std::time::{Duration, UNIX_EPOCH};

use serde_json::Value;
use sermon_core::Sample;

use crate::fields::{strings, timeout};
use crate::http::{Client, HttpError, Options};
use crate::runtime::{MAX_BUDGET, MAX_SAMPLES};
use crate::{BoxFuture, BuildError, Config, Instance, LogLine, Module, Run, RunError, Setup};

const SCHEMA: &str = include_str!("../schemas/docker_socket.json");

/// The states of a container in the API.
pub const STATES: [&str; 7] = [
    "created",
    "running",
    "paused",
    "restarting",
    "removing",
    "exited",
    "dead",
];
/// Samples of a container at most.
const PER_CONTAINER: usize = 4;
/// Samples besides the containers': up, the states, truncated.
const TOTALS: usize = 2 + STATES.len();
/// Most containers reported.
pub const MAX_CONTAINERS: usize = (MAX_SAMPLES - TOTALS) / PER_CONTAINER;
const _: () = assert!(TOTALS + MAX_CONTAINERS * PER_CONTAINER <= MAX_SAMPLES);
/// Most entries of `watch`.
pub const MAX_WATCHED: usize = 16;
/// The longest name taken (the protocol's bound of a label).
const MAX_NAME: usize = 256;

/// The module `docker_socket`.
#[derive(Debug, Clone, Copy, Default)]
pub struct DockerSocket;

impl Module for DockerSocket {
    fn id(&self) -> &'static str {
        "docker_socket"
    }

    fn schema(&self) -> &'static str {
        SCHEMA
    }

    fn build(&self, config: &Config, setup: &Setup<'_>) -> Result<Box<dyn Instance>, BuildError> {
        let socket = PathBuf::from(
            config
                .get("socket")
                .and_then(Value::as_str)
                .unwrap_or("/var/run/docker.sock"),
        );
        setup.veto.socket(&socket)?;
        let max = config
            .get("max_containers")
            .and_then(Value::as_u64)
            .and_then(|m| usize::try_from(m).ok())
            .unwrap_or(30);
        let timeout = timeout(config, "timeout", Duration::from_secs(5))?;
        let client = Client::new(
            setup.veto,
            Options {
                timeout,
                accept: "application/json",
                ..Options::default()
            },
        )?;
        Ok(Box::new(Api {
            client,
            socket,
            max,
            timeout,
            follow: strings(config, "logs").map(str::to_owned).collect(),
            watch: strings(config, "watch")
                .take(MAX_WATCHED)
                .map(str::to_owned)
                .collect(),
            positions: BTreeMap::new(),
        }))
    }
}

/// A container of the list.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Listed {
    /// The full ID (64 hex digits).
    pub id: String,
    /// The name without its `/`.
    pub name: String,
    /// One of [`STATES`], or `None` for an unknown state.
    pub state: Option<&'static str>,
}

/// What the inspection of a container says.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct Inspected {
    /// `State.Running`.
    pub running: bool,
    /// `State.Health.Status` if it has a health check.
    pub health: Option<String>,
    /// `RestartCount`.
    pub restarts: u64,
    /// `State.OOMKilled`.
    pub oom_killed: bool,
    /// `Config.Tty`: its output is a raw stream.
    pub tty: bool,
}

/// The containers reported of `max`, so that the totals, the log gaps, one sample per watched
/// entry and four per container fit a run.
fn reported(max: usize, watched: usize) -> usize {
    max.min((MAX_SAMPLES - TOTALS - 1 - watched) / PER_CONTAINER)
}

fn valid_id(id: &str) -> bool {
    id.len() == 64
        && id
            .bytes()
            .all(|b| b.is_ascii_hexdigit() && !b.is_ascii_uppercase())
}

/// The list of `GET /containers/json?all=1`; entries without a valid ID are skipped.
///
/// # Errors
///
/// If it is no JSON array.
pub fn parse_list(body: &[u8]) -> Result<Vec<Listed>, String> {
    let value: Value = serde_json::from_slice(body).map_err(|_| "not JSON of the Docker API")?;
    let list = value.as_array().ok_or("not a list of containers")?;
    Ok(list
        .iter()
        .filter_map(|c| {
            let id = c.get("Id")?.as_str().filter(|id| valid_id(id))?;
            let name = c
                .get("Names")
                .and_then(Value::as_array)
                .and_then(|n| n.first())
                .and_then(Value::as_str)
                .map(|n| n.trim_start_matches('/'))
                .filter(|n| n.len() <= MAX_NAME && !n.chars().any(char::is_control))
                .unwrap_or_default();
            let state = c.get("State").and_then(Value::as_str);
            Some(Listed {
                id: id.to_owned(),
                name: name.to_owned(),
                state: STATES.into_iter().find(|s| Some(*s) == state),
            })
        })
        .collect())
}

/// The inspection of `GET /containers/<id>/json`.
///
/// # Errors
///
/// If it is no JSON object with a `State`.
pub fn parse_inspect(body: &[u8]) -> Result<Inspected, String> {
    let value: Value = serde_json::from_slice(body).map_err(|_| "not JSON of the Docker API")?;
    let state = value.get("State").ok_or("no state of a container")?;
    Ok(Inspected {
        running: state
            .get("Running")
            .and_then(Value::as_bool)
            .unwrap_or(false),
        health: state
            .get("Health")
            .and_then(|h| h.get("Status"))
            .and_then(Value::as_str)
            .filter(|s| ["starting", "healthy", "unhealthy"].contains(s))
            .map(str::to_owned),
        restarts: value
            .get("RestartCount")
            .and_then(Value::as_u64)
            .unwrap_or(0),
        oom_killed: state
            .get("OOMKilled")
            .and_then(Value::as_bool)
            .unwrap_or(false),
        tty: value
            .get("Config")
            .and_then(|c| c.get("Tty"))
            .and_then(Value::as_bool)
            .unwrap_or(false),
    })
}

struct Api {
    client: Client,
    socket: PathBuf,
    max: usize,
    timeout: Duration,
    /// Name patterns of the containers whose output goes to the logs.
    follow: Vec<String>,
    /// Name patterns of the containers that should run.
    watch: Vec<String>,
    /// Where each followed container's output was taken up to, by ID.
    positions: BTreeMap<String, logs::Position>,
}

impl Api {
    /// `GET path`; `None` if the API doesn't answer.
    async fn get(&self, run: &Run, path: &str) -> Result<Option<Vec<u8>>, RunError> {
        match self.client.get_unix(run, &self.socket, path, true).await {
            Ok(r) if r.status == 200 => Ok(Some(r.body.to_vec())),
            Ok(r) => Err(RunError::Failed(format!("{path}: status {}", r.status))),
            Err(HttpError::Unreachable(_)) => Ok(None),
            Err(e) => Err(e.into()),
        }
    }
}

impl Api {
    /// Hands the new output of `followed` (ID, name, TTY) to the run, at most
    /// [`logs::PER_CONTAINER`] lines each; a container that doesn't answer gives none this time.
    /// Returns the gaps: containers whose output lost lines – an answer cut by `tail`, or one
    /// that couldn't be read even with [`logs::SMALL_TAIL`] (then skipped to the run's time, so
    /// it doesn't fail run after run). Positions of containers no longer followed are forgotten.
    async fn read_logs(&mut self, followed: &[(String, String, bool)], run: &Run) -> usize {
        self.positions
            .retain(|id, _| followed.iter().any(|(f, _, _)| f == id));
        let now = run.now().duration_since(UNIX_EPOCH).unwrap_or_default();
        let at_now = logs::Position::at(
            i64::try_from(now.as_secs()).unwrap_or(i64::MAX),
            now.subsec_nanos(),
        );
        let mut gaps = 0;
        for (id, name, tty) in followed {
            let Some(mut position) = self.positions.get(id).cloned() else {
                self.positions.insert(id.clone(), at_now.clone());
                continue;
            };
            let path = |tail: usize| {
                format!(
                    "/containers/{id}/logs?stdout=1&stderr=1&timestamps=1&since={}&tail={tail}",
                    position.since()
                )
            };
            let body = match self.get(run, &path(logs::TAIL)).await {
                Ok(Some(body)) => body,
                Ok(None) => continue,
                Err(_) => match self.get(run, &path(logs::SMALL_TAIL)).await {
                    Ok(Some(body)) => {
                        gaps += 1;
                        body
                    }
                    Ok(None) => continue,
                    Err(_) => {
                        gaps += 1;
                        self.positions.insert(id.clone(), at_now.clone());
                        continue;
                    }
                },
            };
            let got = logs::parse(&body, *tty);
            if got.len() >= logs::TAIL {
                gaps += 1;
            }
            for line in position.take(got, logs::PER_CONTAINER) {
                let at =
                    UNIX_EPOCH + Duration::new(u64::try_from(line.secs).unwrap_or(0), line.nanos);
                run.log(LogLine {
                    at,
                    name: name.clone(),
                    stderr: line.stderr,
                    message: line.message,
                });
            }
            self.positions.insert(id.clone(), position);
        }
        gaps
    }
}

impl Instance for Api {
    fn timeout(&self) -> Duration {
        (self.timeout + Duration::from_secs(5)).min(MAX_BUDGET)
    }

    fn collect<'a>(&'a mut self, run: &'a Run) -> BoxFuture<'a, Result<Vec<Sample>, RunError>> {
        Box::pin(async move {
            let Some(body) = self.get(run, "/containers/json?all=1").await? else {
                return Ok(vec![Sample::int("sermon_docker_socket_up", 0)]);
            };
            let mut list = parse_list(&body).map_err(RunError::Failed)?;
            let mut samples = vec![Sample::int("sermon_docker_socket_up", 1)];
            for state in STATES {
                let n = list.iter().filter(|c| c.state == Some(state)).count();
                samples.push(
                    Sample::int(
                        "sermon_docker_socket_containers",
                        i64::try_from(n).unwrap_or(i64::MAX),
                    )
                    .label("state", state),
                );
            }
            for pattern in &self.watch {
                let up = list
                    .iter()
                    .any(|c| c.state == Some("running") && logs::matches(pattern, &c.name));
                samples.push(
                    Sample::int("sermon_docker_socket_watched_up", i64::from(up))
                        .label("name", pattern.clone()),
                );
            }
            // Watched ones first, then the running ones, then by name: a stable choice from run
            // to run.
            let watched = |c: &Listed| self.watch.iter().any(|p| logs::matches(p, &c.name));
            list.sort_by(|a, b| {
                (!watched(a), a.state != Some("running"), &a.name).cmp(&(
                    !watched(b),
                    b.state != Some("running"),
                    &b.name,
                ))
            });
            let max = reported(self.max, self.watch.len());
            samples.push(Sample::int(
                "sermon_docker_socket_truncated",
                i64::from(list.len() > max),
            ));
            let mut followed = Vec::new();
            for c in list.iter().take(max) {
                // Gone since the list: nothing to report.
                let Ok(Some(body)) = self.get(run, &format!("/containers/{}/json", c.id)).await
                else {
                    continue;
                };
                let Ok(i) = parse_inspect(&body) else {
                    continue;
                };
                let short = &c.id[..12];
                let label = |s: Sample| s.label("container", short).label("name", c.name.clone());
                samples.push(label(Sample::int(
                    "sermon_docker_socket_running",
                    i64::from(i.running),
                )));
                if let Some(h) = i.health.as_deref().filter(|h| *h != "starting") {
                    samples.push(label(Sample::int(
                        "sermon_docker_socket_healthy",
                        i64::from(h == "healthy"),
                    )));
                }
                samples.push(label(Sample::int(
                    "sermon_docker_socket_restarts",
                    i64::try_from(i.restarts).unwrap_or(i64::MAX),
                )));
                samples.push(label(Sample::int(
                    "sermon_docker_socket_oom_killed",
                    i64::from(i.oom_killed),
                )));
                if followed.len() < logs::MAX_FOLLOWED
                    && self.follow.iter().any(|p| logs::matches(p, &c.name))
                {
                    followed.push((c.id.clone(), c.name.clone(), i.tty));
                }
            }
            let gaps = self.read_logs(&followed, run).await;
            if !self.follow.is_empty() {
                samples.push(Sample::int(
                    "sermon_docker_socket_log_gaps",
                    i64::try_from(gaps).unwrap_or(i64::MAX),
                ));
            }
            Ok(samples)
        })
    }
}

#[cfg(test)]
mod tests;
