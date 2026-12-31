// File adapter for Telegram TinyASR. Input is ffmpeg mono 16 kHz s16le.
use std::{env, fmt::Write, fs, path::Path};
use tinyasr::{Models, Transcription, Word, lid};

fn stamp(ms: u64) -> String {
    format!(
        "{:02}:{:02}:{:02},{:03}",
        ms / 3600000,
        ms / 60000 % 60,
        ms / 1000 % 60,
        ms % 1000
    )
}
#[derive(Default)]
struct Captions {
    out: String,
    line: String,
    count: usize,
    start: u64,
    end: u64,
}
impl Captions {
    fn flush(&mut self, limit: u64) {
        if self.line.is_empty() {
            return;
        }
        // Some single-word predictions have a 40 ms end timestamp.
        self.end = self.end.max((self.start + 800).min(limit));
        self.count += 1;
        writeln!(
            self.out,
            "{}\n{} --> {}\n{}\n",
            self.count,
            stamp(self.start),
            stamp(self.end),
            self.line
        )
        .unwrap();
        self.line.clear();
    }
    fn add(&mut self, w: Word) {
        let s = w.text.trim();
        if s.is_empty() {
            return;
        }
        let from = (w.start * 1000.).round() as u64;
        let to = (w.end * 1000.).round() as u64;
        if self.line.ends_with(['。', '？', '！', '.', '?', '!'])
            || from > self.end + 750
            || to > self.start + 5500
            || self.line.chars().count() + s.chars().count() > 64
        {
            self.flush(from);
        }
        if self.line.is_empty() {
            self.start = from.max(self.end);
        } else if !w.join {
            self.line.push(' ');
        }
        self.line.push_str(s);
        self.end = to.max(self.start + 1).max(self.end);
    }
}

// Split long pauses before decoding so that a single hypothesis cannot skip
// a whole sentence between pauses. Keep padding on both sides of each cut.
fn sections(pcm: &[f32]) -> Vec<std::ops::Range<usize>> {
    const FRAME: usize = 320; // 20 ms
    let mut spans = Vec::new();
    let mut start = 0;
    let mut last_voice = 0;
    for (i, frame) in pcm.chunks(FRAME).enumerate() {
        if frame.iter().any(|x| x.abs() > 0.003) {
            let pos = i * FRAME;
            if pos >= last_voice + 35 * FRAME {
                if last_voice > start {
                    spans.push(start..last_voice + 15 * FRAME);
                }
                start = pos - 15 * FRAME;
            }
            last_voice = pos + frame.len();
        }
    }
    if last_voice > start {
        spans.push(start..pcm.len().min(last_voice + 15 * FRAME));
    }
    spans
}

fn run(
    root: &Path,
    language: &str,
    input: &Path,
    output: &Path,
) -> Result<(), Box<dyn std::error::Error>> {
    let vad = root.join("silero_vad.onnx");
    let raw = fs::read(input)?;
    if raw.is_empty() || raw.len() % 2 != 0 || raw.len() > 1200 * 32000 {
        return Err("invalid PCM length".into());
    }
    let pcm: Vec<f32> = raw
        .chunks_exact(2)
        .map(|v| i16::from_le_bytes([v[0], v[1]]) as f32 / 32768.)
        .collect();
    drop(raw);
    let lang = if language == "auto" {
        let mut lid = lid::Model::from_file(root.join("tinylid.bin"))?;
        lid.set_vad(&fs::read(&vad)?)?;
        // TinyLID uses at most 30 seconds of voiced audio. Include extra
        // headroom for pauses and skip leading digital silence.
        let begin = pcm.iter().position(|x| x.abs() > 0.001).unwrap_or(0);
        let sample = &pcm[begin..pcm.len().min(begin + 60 * 16000)];
        lid.detect(sample, &["ja", "en", "vi"])
            .ok_or("no speech detected")?
            .0
    } else {
        language.to_owned()
    };
    let model = match lang.as_str() {
        "vi" => "vi.tzf",
        "ja" => "ja.tzf",
        "en" => "en-es-it-pt.tzf",
        _ => return Err("unsupported language".into()),
    };
    let models = Models::load_file(root.join(model), vad)?;
    let mut subs = Captions::default();
    for span in sections(&pcm) {
        let limit = span.end as u64 / 16;
        let offset = span.start as f32 / 16000.;
        let mut tr = Transcription::new(&models, &lang, tinyasr::DEFAULT_BEAM)?;
        let mut emit = |mut w: Word| {
            w.start += offset;
            w.end += offset;
            subs.add(w);
        };
        for block in pcm[span].chunks(16000 * 5) {
            tr.push(block);
            tr.by_ref().flatten().for_each(&mut emit);
        }
        tr.finish();
        tr.flatten().for_each(emit);
        subs.flush(limit);
    }
    if subs.out.is_empty() {
        return Err("no speech".into());
    }
    fs::write(output, subs.out)?;
    Ok(())
}
fn main() -> Result<(), Box<dyn std::error::Error>> {
    let a: Vec<_> = env::args().collect();
    if a.len() != 5 {
        return Err("usage: hq-tinyasr MODEL_DIR ja|vi|en|auto INPUT.pcm OUTPUT.srt".into());
    }
    run(Path::new(&a[1]), &a[2], Path::new(&a[3]), Path::new(&a[4]))
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn split_long_pauses_only() {
        let mut pcm = vec![0.; 16000 * 3];
        assert!(sections(&pcm).is_empty());
        pcm[0] = 0.5;
        pcm[3200] = 0.4;
        pcm[32000] = -0.6;
        assert_eq!(sections(&pcm), vec![0..8320, 27200..37120]);
    }
    #[test]
    fn subtitles() {
        let mut c = Captions::default();
        for (text, start, end, join) in [
            ("雪", 0.12, 0.4, false),
            ("です。", 0.4, 1.23, true),
            ("Xin", 2., 2.3, false),
            ("chào", 2.4, 3., false),
        ] {
            c.add(Word {
                text: text.into(),
                start,
                end,
                join,
            });
        }
        c.flush(3000);
        assert_eq!(
            c.out,
            "1\n00:00:00,120 --> 00:00:01,230\n雪です。\n\n2\n00:00:02,000 --> 00:00:03,000\nXin chào\n\n"
        );
        assert_eq!(stamp(3661234), "01:01:01,234");
    }
}
