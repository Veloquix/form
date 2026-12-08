"""The server side of a relayed Veloquix form.

The form, given a ``relayUrl``, posts to your server instead of to Veloquix. Your route checks the
request however it likes and hands the body to :meth:`FormRelay.submit`, which passes it on with
your server key and gives you the answer to send back. The key never reaches a browser::

    relay = FormRelay(form_id=FORM_ID, submission_key=os.environ["VELOQUIX_SUBMISSION_KEY"])

    @app.post("/api/contact")
    async def contact(request: Request) -> Response:
        answer = relay.submit(await request.body())
        return Response(answer.body, status_code=answer.status, media_type=answer.content_type)

It needs nothing but the standard library.
"""

from __future__ import annotations

import json
import re
import urllib.error
import urllib.parse
import urllib.request
import uuid
from collections.abc import Callable, Mapping
from dataclasses import dataclass, field
from typing import Any

__all__ = [
    "DEFAULT_ENDPOINT",
    "FormRelay",
    "FormRelayError",
    "FormSubmission",
    "RelayAnswer",
    "Transport",
    "parse_submission",
]

DEFAULT_ENDPOINT = "https://omni-ingress.live.veloquix.com"
_GUID = re.compile(r"^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$", re.IGNORECASE)

Transport = Callable[[str, str, Mapping[str, str], bytes, float], tuple[int, str]]
"""Sends one request: ``(method, url, headers, body, timeout)`` to ``(status, text)``.

The default uses :mod:`urllib`. Pass your own to go through a proxy, a session, or a test double.
"""


@dataclass
class FormSubmission:
    """A submission as Veloquix takes it."""

    fields: dict[str, str] = field(default_factory=dict)
    """The answers, by label: between 1 and 28 of them."""
    submission_identifier: str | None = None
    """Identifies the submission, so that sending it twice records it once. Made for you when missing."""
    submitter_name: str | None = None
    contact: str | None = None
    """How the person says they can be reached."""
    email: str | None = None


@dataclass(frozen=True)
class RelayAnswer:
    """What to send back to the form: write all three to your response as they are."""

    status: int
    body: str
    """JSON, already serialized."""
    content_type: str = "application/json"


class FormRelayError(Exception):
    """Something is wrong on your side of the relay, or Veloquix could not be reached.

    The configuration or the key is at fault, not the visitor: let it become a 500, and read it in
    your logs. ``status`` is what Veloquix answered with, when it answered.
    """

    def __init__(self, message: str, status: int | None = None) -> None:
        super().__init__(message)
        self.status = status


def parse_submission(body: str | bytes | Mapping[str, Any] | None) -> FormSubmission:
    """Read a submission out of whatever the page sent: the request body, raw or already parsed.

    Only what Veloquix asks for is kept; answers are written as text; anything else is dropped.
    Never raises: a body that isn't a submission comes back with no answers, which
    :meth:`FormRelay.submit` turns into a 400 for the page.
    """
    source: Any = body
    if isinstance(source, bytes | str):
        try:
            source = json.loads(source)
        except ValueError:
            source = None
    submission = FormSubmission()
    if not isinstance(source, Mapping):
        return submission

    identifier = source.get("submissionIdentifier")
    if isinstance(identifier, str) and _GUID.match(identifier):
        submission.submission_identifier = identifier
    submission.submitter_name = _words(source.get("submitterName"))
    submission.contact = _words(source.get("contact"))
    submission.email = _words(source.get("email"))

    answers = source.get("fields")
    if isinstance(answers, Mapping):
        for label, value in answers.items():
            if isinstance(value, str):
                text = value.strip()
            elif isinstance(value, bool | int | float):
                # As JSON writes them: true, 12, 1.5.
                text = json.dumps(value)
            else:
                text = ""
            if isinstance(label, str) and label.strip() and text:
                submission.fields[label.strip()] = text
    return submission


def _words(value: Any) -> str | None:
    return value.strip() or None if isinstance(value, str) else None


def _urllib_transport(
    method: str, url: str, headers: Mapping[str, str], body: bytes, timeout: float
) -> tuple[int, str]:
    request = urllib.request.Request(url, data=body, headers=dict(headers), method=method)
    try:
        with urllib.request.urlopen(request, timeout=timeout) as response:
            return response.status, response.read().decode("utf-8", "replace")
    except urllib.error.HTTPError as refusal:
        return refusal.code, refusal.read().decode("utf-8", "replace")


def _answer(status: int, payload: Mapping[str, Any]) -> RelayAnswer:
    return RelayAnswer(status, json.dumps(payload, separators=(",", ":"), ensure_ascii=False))


def _clip(text: str) -> str:
    return text.strip()[:300]


def _said(text: str) -> str:
    """Return the words in a refusal, whether it came as text, a JSON string, or a problem object."""
    try:
        parsed = json.loads(text)
    except ValueError:
        return _clip(text)
    if isinstance(parsed, str):
        return _clip(parsed)
    if isinstance(parsed, dict):
        words = parsed.get("detail") if isinstance(parsed.get("detail"), str) else parsed.get("title")
        return _clip(words) if isinstance(words, str) else ""
    return ""


class FormRelay:
    """Passes form submissions on to Veloquix with your server key.

    Make one and keep it; it is safe to share between threads.

    :param submission_key: the server key for your forms, from the portal. Keep it in your server's
        secret store.
    :param form_id: the form submissions go to, unless a call names another.
    :param endpoint: the Veloquix endpoint. Only needed outside the default region.
    :param timeout: how long to wait for Veloquix, in seconds.
    :param transport: sends the requests, instead of :mod:`urllib`.
    """

    def __init__(
        self,
        *,
        submission_key: str,
        form_id: str | None = None,
        endpoint: str = DEFAULT_ENDPOINT,
        timeout: float = 10.0,
        transport: Transport | None = None,
    ) -> None:
        if not submission_key:
            raise FormRelayError(
                "submission_key is required: the server key for your forms, from the portal."
            )
        if form_id is not None and not _GUID.match(form_id):
            raise FormRelayError(f'"{form_id}" is not a form id.')
        self._submission_key = submission_key
        self._form_id = form_id
        self._endpoint = (endpoint or DEFAULT_ENDPOINT).rstrip("/")
        self._timeout = timeout
        self._transport = transport or _urllib_transport

    def submit(
        self, submission: FormSubmission | str | bytes | Mapping[str, Any] | None, form_id: str | None = None
    ) -> RelayAnswer:
        """Pass a submission on to Veloquix and return the answer for the page.

        The answer is 202 once it is recorded, 400 when it can't be accepted (with why), or 404 when
        the form isn't taking submissions. Raises :class:`FormRelayError` when the fault is on your
        side or Veloquix is unreachable.

        ``submission`` is the request body, raw or parsed, or a :class:`FormSubmission`. To set who
        it is from on your own authority, parse first, change it, then submit::

            submission = parse_submission(body)
            submission.email = user.email
            relay.submit(submission)
        """
        form = form_id or self._form_id
        if not form or not _GUID.match(form):
            raise FormRelayError(
                f'"{form}" is not a form id.'
                if form
                else "No form id: give form_id to the relay, or with the call."
            )
        parsed = submission if isinstance(submission, FormSubmission) else parse_submission(submission)
        if not parsed.fields:
            return _answer(400, {"error": "A submission needs at least one answer."})

        identifier = parsed.submission_identifier or str(uuid.uuid4())
        sent: dict[str, Any] = {"submissionIdentifier": identifier}
        for key, value in (
            ("submitterName", parsed.submitter_name),
            ("contact", parsed.contact),
            ("email", parsed.email),
        ):
            if value:
                sent[key] = value
        sent["fields"] = parsed.fields

        url = f"{self._endpoint}/v1/forms/{form}/submissions"
        # No Origin: a request that carries both an origin and a key is refused, as a key found in a
        # browser would be.
        headers = {
            "Content-Type": "application/json",
            "Accept": "application/json",
            "X-Submission-Key": self._submission_key,
        }
        try:
            status, text = self._transport("POST", url, headers, json.dumps(sent).encode(), self._timeout)
        except Exception as failure:
            raise FormRelayError(f"Veloquix could not be reached at {self._endpoint}: {failure}") from failure

        if 200 <= status < 300:
            try:
                recorded = json.loads(text)
            except ValueError:
                recorded = None
            if not isinstance(recorded, dict):
                recorded = {"submissionIdentifier": identifier, "status": "Recorded"}
            return _answer(status, recorded)
        if status == 400:
            return _answer(400, {"error": _said(text) or "The submission was not accepted."})
        if status == 413:
            return _answer(413, {"error": "The submission is too large."})
        if status == 404:
            return _answer(404, {"error": "This form is not taking submissions."})
        if status in (401, 403):
            raise FormRelayError(
                f"Veloquix refused the submission key ({status}). Check the key, that it has not been "
                "rotated or revoked, and that it may be used with this form.",
                status,
            )
        raise FormRelayError(f"The form service failed ({status}): {_clip(text)}", status)
