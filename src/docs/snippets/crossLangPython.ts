export const CROSS_LANG_PYTHON_SNIPPET = `"""
Porting the same exported FormConfiguration JSON to Python (FastAPI / Django).

Benefit: one JSON file from the builder drives:
  - React preview (src/runtime/*)
  - Server-side validation of submitted field *values* against field.name + validations[]
  - Docs / OpenAPI generation from sections[].fields[]

This sketch only models part of the schema — extend to match your exports.
"""

from pydantic import BaseModel, field_validator
from typing import Optional, List, Union

class FieldValidation(BaseModel):
    type: str
    message: str
    value: Optional[Union[str, int, float]] = None

class FieldConfig(BaseModel):
    id: str
    type: str
    name: str
    label: str
    validations: Optional[List[FieldValidation]] = None

class SectionConfig(BaseModel):
    id: str
    title: str
    fields: List[FieldConfig]

class FormConfiguration(BaseModel):
    schemaVersion: int = 1
    id: str
    name: str
    sections: Optional[List[SectionConfig]] = None

    @field_validator("schemaVersion")
    @classmethod
    def v1_only(cls, v: int) -> int:
        if v != 1:
            raise ValueError("Only schema v1 in this example")
        return v

# Load the same JSON file you exported from the builder:
# with open("forms/checkout.json") as f:
#     form = FormConfiguration.model_validate_json(f.read())
`;
