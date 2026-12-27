from dataclasses import dataclass
import re


SUPPORTED_LANGUAGES = ("python", "javascript", "typescript")
PROJECT_NAME_PATTERN = re.compile(r"^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$")
WINDOWS_RESERVED_NAMES = {
    "CON", "PRN", "AUX", "NUL",
    *(f"COM{number}" for number in range(1, 10)),
    *(f"LPT{number}" for number in range(1, 10)),
}


@dataclass(frozen=True)
class ProjectOptions:
    name: str
    language: str

    def validate(self) -> None:
        if not PROJECT_NAME_PATTERN.fullmatch(self.name):
            raise ValueError(
                "Project name must be 1-64 characters and contain only "
                "letters, numbers, dots, underscores, or hyphens."
            )
        if self.name.endswith(".") or self.name.endswith(" "):
            raise ValueError("Project name cannot end with a dot or space.")
        if self.name.split(".", 1)[0].upper() in WINDOWS_RESERVED_NAMES:
            raise ValueError("Project name uses a reserved Windows device name.")
        if self.language not in SUPPORTED_LANGUAGES:
            raise ValueError(
                f"Unsupported language '{self.language}'. "
                f"Choose one of: {', '.join(SUPPORTED_LANGUAGES)}."
            )
