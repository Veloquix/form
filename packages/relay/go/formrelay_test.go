package formrelay_test

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"reflect"
	"regexp"
	"strings"
	"testing"

	formrelay "code.veloquix.com/veloquix/form/packages/relay/go"
)

type upstream struct {
	Status int             `json:"status"`
	JSON   json.RawMessage `json:"json"`
	Text   string          `json:"text"`
}

type scenario struct {
	Name     string          `json:"name"`
	FormID   string          `json:"formId"`
	Body     json.RawMessage `json:"body"`
	RawBody  *string         `json:"rawBody"`
	Upstream *upstream       `json:"upstream"`
	Requests *int            `json:"requests"`
	Request  map[string]any  `json:"request"`
	Answer   *struct {
		Status int             `json:"status"`
		JSON   json.RawMessage `json:"json"`
	} `json:"answer"`
	Error *struct {
		Status int    `json:"status"`
		Says   string `json:"says"`
	} `json:"error"`
}

type specification struct {
	DefaultEndpoint string `json:"defaultEndpoint"`
	Options         struct {
		FormID        string `json:"formId"`
		SubmissionKey string `json:"submissionKey"`
	} `json:"options"`
	Path  string     `json:"path"`
	Cases []scenario `json:"cases"`
}

var identifier = regexp.MustCompile(`^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$`)

func loadSpec(t *testing.T) specification {
	t.Helper()
	raw, err := os.ReadFile("../../../spec/relay.json")
	if err != nil {
		t.Fatal(err)
	}
	var spec specification
	if err := json.Unmarshal(raw, &spec); err != nil {
		t.Fatal(err)
	}
	return spec
}

type received struct {
	path   string
	header http.Header
	body   map[string]any
}

// veloquix is a stand-in for Veloquix: it remembers what it was sent and answers as scripted.
func veloquix(t *testing.T, script *upstream) (*httptest.Server, *[]received) {
	t.Helper()
	requests := &[]received{}
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		raw, _ := io.ReadAll(r.Body)
		body := map[string]any{}
		_ = json.Unmarshal(raw, &body)
		*requests = append(*requests, received{r.URL.Path, r.Header.Clone(), body})
		if script == nil {
			t.Errorf("unexpected request to %s", r.URL.Path)
			w.WriteHeader(http.StatusTeapot)
			return
		}
		w.WriteHeader(script.Status)
		if script.JSON != nil {
			_, _ = w.Write(script.JSON)
		} else {
			_, _ = w.Write([]byte(script.Text))
		}
	}))
	t.Cleanup(server.Close)
	return server, requests
}

func sameJSON(t *testing.T, got []byte, want []byte) bool {
	t.Helper()
	var a, b any
	if err := json.Unmarshal(got, &a); err != nil {
		t.Fatalf("not JSON: %s", got)
	}
	if err := json.Unmarshal(want, &b); err != nil {
		t.Fatalf("not JSON: %s", want)
	}
	return reflect.DeepEqual(a, b)
}

func TestSpec(t *testing.T) {
	spec := loadSpec(t)
	for _, c := range spec.Cases {
		t.Run(c.Name, func(t *testing.T) {
			server, requests := veloquix(t, c.Upstream)
			relay, err := formrelay.New(formrelay.Options{SubmissionKey: spec.Options.SubmissionKey, FormID: spec.Options.FormID, Endpoint: server.URL + "/"})
			if err != nil {
				t.Fatal(err)
			}
			// The page's body arrives as bytes; a case with "rawBody" is bytes that aren't even JSON.
			body := []byte(c.Body)
			if c.RawBody != nil {
				body = []byte(*c.RawBody)
			}
			formID := spec.Options.FormID
			if c.FormID != "" {
				formID = c.FormID
			}

			answer, err := relay.SubmitTo(context.Background(), formID, formrelay.ParseSubmission(body))

			if c.Error != nil {
				var failure *formrelay.Error
				if !errors.As(err, &failure) {
					t.Fatalf("want a *formrelay.Error, got %v (answer %d %s)", err, answer.Status, answer.Body)
				}
				if !strings.Contains(failure.Error(), c.Error.Says) || failure.Status != c.Error.Status {
					t.Errorf("error = %d %q, want %d saying %q", failure.Status, failure.Error(), c.Error.Status, c.Error.Says)
				}
			} else {
				if err != nil {
					t.Fatal(err)
				}
				if answer.Status != c.Answer.Status || answer.ContentType != "application/json" || !sameJSON(t, answer.Body, c.Answer.JSON) {
					t.Errorf("answer = %d %s %s, want %d %s", answer.Status, answer.ContentType, answer.Body, c.Answer.Status, c.Answer.JSON)
				}
			}

			wantRequests := 1
			if c.Requests != nil {
				wantRequests = *c.Requests
			}
			if len(*requests) != wantRequests {
				t.Fatalf("made %d requests, want %d", len(*requests), wantRequests)
			}
			if wantRequests == 0 {
				return
			}
			sent := (*requests)[0]
			if want := strings.ReplaceAll(spec.Path, "{formId}", formID); sent.path != want {
				t.Errorf("posted to %s, want %s", sent.path, want)
			}
			if sent.header.Get("X-Submission-Key") != spec.Options.SubmissionKey || sent.header.Get("Content-Type") != "application/json" {
				t.Errorf("headers = %v", sent.header)
			}
			if sent.header.Get("Origin") != "" {
				t.Errorf("sent an Origin header: %q", sent.header.Get("Origin"))
			}
			if c.Request != nil {
				want := c.Request
				if want["submissionIdentifier"] == "{generated}" {
					made, _ := sent.body["submissionIdentifier"].(string)
					if !identifier.MatchString(made) {
						t.Errorf("made identifier %q", made)
					}
					want["submissionIdentifier"] = made
				}
				if !reflect.DeepEqual(sent.body, want) {
					t.Errorf("sent %v, want %v", sent.body, want)
				}
			}
		})
	}
}

func TestPostsToTheDefaultEndpointUnlessToldOtherwise(t *testing.T) {
	if spec := loadSpec(t); formrelay.DefaultEndpoint != spec.DefaultEndpoint {
		t.Errorf("DefaultEndpoint = %q, the spec says %q", formrelay.DefaultEndpoint, spec.DefaultEndpoint)
	}
}

func TestStillTellsThePageItWasRecordedWhenTheServiceSaysNothing(t *testing.T) {
	spec := loadSpec(t)
	server, requests := veloquix(t, &upstream{Status: 202})
	relay, _ := formrelay.New(formrelay.Options{SubmissionKey: "k", FormID: spec.Options.FormID, Endpoint: server.URL})
	answer, err := relay.Submit(context.Background(), formrelay.Submission{Fields: map[string]string{"Q": "A"}})
	if err != nil {
		t.Fatal(err)
	}
	var recorded map[string]string
	_ = json.Unmarshal(answer.Body, &recorded)
	if recorded["status"] != "Recorded" || recorded["submissionIdentifier"] != (*requests)[0].body["submissionIdentifier"] {
		t.Errorf("answer = %s", answer.Body)
	}
}

func TestLetsYourServerSayWhoASubmissionIsFrom(t *testing.T) {
	spec := loadSpec(t)
	server, requests := veloquix(t, &upstream{Status: 202})
	relay, _ := formrelay.New(formrelay.Options{SubmissionKey: "k", FormID: spec.Options.FormID, Endpoint: server.URL})
	submission := formrelay.ParseSubmission([]byte(`{"submitterName":"Mallory","email":"mallory@example.com","fields":{"Question":"Hello?"}}`))
	submission.SubmitterName, submission.Email = "Ada Lovelace", "ada@example.com"
	if _, err := relay.Submit(context.Background(), submission); err != nil {
		t.Fatal(err)
	}
	sent := (*requests)[0].body
	if sent["submitterName"] != "Ada Lovelace" || sent["email"] != "ada@example.com" {
		t.Errorf("sent %v", sent)
	}
}

func TestSaysSoWhenVeloquixCannotBeReached(t *testing.T) {
	spec := loadSpec(t)
	gone := httptest.NewServer(http.NotFoundHandler())
	gone.Close()
	relay, _ := formrelay.New(formrelay.Options{SubmissionKey: "k", FormID: spec.Options.FormID, Endpoint: gone.URL})
	_, err := relay.Submit(context.Background(), formrelay.Submission{Fields: map[string]string{"Q": "A"}})
	var failure *formrelay.Error
	if !errors.As(err, &failure) || !strings.Contains(failure.Error(), "could not be reached") || errors.Unwrap(failure) == nil {
		t.Errorf("got %v", err)
	}
}

func TestWillNotBeBuiltWithoutAKeyOrWithAFormIDThatIsNotOne(t *testing.T) {
	if _, err := formrelay.New(formrelay.Options{}); err == nil || !strings.Contains(err.Error(), "SubmissionKey is required") {
		t.Errorf("got %v", err)
	}
	if _, err := formrelay.New(formrelay.Options{SubmissionKey: "k", FormID: "contact"}); err == nil || !strings.Contains(err.Error(), "is not a form id") {
		t.Errorf("got %v", err)
	}
}

func TestNeedsAFormFromSomewhere(t *testing.T) {
	relay, _ := formrelay.New(formrelay.Options{SubmissionKey: "k"})
	if _, err := relay.Submit(context.Background(), formrelay.Submission{Fields: map[string]string{"Q": "A"}}); err == nil || !strings.Contains(err.Error(), "No form id") {
		t.Errorf("got %v", err)
	}
}

func TestWritesItselfToAResponse(t *testing.T) {
	recorder := httptest.NewRecorder()
	formrelay.Answer{Status: 202, Body: []byte(`{"status":"Recorded"}`), ContentType: "application/json"}.WriteTo(recorder)
	if recorder.Code != 202 || recorder.Header().Get("Content-Type") != "application/json" || recorder.Body.String() != `{"status":"Recorded"}` {
		t.Errorf("wrote %d %q %q", recorder.Code, recorder.Header().Get("Content-Type"), recorder.Body.String())
	}
}
