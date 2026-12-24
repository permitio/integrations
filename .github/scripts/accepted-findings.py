#!/usr/bin/env python3
"""Write the advisories that every osv-scanner.toml accepts to one list for the weekly message.

osv-scanner applies such a file only to the lockfile next to it, and the message applies the list
to the findings of every scanner and package.

Usage: .github/scripts/accepted-findings.py <output>
"""

import datetime
import json
import sys
import tomllib
from pathlib import Path


class FileError(Exception):
    """An osv-scanner.toml that the list can't take over as it is."""


def read_entries(path: Path) -> list[dict[str, str]]:
    """Return the entries of one file, in the form of the option `accept` of slack-notify."""
    try:
        config = tomllib.loads(path.read_text(encoding="utf-8"))
    except tomllib.TOMLDecodeError as error:
        message = f"{path} is not TOML: {error}"
        raise FileError(message) from error
    if other := sorted(config.keys() - {"IgnoredVulns"}):
        message = f"{path} has {', '.join(other)}. The weekly message only knows IgnoredVulns."
        raise FileError(message)
    entries = []
    for number, entry in enumerate(config.get("IgnoredVulns", []), start=1):
        advisory, until, reason = map(entry.get, ("id", "effectiveUntil", "reason"))
        if not advisory or not reason:
            message = f"{path}: entry {number} needs an id and a reason."
            raise FileError(message)
        # A datetime is a date too, and the message counts in whole days.
        if type(until) is not datetime.date:
            message = f"{path}: {advisory} needs a day such as effectiveUntil = 2027-01-31."
            raise FileError(message)
        entries.append(
            {"id": advisory, "until": until.isoformat(), "reason": reason, "file": str(path)}
        )
    return entries


def main() -> None:
    """Write the list of every file below the working directory."""
    if len(sys.argv) != 2:
        sys.exit("Usage: .github/scripts/accepted-findings.py <output>")
    try:
        files = sorted(Path().rglob("osv-scanner.toml"))
        entries = [entry for path in files for entry in read_entries(path)]
    except FileError as error:
        sys.exit(f"::error title=Accepted findings::{error}")
    Path(sys.argv[1]).write_text(json.dumps(entries, indent=2) + "\n", encoding="utf-8")
    print(f"{len(entries)} accepted advisories in {len(files)} files.")


if __name__ == "__main__":
    main()
