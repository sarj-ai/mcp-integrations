import { z } from "zod";

const JsonValueSchema = z.json();
type JsonValue = z.output<typeof JsonValueSchema>;
export interface SchemaDefinition {
  $ref?: string | undefined;
  const?: JsonValue | undefined;
  enum?: JsonValue[] | undefined;
  anyOf?: SchemaDefinition[] | undefined;
  oneOf?: SchemaDefinition[] | undefined;
  allOf?: SchemaDefinition[] | undefined;
  type?: string | undefined;
  items?: SchemaDefinition | undefined;
  properties?: Record<string, SchemaDefinition> | undefined;
  required?: string[] | undefined;
  additionalProperties?: boolean | SchemaDefinition | undefined;
  title?: string | undefined;
  format?: string | undefined;
}
export const SchemaDefinitionSchema: z.ZodType<SchemaDefinition> = z.lazy(() =>
  z.looseObject({
    $ref: z.string().optional(),
    const: z.json().optional(),
    enum: z.array(z.json()).optional(),
    anyOf: z.array(SchemaDefinitionSchema).optional(),
    oneOf: z.array(SchemaDefinitionSchema).optional(),
    allOf: z.array(SchemaDefinitionSchema).optional(),
    type: z.string().optional(),
    items: SchemaDefinitionSchema.optional(),
    properties: z.record(z.string(), SchemaDefinitionSchema).optional(),
    required: z.array(z.string()).optional(),
    additionalProperties: z
      .union([z.boolean(), SchemaDefinitionSchema])
      .optional(),
    title: z.string().optional(),
    format: z.string().optional(),
  }),
);
const ApiOperationSchema = z.looseObject({
  operationId: z.string().optional(),
  parameters: z.array(z.unknown()).optional(),
  requestBody: z.json().optional(),
  responses: z.record(
    z.string(),
    z.looseObject({
      content: z
        .record(z.string(), z.looseObject({ schema: SchemaDefinitionSchema }))
        .optional(),
    }),
  ),
});
export const SnapshotOperationSchema = z.object({
  operationId: z.string().optional(),
  parameters: z.array(z.unknown()),
  requestBody: z.json(),
  responses: z.record(z.string(), SchemaDefinitionSchema.nullable()),
});
export const OpenApiDocumentSchema = z.object({
  components: z.object({
    schemas: z.record(z.string(), SchemaDefinitionSchema),
  }),
  paths: z.record(z.string(), z.record(z.string(), ApiOperationSchema)),
});
export const ContractSchema = z.object({
  source: z.url(),
  fetched: z.string(),
  sourceSha256: z.string(),
  schemas: z.record(z.string(), SchemaDefinitionSchema),
  paths: z.record(z.string(), z.record(z.string(), SnapshotOperationSchema)),
});
