//! Genera los iconos de la app (PNG + ICO) a partir del icono A del diseño
//! ("Anillo + chispa", paleta "marca") sobre una tesela oscura redondeada.
//!
//! Uso: cargo run --release -- <directorio de salida>
use std::{env, fs, path::Path};

/// Chispa de cuatro puntas, misma fórmula que `SPARK` en ui/js/core.js.
fn spark(cx: f32, cy: f32, r: f32) -> String {
    let k = r * 0.18;
    format!(
        "M{cx} {t} Q{a} {b} {rr} {cy} Q{a} {c} {cx} {bt} Q{d} {c} {l} {cy} Q{d} {b} {cx} {t}Z",
        t = cy - r,
        bt = cy + r,
        rr = cx + r,
        l = cx - r,
        a = cx + k,
        b = cy - k,
        c = cy + k,
        d = cx - k,
    )
}

fn icon_svg() -> String {
    format!(
        r##"<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24">
  <rect x="0" y="0" width="24" height="24" rx="5.5" fill="#18181e"/>
  <g transform="translate(2.4 2.4) scale(0.8)">
    <circle cx="12" cy="12" r="9.5" fill="none" stroke="#ffffff" stroke-opacity="0.18" stroke-width="2.5"/>
    <circle cx="12" cy="12" r="9.5" fill="none" stroke="#D97757" stroke-width="2.5" stroke-linecap="round"
            stroke-dasharray="44.8 59.7" transform="rotate(-90 12 12)"/>
    <path d="{}" fill="#f2f2f5"/>
  </g>
</svg>"##,
        spark(12.0, 12.0, 4.6)
    )
}

fn render_png(tree: &resvg::usvg::Tree, size: u32) -> Vec<u8> {
    let mut pixmap = resvg::tiny_skia::Pixmap::new(size, size).expect("tamaño válido");
    let scale = size as f32 / tree.size().width();
    resvg::render(tree, resvg::tiny_skia::Transform::from_scale(scale, scale), &mut pixmap.as_mut());
    pixmap.encode_png().expect("codificar PNG")
}

/// ICO con imágenes PNG embebidas (válido desde Windows Vista).
fn build_ico(images: &[(u32, Vec<u8>)]) -> Vec<u8> {
    let mut out = Vec::new();
    out.extend_from_slice(&[0, 0, 1, 0]);
    out.extend_from_slice(&(images.len() as u16).to_le_bytes());
    let mut offset = 6 + 16 * images.len() as u32;
    for (size, png) in images {
        let dim = if *size >= 256 { 0 } else { *size as u8 };
        out.extend_from_slice(&[dim, dim, 0, 0]);
        out.extend_from_slice(&1u16.to_le_bytes()); // planes
        out.extend_from_slice(&32u16.to_le_bytes()); // bpp
        out.extend_from_slice(&(png.len() as u32).to_le_bytes());
        out.extend_from_slice(&offset.to_le_bytes());
        offset += png.len() as u32;
    }
    for (_, png) in images {
        out.extend_from_slice(png);
    }
    out
}

fn main() {
    let out_dir = env::args().nth(1).expect("uso: icongen <directorio de salida>");
    let out = Path::new(&out_dir);
    fs::create_dir_all(out).expect("crear directorio");

    let svg = icon_svg();
    let tree = resvg::usvg::Tree::from_str(&svg, &resvg::usvg::Options::default()).expect("SVG válido");
    fs::write(out.join("icon.svg"), &svg).unwrap();

    for (name, size) in [("32x32.png", 32), ("128x128.png", 128), ("128x128@2x.png", 256), ("icon.png", 512)] {
        fs::write(out.join(name), render_png(&tree, size)).unwrap();
    }
    let ico: Vec<(u32, Vec<u8>)> = [16, 24, 32, 48, 64, 128, 256].iter().map(|&s| (s, render_png(&tree, s))).collect();
    fs::write(out.join("icon.ico"), build_ico(&ico)).unwrap();
    println!("iconos generados en {}", out.display());
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_spark_matches_the_one_drawn_by_the_ui() {
        // Mismo trazado que SPARK(10, 20, 5) en ui/js/core.js.
        assert_eq!(spark(10.0, 20.0, 5.0), "M10 15 Q10.9 19.1 15 20 Q10.9 20.9 10 25 Q9.1 20.9 5 20 Q9.1 19.1 10 15Z");
    }

    #[test]
    fn the_icon_is_a_valid_svg_in_the_brand_colours() {
        let svg = icon_svg();
        assert!(svg.contains("#D97757") && svg.contains("#18181e"));
        let tree = resvg::usvg::Tree::from_str(&svg, &resvg::usvg::Options::default()).unwrap();
        let png = render_png(&tree, 48);
        assert_eq!(&png[1..4], b"PNG");
        assert_eq!(u32::from_be_bytes(png[16..20].try_into().unwrap()), 48, "ancho");
        assert_eq!(u32::from_be_bytes(png[20..24].try_into().unwrap()), 48, "alto");
    }

    #[test]
    fn the_ico_lists_each_png_with_its_size_and_offset() {
        let ico = build_ico(&[(16, vec![1, 2, 3]), (256, vec![9; 5])]);
        assert_eq!(&ico[..6], &[0, 0, 1, 0, 2, 0], "cabecera: icono con 2 imágenes");
        assert_eq!(&ico[6..22], &[16, 16, 0, 0, 1, 0, 32, 0, 3, 0, 0, 0, 38, 0, 0, 0]);
        assert_eq!(&ico[22..38], &[0, 0, 0, 0, 1, 0, 32, 0, 5, 0, 0, 0, 41, 0, 0, 0], "256 px se escribe como 0");
        assert_eq!(&ico[38..], &[1, 2, 3, 9, 9, 9, 9, 9]);
    }
}
