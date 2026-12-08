//! The agent's TLS negotiates the post-quantum hybrid key exchange (ADR 0047): a recording of
//! today's traffic stays unreadable even with a quantum computer later. In memory, without network.
#![allow(clippy::unwrap_used, clippy::panic)]

use std::sync::Arc;

use rustls::crypto::CryptoProvider;
use rustls::pki_types::{CertificateDer, PrivateKeyDer, PrivatePkcs8KeyDer, ServerName};
use rustls::{ClientConnection, NamedGroup, ServerConfig, ServerConnection};
use sermon_transport::fingerprint::Fingerprint;
use sermon_transport::tls::{ServerTrust, enrollment_config, provider};

/// A server that accepts only the post-quantum hybrid group.
fn post_quantum_only_server() -> (Arc<ServerConfig>, Fingerprint) {
    let key = rcgen::KeyPair::generate().unwrap();
    let cert = rcgen::CertificateParams::new(vec!["localhost".to_owned()])
        .unwrap()
        .self_signed(&key)
        .unwrap();
    let der = CertificateDer::from(cert.der().to_vec());
    let pin = Fingerprint::of(&der);
    let provider = CryptoProvider {
        kx_groups: provider()
            .kx_groups
            .iter()
            .copied()
            .filter(|group| group.name() == NamedGroup::X25519MLKEM768)
            .collect(),
        ..(*provider()).clone()
    };
    let config = ServerConfig::builder_with_provider(Arc::new(provider))
        .with_safe_default_protocol_versions()
        .unwrap()
        .with_no_client_auth()
        .with_single_cert(
            vec![der],
            PrivateKeyDer::Pkcs8(PrivatePkcs8KeyDer::from(key.serialize_der())),
        )
        .unwrap();
    (Arc::new(config), pin)
}

/// Moves the TLS records between both ends until the handshake is done.
fn handshake(client: &mut ClientConnection, server: &mut ServerConnection) {
    for _ in 0..20 {
        if !client.is_handshaking() && !server.is_handshaking() {
            return;
        }
        let mut buf = Vec::new();
        client.write_tls(&mut buf).unwrap();
        server.read_tls(&mut buf.as_slice()).unwrap();
        server.process_new_packets().unwrap();
        buf.clear();
        server.write_tls(&mut buf).unwrap();
        client.read_tls(&mut buf.as_slice()).unwrap();
        client.process_new_packets().unwrap();
    }
    panic!("the handshake did not finish");
}

#[test]
fn the_provider_offers_the_post_quantum_hybrid_group_first() {
    let groups: Vec<NamedGroup> = provider().kx_groups.iter().map(|g| g.name()).collect();
    assert_eq!(
        groups.first(),
        Some(&NamedGroup::X25519MLKEM768),
        "key exchange groups {groups:?}"
    );
}

#[test]
fn a_server_with_only_the_post_quantum_group_is_reached() {
    let (server_config, pin) = post_quantum_only_server();
    let client_config = enrollment_config(&ServerTrust::Pinned(pin)).unwrap();
    let mut client =
        ClientConnection::new(client_config, ServerName::try_from("localhost").unwrap()).unwrap();
    let mut server = ServerConnection::new(server_config).unwrap();
    handshake(&mut client, &mut server);
    assert_eq!(
        client
            .negotiated_key_exchange_group()
            .map(rustls::crypto::SupportedKxGroup::name),
        Some(NamedGroup::X25519MLKEM768)
    );
}
