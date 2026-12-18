#!/usr/bin/env python3
"""Stop the Academy tutor from defining game terms (like MMR) from memory.
Run inside your website folder (the one with lib/academyTutor.ts). Checks first, backs up.
"""
import pathlib
import shutil
import sys

TARGET = pathlib.Path("lib/academyTutor.ts")
BACKUP = pathlib.Path("lib/academyTutor.ts.bak_noguess")

OLD = (
    r'  "2. General game mechanics may come from OFFICIAL or MECHANICS sources or well-established game " +' "\n"
    r'  "knowledge. Start such parts with \"General P&W mechanics:\" and tell the person to double-check " +' "\n"
    r'  "in game if you are not sure.\n" +'
)
NEW = (
    r'  "2. General game mechanics and the meaning of game terms or abbreviations (like MMR, GC, AA) may " +' "\n"
    r'  "come ONLY from the source blocks, never from your own memory, because game terms are easy to get " +' "\n"
    r'  "wrong. Start such parts with \"General P&W mechanics:\". If no source block explains the term, say: " +' "\n"
    r'  "\"I don\u2019t have that explained in the material I was given, so I won\u2019t guess. Please ask " +' "\n"
    r'  "government or an officer.\" Do not invent examples, formulas or in-game screens.\n" +'
)


def main() -> None:
    if not TARGET.exists():
        sys.exit("lib/academyTutor.ts not found. Run this from inside your website folder.")
    src = TARGET.read_text(encoding="utf-8")
    if "never from your own memory" in src:
        print("Already patched. Nothing to do.")
        return
    if src.count(OLD) != 1:
        sys.exit(f"STOP: expected 1 match for rule 2, found {src.count(OLD)}. Nothing was changed.")
    shutil.copyfile(TARGET, BACKUP)
    TARGET.write_text(src.replace(OLD, NEW), encoding="utf-8")
    print("Done. Backup saved as lib/academyTutor.ts.bak_noguess")
    print("Next: git add lib/academyTutor.ts && git commit -m 'Tutor: no guessing game terms' && git push")


if __name__ == "__main__":
    main()
