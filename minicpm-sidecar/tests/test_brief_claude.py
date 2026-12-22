"""Call briefs written by Claude: grounding, the local fallback, the token gate and the request sent."""

from __future__ import annotations

import json
import time
from types import SimpleNamespace

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from gateway.brief_claude import BRIEF_SCHEMA, claude_brief, transcript_text
from gateway.brief_jobs import BriefJobs, add_brief_routes
from gateway.chat_gate import ChatGate
from gateway.cloud import FALLBACK_BETA, CloudEngine, CloudUnavailable
from gateway.transcribe_long import Segment

from _cloud_fakes import Clock, FakeClient, Factory

KEY = "sk-ant-api03-" + "x" * 40
TOKEN = "t" * 32
DECK = "I'll send the pricing deck by Friday."
BUDGET = "Our budget is about forty thousand for this."
SEGMENTS = [
    Segment("You", 0, 3000, DECK),
    Segment("Them", 3500, 6000, BUDGET),
    Segment("Them", 65000, 68000, "We will review the contract with legal next week."),
]

CLAUDE_OUT = {
    "summary": ["They have about forty thousand to spend.", "Legal reviews the contract next week."],
    "items": [
        {"kind": "commitment", "text": "Send the pricing deck", "quote": "send the pricing deck by Friday", "owner": "You", "due": "Friday"},
        {"kind": "commitment", "text": "Review the contract", "quote": "review the contract with legal next week", "owner": "Them", "due": "next week"},
        {"kind": "budget", "text": "Budget around 40k", "quote": "budget is about forty thousand", "owner": "Them", "due": ""},
        {"kind": "objection", "text": "Price too high", "quote": "this price is far too high for us", "owner": "Them", "due": ""},
    ],
    "email": {"subject": "Pricing deck and next steps", "body": "Hi,\n\nThanks for the call. I'll send the deck by Friday.\n\nBest"},
}


class FakeCloud:
    def __init__(self, out=None, error=None, ready=True):
        self.out, self.error, self._ready = out, error, ready
        self.calls, self.failures = [], []

    def ready(self):
        return self._ready

    async def complete_json(self, **kwargs):
        self.calls.append(kwargs)
        if self.error is not None:
            raise self.error
        return json.loads(json.dumps(self.out))

    def note_failure(self, failure):
        self.failures.append(failure)


class FakeLlm:
    def __init__(self):
        self.calls = 0

    async def complete_json(self, messages, schema, max_tokens, gate, name="brief_items"):
        self.calls += 1
        return {"subject": "Pricing deck"}


# --- claude_brief ---------------------------------------------------------


def test_transcript_text_stamps_each_turn_with_its_speaker():
    text = transcript_text(SEGMENTS)
    assert "[00:00] You: " + DECK in text
    assert "[01:05] Them: We will review the contract" in text


@pytest.mark.asyncio
async def test_claude_brief_keeps_only_quotes_found_in_the_transcript():
    cloud = FakeCloud(CLAUDE_OUT)
    brief = await claude_brief(SEGMENTS, cloud, "full")
    assert [i.text for i in brief.items] == ["Send the pricing deck", "Budget around 40k", "Review the contract"]  # in transcript order
    assert brief.dropped == 1  # the invented objection quote
    deck = brief.items[0]
    assert (deck.speaker, deck.start_ms, deck.owner, deck.due) == ("You", 0, "You", "Friday")
    assert brief.summary == CLAUDE_OUT["summary"]
    assert brief.email.startswith("Subject: Pricing deck and next steps\n\nHi,")
    assert brief.transcript == SEGMENTS and brief.metrics["talk_ms"]["You"] == 3000
    (call,) = cloud.calls
    assert call["schema"] is BRIEF_SCHEMA and "[00:00] You: " + DECK in call["user"]


@pytest.mark.asyncio
async def test_actions_scope_keeps_commitments_only():
    brief = await claude_brief(SEGMENTS, FakeCloud(CLAUDE_OUT), "actions")
    assert {i.kind for i in brief.items} == {"commitment"}


@pytest.mark.asyncio
async def test_a_malformed_answer_is_a_value_error():
    with pytest.raises(ValueError):
        await claude_brief(SEGMENTS, FakeCloud({"summary": "not a list", "items": [], "email": {}}), "full")


# --- the job: Claude first, the local brief as the fallback ---------------


def _jobs(cloud, tmp_path):
    llm = FakeLlm()
    jobs = BriefJobs(
        llm_factory=lambda: llm, whisper_factory=lambda m: None, gate=ChatGate(), ctx_size=4096,
        calls_dir=tmp_path, cloud=cloud, gateway_token=TOKEN,
    )
    app = FastAPI()
    add_brief_routes(app, jobs)
    return app, jobs, llm


def _post(client, *, claude, token=None):
    body = {"segments": [s.__dict__ for s in SEGMENTS], "scope": "full", "claude": claude}
    headers = {"X-Nyx-Token": token} if token else {}
    job = client.post("/api/brief/transcript", json=body, headers=headers).json()["job_id"]
    for _ in range(200):
        r = client.get(f"/api/brief/{job}").json()
        if r["status"] in ("done", "error"):
            return r
        time.sleep(0.02)
    raise AssertionError("job never finished")


def test_claude_writes_the_brief_when_asked_with_the_token(tmp_path):
    cloud = FakeCloud(CLAUDE_OUT)
    app, _, llm = _jobs(cloud, tmp_path)
    with TestClient(app) as client:
        r = _post(client, claude=True, token=TOKEN)
    assert r["status"] == "done" and r["result"]["engine"] == "claude"
    assert r["result"]["summary"] == CLAUDE_OUT["summary"] and llm.calls == 0


def test_without_the_token_or_the_ask_claude_is_never_called(tmp_path):
    cloud = FakeCloud(CLAUDE_OUT)
    app, _, _ = _jobs(cloud, tmp_path)
    with TestClient(app) as client:
        no_token = _post(client, claude=True)
        no_ask = _post(client, claude=False, token=TOKEN)
    assert cloud.calls == []
    assert no_token["result"]["engine"] == "local" and no_ask["result"]["engine"] == "local"


def test_claude_unavailable_falls_back_to_the_local_brief(tmp_path):
    cloud = FakeCloud(error=CloudUnavailable("network"))
    app, _, llm = _jobs(cloud, tmp_path)
    with TestClient(app) as client:
        r = _post(client, claude=True, token=TOKEN)
    assert r["status"] == "done" and r["result"]["engine"] == "local"
    assert [f.reason for f in cloud.failures] == ["network"] and llm.calls >= 0


def test_a_bad_claude_answer_falls_back_too(tmp_path):
    cloud = FakeCloud({"summary": 3})
    app, _, _ = _jobs(cloud, tmp_path)
    with TestClient(app) as client:
        r = _post(client, claude=True, token=TOKEN)
    assert r["status"] == "done" and r["result"]["engine"] == "local"


def test_claude_not_ready_stays_local(tmp_path):
    cloud = FakeCloud(CLAUDE_OUT, ready=False)
    app, _, _ = _jobs(cloud, tmp_path)
    with TestClient(app) as client:
        r = _post(client, claude=True, token=TOKEN)
    assert cloud.calls == [] and r["result"]["engine"] == "local"


# --- CloudEngine.complete_json --------------------------------------------


def _engine(client, model="claude-sonnet-5-5"):
    engine = CloudEngine(clock=Clock(), client_factory=Factory(client))
    engine.configure(enabled=True, api_key=KEY, model=model, proxy=None)
    return engine


@pytest.mark.asyncio
async def test_complete_json_sends_a_structured_output_request_with_fallbacks():
    client = FakeClient(content=[SimpleNamespace(type="thinking", thinking=""), SimpleNamespace(type="text", text='{"ok": true}')])
    out = await _engine(client).complete_json(system="S", user="U", schema={"type": "object"}, max_tokens=8000)
    assert out == {"ok": True}
    (request,) = client.requests
    assert request["model"] == "claude-sonnet-5-5" and request["max_tokens"] == 8000
    assert request["system"] == "S" and request["messages"] == [{"role": "user", "content": "U"}]
    assert request["output_config"] == {"format": {"type": "json_schema", "schema": {"type": "object"}}, "effort": "medium"}
    assert request["betas"] == [FALLBACK_BETA] and request["fallbacks"] == "default"
    for absent in ("thinking", "temperature", "top_p", "top_k"):
        assert absent not in request


@pytest.mark.asyncio
async def test_complete_json_refusal_is_unavailable():
    client = FakeClient(stop_reason="refusal")
    with pytest.raises(CloudUnavailable) as info:
        await _engine(client).complete_json(system="S", user="U", schema={}, max_tokens=10)
    assert info.value.reason == "refused"


@pytest.mark.asyncio
async def test_complete_json_cut_short_is_a_value_error():
    client = FakeClient(stop_reason="max_tokens", content=[SimpleNamespace(type="text", text='{"ok"')])
    with pytest.raises(ValueError):
        await _engine(client).complete_json(system="S", user="U", schema={}, max_tokens=10)
