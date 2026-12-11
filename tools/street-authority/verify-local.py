"""Run the server-owned Organic City browser against disposable MySQL."""

import argparse
import os
from pathlib import Path
import subprocess
import sys
import tempfile

here = Path(__file__).resolve().parent
repo = here.parents[1]
docs = repo / 'docs/organic-city'
fixture = docs / 'audit-followup/mission'
browser = docs / '03-pinned-descriptor/legacy-browser/browser.mjs'

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('build', type=Path, help='Angular build browser directory')
parser.add_argument('--backend', type=Path, default=repo.parent / 'felony-backend')
parser.add_argument('--play', action='store_true', help='open a local playable session with a disposable account')
args = parser.parse_args()
build = args.build.resolve(strict=True)
backend = args.backend.resolve(strict=True)
if not (build / 'index.html').is_file() or not any(build.glob('main*.js')):
    parser.error('expected index.html and the main bundle in the browser directory')

with tempfile.TemporaryDirectory(prefix='felony-street-browser-') as directory:
    root = Path(directory)
    runner = root / 'runner'
    runner.mkdir()
    lifetime = 'None' if args.play else '450'
    isolated_db = (fixture / 'run.py').read_text().replace('timeout=180)', f'timeout={lifetime})')
    (runner / 'run.py').write_text(isolated_db)

    browser_helpers = browser.read_text().split("try {\n  await call('Page.enable');", 1)[0]
    (root / 'play.mjs').write_text(browser_helpers + (here / 'actions.mjs').read_text())
    bootstrap = (fixture / 'mission.cjs').read_text().split('async function check()', 1)[0]
    (runner / 'mission.cjs').write_text(bootstrap + (here / 'server.cjs').read_text())
    for name in ('viewer.cjs', 'viewer.html', 'viewer-actions.mjs'):
        (root / name).write_bytes((here / name).read_bytes())

    env = dict(os.environ, FG_TEST_BUILD=str(build), FG_TEST_DIR=str(root), FG_VIEWER_PLAY='1' if args.play else '0')
    try:
        subprocess.run([sys.executable, str(runner / 'run.py'), str(backend)], env=env, check=True)
    except KeyboardInterrupt:
        if not args.play:
            raise
