use super::*;

#[test]
fn rejects_partial_invalid_input_before_sending_events() {
    for input in [
        r#"{"action":"drag","x":0,"y":0,"toX":1280,"toY":5}"#,
        r#"{"action":"click","x":0,"y":-1,"button":"left","clicks":1}"#,
        r#"{"action":"click","x":0,"y":1,"button":"left","clicks":3}"#,
        r#"{"action":"scroll","direction":"down","steps":11}"#,
        r#"{"action":"type","text":"ok\n"}"#,
        r#"{"action":"screenshot","filename":"path"}"#,
    ] {
        assert!(parse(input.as_bytes(), 1280, 800).is_err());
    }
}

#[test]
fn point_at_last_pixel_is_valid() {
    let json = br#"{"action":"move","x":1279,"y":799}"#;
    assert!(parse(json, 1280, 800).is_ok());
}

#[test]
fn shortcut_uses_key_and_modifiers() {
    assert_eq!(
        keyboard::shortcut("ctrl+shift+a").unwrap(),
        [0xffe3, 0xffe1, 97]
    );
    assert_eq!(keyboard::shortcut("Return").unwrap(), [0xff0d]);
    assert!(keyboard::shortcut("ctrl+unsupported").is_err());
}
