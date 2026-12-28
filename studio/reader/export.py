"""Package the narrowly scoped desktop add-on. No keys or user data are required."""
from pathlib import Path
import json
import re
import sys
from zipfile import ZipFile,ZIP_DEFLATED

host=sys.argv[1].rstrip('/')
if not re.fullmatch(r'https://[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}',host):
    raise ValueError('Use the HTTPS origin of this installation')
root=Path(__file__).resolve().parent
manifest={
  'manifest_version':3,'version':'1.0.0',
  'name':'ClipSese · Exportar mis clips',
  'description':'Da acceso a tu editor a la imagen y el audio de tus tramos en YouTube. Solo funciona en tu sitio de ClipSese.',
  'content_scripts':[{'matches':['https://www.youtube.com/embed/*'],'all_frames':True,'js':['clip.js'],'run_at':'document_start'}],
}
with ZipFile(root.parent/'public'/'ClipSese-Exportar.zip','w',compression=ZIP_DEFLATED) as out:
    out.writestr('manifest.json',json.dumps(manifest,ensure_ascii=False,indent=2))
    out.writestr('clip.js',(root/'clip.js').read_text().replace('__STUDIO_ORIGIN__',host))
