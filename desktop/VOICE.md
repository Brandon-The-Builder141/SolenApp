# Local voice

The microphone uses getUserMedia and MediaRecorder, then sends audio to
`/api/voice/transcribe` on the Solen server. Click the microphone to start;
click it again to stop and send. Recording stops at 60 seconds. Microphone
tracks stop before transcription. No recordings are saved to disk.

Transcription runs locally using Python and faster-whisper on CPU. It uses
the cached `base` model with downloads disabled. This does not use a paid API.
Replies still use the configured chat provider and browser speech synthesis.
Transcription currently uses English. A remote phone connection requires HTTPS.

For another machine, install Python, then run:

```powershell
python -m pip install -r scripts/voice-requirements.txt
python -c "from faster_whisper import WhisperModel; WhisperModel('base', device='cpu', compute_type='int8')"
```

The second command downloads the model once. `SOLEN_PYTHON` may specify a
Python executable and `SOLEN_WHISPER_MODEL` may select another cached model.
Python starts per recording; a persistent worker is a future latency improvement.

`scripts/check-voice.mjs` verifies real audio capture from a WAV test device,
local transcription, chat tool execution, and Settings persistence. It requires
Playwright and Edge, `SOLEN_PLAYWRIGHT_MODULE` if Playwright is outside the repo,
and `SOLEN_VOICE_FIXTURE`: a WAV saying "Remind me to stretch in an hour" followed
by silence. It does not test the physical microphone's input level.
