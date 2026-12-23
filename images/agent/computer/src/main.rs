mod keyboard;
#[cfg(test)]
mod tests;

use serde::Deserialize;
use std::io::{self, Read};
use std::process::ExitCode;
use x11rb::connection::Connection;
use x11rb::protocol::{xproto::*, xtest::ConnectionExt as _};
use x11rb::rust_connection::RustConnection;
use x11rb::wrapper::ConnectionExt as _;

type Result<T> = std::result::Result<T, Box<dyn std::error::Error>>;

#[derive(Deserialize)]
#[serde(tag = "action", rename_all = "snake_case", deny_unknown_fields)]
enum Request {
    Screenshot {},
    Move {
        x: u16,
        y: u16,
    },
    Click {
        x: u16,
        y: u16,
        button: String,
        clicks: u8,
    },
    Scroll {
        direction: String,
        steps: u8,
    },
    #[serde(rename_all = "camelCase")]
    Drag {
        x: u16,
        y: u16,
        to_x: u16,
        to_y: u16,
    },
    PressKey {
        key: String,
    },
    Type {
        text: String,
    },
}

fn parse(data: &[u8], w: u16, h: u16) -> Result<Request> {
    use Request::*;
    let req = serde_json::from_slice(data)?;
    let inside = |x: u16, y: u16| x < w && y < h;
    let valid = match &req {
        Screenshot {} => true,
        Move { x, y } => inside(*x, *y),
        Click {
            x,
            y,
            button,
            clicks,
        } => {
            inside(*x, *y)
                && matches!(button.as_str(), "left" | "right" | "middle")
                && (1..=2).contains(clicks)
        }
        Scroll { direction, steps } => {
            matches!(direction.as_str(), "up" | "down") && (1..=10).contains(steps)
        }
        Drag { x, y, to_x, to_y } => inside(*x, *y) && inside(*to_x, *to_y),
        PressKey { key } => keyboard::shortcut(key).is_ok(),
        Type { text } => {
            (1..=256).contains(&text.len()) && text.bytes().all(|c| (32..=126).contains(&c))
        }
    };
    if !valid {
        return Err("invalid request".into());
    }
    Ok(req)
}

// TigerVNC runs at depth 24, with a 32-bit little-endian pixel layout.
fn screenshot(c: &RustConnection, screen: &Screen) -> Result<()> {
    let (w, h) = (screen.width_in_pixels, screen.height_in_pixels);
    let frame = c
        .get_image(ImageFormat::Z_PIXMAP, screen.root, 0, 0, w, h, u32::MAX)?
        .reply()?;
    if frame.depth != 24
        || c.setup().image_byte_order != ImageOrder::LSB_FIRST
        || frame.data.len() != usize::from(w) * usize::from(h) * 4
    {
        return Err("unexpected pixel layout".into());
    }
    let mut rgb = Vec::with_capacity(frame.data.len() / 4 * 3);
    for px in frame.data.chunks_exact(4) {
        rgb.extend_from_slice(&[px[2], px[1], px[0]]);
    }
    let mut encoder = png::Encoder::new(io::stdout().lock(), w.into(), h.into());
    encoder.set_color(png::ColorType::Rgb);
    encoder.set_compression(png::Compression::Fast);
    let mut writer = encoder.write_header()?;
    writer.write_image_data(&rgb)?;
    writer.finish()?;
    Ok(())
}

fn input(c: &RustConnection, root: Window, req: Request) -> Result<()> {
    use Request::*;
    let motion = |x, y| c.xtest_fake_input(MOTION_NOTIFY_EVENT, 0, 0, root, x as i16, y as i16, 0);
    let event = |kind, detail| c.xtest_fake_input(kind, detail, 0, 0, 0, 0, 0);
    let mut pending = Vec::new();
    match req {
        Move { x, y } => pending.push(motion(x, y)?),
        Drag { x, y, to_x, to_y } => {
            pending.push(motion(x, y)?);
            pending.push(event(BUTTON_PRESS_EVENT, 1)?);
            pending.push(motion(to_x, to_y)?);
            pending.push(event(BUTTON_RELEASE_EVENT, 1)?);
        }
        Click {
            x,
            y,
            button,
            clicks,
        } => {
            pending.push(motion(x, y)?);
            let code = match button.as_str() {
                "left" => 1,
                "middle" => 2,
                _ => 3,
            };
            for _ in 0..clicks {
                pending.push(event(BUTTON_PRESS_EVENT, code)?);
                pending.push(event(BUTTON_RELEASE_EVENT, code)?);
            }
        }
        Scroll { direction, steps } => {
            let code = if direction == "up" { 4 } else { 5 };
            for _ in 0..steps {
                pending.push(event(BUTTON_PRESS_EVENT, code)?);
                pending.push(event(BUTTON_RELEASE_EVENT, code)?);
            }
        }
        PressKey { .. } | Type { .. } => {
            for chord in keyboard::chords(c, &req)? {
                for &code in &chord {
                    pending.push(event(KEY_PRESS_EVENT, code)?);
                }
                for &code in chord.iter().rev() {
                    pending.push(event(KEY_RELEASE_EVENT, code)?);
                }
            }
        }
        Screenshot {} => return Err("unexpected request".into()),
    }
    // Queue all releases before waiting for any individual event.
    c.sync()?;
    for cookie in pending {
        cookie.check()?;
    }
    Ok(())
}

fn run() -> Result<()> {
    let mut data = Vec::new();
    io::stdin().take(4097).read_to_end(&mut data)?;
    if data.len() > 4096 {
        return Err("request too large".into());
    }
    let (c, index) = x11rb::connect(Some(":1"))?;
    let screen = &c.setup().roots[index];
    let (w, h) = (screen.width_in_pixels, screen.height_in_pixels);
    if w > 1920 || h > 1080 {
        return Err("unexpected geometry".into());
    }
    match parse(&data, w, h)? {
        Request::Screenshot {} => screenshot(&c, screen),
        request => input(&c, screen.root, request),
    }
}

fn main() -> ExitCode {
    std::panic::set_hook(Box::new(|_| {}));
    if run().is_ok() {
        ExitCode::SUCCESS
    } else {
        ExitCode::FAILURE
    }
}
