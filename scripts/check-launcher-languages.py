#!/usr/bin/env python3
"""Check that every Korean interface string of the launcher has a translation in all six other languages.

Run from the repository root:  python3 scripts/check-launcher-languages.py
It reads the string literals of the launcher and its browser host, the program descriptions and the
download notes, and fails when a dictionary lacks one of them or still answers in Korean.
"""
from pathlib import Path
import json
import re
import sys

ROOT = Path(__file__).resolve().parents[1]
HANGUL = re.compile('[\uac00-\ud7a3]')
LITERAL = re.compile(r"""'((?:[^'\\\n]|\\.)*)'|`((?:[^`\\]|\\.)*)`|"((?:[^"\\\n]|\\.)*)\"""")
SOURCES = ['apps/shell/launcher.js', 'web/studio/host.js', 'web/studio/library.js', 'web/studio/office-entry.js', 'web/studio/graphics-bridge.js']
LANGUAGES = ['en-gb', 'de', 'fr', 'es', 'ja', 'zh-cn']


def keys():
    found = []

    def add(text):
        text = re.sub(r'\s+', ' ', text).strip()
        if text and HANGUL.search(text) and '<' not in text and text not in found:
            found.append(text)

    for name in SOURCES:
        source = re.sub(r'//[^\n]*', '', (ROOT / name).read_text(encoding='utf8'))
        for parts in LITERAL.findall(source):
            add(''.join(parts).replace("\\'", "'"))
        for value in re.findall(r'(?:aria-label|title|placeholder)=\\?"([^"\\]*)', source):
            add(value)
        for value in re.findall(r'<footer>([^<]*)</footer>', source):
            add(value)
    page = (ROOT / 'apps/shell/index.html').read_text(encoding='utf8')
    for value in re.findall(r'(?:aria-label|title)="([^"]*)"', page):
        add(value)
    for program in json.loads((ROOT / 'desktop/host/studio/programs.json').read_text(encoding='utf8')):
        add(program['desc'])
    for value in re.findall(r"note='([^']*)'", (ROOT / 'scripts/build.py').read_text(encoding='utf8')):
        add(value)
    return found


def main():
    wanted = keys()
    problems = 0
    for language in LANGUAGES:
        table = json.loads((ROOT / f'localisation/strings-{language}.json').read_text(encoding='utf8'))
        for key in wanted:
            value = table.get(key)
            if not value:
                print(f'{language}: missing  {key}')
                problems += 1
            elif HANGUL.search(value):
                print(f'{language}: still Korean  {key} -> {value}')
                problems += 1
            elif sorted(re.findall(r'\{\d\}', key)) != sorted(re.findall(r'\{\d\}', value)):
                print(f'{language}: placeholder mismatch  {key} -> {value}')
                problems += 1
    print(f'{len(wanted)} launcher strings x {len(LANGUAGES)} languages: {problems} problem(s)')
    return 1 if problems else 0


if __name__ == '__main__':
    sys.exit(main())
