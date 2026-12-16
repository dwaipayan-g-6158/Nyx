import json
from unittest.mock import AsyncMock, patch

from fastapi.testclient import TestClient

from gateway import server


EXPECTED = "Nyx - your personal Desktop pet powered by local LLM."


def test_nyx_identity_across_restarts(tmp_path):
    with patch.object(server, "LlamaServer") as llama:
        llama.return_value.start = AsyncMock()
        llama.return_value.stop = AsyncMock()
        llama.return_value.alive = False
        for question in ["Who are you?", "What’s your name?", "Introduce yourself."]:
            with TestClient(server.build_app(initial_model=tmp_path / "model.gguf")) as client:
                body = {"messages": [{"role": "user", "content": question}]}
                response = client.post("/api/chat", json=body)
                events = [json.loads(line[6:]) for line in response.text.splitlines() if line]
                assert [e["event"] for e in events] == ["start", "delta", "end"]
                assert events[1]["content"] == EXPECTED
                body["stream"] = False
                assert client.post("/api/chat", json=body).json()["content"] == EXPECTED
                body["silent"] = True
                assert client.post("/api/chat", json=body).status_code == 503


def test_identity_prompt_preserves_tasks():
    req = server.ChatRequest(messages=[{"role": "user", "content": "Who are you writing to?"}], system="Be brief.")
    assert not server.IDENTITY_QUESTION.fullmatch(req.messages[0].content)
    prompt = server._build_messages(req)[0]["content"]
    assert EXPECTED in prompt and prompt.endswith("Be brief.")
    req.silent = True
    assert server._build_messages(req)[0]["content"] == "Be brief."
