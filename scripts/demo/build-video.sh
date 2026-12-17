#!/usr/bin/env bash
# Builds the narrated demo video end to end.
#
#   scripts/demo/build-video.sh <kokoro.onnx> <voices.bin> [out.mp4]
#
# Prereqs: app running (UI on APP_URL, default http://localhost:3000, API with a
# working LLM key), Playwright + Chromium, ffmpeg, `pip install kokoro-onnx soundfile`.
set -euo pipefail
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
MODEL="${1:?kokoro model path}" VOICES="${2:?voices path}" OUT="${3:-$PWD/listinglift-demo.mp4}"
WORK="${WORK_DIR:-$(mktemp -d)}"

if [[ ! -f "$WORK/audio/durations.json" ]]; then
  python3 "$HERE/tts.py" "$MODEL" "$VOICES" "$WORK/audio"
fi
node "$HERE/record.mjs" "$WORK/audio" "$WORK/rec"

# Place each scene's narration at the moment its scene started, then mux.
python3 - "$WORK" "$OUT" <<'EOF'
import json, subprocess, sys, pathlib
work, out = pathlib.Path(sys.argv[1]), sys.argv[2]
tl = json.loads((work / "rec/timeline.json").read_text())
inputs, filters, labels = ["-i", str(work / "rec/video.webm")], [], []
for i, s in enumerate(tl["scenes"], start=1):
    inputs += ["-i", str(work / "audio" / f"{s['id']}.wav")]
    filters.append(f"[{i}:a]adelay={s['startMs']}|{s['startMs']},aresample=48000[a{i}]")
    labels.append(f"[a{i}]")
filters.append(f"{''.join(labels)}amix=inputs={len(labels)}:normalize=0,apad[aout]")
cmd = ["ffmpeg", "-y", "-loglevel", "error", *inputs, "-filter_complex", ";".join(filters),
       "-map", "0:v", "-map", "[aout]", "-t", f"{tl['totalMs'] / 1000:.2f}",
       "-c:v", "libx264", "-preset", "medium", "-crf", "26", "-pix_fmt", "yuv420p", "-r", "25",
       "-c:a", "aac", "-b:a", "128k", "-movflags", "+faststart", out]
subprocess.run(cmd, check=True)
print(f"video: {out}")
EOF
