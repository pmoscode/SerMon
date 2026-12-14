//! The parsers of the modules read text of other programs and services (ADR 0039): the
//! listening sockets of /proc/net and the cgroups of processes for the discovery (M5-04,
//! V1.1-07), the URLs of the configuration and of
//! redirects and the certificates of services (M5-08), the answers of the services the modules
//! ask. The first byte picks the parser. No input may panic, and what is taken stays in its
//! bounds.
#![no_main]

use libfuzzer_sys::fuzz_target;
use sermon_modules::discovery::{self, MAX_FACTS};
use sermon_modules::http::Url;
use sermon_modules::prometheus::expo;
use sermon_modules::x509;
use sermon_modules::{apache, docker_socket, nginx, redis, systemd_units};

fuzz_target!(|data: &[u8]| {
    let Some((&pick, rest)) = data.split_first() else {
        return;
    };
    let text = String::from_utf8_lossy(rest);
    match pick % 11 {
        0 => {
            let listeners = discovery::parse_tcp(&text);
            assert!(listeners.len() <= MAX_FACTS);
        }
        4 => {
            let units = systemd_units::parse_show(&text);
            assert!(units.len() <= systemd_units::MAX_UNITS);
            for u in &units {
                for v in [&u.id, &u.load, &u.active, &u.sub] {
                    assert!(v.len() <= 255 && !v.chars().any(char::is_control));
                }
            }
        }
        5 => {
            if let Ok(s) = nginx::parse_stub_status(&text) {
                assert!(text.len() <= 4096 && s.active < u64::MAX);
            }
        }
        6 => {
            if let Ok(s) = apache::parse_server_status(&text) {
                assert!(text.len() <= 64 * 1024 && s.slots > 0);
            }
        }
        7 => {
            if let Ok(info) = redis::parse_info(&text) {
                assert!(text.len() <= redis::MAX_INFO && info.used_memory.is_some());
            }
        }
        8 => {
            let page = expo::parse(&text);
            for s in &page.series {
                assert!(s.value.is_finite() && s.labels.len() <= expo::MAX_LABELS);
                assert!(!s.name.is_empty() && !s.name.ends_with("_created"));
                let series = expo::canonical(&s.labels);
                assert!(!series.chars().any(char::is_control), "escaped");
            }
        }
        9 => {
            if let Ok(list) = docker_socket::parse_list(rest) {
                for c in &list {
                    assert!(c.id.len() == 64 && c.id.bytes().all(|b| b.is_ascii_hexdigit()));
                    assert!(c.name.len() <= 256 && !c.name.chars().any(char::is_control));
                }
            }
            let _ = docker_socket::parse_inspect(rest);
            for tty in [false, true] {
                for line in docker_socket::logs::parse(rest, tty) {
                    assert!(line.nanos < 1_000_000_000 && !line.message.contains('\n'));
                }
            }
        }
        2 => {
            if let Some(v) = x509::validity(rest) {
                // Years 0 to 9999 at most.
                assert!(v.not_before >= -62_167_219_200 && v.not_after <= 253_402_300_799);
            }
        }
        3 => {
            let (base, location) = text.split_at(text.floor_char_boundary(text.len() / 2));
            if let Ok(url) = Url::parse(base) {
                assert!(
                    url.host()
                        .bytes()
                        .all(|b| b.is_ascii_alphanumeric() || b".-:".contains(&b))
                );
                let label = url.label();
                let authority = label.split('/').nth(2).unwrap_or_default();
                assert!(label.len() <= 512 && !label.contains('?') && !authority.contains('@'));
                if let Ok(next) = url.join(location) {
                    assert!(!next.host().is_empty());
                }
            }
        }
        10 => {
            if let Some(container) = discovery::container_of(&text) {
                assert!(text.contains(container));
                let last = container.rsplit('/').next().unwrap_or_default();
                let id = last.strip_suffix(".scope").unwrap_or(last);
                let id = id.rsplit('-').next().unwrap_or(id);
                assert!(id.len() == 64 && id.bytes().all(|b| b.is_ascii_hexdigit()));
            }
        }
        _ => {
            let sockets = discovery::parse_unix(&text);
            assert!(sockets.len() <= MAX_FACTS);
            for s in &sockets {
                assert!(s.starts_with('/') && s.len() <= 108);
                assert!(!s.chars().any(char::is_control));
            }
        }
    }
});
