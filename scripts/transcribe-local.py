"""Decode one audio recording from stdin using the cached local Whisper model."""
import io
import json
import os
import sys

from faster_whisper import WhisperModel

model = WhisperModel(
    os.environ.get("SOLEN_WHISPER_MODEL", "base"),
    device="cpu",
    compute_type="int8",
    cpu_threads=4,
    local_files_only=True,
)
segments, _ = model.transcribe(
    io.BytesIO(sys.stdin.buffer.read()),
    language="en",
    beam_size=1,
    vad_filter=True,
    condition_on_previous_text=False,
)
print(json.dumps({"text": " ".join(segment.text.strip() for segment in segments).strip()}))
