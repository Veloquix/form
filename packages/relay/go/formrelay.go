// Package formrelay is the server side of a relayed Veloquix form.
//
// The form, given a relayUrl, posts to your server instead of to Veloquix. Your route checks the
// request however it likes and hands the body to [Relay.Submit], which passes it on with your
// server key and gives you the answer to send back. The key never reaches a browser.
//
//	relay, err := formrelay.New(formrelay.Options{
//		FormID:        os.Getenv("VELOQUIX_FORM_ID"),
//		SubmissionKey: os.Getenv("VELOQUIX_SUBMISSION_KEY"),
//	})
//
//	http.HandleFunc("POST /api/contact", func(w http.ResponseWriter, r *http.Request) {
//		body, _ := io.ReadAll(http.MaxBytesReader(w, r.Body, 32<<10))
//		answer, err := relay.Submit(r.Context(), formrelay.ParseSubmission(body))
//		if err != nil {
//			http.Error(w, "the form is unavailable", http.StatusBadGateway)
//			return
//		}
//		answer.WriteTo(w)
//	})
//
// It needs nothing but the standard library.
package formrelay

import (
	"bytes"
	"context"
	"crypto/rand"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"regexp"
	"strings"
	"time"
)

// DefaultEndpoint is where submissions go unless Options says otherwise.
const DefaultEndpoint = "https://omni-ingress.live.veloquix.com"

var guid = regexp.MustCompile(`(?i)^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$`)

// Options configures a [Relay].
type Options struct {
	// SubmissionKey is the server key for your forms, from the portal. Keep it in your server's
	// secret store.
	SubmissionKey string
	// FormID is the form submissions go to, unless a call names another with [Relay.SubmitTo].
	FormID string
	// Endpoint is the Veloquix endpoint. Only needed outside the default region.
	Endpoint string
	// HTTPClient sends the requests. Default: a client that gives up after ten seconds.
	HTTPClient *http.Client
}

// Submission is a submission as Veloquix takes it.
type Submission struct {
	// SubmissionIdentifier identifies the submission, so that sending it twice records it once.
	// Made for you when empty.
	SubmissionIdentifier string `json:"submissionIdentifier"`
	SubmitterName        string `json:"submitterName,omitempty"`
	// Contact is how the person says they can be reached.
	Contact string `json:"contact,omitempty"`
	Email   string `json:"email,omitempty"`
	// Fields holds the answers, by label: between 1 and 28 of them.
	Fields map[string]string `json:"fields"`
}

// Answer is what to send back to the form.
type Answer struct {
	Status int
	// Body is JSON, already serialized.
	Body        []byte
	ContentType string
}

// WriteTo writes the answer to a response as it is: content type, status, then body.
func (a Answer) WriteTo(w http.ResponseWriter) {
	w.Header().Set("Content-Type", a.ContentType)
	w.WriteHeader(a.Status)
	_, _ = w.Write(a.Body)
}

// Error says something is wrong on your side of the relay (the configuration, the key) or that
// Veloquix could not be reached. It is not for the visitor: answer with a 5xx, and log it.
type Error struct {
	// Status is the HTTP status Veloquix answered with, or 0 when it did not answer.
	Status  int
	Message string
	cause   error
}

func (e *Error) Error() string { return e.Message }

// Unwrap returns what stopped the request from being answered, when something did.
func (e *Error) Unwrap() error { return e.cause }

// ParseSubmission reads a submission out of the request body the page sent. Only what Veloquix
// asks for is kept; answers are written as text; anything else is dropped. A body that isn't a
// submission comes back with no answers, which [Relay.Submit] turns into a 400 for the page.
func ParseSubmission(body []byte) Submission {
	submission := Submission{Fields: map[string]string{}}
	var given map[string]json.RawMessage
	if err := json.Unmarshal(body, &given); err != nil {
		return submission
	}
	if identifier := words(given["submissionIdentifier"]); guid.MatchString(identifier) {
		submission.SubmissionIdentifier = identifier
	}
	submission.SubmitterName = words(given["submitterName"])
	submission.Contact = words(given["contact"])
	submission.Email = words(given["email"])

	var answers map[string]json.RawMessage
	if err := json.Unmarshal(given["fields"], &answers); err != nil {
		return submission
	}
	for label, raw := range answers {
		text := words(raw)
		if text == "" {
			// A number or a yes-or-no is sent the way JSON writes it: 12, true.
			var scalar any
			if err := json.Unmarshal(raw, &scalar); err == nil {
				switch scalar.(type) {
				case float64, bool:
					text = strings.TrimSpace(string(raw))
				}
			}
		}
		if label = strings.TrimSpace(label); label != "" && text != "" {
			submission.Fields[label] = text
		}
	}
	return submission
}

// words reads raw as a JSON string and trims it. Anything that isn't a string is empty.
func words(raw json.RawMessage) string {
	var text string
	if err := json.Unmarshal(raw, &text); err != nil {
		return ""
	}
	return strings.TrimSpace(text)
}

// Relay passes form submissions on to Veloquix with your server key. Make one and keep it; it is
// safe for concurrent use.
type Relay struct {
	options  Options
	endpoint string
	client   *http.Client
}

// New returns a relay, or an [*Error] saying what the options are missing.
func New(options Options) (*Relay, error) {
	if options.SubmissionKey == "" {
		return nil, &Error{Message: "SubmissionKey is required: the server key for your forms, from the portal."}
	}
	if options.FormID != "" && !guid.MatchString(options.FormID) {
		return nil, &Error{Message: fmt.Sprintf("%q is not a form id.", options.FormID)}
	}
	endpoint := options.Endpoint
	if endpoint == "" {
		endpoint = DefaultEndpoint
	}
	client := options.HTTPClient
	if client == nil {
		client = &http.Client{Timeout: 10 * time.Second}
	}
	return &Relay{options: options, endpoint: strings.TrimRight(endpoint, "/"), client: client}, nil
}

// Submit passes a submission on to the relay's own form. See [Relay.SubmitTo].
func (r *Relay) Submit(ctx context.Context, submission Submission) (Answer, error) {
	return r.SubmitTo(ctx, r.options.FormID, submission)
}

// SubmitTo passes a submission on to the form named and returns the answer for the page: 202 once
// it is recorded, 400 when it can't be accepted (with why), 404 when the form isn't taking
// submissions. The error is an [*Error] when the fault is on your side or Veloquix is unreachable.
//
// To set who a submission is from on your own authority, change it between parsing and
// submitting:
//
//	submission := formrelay.ParseSubmission(body)
//	submission.Email = user.Email
//	answer, err := relay.Submit(ctx, submission)
func (r *Relay) SubmitTo(ctx context.Context, formID string, submission Submission) (Answer, error) {
	if formID == "" {
		return Answer{}, &Error{Message: "No form id: give FormID to the relay, or use SubmitTo."}
	}
	if !guid.MatchString(formID) {
		return Answer{}, &Error{Message: fmt.Sprintf("%q is not a form id.", formID)}
	}
	if len(submission.Fields) == 0 {
		return answer(http.StatusBadRequest, map[string]any{"error": "A submission needs at least one answer."}), nil
	}
	if !guid.MatchString(submission.SubmissionIdentifier) {
		identifier, err := newIdentifier()
		if err != nil {
			return Answer{}, &Error{Message: "No submission identifier could be made: " + err.Error(), cause: err}
		}
		submission.SubmissionIdentifier = identifier
	}
	body, err := json.Marshal(submission)
	if err != nil {
		return Answer{}, &Error{Message: "The submission could not be written as JSON: " + err.Error(), cause: err}
	}

	request, err := http.NewRequestWithContext(ctx, http.MethodPost, r.endpoint+"/v1/forms/"+formID+"/submissions", bytes.NewReader(body))
	if err != nil {
		return Answer{}, &Error{Message: "The request could not be built: " + err.Error(), cause: err}
	}
	// No Origin: a request that carries both an origin and a key is refused, as a key found in a
	// browser would be.
	request.Header.Set("Content-Type", "application/json")
	request.Header.Set("Accept", "application/json")
	request.Header.Set("X-Submission-Key", r.options.SubmissionKey)

	response, err := r.client.Do(request)
	if err != nil {
		return Answer{}, &Error{Message: "Veloquix could not be reached at " + r.endpoint + ": " + err.Error(), cause: err}
	}
	defer response.Body.Close()
	raw, err := io.ReadAll(io.LimitReader(response.Body, 1<<20))
	if err != nil {
		return Answer{}, &Error{Status: response.StatusCode, Message: "The answer from Veloquix could not be read: " + err.Error(), cause: err}
	}
	text := string(raw)
	status := response.StatusCode

	switch {
	case status >= 200 && status < 300:
		recorded := map[string]any{}
		if err := json.Unmarshal(raw, &recorded); err != nil || len(recorded) == 0 {
			recorded = map[string]any{"submissionIdentifier": submission.SubmissionIdentifier, "status": "Recorded"}
		}
		return answer(status, recorded), nil
	case status == http.StatusBadRequest:
		why := said(text)
		if why == "" {
			why = "The submission was not accepted."
		}
		return answer(status, map[string]any{"error": why}), nil
	case status == http.StatusRequestEntityTooLarge:
		return answer(status, map[string]any{"error": "The submission is too large."}), nil
	case status == http.StatusNotFound:
		return answer(status, map[string]any{"error": "This form is not taking submissions."}), nil
	case status == http.StatusUnauthorized || status == http.StatusForbidden:
		return Answer{}, &Error{Status: status, Message: fmt.Sprintf("Veloquix refused the submission key (%d). Check the key, that it has not been rotated or revoked, and that it may be used with this form.", status)}
	default:
		return Answer{}, &Error{Status: status, Message: fmt.Sprintf("The form service failed (%d): %s", status, clip(text))}
	}
}

func answer(status int, payload map[string]any) Answer {
	body, _ := json.Marshal(payload)
	return Answer{Status: status, Body: body, ContentType: "application/json"}
}

// said finds the words in a refusal, whether it came as text, a JSON string, or a problem object.
func said(text string) string {
	var parsed any
	if err := json.Unmarshal([]byte(text), &parsed); err != nil {
		return clip(text)
	}
	switch value := parsed.(type) {
	case string:
		return clip(value)
	case map[string]any:
		if detail, ok := value["detail"].(string); ok {
			return clip(detail)
		}
		title, _ := value["title"].(string)
		return clip(title)
	default:
		return ""
	}
}

func clip(text string) string {
	text = strings.TrimSpace(text)
	if len(text) > 300 {
		return text[:300]
	}
	return text
}

// newIdentifier makes a random (version 4) UUID.
func newIdentifier() (string, error) {
	var b [16]byte
	if _, err := rand.Read(b[:]); err != nil {
		return "", err
	}
	b[6] = b[6]&0x0f | 0x40
	b[8] = b[8]&0x3f | 0x80
	return fmt.Sprintf("%x-%x-%x-%x-%x", b[0:4], b[4:6], b[6:8], b[8:10], b[10:16]), nil
}
