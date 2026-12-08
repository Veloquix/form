package com.veloquix.form.relay;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.Map;
import java.util.UUID;

/**
 * The server side of a relayed Veloquix form.
 *
 * <p>The form, given a {@code relayUrl}, posts to your server instead of to Veloquix. Your route checks
 * the request however it likes and hands the body to {@link #submit(String)}, which passes it on with your
 * server key and gives you the answer to send back. The key never reaches a browser.
 *
 * <pre>{@code
 * FormRelay relay = FormRelay.builder().formId(formId).submissionKey(submissionKey).build();
 *
 * RelayAnswer answer = relay.submit(requestBody);
 * // write answer.status(), answer.contentType() and answer.body() to your response
 * }</pre>
 *
 * <p>Make one and keep it; it is safe to share between threads.
 */
public final class FormRelay {

    /** Where submissions go unless the builder says otherwise. */
    public static final String DEFAULT_ENDPOINT = "https://omni-ingress.live.veloquix.com";

    private static final ObjectMapper JSON = new ObjectMapper();

    private final String submissionKey;
    private final String formId;
    private final String endpoint;
    private final RelayTransport transport;

    private FormRelay(Builder builder) {
        if (isEmpty(builder.submissionKey)) {
            throw new FormRelayException("submissionKey is required: the server key for your forms, from the portal.");
        }
        if (!isEmpty(builder.formId) && !FormSubmission.isIdentifier(builder.formId)) {
            throw new FormRelayException("\"" + builder.formId + "\" is not a form id.");
        }
        this.submissionKey = builder.submissionKey;
        this.formId = builder.formId;
        this.endpoint = (isEmpty(builder.endpoint) ? DEFAULT_ENDPOINT : builder.endpoint).replaceFirst("/+$", "");
        this.transport = builder.transport != null ? builder.transport : jdkTransport(builder.timeout);
    }

    /**
     * Starts describing a relay.
     *
     * @return a builder
     */
    public static Builder builder() {
        return new Builder();
    }

    /**
     * Passes on the request body the page sent, as it arrived, to the relay's own form.
     *
     * @param body the request body
     * @return what to send back to the page
     * @throws FormRelayException when the fault is on your side, or Veloquix is unreachable
     */
    public RelayAnswer submit(String body) {
        return submit(FormSubmission.parse(body), null);
    }

    /**
     * Passes a submission on to the relay's own form.
     *
     * @param submission what to send
     * @return what to send back to the page
     * @throws FormRelayException when the fault is on your side, or Veloquix is unreachable
     */
    public RelayAnswer submit(FormSubmission submission) {
        return submit(submission, null);
    }

    /**
     * Passes a submission on to Veloquix and returns the answer for the page: 202 once it is recorded, 400
     * when it can't be accepted (with why), 404 when the form isn't taking submissions. To set who a
     * submission is from on your own authority, {@link FormSubmission#parse} the body, change it, then
     * submit.
     *
     * @param submission what to send
     * @param formId the form to send it to; null for the relay's own
     * @return what to send back to the page
     * @throws FormRelayException when the fault is on your side, or Veloquix is unreachable
     */
    public RelayAnswer submit(FormSubmission submission, String formId) {
        String form = isEmpty(formId) ? this.formId : formId;
        if (isEmpty(form)) {
            throw new FormRelayException("No form id: give formId to the relay, or with the call.");
        }
        if (!FormSubmission.isIdentifier(form)) {
            throw new FormRelayException("\"" + form + "\" is not a form id.");
        }
        if (submission == null || submission.fields().isEmpty()) {
            return answer(400, JSON.createObjectNode().put("error", "A submission needs at least one answer."));
        }

        String identifier = FormSubmission.isIdentifier(submission.submissionIdentifier())
                ? submission.submissionIdentifier()
                : UUID.randomUUID().toString();
        ObjectNode sent = JSON.createObjectNode().put("submissionIdentifier", identifier);
        putIfGiven(sent, "submitterName", submission.submitterName());
        putIfGiven(sent, "contact", submission.contact());
        putIfGiven(sent, "email", submission.email());
        ObjectNode fields = sent.putObject("fields");
        submission.fields().forEach(fields::put);

        // No Origin: a request that carries both an origin and a key is refused, as a key found in a
        // browser would be.
        Map<String, String> headers = Map.of(
                "Content-Type", "application/json",
                "Accept", "application/json",
                "X-Submission-Key", submissionKey);
        RelayTransport.Response response;
        try {
            response = transport.post(endpoint + "/v1/forms/" + form + "/submissions", headers, sent.toString());
        } catch (InterruptedException interrupted) {
            Thread.currentThread().interrupt();
            throw unreachable(interrupted);
        } catch (IOException | RuntimeException failure) {
            throw unreachable(failure);
        }
        int status = response.status();
        String text = response.body() == null ? "" : response.body();

        if (status >= 200 && status < 300) {
            ObjectNode recorded = parseObject(text);
            return answer(status, recorded != null
                    ? recorded
                    : JSON.createObjectNode().put("submissionIdentifier", identifier).put("status", "Recorded"));
        }
        return switch (status) {
            case 400 -> {
                String why = said(text);
                yield answer(400, JSON.createObjectNode().put("error", why.isEmpty() ? "The submission was not accepted." : why));
            }
            case 413 -> answer(413, JSON.createObjectNode().put("error", "The submission is too large."));
            case 404 -> answer(404, JSON.createObjectNode().put("error", "This form is not taking submissions."));
            case 401, 403 -> throw new FormRelayException(
                    "Veloquix refused the submission key (" + status + "). Check the key, that it has not been rotated "
                            + "or revoked, and that it may be used with this form.",
                    status);
            default -> throw new FormRelayException("The form service failed (" + status + "): " + clip(text), status);
        };
    }

    private FormRelayException unreachable(Exception failure) {
        return new FormRelayException("Veloquix could not be reached at " + endpoint + ": " + failure.getMessage(), null, failure);
    }

    private static RelayAnswer answer(int status, ObjectNode payload) {
        return new RelayAnswer(status, payload.toString());
    }

    private static void putIfGiven(ObjectNode node, String name, String value) {
        if (!isEmpty(value)) {
            node.put(name, value);
        }
    }

    private static ObjectNode parseObject(String text) {
        try {
            JsonNode parsed = text.isBlank() ? null : JSON.readTree(text);
            return parsed instanceof ObjectNode object ? object : null;
        } catch (JsonProcessingException notJson) {
            return null;
        }
    }

    /** The words in a refusal, whether it came as text, a JSON string, or an object describing a problem. */
    private static String said(String text) {
        JsonNode parsed;
        try {
            parsed = text.isBlank() ? null : JSON.readTree(text);
        } catch (JsonProcessingException notJson) {
            return clip(text);
        }
        if (parsed == null) {
            return "";
        }
        if (parsed.isTextual()) {
            return clip(parsed.asText());
        }
        JsonNode words = parsed.path("detail").isTextual() ? parsed.path("detail") : parsed.path("title");
        return words.isTextual() ? clip(words.asText()) : "";
    }

    private static RelayTransport jdkTransport(Duration timeout) {
        HttpClient client = HttpClient.newBuilder().connectTimeout(timeout).build();
        return (url, headers, body) -> {
            HttpRequest.Builder request = HttpRequest.newBuilder(URI.create(url))
                    .timeout(timeout)
                    .POST(HttpRequest.BodyPublishers.ofString(body, StandardCharsets.UTF_8));
            headers.forEach(request::header);
            HttpResponse<String> response = client.send(request.build(), HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8));
            return new RelayTransport.Response(response.statusCode(), response.body());
        };
    }

    private static boolean isEmpty(String value) {
        return value == null || value.isEmpty();
    }

    private static String clip(String text) {
        String trimmed = text == null ? "" : text.strip();
        return trimmed.length() > 300 ? trimmed.substring(0, 300) : trimmed;
    }

    /** Describes a {@link FormRelay}: the server key, and the form it is for. */
    public static final class Builder {

        private String submissionKey;
        private String formId;
        private String endpoint;
        private RelayTransport transport;
        private Duration timeout = Duration.ofSeconds(10);

        private Builder() {}

        /**
         * The server key for your forms, from the portal. Keep it in your server's secret store.
         *
         * @param submissionKey the key
         * @return this builder
         */
        public Builder submissionKey(String submissionKey) {
            this.submissionKey = submissionKey;
            return this;
        }

        /**
         * The form submissions go to, unless a call names another.
         *
         * @param formId the form's id
         * @return this builder
         */
        public Builder formId(String formId) {
            this.formId = formId;
            return this;
        }

        /**
         * The Veloquix endpoint. Only needed outside the default region.
         *
         * @param endpoint the endpoint's address
         * @return this builder
         */
        public Builder endpoint(String endpoint) {
            this.endpoint = endpoint;
            return this;
        }

        /**
         * How long to wait for Veloquix. Default ten seconds. Not used with a transport of your own.
         *
         * @param timeout the longest wait
         * @return this builder
         */
        public Builder timeout(Duration timeout) {
            this.timeout = timeout;
            return this;
        }

        /**
         * Sends the requests, instead of the JDK's HTTP client.
         *
         * @param transport the transport
         * @return this builder
         */
        public Builder transport(RelayTransport transport) {
            this.transport = transport;
            return this;
        }

        /**
         * Builds the relay.
         *
         * @return the relay
         * @throws FormRelayException when something it needs is missing
         */
        public FormRelay build() {
            return new FormRelay(this);
        }
    }
}
