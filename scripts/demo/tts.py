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

durations = {}
for scene in script["scenes"]:
    samples, rate = kokoro.create(scene["text"], voice=script["voice"], speed=script["speed"], lang="en-us")
    sf.write(out / f"{scene['id']}.wav", samples, rate)
    durations[scene["id"]] = round(len(samples) / rate, 3)
    print(f"{scene['id']}: {durations[scene['id']]}s", flush=True)

(out / "durations.json").write_text(json.dumps(durations, indent=2))
print(f"total narration: {sum(durations.values()) / 60:.1f} min")
