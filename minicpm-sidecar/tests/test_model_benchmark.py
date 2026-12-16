import os
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from gateway.server import build_app


def test_benchmark_requires_model():
    with TestClient(build_app(initial_model=None)) as client:
        assert client.post('/api/benchmark').status_code == 409


@pytest.mark.skipif(not os.getenv('NYX_TEST_MODELS'), reason='requires two GGUF models')
def test_local_switch_and_rollback(tmp_path):
    a, b = sorted(Path(os.environ['NYX_TEST_MODELS']).glob('*.gguf'))[:2]
    with TestClient(build_app(initial_model=a, threads=2, n_gpu_layers=0)) as client:
        for model in (a, b, a):
            if client.get('/api/health').json()['model_name'] != model.name:
                assert client.post('/api/load-model', json={'path': str(model)}).is_success
            response = client.post('/api/benchmark').json()
            print(response)
            assert response['model'] == model.name and response['rate'] > 0
        bad = tmp_path / 'invalid.gguf'
        bad.write_bytes(b'invalid')
        assert client.post('/api/load-model', json={'path': str(bad)}).status_code == 500
        assert client.post('/api/benchmark').json()['model'] == a.name


def test_desktop_session_title(monkeypatch):
    from gateway.clawd_state import ClawdBridge
    titles = []
    monkeypatch.setattr(ClawdBridge, 'post', lambda self, state, **kw: titles.append(kw.get('title')))
    with TestClient(build_app(initial_model=None)):
        assert titles == ['Nyx']
