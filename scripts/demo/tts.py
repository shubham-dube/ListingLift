"""Generate narration audio for the demo video with Kokoro (local neural TTS).

    python3 scripts/demo/tts.py <model.onnx> <voices.bin> <out_dir>

Writes <out_dir>/<scene-id>.wav and <out_dir>/durations.json ({id: seconds}).
Install: pip install kokoro-onnx soundfile. Model files are published in the
kokoro-onnx GitHub releases (model-files-v1.0).
"""
import json
import pathlib
import sys

import soundfile as sf
from kokoro_onnx import Kokoro

model, voices, out = sys.argv[1], sys.argv[2], pathlib.Path(sys.argv[3])
out.mkdir(parents=True, exist_ok=True)
script = json.loads((pathlib.Path(__file__).parent / "script.json").read_text())
kokoro = Kokoro(model, voices)

# Optional 4th arg "k/n": this worker only renders scenes where index % n == k,
# so several processes can share the work. Existing files are reused.
k, n = (map(int, sys.argv[4].split("/")) if len(sys.argv) > 4 else (0, 1))
for i, scene in enumerate(script["scenes"]):
    wav = out / f"{scene['id']}.wav"
    stamp = out / f"{scene['id']}.txt"  # narration text the wav was made from
    fresh = wav.exists() and stamp.exists() and stamp.read_text() == scene["text"]
    if i % n != k or fresh:
        continue
    samples, rate = kokoro.create(scene["text"], voice=script["voice"], speed=script["speed"], lang="en-us")
    sf.write(wav.with_suffix(".tmp.wav"), samples, rate)
    wav.with_suffix(".tmp.wav").rename(wav)
    stamp.write_text(scene["text"])
    print(f"{scene['id']}: {len(samples) / rate:.1f}s", flush=True)

missing = [s["id"] for s in script["scenes"]
           if not (out / f"{s['id']}.txt").exists() or (out / f"{s['id']}.txt").read_text() != s["text"]]
if missing:
    print(f"still missing: {missing}")
    sys.exit(0)
durations = {s["id"]: round(sf.info(str(out / f"{s['id']}.wav")).duration, 3) for s in script["scenes"]}

(out / "durations.json").write_text(json.dumps(durations, indent=2))
print(f"total narration: {sum(durations.values()) / 60:.1f} min")
