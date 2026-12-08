package com.veloquix.form.relay;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertInstanceOf;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.stream.Stream;
import java.util.stream.StreamSupport;
import org.junit.jupiter.api.DynamicTest;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.TestFactory;

class FormRelayTest {

    private static final ObjectMapper JSON = new ObjectMapper();
    private static final String ENDPOINT = "https://forms.example";
    private static final JsonNode SPEC = load();
    private static final String FORM = SPEC.at("/options/formId").asText();
    private static final String KEY = SPEC.at("/options/submissionKey").asText();
    private static final String IDENTIFIER = "^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$";

    private static JsonNode load() {
        try {
            return JSON.readTree(Files.readString(Path.of("..", "..", "..", "spec", "relay.json")));
        } catch (IOException failure) {
            throw new IllegalStateException(failure);
        }
    }

    private record Sent(String url, Map<String, String> headers, JsonNode body) {}

    /** A stand-in for Veloquix: remembers what it was sent and answers as scripted. */
    private static final class Veloquix implements RelayTransport {
        private final Response answer;
        final List<Sent> requests = new ArrayList<>();

        Veloquix(Response answer) {
            this.answer = answer;
        }

        @Override
        public Response post(String url, Map<String, String> headers, String body) throws IOException {
            requests.add(new Sent(url, headers, JSON.readTree(body)));
            if (answer == null) {
                throw new AssertionError("unexpected request to " + url);
            }
            return answer;
        }
    }

    private static FormRelay relayFor(RelayTransport veloquix) {
        return FormRelay.builder().submissionKey(KEY).formId(FORM).endpoint(ENDPOINT + "/").transport(veloquix).build();
    }

    @TestFactory
    Stream<DynamicTest> doesWhatTheSpecSays() {
        return StreamSupport.stream(SPEC.get("cases").spliterator(), false)
                .map(scenario -> DynamicTest.dynamicTest(scenario.get("name").asText(), () -> run(scenario)));
    }

    private static void run(JsonNode scenario) throws IOException {
        JsonNode upstream = scenario.get("upstream");
        Veloquix veloquix = new Veloquix(upstream == null
                ? null
                : new RelayTransport.Response(
                        upstream.get("status").asInt(),
                        upstream.has("json") ? upstream.get("json").toString() : upstream.path("text").asText("")));
        FormRelay relay = relayFor(veloquix);
        // The page's body arrives as text; a case with "rawBody" is text that isn't even JSON.
        String body = scenario.has("rawBody") ? scenario.get("rawBody").asText() : scenario.get("body").toString();
        String formId = scenario.path("formId").asText(null);

        if (scenario.has("error")) {
            FormRelayException failure =
                    assertThrows(FormRelayException.class, () -> relay.submit(FormSubmission.parse(body), formId));
            String says = scenario.at("/error/says").asText();
            assertTrue(failure.getMessage().contains(says), () -> failure.getMessage() + " does not say " + says);
            assertEquals(scenario.at("/error/status").isInt() ? (Integer) scenario.at("/error/status").asInt() : null, failure.status());
        } else {
            RelayAnswer answer = relay.submit(FormSubmission.parse(body), formId);
            assertEquals(scenario.at("/answer/status").asInt(), answer.status());
            assertEquals("application/json", answer.contentType());
            assertEquals(scenario.at("/answer/json"), JSON.readTree(answer.body()));
        }

        assertEquals(scenario.path("requests").asInt(1), veloquix.requests.size());
        if (veloquix.requests.isEmpty()) {
            return;
        }
        Sent sent = veloquix.requests.get(0);
        assertEquals(ENDPOINT + SPEC.get("path").asText().replace("{formId}", formId == null ? FORM : formId), sent.url());
        assertEquals(KEY, sent.headers().get("X-Submission-Key"));
        assertEquals("application/json", sent.headers().get("Content-Type"));
        assertFalse(sent.headers().keySet().stream().anyMatch("origin"::equalsIgnoreCase));
        if (scenario.has("request")) {
            ObjectNode expected = scenario.get("request").deepCopy();
            if ("{generated}".equals(expected.path("submissionIdentifier").asText())) {
                String made = sent.body().path("submissionIdentifier").asText();
                assertTrue(made.matches(IDENTIFIER), made);
                expected.put("submissionIdentifier", made);
            }
            assertEquals(expected, sent.body());
        }
    }

    @Test
    void postsToTheDefaultEndpointUnlessToldOtherwise() throws IOException {
        assertEquals(SPEC.get("defaultEndpoint").asText(), FormRelay.DEFAULT_ENDPOINT);
        Veloquix veloquix = new Veloquix(new RelayTransport.Response(202, ""));
        RelayAnswer answer = FormRelay.builder().submissionKey("k").formId(FORM).transport(veloquix).build()
                .submit(new FormSubmission().field("Q", "A"));
        assertEquals(FormRelay.DEFAULT_ENDPOINT + "/v1/forms/" + FORM + "/submissions", veloquix.requests.get(0).url());
        // The service said nothing in particular: the answer still tells the page it was recorded, and as what.
        JsonNode recorded = JSON.readTree(answer.body());
        assertEquals("Recorded", recorded.path("status").asText());
        assertEquals(veloquix.requests.get(0).body().path("submissionIdentifier"), recorded.path("submissionIdentifier"));
    }

    @Test
    void letsYourServerSayWhoASubmissionIsFrom() {
        Veloquix veloquix = new Veloquix(new RelayTransport.Response(202, ""));
        FormSubmission submission = FormSubmission.parse(
                "{\"submitterName\":\"Mallory\",\"email\":\"mallory@example.com\",\"fields\":{\"Question\":\"Hello?\"}}");
        relayFor(veloquix).submit(submission.submitterName("Ada Lovelace").email("ada@example.com"));
        JsonNode sent = veloquix.requests.get(0).body();
        assertEquals("Ada Lovelace", sent.path("submitterName").asText());
        assertEquals("ada@example.com", sent.path("email").asText());
        assertEquals("Hello?", sent.at("/fields/Question").asText());
    }

    @Test
    void takesTheBodyAsItArrived() {
        Veloquix veloquix = new Veloquix(new RelayTransport.Response(202, ""));
        RelayAnswer answer = relayFor(veloquix).submit("{\"fields\":{\"Question\":\"Hello?\"}}");
        assertEquals(202, answer.status());
        assertEquals("Hello?", veloquix.requests.get(0).body().at("/fields/Question").asText());
    }

    @Test
    void saysSoWhenVeloquixCannotBeReached() {
        FormRelay relay = relayFor((url, headers, body) -> {
            throw new IOException("connection refused");
        });
        FormRelayException failure = assertThrows(FormRelayException.class, () -> relay.submit(new FormSubmission().field("Q", "A")));
        assertTrue(failure.getMessage().contains("could not be reached"));
        assertNull(failure.status());
        assertInstanceOf(IOException.class, failure.getCause());
    }

    @Test
    void willNotBeBuiltWithoutAKeyOrWithAFormIdThatIsNotOne() {
        assertTrue(assertThrows(FormRelayException.class, () -> FormRelay.builder().build())
                .getMessage().contains("submissionKey is required"));
        assertTrue(assertThrows(FormRelayException.class, () -> FormRelay.builder().submissionKey("k").formId("contact").build())
                .getMessage().contains("is not a form id"));
    }

    @Test
    void needsAFormFromSomewhere() {
        FormRelay relay = FormRelay.builder().submissionKey("k").transport(new Veloquix(null)).build();
        assertTrue(assertThrows(FormRelayException.class, () -> relay.submit(new FormSubmission().field("Q", "A")))
                .getMessage().contains("No form id"));
    }
}
