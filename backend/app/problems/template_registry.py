"""
EduAI v3.0 — Problem Template Registry
Dynamic problem generation using Jinja2 templates + verifier validation.
"""

import json
from pathlib import Path
from typing import Any

from jinja2 import Environment, FileSystemLoader
from pydantic import BaseModel, ConfigDict, Field

# --- Models ---

class ProblemTemplate(BaseModel):
    """A single problem template."""
    id: str = Field(..., description="Unique template ID (e.g., 'linear_equation_1')")
    name: str = Field(..., description="Human-readable name")
    description: str = Field(..., description="What this template generates")
    template: str = Field(..., description="Jinja2 template string")
    context: dict[str, Any] = Field(default_factory=dict, description="Default variables for template")
    difficulty: str = Field(default="medium", description="easy|medium|hard")
    tags: list[str] = Field(default_factory=list, description="Tags for categorization")
    subject: str = Field(default="math", description="Subject (math, physics, etc.)")

    model_config = ConfigDict(
        json_schema_extra={
            "example": {
                "id": "linear_equation_1",
                "name": "Simple Linear Equation",
                "description": "Generates equations like 2x + 3 = 7",
                "template": "Solve for x: {{a}}x + {{b}} = {{c}}",
                "context": {"a": 2, "b": 3, "c": 7},
                "difficulty": "easy",
                "tags": ["algebra", "linear", "equation"],
                "subject": "math",
            }
        }
    )


class TemplateRegistry:
    """Registry for all problem templates."""

    def __init__(self, template_dir: Path | None = None):
        self.template_dir = template_dir or Path(__file__).parent / "templates"
        self.templates: dict[str, ProblemTemplate] = {}
        self.jinja_env = Environment(
            loader=FileSystemLoader(str(self.template_dir)),
            autoescape=False
        )
        self._load_templates()

    def _load_templates(self) -> None:
        """Load all templates from JSON files in template_dir."""
        if not self.template_dir.exists():
            self.template_dir.mkdir(parents=True, exist_ok=True)
            return

        for json_file in self.template_dir.glob("*.json"):
            try:
                with open(json_file, "r") as f:
                    data = json.load(f)
                    template = ProblemTemplate(**data)
                    self.templates[template.id] = template
            except (OSError, json.JSONDecodeError, ValueError) as e:
                print(f"Warning: Could not load template {json_file}: {e}")

    def register(self, template: ProblemTemplate) -> None:
        """Register a new template."""
        self.templates[template.id] = template

    def get(self, template_id: str) -> ProblemTemplate | None:
        """Get template by ID."""
        return self.templates.get(template_id)

    def list_all(self) -> list[ProblemTemplate]:
        """List all registered templates."""
        return list(self.templates.values())

    def render(self, template_id: str, context: dict[str, Any] | None = None) -> str:
        """Render a template with given context."""
        template = self.get(template_id)
        if template is None:
            raise ValueError(f"Template {template_id} not found")

        # Merge default context with provided context
        render_context = {**template.context, **(context or {})}

        # Create Jinja template from string
        jinja_template = self.jinja_env.from_string(template.template)
        return str(jinja_template.render(**render_context))

    def render_many(self, template_id: str, count: int = 5) -> list[str]:
        """Render multiple variations of a template."""
        import random
        template = self.get(template_id)
        if template is None:
            raise ValueError(f"Template {template_id} not found")

        results: list[str] = []
        for _ in range(count):
            context: dict[str, Any] = {}
            for key, value in template.context.items():
                if isinstance(value, int):
                    context[key] = random.randint(1, 10)
                elif isinstance(value, float):
                    context[key] = random.uniform(1, 10)
                else:
                    context[key] = value
            results.append(self.render(template_id, context))
        return results


# Global registry instance
registry = TemplateRegistry()


# --- Example Templates ---

def _register_default_templates() -> None:
    """Register default templates if none exist."""
    if not registry.list_all():
        # Linear equation template
        linear_eq = ProblemTemplate(
            id="linear_equation_1",
            name="Simple Linear Equation",
            description="Generates equations like 2x + 3 = 7",
            template="Solve for x: {{a}}x + {{b}} = {{c}}",
            context={"a": 2, "b": 3, "c": 7},
            difficulty="easy",
            tags=["algebra", "linear", "equation"],
            subject="math"
        )

        # Quadratic equation template
        quadratic_eq = ProblemTemplate(
            id="quadratic_equation_1",
            name="Quadratic Equation",
            description="Generates equations like x^2 - 5x + 6 = 0",
            template="Solve: x^2 + {{b}}x + {{c}} = 0",
            context={"b": -5, "c": 6},
            difficulty="medium",
            tags=["algebra", "quadratic", "equation"],
            subject="math"
        )

        # Geometry template
        geometry = ProblemTemplate(
            id="circle_area_1",
            name="Circle Area",
            description="Calculates area of a circle",
            template="Find the area of a circle with radius {{r}} cm",
            context={"r": 5},
            difficulty="easy",
            tags=["geometry", "circle", "area"],
            subject="math"
        )

        registry.register(linear_eq)
        registry.register(quadratic_eq)
        registry.register(geometry)


# Register defaults on import
_register_default_templates()
