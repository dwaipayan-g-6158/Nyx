import base64
import io
import wave
import pytest
import numpy as np
from gateway import neural_voice


def test_missing_voice_never_downloads_implicitly(tmp_path, monkeypatch):
    monkeypatch.setattr(neural_voice.httpx, 'stream', lambda *a, **kw: pytest.fail('network'))
    with pytest.raises(ValueError, match='not installed'):
        neural_voice.prepare(tmp_path, False)


def test_audio_and_language():
    class Model:
        def create(self, text, voice, lang, speed):
            assert (text, voice, lang, speed) == ('Hello', 'bf_emma', 'en-gb', 1)
            return np.zeros(2400), 24000
    encoded = neural_voice.synthesize(Model(), dict(text='Hello', voice='bf_emma', rate=0))
    with wave.open(io.BytesIO(base64.b64decode(encoded))) as audio:
        assert audio.getnframes() == 2400
        assert audio.getframerate() == 24000
