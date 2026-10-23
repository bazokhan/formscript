import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../components/ui/tabs';
import { SyntaxHighlightedCode } from '../components/docs/SyntaxHighlightedCode';

export const Documentation: React.FC = () => {
  const [activeTab, setActiveTab] = useState('overview');

  return (
    <div className="p-6">
      <h1 className="text-3xl font-bold mb-6">FormScript documentation</h1>

      <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">
        <TabsList className="mb-4">
          <TabsTrigger value="overview">Overview</TabsTrigger>
          <TabsTrigger value="field-types">Field Types</TabsTrigger>
          <TabsTrigger value="form-builder">Editor</TabsTrigger>
          <TabsTrigger value="props">Props</TabsTrigger>
          <TabsTrigger value="conditions">Conditions</TabsTrigger>
          <TabsTrigger value="preview">Preview</TabsTrigger>
          <TabsTrigger value="api">API Reference</TabsTrigger>
        </TabsList>

        <TabsContent value="overview" className="space-y-4">
          <h2 className="text-2xl font-bold">Overview</h2>
          <p>
            FormScript is a powerful tool for creating dynamic forms with complex
            configurations. It allows you to define form fields, sections, and conditions that
            control how the form behaves.
          </p>
          <p>
            The core artifact is versioned JSON. This repository also includes React renderers under{' '}
            <code className="rounded bg-muted px-1">src/runtime</code> (Vanilla, Formik, React Hook Form) so you can
            embed the same export in an app, or implement your own renderer against the contract.
          </p>
          <h3 className="text-xl font-bold mt-6">JSON contract (v1)</h3>
          <p>
            Every exported form includes <code className="rounded bg-muted px-1">schemaVersion: 1</code>.
            Optional metadata includes <code className="rounded bg-muted px-1">tags</code>,{' '}
            <code className="rounded bg-muted px-1">owner</code>, and{' '}
            <code className="rounded bg-muted px-1">domain</code>. Fields may declare{' '}
            <code className="rounded bg-muted px-1">pii</code> and{' '}
            <code className="rounded bg-muted px-1">sensitivity</code> for governance and observability
            pipelines. Validate payloads with the JSON Schema shipped at{' '}
            <code className="rounded bg-muted px-1">/schemas/form-configuration-v1.schema.json</code>.
          </p>
          <h3 className="text-xl font-bold mt-6">Key Features</h3>
          <ul className="list-disc pl-6 space-y-2">
            <li>Create and manage form fields with various types and configurations</li>
            <li>Organize fields into sections for better structure</li>
            <li>Define conditional visibility, validation, and behavior</li>
            <li>Support for asynchronous data loading for field options</li>
            <li>Preview forms using different form libraries</li>
            <li>Export and import form configurations as JSON</li>
          </ul>
        </TabsContent>

        <TabsContent value="field-types" className="space-y-4">
          <h2 className="text-2xl font-bold">Field Types</h2>
          <p>
            Field types define the available input types that can be used in your forms. Each field
            type has its own set of properties and behaviors.
          </p>
          <h3 className="text-xl font-bold mt-6">Managing Field Types</h3>
          <p>
            You can manage field types in the "Field Types" section of the application. Here, you
            can:
          </p>
          <ul className="list-disc pl-6 space-y-2">
            <li>View all available field types</li>
            <li>Add new field types</li>
            <li>Edit existing field types</li>
            <li>Delete field types</li>
          </ul>
          <h3 className="text-xl font-bold mt-6">Field Type Properties</h3>
          <p>Each field type has the following properties:</p>
          <ul className="list-disc pl-6 space-y-2">
            <li>
              <strong>Name:</strong> The display name of the field type
            </li>
            <li>
              <strong>Type:</strong> The identifier used in the form configuration
            </li>
            <li>
              <strong>Description:</strong> A brief description of the field type
            </li>
            <li>
              <strong>Icon:</strong> An icon to represent the field type
            </li>
            <li>
              <strong>Supports Options:</strong> Whether the field type supports options (e.g.,
              dropdown, radio)
            </li>
            <li>
              <strong>Supports Validation:</strong> Whether the field type supports validation
            </li>
            <li>
              <strong>Supports Placeholder:</strong> Whether the field type supports a placeholder
            </li>
            <li>
              <strong>Supports Helper Text:</strong> Whether the field type supports helper text
            </li>
            <li>
              <strong>Supports Default Value:</strong> Whether the field type supports a default
              value
            </li>
            <li>
              <strong>Supports Custom Props:</strong> Whether the field type supports custom
              properties
            </li>
            <li>
              <strong>Is Async:</strong> Whether the field type supports asynchronous data loading
            </li>
          </ul>
        </TabsContent>

        <TabsContent value="form-builder" className="space-y-4">
          <h2 className="text-2xl font-bold">Visual editor</h2>
          <p>
            The visual editor is where you create and configure your forms. You can add sections and
            fields, set their properties, and define conditions for their behavior.
          </p>
          <h3 className="text-xl font-bold mt-6">Creating a Form</h3>
          <p>To create a new form:</p>
          <ol className="list-decimal pl-6 space-y-2">
            <li>Go to the "Forms" page</li>
            <li>Click the "Create Form" button</li>
            <li>Enter a name and description for your form</li>
            <li>Click "Create"</li>
          </ol>
          <h3 className="text-xl font-bold mt-6">Adding Sections</h3>
          <p>To add a section to your form:</p>
          <ol className="list-decimal pl-6 space-y-2">
            <li>Click the "Add Section" button</li>
            <li>Enter a title and description for the section</li>
            <li>Configure the section properties</li>
            <li>Click "Save"</li>
          </ol>
          <h3 className="text-xl font-bold mt-6">Adding Fields</h3>
          <p>To add a field to your form or section:</p>
          <ol className="list-decimal pl-6 space-y-2">
            <li>Click the "Add Field" button in the form or section</li>
            <li>Enter a name and label for the field</li>
            <li>Select the field type</li>
            <li>Click "Save"</li>
          </ol>
          <h3 className="text-xl font-bold mt-6">Configuring Fields</h3>
          <p>
            After adding a field, you can configure its properties by clicking on it. The available
            configuration options depend on the field type, but may include:
          </p>
          <ul className="list-disc pl-6 space-y-2">
            <li>Basic properties (name, label, type)</li>
            <li>Options (for dropdown, radio, etc.)</li>
            <li>Validation rules</li>
            <li>Conditional visibility, validation, and behavior</li>
            <li>Advanced properties (CSS class, custom props)</li>
          </ul>
        </TabsContent>

        <TabsContent value="props" className="space-y-4">
          <h2 className="text-2xl font-bold">Props</h2>
          <p>
            Props are external values that can be passed to the form at runtime. They can be used in
            conditions to control the behavior of the form based on external factors.
          </p>
          <h3 className="text-xl font-bold mt-6">Managing Props</h3>
          <p>
            You can manage props in the "Props" section of the application. Here, you can:
          </p>
          <ul className="list-disc pl-6 space-y-2">
            <li>View all available props</li>
            <li>Add new props</li>
            <li>Edit existing props</li>
            <li>Delete props</li>
          </ul>
          <h3 className="text-xl font-bold mt-6">Prop Properties</h3>
          <p>Each prop has the following properties:</p>
          <ul className="list-disc pl-6 space-y-2">
            <li>
              <strong>Name:</strong> The name of the prop
            </li>
            <li>
              <strong>Type:</strong> The data type of the prop (string, number, boolean, array,
              object)
            </li>
            <li>
              <strong>Description:</strong> A brief description of the prop
            </li>
            <li>
              <strong>Default Value:</strong> The default value of the prop
            </li>
            <li>
              <strong>Required:</strong> Whether the prop is required
            </li>
          </ul>
          <h3 className="text-xl font-bold mt-6">Using Props in Conditions</h3>
          <p>
            Props can be used in conditions to control the behavior of the form. For example, you
            can show or hide a field based on the value of a prop.
          </p>
          <p>
            To use a prop in a condition, select "Prop" as the condition type and enter the prop
            name as the source.
          </p>
        </TabsContent>

        <TabsContent value="conditions" className="space-y-4">
          <h2 className="text-2xl font-bold">Conditions</h2>
          <p>
            Conditions allow you to control the behavior of form fields based on the values of other
            fields or props. You can use conditions to show or hide fields, make them required or
            read-only, or disable them.
          </p>
          <h3 className="text-xl font-bold mt-6">Types of Conditions</h3>
          <p>There are two types of conditions:</p>
          <ul className="list-disc pl-6 space-y-2">
            <li>
              <strong>Value Conditions:</strong> Based on the value of another field in the form
            </li>
            <li>
              <strong>Prop Conditions:</strong> Based on the value of a prop passed to the form
            </li>
          </ul>
          <h3 className="text-xl font-bold mt-6">Condition Operators</h3>
          <p>The following operators are available for conditions:</p>
          <ul className="list-disc pl-6 space-y-2">
            <li>
              <strong>Equals:</strong> The value equals the specified value
            </li>
            <li>
              <strong>Not Equals:</strong> The value does not equal the specified value
            </li>
            <li>
              <strong>Contains:</strong> The value contains the specified value
            </li>
            <li>
              <strong>Not Contains:</strong> The value does not contain the specified value
            </li>
            <li>
              <strong>Starts With:</strong> The value starts with the specified value
            </li>
            <li>
              <strong>Ends With:</strong> The value ends with the specified value
            </li>
            <li>
              <strong>Greater Than:</strong> The value is greater than the specified value
            </li>
            <li>
              <strong>Less Than:</strong> The value is less than the specified value
            </li>
            <li>
              <strong>Greater Than or Equal:</strong> The value is greater than or equal to the
              specified value
            </li>
            <li>
              <strong>Less Than or Equal:</strong> The value is less than or equal to the specified
              value
            </li>
            <li>
              <strong>Empty:</strong> The value is empty
            </li>
            <li>
              <strong>Not Empty:</strong> The value is not empty
            </li>
            <li>
              <strong>In:</strong> The value is in the specified list
            </li>
            <li>
              <strong>Not In:</strong> The value is not in the specified list
            </li>
          </ul>
          <h3 className="text-xl font-bold mt-6">Adding Conditions</h3>
          <p>To add a condition to a field:</p>
          <ol className="list-decimal pl-6 space-y-2">
            <li>Edit the field</li>
            <li>Go to the "Conditions" tab</li>
            <li>Click the "Add Condition" button for the desired condition type</li>
            <li>Configure the condition</li>
            <li>Click "Save"</li>
          </ol>
        </TabsContent>

        <TabsContent value="preview" className="space-y-4">
          <h2 className="text-2xl font-bold">Preview</h2>
          <p>
            The Preview feature allows you to test your form configuration with different form
            libraries. You can see how your form will look and behave in real-time.
          </p>
          <h3 className="text-xl font-bold mt-6">Embedding in your own React app</h3>
          <p>
            This repository ships ready-made renderers for exported JSON. Import them from{' '}
            <code className="rounded bg-muted px-1">src/runtime/index.ts</code> (
            <code className="rounded bg-muted px-1">FormRendererVanilla</code>,{' '}
            <code className="rounded bg-muted px-1">FormRendererFormik</code>,{' '}
            <code className="rounded bg-muted px-1">FormRendererReactHookForm</code>) together with{' '}
            <code className="rounded bg-muted px-1">validateFormConfigurationJson</code>. Full page
            examples (load JSON → validate → render) are on the{' '}
            <Link to="/preview" className="font-medium text-primary underline-offset-4 hover:underline">
              Live preview
            </Link>{' '}
            page under <span className="font-medium">Code &amp; snippets</span>, or copy the full renderer
            implementation from the{' '}
            <Link to="/embed/renderers" className="font-medium text-primary underline-offset-4 hover:underline">
              Embed
            </Link>{' '}
            page (ZIP or per-file). The JSON you export is the same artifact you can model on servers (Python, Java,
            etc.) for validation and porting.
          </p>
          <h3 className="text-xl font-bold mt-6">Using the Preview</h3>
          <p>To preview a form:</p>
          <ol className="list-decimal pl-6 space-y-2">
            <li>Go to the "Preview" page</li>
            <li>Open the Form JSON sheet and paste your configuration, or use a library form id</li>
            <li>Apply to refresh the renderer tabs</li>
            <li>
              Switch between Vanilla, Formik, and React Hook Form; use Code &amp; snippets for copy-paste
              examples
            </li>
          </ol>
          <h3 className="text-xl font-bold mt-6">Testing Props</h3>
          <p>
            You can also test how your form behaves with different prop values. To do this:
          </p>
          <ol className="list-decimal pl-6 space-y-2">
            <li>Go to the "Props" tab</li>
            <li>Enter your prop values as JSON</li>
            <li>Click "Update Props"</li>
            <li>
              Switch back to one of the preview tabs to see how the form behaves with the new prop
              values
            </li>
          </ol>
        </TabsContent>

        <TabsContent value="api" className="space-y-4">
          <h2 className="text-2xl font-bold">API Reference</h2>
          <p>
            FormScript generates a JSON configuration that can be used by your application to
            render the form. This section describes the structure of the JSON configuration.
          </p>
          <h3 className="text-xl font-bold mt-6">Form Configuration</h3>
          <p className="text-sm text-muted-foreground">
            Pseudocode shape (not strict JSON — comments allowed). For the machine-readable schema see{' '}
            <code className="rounded bg-muted px-1">src/schemas/form-configuration-v1.schema.json</code>.
          </p>
          <div className="mt-3 overflow-hidden rounded-lg border border-border/80">
            <SyntaxHighlightedCode
              language="typescript"
              code={`{
  "id": "string",
  "name": "string",
  "description": "string",
  "sections": [
    {
      "id": "string",
      "title": "string",
      "description": "string",
      "fields": [
        {
          "id": "string",
          "type": "string",
          "name": "string",
          "label": "string",
          "placeholder": "string",
          "helperText": "string",
          "defaultValue": "any",
          "options": [
            {
              "label": "string",
              "value": "any",
              "disabled": "boolean"
            }
          ],
          "validations": [
            {
              "type": "string",
              "value": "any",
              "message": "string",
              "condition": {
                "type": "string",
                "source": "string",
                "operator": "string",
                "value": "any"
              }
            }
          ],
          "isVisible": "boolean | Condition[]",
          "isDisabled": "boolean | Condition[]",
          "isRequired": "boolean | Condition[]",
          "isReadOnly": "boolean | Condition[]",
          "className": "string",
          "style": {
            "key": "string"
          },
          "dependencies": ["string"],
          "customProps": {
            "key": "any"
          }
        }
      ],
      "isVisible": "boolean | Condition[]",
      "isCollapsible": "boolean",
      "isCollapsed": "boolean",
      "className": "string",
      "style": {
        "key": "string"
      }
    }
  ],
  "fields": [
    // Same structure as fields in sections
  ],
  "props": [
    {
      "id": "string",
      "name": "string",
      "type": "string",
      "description": "string",
      "defaultValue": "any",
      "isRequired": "boolean"
    }
  ],
  "submitButtonText": "string",
  "cancelButtonText": "string",
  "showResetButton": "boolean",
  "resetButtonText": "string",
  "className": "string",
  "style": {
    "key": "string"
  }
}`}
            />
          </div>
        </TabsContent>
      </Tabs>
    </div>
  );
}; 