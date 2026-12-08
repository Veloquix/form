package com.veloquix.form.relay;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.regex.Pattern;

/**
 * A submission as Veloquix takes it. Read one from the request body with {@link #parse}, or build one
 * yourself; either way it can be changed before it is submitted.
 */
public final class FormSubmission {

    private static final Pattern GUID =
            Pattern.compile("^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$", Pattern.CASE_INSENSITIVE);
    private static final ObjectMapper JSON = new ObjectMapper();

    private String submissionIdentifier;
    private String submitterName;
    private String contact;
    private String email;
    private final Map<String, String> fields = new LinkedHashMap<>();

    /** An empty submission, to fill in. */
    public FormSubmission() {}

    /**
     * Reads a submission out of the request body the page sent. Only what Veloquix asks for is kept;
     * answers are written as text; anything else is dropped. Never throws: a body that isn't a submission
     * comes back with no answers, which {@link FormRelay#submit(FormSubmission)} turns into a 400 for the
     * page.
     *
     * @param body the request body
     * @return the submission in it
     */
    public static FormSubmission parse(String body) {
        FormSubmission submission = new FormSubmission();
        JsonNode given;
        try {
            given = body == null || body.isBlank() ? null : JSON.readTree(body);
        } catch (JsonProcessingException notJson) {
            given = null;
        }
        if (given == null || !given.isObject()) {
            return submission;
        }
        String identifier = words(given.get("submissionIdentifier"));
        if (isIdentifier(identifier)) {
            submission.submissionIdentifier = identifier;
        }
        submission.submitterName = words(given.get("submitterName"));
        submission.contact = words(given.get("contact"));
        submission.email = words(given.get("email"));

        JsonNode answers = given.get("fields");
        if (answers != null && answers.isObject()) {
            for (Map.Entry<String, JsonNode> answer : answers.properties()) {
                JsonNode value = answer.getValue();
                // A number or a yes-or-no is sent the way JSON writes it: 12, true.
                String text = value.isTextual() ? value.asText().strip() : value.isNumber() || value.isBoolean() ? value.toString() : "";
                String label = answer.getKey().strip();
                if (!label.isEmpty() && !text.isEmpty()) {
                    submission.fields.put(label, text);
                }
            }
        }
        return submission;
    }

    /**
     * Identifies the submission, so that sending it twice records it once. Made for you when missing.
     *
     * @return the identifier, or null
     */
    public String submissionIdentifier() {
        return submissionIdentifier;
    }

    /**
     * Sets the identifier.
     *
     * @param submissionIdentifier the identifier
     * @return this submission
     */
    public FormSubmission submissionIdentifier(String submissionIdentifier) {
        this.submissionIdentifier = submissionIdentifier;
        return this;
    }

    /**
     * Who the submission is from.
     *
     * @return the name, or null
     */
    public String submitterName() {
        return submitterName;
    }

    /**
     * Sets who the submission is from.
     *
     * @param submitterName the name
     * @return this submission
     */
    public FormSubmission submitterName(String submitterName) {
        this.submitterName = submitterName;
        return this;
    }

    /**
     * How the person says they can be reached.
     *
     * @return the contact detail, or null
     */
    public String contact() {
        return contact;
    }

    /**
     * Sets how the person can be reached.
     *
     * @param contact a phone number, a handle
     * @return this submission
     */
    public FormSubmission contact(String contact) {
        this.contact = contact;
        return this;
    }

    /**
     * The person's email address.
     *
     * @return the address, or null
     */
    public String email() {
        return email;
    }

    /**
     * Sets the person's email address.
     *
     * @param email the address
     * @return this submission
     */
    public FormSubmission email(String email) {
        this.email = email;
        return this;
    }

    /**
     * The answers, by label: between 1 and 28 of them. Change the map to change the submission.
     *
     * @return the answers
     */
    public Map<String, String> fields() {
        return fields;
    }

    /**
     * Adds an answer.
     *
     * @param label what was asked
     * @param answer what was answered
     * @return this submission
     */
    public FormSubmission field(String label, String answer) {
        fields.put(label, answer);
        return this;
    }

    static boolean isIdentifier(String value) {
        return value != null && GUID.matcher(value).matches();
    }

    private static String words(JsonNode node) {
        if (node == null || !node.isTextual()) {
            return null;
        }
        String text = node.asText().strip();
        return text.isEmpty() ? null : text;
    }
}
