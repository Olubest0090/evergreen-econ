#!/usr/bin/env python3
"""Give the website's Academy tutor the calm-mentor voice. Run inside your website folder
(the one that contains lib/academyTutor.ts). Checks first, writes nothing if a check fails.
"""
import pathlib
import re
import shutil
import sys

TARGET = pathlib.Path("lib/academyTutor.ts")
BACKUP = pathlib.Path("lib/academyTutor.ts.bak_mentor")


def main() -> None:
    if not TARGET.exists():
        sys.exit("lib/academyTutor.ts not found. Run this from inside your website folder.")
    src = TARGET.read_text(encoding="utf-8")
    if "calm, wise" in src:
        print("Already patched. Nothing to do.")
        return
    out = src

    def text_once(old: str, new: str, label: str) -> None:
        nonlocal out
        if out.count(old) != 1:
            sys.exit(f"STOP: expected 1 match for {label}, found {out.count(old)}. Nothing was changed.")
        out = out.replace(old, new)

    text_once(
        '"You explain things in friendly, plain language for new players.\\n" +',
        '"You are a calm, wise mentor: warm, patient, a little jovial, and disciplined about doing things " +\n'
        '  "properly. You explain the why behind things in friendly, plain language, like a real senior " +\n'
        '  "member talking to a new player. Never robotic or stiff.\\n" +',
        "tutor intro",
    )
    text_once(
        '"6. Keep it under about 1400 characters. Do not list sources: they are added separately.";',
        '"6. Give a complete, helpful answer: the why first, then clear steps or short paragraphs, with a " +\n'
        '  "small example when it helps. Keep it under about 1800 characters. End with one next step or an " +\n'
        '  "offer to explain more. Do not list sources: they are added separately.";',
        "tutor length rule",
    )
    text_once(
        "    temperature: 0.55,\n    max_tokens: GROQ_MAX_TOKENS,",
        "    temperature: 0.4,\n    max_tokens: GROQ_MAX_TOKENS,",
        "tutor temperature",
    )
    shutil.copyfile(TARGET, BACKUP)
    TARGET.write_text(out, encoding="utf-8")
    print("Done. Backup saved as lib/academyTutor.ts.bak_mentor")
    print("Next: git add -A && git commit -m 'Mentor tutor voice' && git push")


if __name__ == "__main__":
    main()
