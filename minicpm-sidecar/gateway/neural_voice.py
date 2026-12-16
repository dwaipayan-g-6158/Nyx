"""Local Kokoro worker. Only the explicit install command accesses the network."""
import base64
import hashlib
import io
import json
import sys
import wave
from pathlib import Path

import httpx

SOURCE = 'https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0/'
FILES = {
    'kokoro-v1.0.int8.onnx': '6e742170d309016e5891a994e1ce1559c702a2ccd0075e67ef7157974f6406cb',
    'voices-v1.0.bin': 'bca610b8308e8d99f32e6fe4197e7ec01679264efed0cac9140fe9c29f1fbf7d',
}


def verified(path, digest):
    if not path.is_file():
        return False
    sha = hashlib.sha256()
    with path.open('rb') as f:
        for chunk in iter(lambda: f.read(1024 * 1024), b''):
            sha.update(chunk)
    return sha.hexdigest() == digest


def prepare(folder: Path, install: bool):
    for name, digest in FILES.items():
        path = folder / name
        if verified(path, digest):
            continue
        if not install:
            raise ValueError('Voice not installed')
        folder.mkdir(parents=True, exist_ok=True)
        tmp = path.with_suffix('.part')
        try:
            with httpx.stream('GET', SOURCE + name, follow_redirects=True, timeout=60) as response:
                response.raise_for_status()
                with tmp.open('wb') as f:
                    for chunk in response.iter_bytes():
                        f.write(chunk)
            if not verified(tmp, digest):
                raise ValueError('Invalid voice download')
            tmp.replace(path)
        finally:
            tmp.unlink(missing_ok=True)


def synthesize(engine, data):
    voice = data['voice']
    if voice not in ('af_heart', 'am_michael', 'bf_emma'):
        raise ValueError('Unknown voice')
    samples, rate = engine.create(data['text'][:650], voice=voice,
                                  speed=max(.65, min(1.4, 1 + data['rate'] * .07)),
                                  lang='en-gb' if voice == 'bf_emma' else 'en-us')
    buf = io.BytesIO()
    with wave.open(buf, 'wb') as out:
        out.setparams((1, 2, rate, 0, 'NONE', ''))
        out.writeframes((samples.clip(-1, 1) * 32767).astype('<i2').tobytes())
    return base64.b64encode(buf.getvalue()).decode('ascii')


def serve(folder: Path):
    import onnxruntime as ort
    from kokoro_onnx import Kokoro
    engine = None
    for line in sys.stdin.buffer:
        try:
            data = json.loads(line)
            if engine is None:
                prepare(folder, data.get('install') is True)
                options = ort.SessionOptions()
                options.intra_op_num_threads = 3
                model, voices = [str(folder / key) for key in FILES]
                session = ort.InferenceSession(model, options, providers=['CPUExecutionProvider'])
                engine = Kokoro.from_session(session, voices)
            result = 'ready' if data.get('install') else synthesize(engine, data)
        except Exception:
            result = 'error'
        print('NYX:' + result, flush=True)
