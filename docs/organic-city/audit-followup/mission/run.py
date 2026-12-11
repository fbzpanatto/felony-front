"""Run the legacy frontier mission against a fresh, loopback-only MySQL instance."""
import hashlib
import os
from pathlib import Path
import secrets
import shutil
import socket
import subprocess
import sys
import tempfile
import time

fixture = Path(__file__).resolve().parent
backend = Path(sys.argv[1]).resolve()
with tempfile.TemporaryDirectory(prefix="fg-frontier-") as directory:
    tmp = Path(directory)
    for name in ("src", "package.json", "package-lock.json", "tsconfig.json"):
        source = backend / name
        if source.is_dir():
            shutil.copytree(source, tmp / name)
        else:
            shutil.copyfile(source, tmp / name)
    (tmp / "node_modules").symlink_to(backend / "node_modules", target_is_directory=True)
    shutil.copyfile(fixture / "mission.cjs", tmp / "mission.cjs")
    content = hashlib.sha256()
    for item in sorted((tmp / "src").rglob("*")):
        if item.is_file():
            content.update(str(item.relative_to(tmp)).encode() + b"\0" + hashlib.sha256(item.read_bytes()).digest())
    print("Backend source SHA-256:", content.hexdigest(), flush=True)
    with socket.socket() as port_probe:
        port_probe.bind(("127.0.0.1", 0))
        port = port_probe.getsockname()[1]
    secret = secrets.token_hex(24)
    root_secret = secrets.token_hex(32)
    admin = tmp / "admin.cnf"
    admin.write_text(f"[client]\nuser=root\npassword={root_secret}\nsocket={tmp / 'mysql.sock'}\n")
    admin.chmod(0o600)
    bootstrap = tmp / "initialize.sql"
    bootstrap.write_text(
        f"ALTER USER 'root'@'localhost' IDENTIFIED BY '{root_secret}';\n"
        "CREATE DATABASE frontier_fixture;\n"
        f"CREATE USER 'frontier_fixture'@'127.0.0.1' IDENTIFIED BY '{secret}';\n"
        "GRANT ALL ON frontier_fixture.* TO 'frontier_fixture'@'127.0.0.1';\n"
    )
    env = dict(os.environ, DB_HOST="127.0.0.1", DB_PORT=str(port), DB_NAME="frontier_fixture",
               DB_USER="frontier_fixture", DB_PASS=secret, NODE_ENV="test", JWT_SECRET=secrets.token_hex(32))
    data = "--datadir=" + str(tmp / "db")
    with (tmp / "mysql.log").open("w") as log:
        subprocess.run(["mysqld", "--no-defaults", "--initialize-insecure", data],
                       cwd=tmp, stdout=log, stderr=log, check=True)
        db = subprocess.Popen(["mysqld", "--no-defaults", data, "--bind-address=127.0.0.1",
                               "--port=" + str(port), "--socket=" + str(tmp / "mysql.sock"),
                               "--pid-file=" + str(tmp / "mysql.pid"), "--mysqlx=OFF",
                               "--init-file=" + str(bootstrap)], cwd=tmp, stdout=log, stderr=log)
        try:
            for attempt in range(120):
                if db.poll() is not None:
                    raise RuntimeError("Disposable mysqld failed to start")
                if (tmp / "mysql.pid").exists():
                    break
                time.sleep(.25)
            else:
                raise TimeoutError("Disposable MySQL startup")
            subprocess.run(["node", "--import", "tsx", "mission.cjs"], cwd=tmp, env=env, check=True, timeout=180)
        finally:
            if db.poll() is None:
                subprocess.run(["mysqladmin", "--defaults-file=" + str(admin), "shutdown"],
                               cwd=tmp, check=True, timeout=60)
            db.wait(timeout=60)
