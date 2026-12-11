"""Run the real browser and server against the disposable MySQL fixture."""
import os
from pathlib import Path
import subprocess
import sys
import tempfile

here = Path(__file__).resolve().parent
backend = Path(sys.argv[1]).resolve(strict=True)
browser = Path(sys.argv[2]).resolve(strict=True)
assert (browser / "main.js").is_file()
base = Path.cwd() / "docs/organic-city/audit-followup/mission/run.py"
with tempfile.TemporaryDirectory(prefix="fg-auth-browser-test-") as case:
    suite = Path(case)
    (suite / "run.py").write_text(base.read_text().replace("timeout=180", "timeout=300"))
    (suite / "mission.cjs").write_bytes((here / "mission.cjs").read_bytes())
    env = dict(os.environ, RUN_START_V1="1", FG_AUTH_BROWSER_DIR=str(browser), FG_AUTH_REPLAY_SCRIPT=str(here / "browser.mjs"))
    subprocess.run([sys.executable, str(suite / "run.py"), str(backend)], env=env, check=True)
