use super::*;

const SHIFT: u32 = 0xffe1;

pub fn shortcut(key: &str) -> Result<Vec<u32>> {
    let lower = key.to_ascii_lowercase();
    let mut names = lower.split('+');
    let last = names.next_back().ok_or("missing key")?;
    let mut symbols = Vec::new();
    for modifier in names {
        let sym = match modifier {
            "ctrl" => 0xffe3,
            "shift" => SHIFT,
            "alt" => 0xffe9,
            "super" => 0xffeb,
            _ => return Err("unexpected modifier".into()),
        };
        if symbols.contains(&sym) {
            return Err("duplicate modifier".into());
        }
        symbols.push(sym);
    }
    symbols.push(match last {
        "return" | "enter" => 0xff0d,
        "escape" => 0xff1b,
        "tab" => 0xff09,
        "space" => 32,
        "backspace" => 0xff08,
        "delete" => 0xffff,
        "home" => 0xff50,
        "end" => 0xff57,
        "left" => 0xff51,
        "up" => 0xff52,
        "right" => 0xff53,
        "down" => 0xff54,
        "pageup" => 0xff55,
        "pagedown" => 0xff56,
        name if name.len() == 1 && name.as_bytes()[0].is_ascii_alphanumeric() => {
            name.as_bytes()[0].into()
        }
        name if name.starts_with('f') => {
            let n = name[1..].parse::<u32>()?;
            if !(1..=12).contains(&n) {
                return Err("invalid function key".into());
            }
            0xffbd + n
        }
        _ => return Err("unsupported key".into()),
    });
    Ok(symbols)
}

// Resolve the complete input against the active X keymap before pressing anything.
pub fn chords(c: &RustConnection, req: &Request) -> Result<Vec<Vec<u8>>> {
    let first = c.setup().min_keycode;
    let count = c.setup().max_keycode - first + 1;
    let map = c.get_keyboard_mapping(first, count)?.reply()?;
    let lookup = |symbol, level| -> Result<u8> {
        let mut rows = map.keysyms.chunks_exact(map.keysyms_per_keycode.into());
        let index = rows
            .position(|row| row.get(level) == Some(&symbol))
            .ok_or("unmapped key")?;
        Ok(first + index as u8)
    };
    match req {
        Request::PressKey { key } => Ok(vec![shortcut(key)?
            .into_iter()
            .map(|symbol| lookup(symbol, 0))
            .collect::<Result<_>>()?]),
        Request::Type { text } => text
            .bytes()
            .map(|ch| {
                let symbol = u32::from(ch);
                if let Ok(code) = lookup(symbol, 0) {
                    return Ok(vec![code]);
                }
                Ok(vec![lookup(SHIFT, 0)?, lookup(symbol, 1)?])
            })
            .collect(),
        _ => Err("expected keyboard input".into()),
    }
}
