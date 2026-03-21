export const CROSS_LANG_JAVA_SNIPPET = `/**
 * Porting the same exported FormConfiguration JSON to the JVM (Spring / Jackson).
 *
 * Benefit: validate incoming JSON against the same shape your React app loaded;
 * generate HTML forms or REST DTOs from sections[].fields[] metadata.
 *
 * This sketch is partial — extend fields to match your exported JSON.
 */

import com.fasterxml.jackson.annotation.JsonProperty;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import java.util.List;

public record FormConfiguration(
    @JsonProperty("schemaVersion") @Min(1) @Max(1) int schemaVersion,
    @NotBlank String id,
    @NotBlank String name,
    @Valid List<SectionConfiguration> sections
) {}

public record SectionConfiguration(
    @NotBlank String id,
    @NotBlank String title,
    @Valid List<FieldConfiguration> fields
) {}

public record FieldConfiguration(
    @NotBlank String id,
    @NotBlank String name,
    @NotBlank String label
) {}

// ObjectMapper.readValue(exportedJson, FormConfiguration.class);
`;
