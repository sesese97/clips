"""Build a local Chrome extension restricted to the host of this installation."""
import json
import sys
from pathlib import Path
from urllib.parse import urlsplit
from zipfile import ZIP_DEFLATED, ZipFile

origin = sys.argv[1].rstrip('/')
u = urlsplit(origin)
if u.scheme != "https" or not u.hostname or not u.hostname.replace(".", "").replace("-", "").isalnum() or origin != "https://" + u.hostname:
    raise ValueError('Use the HTTPS origin of this ClipSese installation')
root = Path(__file__).parent
manifest = {
    "manifest_version": 3, "name": "ClipSese · Lector de YouTube", "version": "1.0.0",
    "description": "Envía las frases del panel Mostrar transcripción del video solicitado a tu editor privado de ClipSese.",
    "permissions": ["scripting"],
    "host_permissions": ["https://www.youtube.com/*"],
    "content_scripts": [{"matches": [origin+"/*"], "js": ["studio.js"]}],
    "background": {"service_worker": "background.js"},
}
with ZipFile(root.parent / 'public' / 'ClipSese-Lector.zip', 'w', compression=ZIP_DEFLATED) as out:
    out.writestr("manifest.json", json.dumps(manifest, ensure_ascii=False, indent=2))
    for filename in ["studio.js", "background.js"]:
        out.writestr(filename, (root/filename).read_text().replace('__STUDIO_ORIGIN__', origin))

