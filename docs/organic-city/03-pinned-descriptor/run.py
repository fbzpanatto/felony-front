"""Exercise pinned admission in the disposable mission database fixture."""
import os
from pathlib import Path
import subprocess
import sys
import tempfile

here = Path(__file__).resolve().parent
game = here.parents[2]
runner = here.parent / "audit-followup/mission/run.py"
with tempfile.TemporaryDirectory(prefix="fg-pinned-descriptor-") as directory:
    fixture = Path(directory)
    (fixture / "run.py").write_bytes(runner.read_bytes())
    (fixture / "mission.cjs").write_bytes((here / "pinned-descriptor.cjs").read_bytes())
    world = fixture / "world.cjs"
    subprocess.run([
        str(game / "node_modules/.bin/esbuild"), str(game / "src/app/models/guest-world.ts"),
        "--bundle", "--platform=node", "--format=cjs", "--log-level=error", f"--outfile={world}",
    ], check=True)
    env = dict(os.environ, FG_RECIPE_CONTRACT=str(world))
    subprocess.run([sys.executable, str(fixture / "run.py"), str(Path(sys.argv[1]).resolve())], env=env, check=True)
