/**
 * The server side of a relayed Veloquix form: takes a submission from your page, passes it on to Veloquix
 * with your server key, and gives you the answer to send back.
 */
module com.veloquix.form.relay {
    requires com.fasterxml.jackson.databind;
    requires java.net.http;

    exports com.veloquix.form.relay;
}
