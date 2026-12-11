"""Play Organic City in a local browser against an isolated copy of the API and MySQL."""

import argparse
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile

here = Path(__file__).resolve().parent
repo = here.parents[1]
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("build", type=Path, help="browser directory from ng build --configuration local-prod")
parser.add_argument("--backend", type=Path, default=repo.parent / "felony-backend")
args = parser.parse_args()
build = args.build.resolve(strict=True)
backend = args.backend.resolve(strict=True)
main = next(build.glob("main*.js")).read_text()
if "http://localhost:5000" not in main or "https://api.felonydrift.com.br" in main:
    parser.error("expected a local-prod build pointing exclusively at localhost:5000")

fixture = repo / "docs/organic-city/audit-followup/mission"
with tempfile.TemporaryDirectory(prefix="felony-site-test-") as directory:
    root = Path(directory)
    subprocess.run(["openssl", "req", "-x509", "-newkey", "rsa:2048", "-nodes", "-days", "1",
                    "-subj", "/CN=localhost", "-addext", "subjectAltName=DNS:localhost,IP:127.0.0.1",
                    "-keyout", str(root / "smtp.key"), "-out", str(root / "smtp.crt")],
                   check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    runner = (fixture / "run.py").read_text().replace("timeout=180)", "timeout=900)")
    (root / "run.py").write_text(runner)
    shutil.copyfile(here / "site-server.cjs", root / "mission.cjs")
    env = dict(os.environ, FG_SITE_BUILD=str(build), FG_SITE_TOOLS=str(here),
               FG_SITE_BACKEND=str(backend), FG_SITE_PROFILE=str(root / "chrome"),
               FG_SITE_MAIL=str(root), NODE_EXTRA_CA_CERTS=str(root / "smtp.crt"))
    subprocess.run([sys.executable, str(root / "run.py"), str(backend)], env=env, check=True)
