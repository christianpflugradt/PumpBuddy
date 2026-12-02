"""Regression tests for the renderer's text-input architecture check."""

import shutil
import subprocess
import tempfile
import unittest
from pathlib import Path

SCRIPT = Path(__file__).resolve().parents[2] / "renderer/scripts/check-editor-input-architecture.mjs"
EDITOR = "pb-configurator-fixture-editor-screen.ts"


class EditorInputArchitectureTests(unittest.TestCase):
    def test_both_quote_styles_produce_the_same_violation(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            renderer = Path(directory)
            scripts = renderer / "scripts"
            scripts.mkdir()
            script = scripts / SCRIPT.name
            _ = shutil.copyfile(SCRIPT, script)
            src = renderer / "src"
            src.mkdir()
            editor = src / EDITOR

            for quote in ("'", '"'):
                valid = f"import {{ TextInputBinding }} from {quote}./text-input-binding{quote}\nnew TextInputBinding()\n"
                for listener in ("", "addEventListener", "removeEventListener"):
                    with self.subTest(quote=quote, listener=listener):
                        source = valid + (f"input.{listener}({quote}input{quote}, handler)\n" if listener else "")
                        _ = editor.write_text(source, encoding="utf-8")
                        result = subprocess.run(["node", str(script)], capture_output=True, text=True, check=False)
                        expected = (
                            f"Text-input architecture violations:\n- {EDITOR}: must not register input listeners directly\n"
                            if listener
                            else ""
                        )
                        self.assertEqual(result.returncode, int(bool(listener)))
                        self.assertEqual(result.stderr, expected)
