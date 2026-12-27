# Baut dist/CS2-Replay-Analyst.exe: uv run pyinstaller --noconfirm programm.spec
import re
from importlib import metadata
from pathlib import Path

from PyInstaller.utils.hooks import collect_all
from PyInstaller.utils.win32.versioninfo import FixedFileInfo, StringFileInfo, StringStruct, StringTable, VarFileInfo, VarStruct, VSVersionInfo

version = re.search(r'"(.+?)"', Path("coach/__init__.py").read_text("utf8")).group(1)
datas, binaries, hidden = [("coach/static", "coach/static")], [], ["webview.platforms.edgechromium", "webview.platforms.winforms"]
for package in ("awpy", "demoparser2"):
    try:
        d, b, h = collect_all(package)
        datas += d; binaries += b; hidden += h
    except Exception:
        pass

# Lizenztexte aller mitgelieferten Pakete
parts = [Path("LICENSE").read_text("utf8")]
for dist in sorted(metadata.distributions(), key=lambda d: d.metadata["Name"].lower()):
    texts = [f for f in dist.files or [] if re.search(r"(licen[sc]e|copying|notice)", f.name, re.I) and f.suffix.lower() in ("", ".txt", ".md", ".rst")]
    label = dist.metadata.get("License-Expression") or (dist.metadata.get("License") or "").split("\n")[0]
    parts.append(f"{'=' * 70}\n{dist.metadata['Name']} {dist.version}  {label}\n\n" + "\n\n".join(f.locate().read_text("utf8", "replace") for f in texts if f.locate().is_file()))
parts.append(f"{'=' * 70}\nSchibsted Grotesk (Schrift)  OFL-1.1\n\n" + Path("coach/static/fonts/OFL.txt").read_text("utf8"))
Path("build").mkdir(exist_ok=True)
Path("build/lizenzen.txt").write_text("\n\n".join(parts), "utf8")
datas.append(("build/lizenzen.txt", "coach/static"))

nums = tuple(int(n) for n in version.split(".")) + (0,)
info = VSVersionInfo(ffi=FixedFileInfo(filevers=nums, prodvers=nums), kids=[
    StringFileInfo([StringTable("040704B0", [StringStruct("ProductName", "CS2 Replay Analyst"), StringStruct("FileDescription", "CS2 Replay Analyst"),
                                             StringStruct("ProductVersion", version), StringStruct("FileVersion", version), StringStruct("LegalCopyright", "MIT-Lizenz")])]),
    VarFileInfo([VarStruct("Translation", [0x0407, 1200])])])

a = Analysis(["programm.py"], pathex=["."], datas=datas, binaries=binaries, hiddenimports=hidden, excludes=["tkinter", "pytest", "PyInstaller", "IPython", "matplotlib"])
exe = EXE(PYZ(a.pure), a.scripts, a.binaries, a.datas, name="CS2-Replay-Analyst", icon="coach/static/icon.ico", console=False, version=info, upx=False)
