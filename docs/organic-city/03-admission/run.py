"""Run the admission protocol against the disposable legacy mission database fixture."""
from pathlib import Path
import subprocess
import sys
import tempfile

here = Path(__file__).resolve().parent
base = here.parent / "audit-followup/mission/run.py"
with tempfile.TemporaryDirectory(prefix="fg-admission-test-") as case:
    suite = Path(case)
    (suite / "run.py").write_bytes(base.read_bytes())
    (suite / "mission.cjs").write_bytes((here / "admission.cjs").read_bytes())
    subprocess.run([sys.executable, str(suite / "run.py"), str(Path(sys.argv[1]).resolve())], check=True)
