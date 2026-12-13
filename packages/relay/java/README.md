# form-relay

Forward Veloquix form submissions from a Java 21+ server.

## Install

Add the Veloquix Maven repository and the dependency. Pick a version from [Releases](https://code.veloquix.com/Veloquix/form/releases).

```xml
<repositories>
  <repository>
    <id>veloquix</id>
    <url>https://code.veloquix.com/api/packages/Veloquix/maven</url>
  </repository>
</repositories>

<dependencies>
  <dependency>
    <groupId>com.veloquix</groupId>
    <artifactId>form-relay</artifactId>
    <version>YOUR_VERSION</version>
  </dependency>
</dependencies>
```

## Add a route

Configure the form ID and submission key on the server.

```java
import com.veloquix.form.relay.FormRelay;
import com.veloquix.form.relay.RelayAnswer;

FormRelay relay = FormRelay.builder()
    .formId(System.getenv("VELOQUIX_FORM_ID"))
    .submissionKey(System.getenv("VELOQUIX_SUBMISSION_KEY"))
    .build();
```

In your `POST /api/contact` handler, pass the request body to `relay.submit(requestBody)` and write the `RelayAnswer` back. In Spring, the handler body looks like this.

```java
RelayAnswer answer = relay.submit(requestBody);
return ResponseEntity.status(answer.status())
    .contentType(MediaType.parseMediaType(answer.contentType()))
    .body(answer.body());
```

Set `relayUrl` in the browser to `/api/contact`. To set submitter details from a signed-in session, call `FormSubmission.parse(requestBody)`, replace its name, email, and contact properties, and pass it to `submit()`. For multiple forms, use `submit(submission, formId)`.

`FormRelayException` covers server configuration and upstream failures. See the [Relay guide](https://code.veloquix.com/Veloquix/form/src/branch/trunk/Relay.md) for portal setup and handling requests and responses.
