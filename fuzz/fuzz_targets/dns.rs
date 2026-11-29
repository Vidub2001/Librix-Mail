//! Une réponse DNS (`SRV`, `MX`, `TXT`) lue par le client DNS maison de
//! Linux et macOS : noms compressés, longueurs annoncées (audit 0.5.0).
#![no_main]

libfuzzer_sys::fuzz_target!(|data: &[u8]| {
    #[cfg(not(windows))]
    librixmail_lib::fuzz_api::dns(data);
    #[cfg(windows)]
    let _ = data;
});
