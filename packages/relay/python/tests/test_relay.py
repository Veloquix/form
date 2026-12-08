from __future__ import annotations

import json
import re
from collections.abc import Mapping
from pathlib import Path
from typing import Any

import pytest

from veloquix_form_relay import DEFAULT_ENDPOINT, FormRelay, FormRelayError, parse_submission

SPEC = json.loads((Path(__file__).parents[4] / "spec" / "relay.json").read_text(encoding="utf-8"))
ENDPOINT = "https://forms.example"
GUID = re.compile(r"^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$")


class Veloquix:
    """A stand-in for Veloquix: remembers what it was sent and answers as scripted."""

    def __init__(self, upstream: dict[str, Any] | None) -> None:
        self.upstream = upstream
        self.requests: list[dict[str, Any]] = []

    def __call__(
        self, method: str, url: str, headers: Mapping[str, str], body: bytes, timeout: float
    ) -> tuple[int, str]:
        assert method == "POST"
        self.requests.append({"url": url, "headers": dict(headers), "body": json.loads(body)})
        assert self.upstream is not None, f"unexpected request to {url}"
        text = json.dumps(self.upstream["json"]) if "json" in self.upstream else self.upstream.get("text", "")
        return self.upstream["status"], text


def relay_for(fake: Veloquix, **overrides: Any) -> FormRelay:
    options = {
        "submission_key": SPEC["options"]["submissionKey"],
        "form_id": SPEC["options"]["formId"],
        "endpoint": ENDPOINT + "/",
        "transport": fake,
    }
    return FormRelay(**{**options, **overrides})


@pytest.mark.parametrize("case", SPEC["cases"], ids=lambda case: case["name"])
def test_spec(case: dict[str, Any]) -> None:
    fake = Veloquix(case.get("upstream"))
    relay = relay_for(fake)
    # The page's body arrives as text; a case with "rawBody" is text that isn't even JSON.
    body = case["rawBody"] if "rawBody" in case else json.dumps(case["body"])

    if "error" in case:
        with pytest.raises(FormRelayError) as raised:
            relay.submit(body, case.get("formId"))
        assert case["error"]["says"] in str(raised.value)
        assert raised.value.status == case["error"].get("status")
    else:
        answer = relay.submit(body, case.get("formId"))
        assert answer.status == case["answer"]["status"]
        assert answer.content_type == "application/json"
        assert json.loads(answer.body) == case["answer"]["json"]

    assert len(fake.requests) == case.get("requests", 1)
    if fake.requests:
        sent = fake.requests[0]
        assert sent["url"] == ENDPOINT + SPEC["path"].replace(
            "{formId}", case.get("formId", SPEC["options"]["formId"])
        )
        assert sent["headers"]["X-Submission-Key"] == SPEC["options"]["submissionKey"]
        assert sent["headers"]["Content-Type"] == "application/json"
        assert "origin" not in {name.lower() for name in sent["headers"]}
        if "request" in case:
            expected = dict(case["request"])
            if expected["submissionIdentifier"] == "{generated}":
                assert GUID.match(sent["body"]["submissionIdentifier"])
                expected["submissionIdentifier"] = sent["body"]["submissionIdentifier"]
            assert sent["body"] == expected


def test_posts_to_the_default_endpoint_unless_told_otherwise() -> None:
    assert SPEC["defaultEndpoint"] == DEFAULT_ENDPOINT
    fake = Veloquix({"status": 202, "text": ""})
    relay = FormRelay(submission_key="k", form_id=SPEC["options"]["formId"], transport=fake)
    answer = relay.submit({"fields": {"Q": "A"}})
    assert fake.requests[0]["url"] == f"{DEFAULT_ENDPOINT}/v1/forms/{SPEC['options']['formId']}/submissions"
    # The service said nothing in particular: the answer still tells the page it was recorded, and as what.
    assert json.loads(answer.body) == {
        "submissionIdentifier": fake.requests[0]["body"]["submissionIdentifier"],
        "status": "Recorded",
    }


def test_lets_your_server_say_who_a_submission_is_from() -> None:
    fake = Veloquix({"status": 202, "text": ""})
    submission = parse_submission(
        b'{"submitterName":"Mallory","email":"mallory@example.com","fields":{"Question":"Hello?"}}'
    )
    submission.submitter_name = "Ada Lovelace"
    submission.email = "ada@example.com"
    relay_for(fake).submit(submission)
    assert fake.requests[0]["body"]["submitterName"] == "Ada Lovelace"
    assert fake.requests[0]["body"]["email"] == "ada@example.com"
    assert fake.requests[0]["body"]["fields"] == {"Question": "Hello?"}


def test_says_so_when_veloquix_cannot_be_reached() -> None:
    def offline(
        method: str, url: str, headers: Mapping[str, str], body: bytes, timeout: float
    ) -> tuple[int, str]:
        raise OSError("connection refused")

    with pytest.raises(FormRelayError, match="could not be reached"):
        relay_for(Veloquix(None), transport=offline).submit({"fields": {"Q": "A"}})


def test_will_not_be_built_without_a_key_or_with_a_form_id_that_is_not_one() -> None:
    with pytest.raises(FormRelayError, match="submission_key is required"):
        FormRelay(submission_key="")
    with pytest.raises(FormRelayError, match="not a form id"):
        FormRelay(submission_key="k", form_id="contact")


def test_needs_a_form_from_somewhere() -> None:
    with pytest.raises(FormRelayError, match="No form id"):
        FormRelay(submission_key="k").submit({"fields": {"Q": "A"}})
