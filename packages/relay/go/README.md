# formrelay

Forward Veloquix form submissions from a Go 1.23+ server.

## Install

```sh
go env -w GOPROXY=https://code.veloquix.com/api/packages/Veloquix/go,https://proxy.golang.org,direct GONOSUMDB=code.veloquix.com
go get code.veloquix.com/veloquix/form/packages/relay/go
```

## Add a route

Configure the form ID and submission key on the server.

```go
package main

import (
	"errors"
	"io"
	"log"
	"net/http"
	"os"

	formrelay "code.veloquix.com/veloquix/form/packages/relay/go"
)

func main() {
	relay, err := formrelay.New(formrelay.Options{
		FormID:        os.Getenv("VELOQUIX_FORM_ID"),
		SubmissionKey: os.Getenv("VELOQUIX_SUBMISSION_KEY"),
	})
	if err != nil {
		log.Fatal(err)
	}

	http.HandleFunc("POST /api/contact", func(w http.ResponseWriter, r *http.Request) {
		body, err := io.ReadAll(http.MaxBytesReader(w, r.Body, 32<<10))
		if err != nil {
			var limit *http.MaxBytesError
			if errors.As(err, &limit) {
				http.Error(w, "Submission too large", http.StatusRequestEntityTooLarge)
				return
			}
			http.Error(w, "Could not read submission", http.StatusBadRequest)
			return
		}

		answer, err := relay.Submit(r.Context(), formrelay.ParseSubmission(body))
		if err != nil {
			log.Print(err)
			http.Error(w, "Form unavailable", http.StatusBadGateway)
			return
		}
		answer.WriteTo(w)
	})

	log.Fatal(http.ListenAndServe(":3000", nil))
}
```

Set `relayUrl` in the browser to `/api/contact`. To set submitter details from a signed-in session, replace `SubmitterName`, `Email`, and `Contact` on the parsed submission. For multiple forms, use `SubmitTo(ctx, formID, submission)`.

See the [Relay guide](https://code.veloquix.com/Veloquix/form/src/branch/trunk/Relay.md) for portal setup and handling requests and responses.
