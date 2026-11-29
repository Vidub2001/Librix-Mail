//! Message signé en S/MIME, couvert en entier : le texte affiché doit venir
//! des octets mêmes que la signature couvre (audit 0.5.0, S19), quel que soit
//! le découpage que ferait `mail-parser` du message entier.
#![no_main]

libfuzzer_sys::fuzz_target!(|data: &[u8]| {
    librixmail_lib::fuzz_api::signed_display(data);
});
