#!/usr/bin/env python3

from pathlib import Path
import re
import sys


ROOT = Path(__file__).resolve().parents[1]
HTML_PAGES = [
    "index.html",
    "cadastro.html",
    "planos.html",
    "admin.html",
    "master.html",
    "privacidade.html",
]
JAVASCRIPT_FILES = sorted((ROOT / "js").glob("*.js"))


def direct_supabase_calls_outside_api():
    pattern = re.compile(r"\b(?:db|sb|sbClient|window\.db)\.from\(")
    findings = []
    for path in JAVASCRIPT_FILES:
        if path.name == "api.js":
            continue
        for line_number, line in enumerate(path.read_text(encoding="utf-8").splitlines(), 1):
            if pattern.search(line):
                findings.append(f"{path.relative_to(ROOT)}:{line_number}")
    return findings


def missing_csp():
    missing = []
    for name in HTML_PAGES:
        text = (ROOT / name).read_text(encoding="utf-8")
        if "Content-Security-Policy" not in text:
            missing.append(name)
    return missing


def unresolved_privacy_placeholders():
    text = (ROOT / "privacidade.html").read_text(encoding="utf-8")
    placeholders = re.findall(r"\[(?:Nome do responsável/DPO|E-mail de contato do DPO|Endereço ou canal de atendimento)\]", text)
    return placeholders


def main():
    direct_calls = direct_supabase_calls_outside_api()
    csp_missing = missing_csp()
    placeholders = unresolved_privacy_placeholders()

    failed = False

    if direct_calls:
        failed = True
        print("FAIL: chamadas Supabase diretas fora de js/api.js:")
        print("\n".join(f"  - {item}" for item in direct_calls))
    else:
        print("PASS: nenhuma chamada Supabase direta detectada fora de js/api.js.")

    if csp_missing:
        failed = True
        print("FAIL: CSP ausente:")
        print("\n".join(f"  - {item}" for item in csp_missing))
    else:
        print("PASS: todas as páginas HTML verificadas possuem meta CSP.")

    if placeholders:
        print("WARN: dados oficiais do DPO ainda não foram preenchidos:")
        print("\n".join(f"  - {item}" for item in placeholders))
    else:
        print("PASS: placeholders oficiais de DPO não detectados.")

    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
