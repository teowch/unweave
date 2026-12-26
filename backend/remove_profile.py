"""Uninstall only the current user's Studio profile after explicit confirmation."""
import os
from pathlib import Path
import shutil
import sys


def remove_profile(target):
    root = Path(os.environ['APPDATA'])
    expected = root / 'unweave-studio'
    if not root.is_absolute() or Path(target) != expected:
        raise ValueError("Unexpected data directory")
    if expected.is_symlink() or expected.resolve() != root.resolve() / expected.name:
        raise ValueError("Refusing to follow a redirected profile")
    if expected.is_dir():
        # Packaged Python 3.12 never descends into Windows directory junctions.
        shutil.rmtree(expected)


if __name__ == '__main__':
    remove_profile(sys.argv[1])
