"""Run settlement through the disposable mission MySQL and HTTP harness."""
from pathlib import Path
import subprocess
import sys
import tempfile

here = Path(__file__).resolve().parent
runner = here.parent / "audit-followup/mission/run.py"
with tempfile.TemporaryDirectory(prefix="fg-run-settlement-") as directory:
    fixture = Path(directory)
    (fixture / "run.py").write_bytes(runner.read_bytes())
    (fixture / "mission.cjs").write_bytes((here / "settlement.cjs").read_bytes())
    subprocess.run([
        sys.executable, str(fixture / "run.py"), str(Path(sys.argv[1]).resolve(strict=True)),
    ], check=True)
