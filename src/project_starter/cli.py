import argparse
from pathlib import Path

from .models import ProjectOptions, SUPPORTED_LANGUAGES
from .service import ProjectService


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(prog="project-starter")
    subparsers = parser.add_subparsers(dest="command", required=True)
    new_parser = subparsers.add_parser("new", help="Generate a new project")
    new_parser.add_argument("name", help="Project name")
    new_parser.add_argument("--language", "-l", choices=SUPPORTED_LANGUAGES, default="python")
    new_parser.add_argument("--output", "-o", default=".", type=Path)
    new_parser.add_argument("--archive", type=Path, help="Also create a ZIP archive")

    preview_parser = subparsers.add_parser("preview", help="Preview generated files")
    preview_parser.add_argument("name", help="Project name")
    preview_parser.add_argument("--language", "-l", choices=SUPPORTED_LANGUAGES, default="python")
    return parser


def main() -> int:
    args = build_parser().parse_args()
    try:
        if args.command == "new":
            project = ProjectService().generate(
                options=ProjectOptions(name=args.name, language=args.language),
                output_directory=args.output,
            )
            print(f"Created project: {project}")
            if args.archive:
                archive = ProjectService().create_archive(
                    options=ProjectOptions(name=args.name, language=args.language),
                    archive_path=args.archive,
                )
                print(f"Created archive: {archive}")
            return 0
        if args.command == "preview":
            service = ProjectService()
            options = ProjectOptions(name=args.name, language=args.language)
            for relative_path, content in service.preview(options).items():
                print(f"--- {relative_path} ---")
                print(content)
            return 0
    except (ValueError, FileExistsError, OSError) as error:
        print(f"Error: {error}")
        return 1
    return 1
