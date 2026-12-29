#!/usr/bin/env python3
"""Build the local Astra route monitor with Scribe's actual CoreAudio policy."""
import argparse
import os
from pathlib import Path
import plistlib
import shutil
import subprocess
import tempfile

home = Path.home()
parser = argparse.ArgumentParser()
parser.add_argument("--scribe", type=Path, default=home / "Projects/Scribe")
parser.add_argument("--install", action="store_true", help="install the compiled monitor and its socket")
parser.add_argument("binary", type=Path)
args = parser.parse_args()

if not args.install:
    source = args.scribe / "Sources/FlowMac/AirPodsAudioRouter.swift"
    # Compile just the router, keeping its attribution and omitting the rest
    # of Scribe. The monitor supplies the settings enum and a no-op logger.
    with tempfile.TemporaryDirectory() as tmp:
        router = Path(tmp) / source.name
        router.write_text(source.read_text().replace("import FlowCore\n", ""))
        subprocess.run(["/usr/bin/swiftc", "-parse-as-library", "-O", str(router),
                        str(Path(__file__).with_name("AstraMicRoute.swift")), "-o", str(args.binary)],
                       env={**os.environ, "DEVELOPER_DIR": "/Applications/Xcode.app/Contents/Developer"},
                       check=True)
else:
    label = "com.parker.t3.astra-mic-route"
    agent = home / "Library/LaunchAgents" / (label + ".plist")
    helper = home / ".t3/tools/t3-astra-mic/route"
    spec = {
        "Label": label, "ProgramArguments": [str(helper), "--serve"],
        "inetdCompatibility": {"Wait": False}, "ThrottleInterval": 1,
        "Sockets": {"Listener": {"SockNodeName": "127.0.0.1", "SockServiceName": "49674",
                                 "SockType": "stream", "SockFamily": "IPv4"}},
    }
    if agent.exists() and plistlib.loads(agent.read_bytes()) != spec:
        raise SystemExit("Different launch agent already exists at " + str(agent))
    subprocess.run([str(args.binary.resolve()), "--check"], stdout=subprocess.DEVNULL, check=True)
    helper.parent.mkdir(parents=True, mode=0o700, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=helper.parent) as tmp:
        binary = Path(tmp) / "route"
        shutil.copyfile(args.binary, binary)
        binary.chmod(0o700)
        binary.replace(helper)
    if not agent.exists():
        agent.parent.mkdir(parents=True, exist_ok=True)
        with agent.open("xb") as f:
            plistlib.dump(spec, f)
    domain = f"gui/{os.getuid()}"
    if subprocess.call(["launchctl", "print", domain + "/" + label],
                       stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL):
        subprocess.run(["launchctl", "bootstrap", domain, str(agent)], check=True)

