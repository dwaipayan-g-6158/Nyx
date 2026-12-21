import json
from unittest.mock import AsyncMock, patch

from fastapi.testclient import TestClient

from gateway import server
from gateway.cloud import CloudEngine


EXPECTED = "Nyx - your personal Desktop pet powered by local LLM."
TOKEN = "gateway-token-for-tests"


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


def _ask(client, question="Who are you?", *, headers=None, **fields):
    body = {"messages": [{"role": "user", "content": question}], **fields}
    return client.post("/api/chat", json=body, headers=headers)


def _events(response):
    return [json.loads(line[6:]) for line in response.text.splitlines() if line]


def test_identity_names_the_claude_model_while_claude_answers(tmp_path):
    engine = CloudEngine()
    engine.configure(enabled=True, api_key="sk-ant-identity-test", model="claude-opus-5-5", proxy=None)
    cloud_answer = server.IDENTITY_CLOUD.format(label="Claude Opus 5.5")
    assert cloud_answer == "Nyx - your personal Desktop pet, powered by Claude Opus 5.5 while online and a local LLM otherwise."
    auth = {"X-Nyx-Token": TOKEN}
    claude = {"engine": "claude", "model": "claude-opus-5-5"}

    with patch.object(server, "LlamaServer") as llama:
        llama.return_value.alive = False  # the canned answer needs no model at all
        client = TestClient(server.build_app(initial_model=tmp_path / "model.gguf", cloud=engine, gateway_token=TOKEN))

        for question in ["Who are you?", "What’s your name?", "What powers you?"]:
            events = _events(_ask(client, question, headers=auth))
            assert events == [
                {"event": "start", **claude},
                {"event": "delta", "content": cloud_answer},
                {"event": "end"},
            ]
        blocking = _ask(client, headers=auth, stream=False).json()
        assert blocking == {"content": cloud_answer, "thinking": None, **claude}

        # Without the token or with a wrong one, Claude is not the route: the local line stays.
        for headers in (None, {"X-Nyx-Token": "not-the-token"}, {"Origin": "null"}):
            events = _events(_ask(client, headers=headers))
            assert events[0] == {"event": "start", "engine": "local"}
            assert events[1]["content"] == EXPECTED
            assert _ask(client, headers=headers, stream=False).json()["content"] == EXPECTED
        assert _ask(client, silent=True).status_code == 503  # silent, no token, no local model

        engine.configure(enabled=False, api_key="sk-ant-identity-test", model="claude-opus-5-5", proxy=None)
        events = _events(_ask(client, headers=auth))
        assert events[0] == {"event": "start", "engine": "local"} and events[1]["content"] == EXPECTED


def test_identity_line_in_the_system_prompt_follows_the_route():
    req = server.ChatRequest(messages=[{"role": "user", "content": "Who are you writing to?"}], system="Be brief.")
    line = server.IDENTITY_CLOUD.format(label="Claude Sonnet 5.5")
    prompt = server._build_messages(req, line)[0]["content"]
    assert prompt == f"Your name is Nyx. When asked about your identity, answer exactly: {line}\nBe brief."
    assert server.IDENTITY not in prompt
