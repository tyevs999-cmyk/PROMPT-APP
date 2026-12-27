# Project Starter

Project Starter generates runnable, documented Python, JavaScript, and TypeScript project skeletons.

## Installation

```powershell
python -m venv .venv
.venv\Scripts\Activate.ps1
python -m pip install -e ".[dev]"
```

## Usage

```powershell
project-starter new my-project --language python --output .
project-starter new my-project --language javascript --output .
project-starter new my-project --language typescript --output .
project-starter preview my-project --language python
project-starter new my-project --language python --archive my-project.zip
```

The generator performs input validation and refuses to overwrite an existing project directory.

## Development

```powershell
python -m pytest
```

The project also includes a Node.js test suite for the Project Starter Kanban extension:

```powershell
node --test tests/kanban.test.mjs
```
