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


@pytest.mark.parametrize(
    "name",
    ["", "../demo", "demo app", "demo/app", "CON", "nul.txt", "demo.", "demo "],
)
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


def test_generated_node_ci_does_not_require_a_lockfile(tmp_path: Path) -> None:
    for language in ("javascript", "typescript"):
        project = ProjectService().generate(
            ProjectOptions(name=f"{language}-app", language=language),
            tmp_path,
        )
        ci = (project / ".github" / "workflows" / "ci.yml").read_text(encoding="utf-8")
        assert "cache: 'npm'" not in ci

    typescript_project = tmp_path / "typescript-app"
    typescript_ci = (
        typescript_project / ".github" / "workflows" / "ci.yml"
    ).read_text(encoding="utf-8")
    assert "npm run typecheck" in typescript_ci
    assert "npm test" in typescript_ci


def test_generate_failure_removes_staging_directory(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    service = ProjectService()

    def fail_preview(_options: ProjectOptions) -> dict[str, str]:
        raise OSError("simulated write failure")

    monkeypatch.setattr(service, "_files_for", fail_preview)

    with pytest.raises(OSError, match="simulated write failure"):
        service.generate(
            ProjectOptions(name="failed-app", language="python"),
            tmp_path,
        )

    assert not (tmp_path / "failed-app").exists()
    assert list(tmp_path.iterdir()) == []


def test_archive_failure_removes_temporary_archive(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    service = ProjectService()
    archive_path = tmp_path / "failed-app.zip"

    def fail_preview(_options: ProjectOptions) -> dict[str, str]:
        raise OSError("simulated archive failure")

    monkeypatch.setattr(service, "_files_for", fail_preview)

    with pytest.raises(OSError, match="simulated archive failure"):
        service.create_archive(
            ProjectOptions(name="failed-app", language="javascript"),
            archive_path,
        )

    assert not archive_path.exists()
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
