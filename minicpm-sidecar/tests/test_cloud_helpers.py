"""Pure helpers behind Claude routing: error classification, payload shaping, token check."""

from __future__ import annotations

import json
import subprocess
import sys

import pytest
from _cloud_fakes import (
    DUMMY_KEY,
    SDK_DETAIL,
    sdk_connection_error,
    sdk_error,
    sdk_stream_error,
    sdk_timeout_error,
)

from gateway.cloud import (
    CLOUD_MAX_TOKENS,
    CLOUD_MAX_TOKENS_THINKING,
    COOLDOWN_S,
    DEFAULT_MODEL,
    EFFORT_MODELS,
    FIRST_EVENT_TIMEOUT_S,
    CloudUnavailable,
    classify,
    to_anthropic,
    token_ok,
)


def test_constants():
    assert DEFAULT_MODEL == "claude-sonnet-5-5"
    assert EFFORT_MODELS == {"claude-haiku-5-5", "claude-sonnet-5-5", "claude-opus-5-5", "claude-fable-5-2"}
    assert FIRST_EVENT_TIMEOUT_S == 10.0
    assert COOLDOWN_S == 30.0
    assert CLOUD_MAX_TOKENS == 4096
    assert CLOUD_MAX_TOKENS_THINKING == 8192


# --- to_anthropic ---------------------------------------------------------


def _turn(role: str, content: str) -> dict:
    return {"role": role, "content": content}


def test_to_anthropic_merges_and_drops():
    messages = [
        _turn("assistant", "hi"),
        _turn("user", "a"),
        _turn("user", "b"),
        _turn("assistant", ""),
        _turn("assistant", "c"),
    ]
    assert to_anthropic("S", messages) == ("S", [{"role": "user", "content": "a\n\nb"}])


def test_to_anthropic_keeps_a_middle_assistant_turn():
    messages = [_turn("user", "a"), _turn("assistant", "b"), _turn("user", "c")]
    assert to_anthropic("S", messages) == ("S", messages)


def test_to_anthropic_drops_trailing_assistant_turns():
    # A conversation that ends on an assistant turn is a prefill, which the API rejects.
    messages = [_turn("user", "a"), _turn("assistant", "b"), _turn("user", "c"), _turn("assistant", "d"), _turn("assistant", "e")]
    assert to_anthropic("S", messages) == ("S", messages[:3])


def test_to_anthropic_merges_across_a_dropped_empty_turn():
    messages = [_turn("user", "a"), _turn("assistant", " \n"), _turn("user", "b")]
    assert to_anthropic("", messages) == ("", [{"role": "user", "content": "a\n\nb"}])


def test_to_anthropic_folds_system_messages():
    messages = [_turn("system", "extra"), _turn("user", "a"), _turn("system", "more")]
    assert to_anthropic("S", messages) == ("S\n\nextra\n\nmore", [{"role": "user", "content": "a"}])


def test_to_anthropic_skips_empty_system_parts():
    messages = [_turn("system", "extra"), _turn("system", ""), _turn("user", "a")]
    assert to_anthropic("", messages)[0] == "extra"


def test_to_anthropic_leaves_its_input_alone():
    messages = [_turn("user", "a"), _turn("user", "b")]
    to_anthropic("S", messages)
    assert messages == [_turn("user", "a"), _turn("user", "b")]


PNG = "iVBORw0KGgo="


def _image(media_type: str = "image/png", data: str = PNG) -> dict:
    return {"media_type": media_type, "data": data}


def _image_block(media_type: str = "image/png", data: str = PNG) -> dict:
    return {"type": "image", "source": {"type": "base64", "media_type": media_type, "data": data}}


def test_to_anthropic_turns_a_user_image_into_blocks():
    messages = [{**_turn("user", "What does this say?"), "images": [_image()]}]
    assert to_anthropic("S", messages) == (
        "S",
        [{"role": "user", "content": [_image_block(), {"type": "text", "text": "What does this say?"}]}],
    )


def test_to_anthropic_keeps_a_jpeg_media_type():
    messages = [{**_turn("user", "q"), "images": [_image("image/jpeg", "/9j/4AA=")]}]
    (turn,) = to_anthropic("", messages)[1]
    assert turn["content"][0] == _image_block("image/jpeg", "/9j/4AA=")


def test_to_anthropic_merges_an_image_turn_with_its_neighbour():
    messages = [_turn("user", "a"), {**_turn("user", "b"), "images": [_image()]}]
    assert to_anthropic("", messages)[1] == [
        {"role": "user", "content": [_image_block(), {"type": "text", "text": "a\n\nb"}]},
    ]


def test_to_anthropic_keeps_an_image_with_no_text():
    messages = [{**_turn("user", " "), "images": [_image()]}]
    assert to_anthropic("", messages)[1] == [{"role": "user", "content": [_image_block()]}]


def test_to_anthropic_ignores_images_on_other_roles():
    messages = [_turn("user", "a"), {**_turn("assistant", "b"), "images": [_image()]}, _turn("user", "c")]
    assert to_anthropic("", messages)[1] == [_turn("user", "a"), _turn("assistant", "b"), _turn("user", "c")]


def test_to_anthropic_leaves_image_input_alone():
    messages = [{**_turn("user", "a"), "images": [_image()]}, _turn("user", "b")]
    before = json.loads(json.dumps(messages))
    to_anthropic("S", messages)
    assert messages == before


@pytest.mark.parametrize(
    "messages",
    [
        [],
        [_turn("assistant", "hi")],
        [_turn("user", ""), _turn("assistant", "hi")],
        [_turn("system", "only system"), _turn("assistant", "")],
    ],
    ids=["no-messages", "assistant-only", "empty-user", "system-only"],
)
def test_to_anthropic_without_user_turn_raises(messages):
    with pytest.raises(ValueError):
        to_anthropic("S", messages)


# --- token_ok -------------------------------------------------------------


@pytest.mark.parametrize(
    "header, expected, ok",
    [
        ("abc", "abc", True),
        (None, "abc", False),
        ("abd", "abc", False),
        ("", "", False),
        ("abc", None, False),
        ("abc", "", False),
        ("", "abc", False),
        ("tok\u00e9n", "tok\u00e9n", True),
        ("tok\u00e9n", "token", False),
    ],
)
def test_token_ok(header, expected, ok):
    assert token_ok(header, expected) is ok


# --- classify -------------------------------------------------------------

STATUS_CASES = [
    (400, "request", False, False),
    (401, "auth", True, False),
    (402, "billing", True, False),
    (403, "auth", True, False),
    (404, "model", True, False),
    (408, "timeout", False, True),
    (413, "request", False, False),
    (429, "rate_limit", False, True),
    (500, "server", False, True),
    (503, "server", False, True),
    (529, "overloaded", False, True),
]


@pytest.mark.parametrize(
    "make, reason, sticky, cooldown",
    [(lambda status=status: sdk_error(status), *rest) for status, *rest in STATUS_CASES]
    + [
        (sdk_connection_error, "network", False, True),
        (sdk_timeout_error, "timeout", False, True),
    ],
    ids=[str(case[0]) for case in STATUS_CASES] + ["connection-error", "timeout-error"],
)
def test_classify_table(make, reason, sticky, cooldown):
    _assert_classified(make(), reason, sticky, cooldown)


STREAM_ERROR_CASES = [
    ("overloaded_error", "overloaded", False, True),
    ("rate_limit_error", "rate_limit", False, True),
    ("api_error", "server", False, True),
    ("authentication_error", "auth", True, False),
    ("permission_error", "auth", True, False),
    ("billing_error", "billing", True, False),
    ("not_found_error", "model", True, False),
    ("invalid_request_error", "request", False, False),
    ("timeout_error", "request", False, False),
    ("some_future_error", "request", False, False),
    (None, "request", False, False),
]


@pytest.mark.parametrize(
    "error_type, reason, sticky, cooldown",
    STREAM_ERROR_CASES,
    ids=[str(case[0]) for case in STREAM_ERROR_CASES],
)
def test_classify_stream_error_by_api_type(error_type, reason, sticky, cooldown):
    # An error event inside an HTTP 200 stream: the status says nothing, the API's error type does.
    _assert_classified(sdk_stream_error(error_type), reason, sticky, cooldown)


def _assert_classified(sdk_exc, reason, sticky, cooldown):
    got = classify(sdk_exc)
    assert isinstance(got, CloudUnavailable)
    assert (got.reason, got.sticky, got.cooldown) == (reason, sticky, cooldown)
    # One fixed sentence per reason; nothing the SDK or the API said gets through.
    assert got.args == (CloudUnavailable(reason).args[0],)
    text = str(got)
    assert text and str(sdk_exc) not in text
    assert SDK_DETAIL not in text and DUMMY_KEY not in text


def test_classify_returns_a_cloud_unavailable_unchanged():
    failure = CloudUnavailable("refused")
    assert classify(failure) is failure


def test_classify_unknown_exception_is_a_plain_request_failure():
    got = classify(RuntimeError("something else"))
    assert (got.reason, got.sticky, got.cooldown) == ("request", False, False)
    assert "something else" not in str(got)


def test_classify_import_error_from_inside_the_sdk_is_sdk():
    got = classify(ImportError("No module named 'truststore'"))
    assert (got.reason, got.sticky, got.cooldown) == ("sdk", True, False)


def test_classify_without_sdk(monkeypatch):
    monkeypatch.setitem(sys.modules, "anthropic", None)
    got = classify(RuntimeError("boom"))
    assert (got.reason, got.sticky, got.cooldown) == ("sdk", True, False)
    assert "boom" not in str(got)


def test_cloud_module_imports_without_the_sdk():
    # A fresh interpreter in which `import anthropic` fails: the engine and the gateway must still load,
    # so a build that lacks the SDK keeps answering from the local model.
    code = "import sys; sys.modules['anthropic'] = None; import gateway.cloud, gateway.server"
    done = subprocess.run([sys.executable, "-I", "-c", code], capture_output=True, text=True)
    assert done.returncode == 0, done.stderr
