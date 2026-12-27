from pathlib import Path
from zipfile import ZipFile
import pytest

from project_starter.models import ProjectOptions
from project_starter.service import ProjectService


@pytest.mark.parametrize("language", ["python", "javascript", "typescript"])
def test_generate_supported_project(tmp_path: Path, language: str) -> None:
    project = ProjectService().generate(
        ProjectOptions(name="demo-app", language=language),
        tmp_path,
    )

    assert project.is_dir()
    assert (project / "README.md").is_file()
    assert (project / "AGENTS.md").is_file()
    assert (project / "ROADMAP.md").is_file()
    assert (project / ".github" / "workflows" / "ci.yml").is_file()


def test_generate_refuses_existing_directory(tmp_path: Path) -> None:
    (tmp_path / "demo-app").mkdir()

    with pytest.raises(FileExistsError):
        ProjectService().generate(
            ProjectOptions(name="demo-app", language="python"),
            tmp_path,
        )


@pytest.mark.parametrize("name", ["", "../demo", "demo app", "demo/app"])
def test_rejects_invalid_project_names(tmp_path: Path, name: str) -> None:
    with pytest.raises(ValueError):
        ProjectService().generate(
            ProjectOptions(name=name, language="python"),
            tmp_path,
        )


def test_preview_does_not_create_files(tmp_path: Path) -> None:
    files = ProjectService().preview(
        ProjectOptions(name="preview-app", language="javascript"),
    )

    assert "README.md" in files
    assert "src/index.js" in files
    assert list(tmp_path.iterdir()) == []


def test_create_archive_contains_safe_project_paths(tmp_path: Path) -> None:
    archive_path = tmp_path / "preview-app.zip"
    created = ProjectService().create_archive(
        ProjectOptions(name="preview-app", language="typescript"),
        archive_path,
    )

    assert created == archive_path
    with ZipFile(created) as archive:
        names = archive.namelist()
        assert "preview-app/README.md" in names
        assert "preview-app/src/index.ts" in names
        assert "preview-app/src/index.test.ts" in names
        assert all(not name.startswith("/") for name in names)
        assert all(".." not in Path(name).parts for name in names)
