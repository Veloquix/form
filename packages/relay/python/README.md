# veloquix-form-relay

Forward Veloquix form submissions from a Python 3.11+ server.

## Install

```sh
pip install --extra-index-url https://code.veloquix.com/api/packages/Veloquix/pypi/simple/ veloquix-form-relay
```

## Add a route

This example uses FastAPI. Configure the form ID and submission key on the server.

```python
import os

from fastapi import FastAPI, Response
from veloquix_form_relay import FormRelay

app = FastAPI()
relay = FormRelay(
    form_id=os.environ["VELOQUIX_FORM_ID"],
    submission_key=os.environ["VELOQUIX_SUBMISSION_KEY"],
)


@app.post("/api/contact")
def contact(body: dict) -> Response:
    answer = relay.submit(body)
    return Response(answer.body, status_code=answer.status, media_type=answer.content_type)
```

Set `relayUrl` in the browser to `/api/contact`. `submit()` is synchronous. FastAPI runs the `def` route in a worker thread.

To set submitter details from a signed-in session, call `parse_submission(body)`, replace its `submitter_name`, `email`, and `contact` values as needed, and pass it to `submit()`. For multiple forms, use `submit(body, form_id=...)`.

`FormRelayError` covers server configuration and upstream failures. See the [Relay guide](https://code.veloquix.com/Veloquix/form/src/branch/trunk/Relay.md) for portal setup and handling requests and responses.
