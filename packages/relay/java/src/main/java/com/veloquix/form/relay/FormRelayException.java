package com.veloquix.form.relay;

import java.io.Serial;

/**
 * Something is wrong on your side of the relay (the configuration, the key) or
 * Veloquix could not be reached. Not for the visitor: let it become a 500, and read it in your logs.
 */
public final class FormRelayException extends RuntimeException {

    @Serial
    private static final long serialVersionUID = 1L;

    private final Integer status;

    FormRelayException(String message, Integer status, Throwable cause) {
        super(message, cause);
        this.status = status;
    }

    FormRelayException(String message, Integer status) {
        this(message, status, null);
    }

    FormRelayException(String message) {
        this(message, null, null);
    }

    /** The HTTP status Veloquix answered with, or null when it did not answer. */
    public Integer status() {
        return status;
    }
}
