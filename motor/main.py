"""Single-user private clip worker. State in RAM, temporary media only, one ASGI worker."""

import contextlib
import io
import json
import os
import secrets
import shutil
import subprocess as sp
import sys
import tempfile
import threading
import time
import urllib.request
from pathlib import Path
from typing import Literal

from edit import Edit, render
from fastapi import FastAPI, HTTPException, Request
from fastapi.responses import FileResponse, JSONResponse
from PIL import Image
from pydantic import BaseModel, Field
from source import Source, canonical

TOKEN = os.environ.get("CLIP_TOKEN", "")
LIMIT = int(os.getenv("MAX_UPLOAD_MB", "6144")) * 1024 * 1024
TTL = int(os.getenv("IDLE_MINUTES", "35")) * 60
ROOT = Path(tempfile.gettempdir()) / "clipsese-private-v2"
JOBS = {}
LOCK = threading.RLock()
ASR = threading.Semaphore(1)
RENDER = threading.Semaphore(1)
Image.MAX_IMAGE_PIXELS = 18000000


def bg(fn, *args):
    th = threading.Thread(target=fn, args=args, daemon=True)
    th.start()
    return th


def clean():
    for j in list(JOBS.values()):
        if time.monotonic() - j.seen > TTL or time.monotonic() - j.born > 6 * 3600:
            j.close()


@contextlib.asynccontextmanager
async def life(app):
    ROOT.mkdir(mode=0o700, exist_ok=True)
    for p in ROOT.glob("job-*"):
        if p.is_dir() and not p.is_symlink():
            shutil.rmtree(p, ignore_errors=True)
    stop = threading.Event()

    def sweep():
        while not stop.wait(30):
            clean()

    bg(sweep)
    yield
    stop.set()
    for j in list(JOBS.values()):
        j.close()


app = FastAPI(docs_url=None, redoc_url=None, openapi_url=None, lifespan=life)


@app.middleware("http")
async def protect(req, nxt):
    if req.url.path != "/health" and (
        len(TOKEN) < 32
        or not secrets.compare_digest(
            req.headers.get("authorization", "").encode(), ("Bearer " + TOKEN).encode()
        )
    ):
        return JSONResponse(
            {"detail": "Servicio privado sin autorización."}, status_code=401
        )
    if int(req.headers.get("content-length") or 0) > 10 * 1024 * 1024:
        return JSONResponse({"detail": "Bloque demasiado grande."}, status_code=413)
    res = await nxt(req)
    res.headers["Cache-Control"] = "private, no-store"
    res.headers["X-Content-Type-Options"] = "nosniff"
    return res


class Settings(BaseModel):
    url: str = Field(default="", max_length=1024)
    lang: Literal["es", "en", "auto"] = "es"
    prompt: str = Field(default="", max_length=400)
    hints: str = Field(default="", max_length=500)
    captions: bool = True
    start: float = Field(default=0, ge=0, le=86400)
    end: float = Field(default=0, ge=0, le=86400)
    manual: bool = False


def words_json3(track, duration):
    data = json.loads(track)
    result = []
    for event in data.get("events", []):
        start = event.get("tStartMs", 0) / 1000
        end = min(duration, start + event.get("dDurationMs", 2000) / 1000)
        pieces = event.get("segs") or []
        for i, piece in enumerate(pieces):
            txt = piece.get("utf8", "").strip()
            if not txt:
                continue
            a = start + piece.get("tOffsetMs", 0) / 1000
            b = (
                start + pieces[i + 1]["tOffsetMs"] / 1000
                if i + 1 < len(pieces) and "tOffsetMs" in pieces[i + 1]
                else end
            )
            toks = txt.split()
            for k, t in enumerate(toks):
                t0 = a + (b - a) * k / len(toks)
                if result:
                    result[-1][1] = round(min(result[-1][1], t0), 3)
                if 0 <= t0 < duration:
                    result.append(
                        [
                            round(t0, 3),
                            round(min(t0 + 1.2, a + (b - a) * (k + 1) / len(toks)), 3),
                            t,
                            1.0,
                        ]
                    )
    return [w for w in result if w[1] > w[0]]


class Job:
    def __init__(self, cfg):
        self.cfg = cfg
        self.id = secrets.token_hex(16)
        self.born = self.seen = time.monotonic()
        self.dir = Path(tempfile.mkdtemp(prefix="job-", dir=ROOT))
        self.path = self.dir / "upload.bin"
        self.src = Source(cfg.url, None if cfg.url else self.path)
        self.stage = "Recibiendo archivo" if not cfg.url else "Consultando el enlace"
        self.status = "importing" if cfg.url else "upload"
        self.error = self.render_error = self.label = ""
        self.render_state = "idle"
        self.render_progress = 0
        self.meta = None
        self.can_play = False
        self.until = self.size = 0
        self.words = []
        self.energy = []
        self.abort = set()
        self.procs = {}
        self.preview_lock = threading.Lock()
        self.upload_lock = threading.Lock()
        self.dead = False

    def stop(self, kind):
        self.abort.add(kind)
        for proc, current in list(self.procs.items()):
            if kind == current:
                with contextlib.suppress(Exception):
                    proc.kill()

    def close(self):
        self.dead = True
        with LOCK:
            JOBS.pop(self.id, None)
        for kind in ("render", "analysis", "preview"):
            self.stop(kind)
        self.words = []
        self.energy = []
        self.label = ""
        shutil.rmtree(self.dir, ignore_errors=True)

    def spawn(self, cmd, kind, **kwargs):
        if self.dead or kind in self.abort:
            raise InterruptedError
        p = sp.Popen(cmd, stderr=sp.DEVNULL, **kwargs)
        self.procs[p] = kind
        if self.dead or kind in self.abort:
            p.kill()
        return p

    def execute(self, cmd, cwd, timeout, kind):
        p = self.spawn(cmd, kind, cwd=cwd, stdout=sp.DEVNULL)
        try:
            if p.wait(timeout=timeout):
                raise RuntimeError
        finally:
            if p.poll() is None:
                p.kill()
                p.wait()
            self.procs.pop(p, None)

    def prepare(self):
        try:
            data = self.src.load()
            if self.dead:
                return
            self.meta = data["meta"]
            self.label = data["title"]
            self.can_play = self.src.path is not None or bool(data.get("full"))
            if self.cfg.manual or not self.meta["sound"]:
                self.stage = "Recorte manual"
                self.status = "ready"
                return
            self.status = "analyzing"
            lang = self.cfg.lang if self.cfg.lang != "auto" else "es"
            link = data.get("tracks", {}).get(lang)
            if link and self.cfg.captions:
                self.stage = "Leyendo subtítulos en " + lang
                with contextlib.suppress(Exception):
                    with urllib.request.urlopen(link, timeout=15) as response:
                        words = words_json3(
                            response.read(12000000), self.meta["duration"]
                        )
                    if words:
                        self.words = words
                        self.until = self.meta["duration"]
                        self.stage = "Subtítulos de YouTube"
                        self.status = "ready"
                        return
            self.stage = "En espera de Whisper"
            with ASR:
                if self.dead or "analysis" in self.abort:
                    raise InterruptedError
                self.recognize()
            self.status = "ready"
            self.stage = "Voz analizada" if self.words else "Sin voz reconocible"
        except Exception as e:
            if self.dead:
                return
            if "analysis" in self.abort:
                self.status = "ready"
                self.stage = "Análisis detenido"
                return
            self.status = "error"
            self.error = (
                str(e)
                if isinstance(e, ValueError)
                and not isinstance(e, json.JSONDecodeError)
                and str(e).startswith(
                    (
                        "La plataforma",
                        "No encontré",
                        "El video",
                        "Revisa",
                        "La fuente",
                        "No se pudo",
                    )
                )
                else "No se pudo leer el audio o cargar Whisper. Usa el archivo, un SRT o el corte manual."
            )

    def recognize(self):
        start = min(self.cfg.start, self.meta["duration"])
        end = min(self.cfg.end or self.meta["duration"], self.meta["duration"])
        if end <= start:
            raise ValueError("Revisa el inicio y fin del análisis.")
        params, _ = self.src.args("audio", start, end - start)
        prog = self.spawn(
            [
                sys.executable,
                "-u",
                str(Path(__file__).with_name("recognizer.py").resolve()),
            ],
            "analysis",
            stdin=sp.PIPE,
            stdout=sp.PIPE,
        )
        source = None
        try:
            opts = dict(
                duration=end - start,
                prompt=self.cfg.prompt,
                hints=self.cfg.hints,
                lang=self.cfg.lang,
            )
            prog.stdin.write(json.dumps(opts).encode() + b"\n")
            prog.stdin.flush()
            for line in prog.stdout:
                if self.dead or "analysis" in self.abort:
                    raise InterruptedError
                if not line.startswith(b"{"):
                    continue
                r = json.loads(line)
                if r.get("stage"):
                    self.stage = r["stage"]
                if r.get("ready"):
                    source = self.spawn(
                        [
                            "ffmpeg",
                            "-nostdin",
                            "-loglevel",
                            "error",
                            *params,
                            "-vn",
                            "-map",
                            "0:a:0",
                            "-ar",
                            "16000",
                            "-ac",
                            "1",
                            "-f",
                            "s16le",
                            "pipe:1",
                        ],
                        "analysis",
                        stdout=prog.stdin,
                    )
                    prog.stdin.close()
                if "energy" in r:
                    if not self.energy:
                        self.energy = [0] * int(start * 4)
                    self.energy.extend(r["energy"])
                if "words" in r:
                    self.words.extend(
                        [
                            [round(a + start, 3), round(b + start, 3), w, p]
                            for a, b, w, p in r["words"]
                        ]
                    )
                    self.until = r["until"] + start
                    self.stage = "Transcribiendo con Whisper"
            if (
                prog.wait() != 0
                or not source
                or source.wait(timeout=10)
                or self.until < end - 0.9
            ):
                raise ValueError(
                    "La fuente interrumpió el audio. Conserva los cortes y adjunta tu grabación o un SRT."
                )
        finally:
            for p in (source, prog):
                if not p:
                    continue
                if p.poll() is None:
                    p.kill()
                    p.wait()
                for file in (p.stdin, p.stdout):
                    if file and not file.closed:
                        file.close()
                self.procs.pop(p, None)

    def preview(self, n):
        start = n * 40
        if (
            not self.can_play
            or not self.meta
            or n < 0
            or start >= self.meta["duration"]
        ):
            raise HTTPException(422, "Vista no disponible.")
        out = self.dir / f"preview{n}.mp4"
        with self.preview_lock:
            if out.exists():
                return out
            try:
                length = min(46, self.meta["duration"] - start)
                args, ai = self.src.args("preview", start, length)
                cmd = [
                    "ffmpeg",
                    "-v",
                    "error",
                    "-nostdin",
                    "-y",
                    *args,
                    "-map",
                    "0:v:0",
                    "-map",
                    f"{ai}:a:0",
                    "-vf",
                    "scale=854:480:force_original_aspect_ratio=decrease:force_divisible_by=2,fps=24",
                    "-c:v",
                    "libx264",
                    "-pix_fmt",
                    "yuv420p",
                    "-crf",
                    "26",
                    "-threads",
                    "2",
                    "-preset",
                    "ultrafast",
                    "-c:a",
                    "aac",
                    "-ac",
                    "2",
                    "-ar",
                    "44100",
                    "-movflags",
                    "faststart",
                    "-t",
                    str(length),
                    str(out),
                ]
                self.execute(cmd, self.dir, 90, "preview")
                if out.stat().st_size < 1000:
                    raise ValueError()
                for old in sorted(
                    self.dir.glob("preview*.mp4"), key=lambda p: p.stat().st_mtime
                )[:-3]:
                    old.unlink(missing_ok=True)
                return out
            except Exception:
                out.unlink(missing_ok=True)
                self.can_play = False
                raise HTTPException(
                    422,
                    "El enlace entrega texto o audio sin imagen. Adjunta el original para exportar.",
                ) from None

    def export(self, e):
        try:
            with RENDER:
                if self.dead or "render" in self.abort:
                    raise InterruptedError
                render(self, e)
            self.render_state = "ready"
            self.render_progress = 100
        except Exception:
            self.render_state = "error"
            self.render_error = (
                "Exportación cancelada."
                if "render" in self.abort
                else "Falló la lectura de un tramo. Si la plataforma restringe el video, adjunta el original y vuelve a exportar."
            )
            (self.dir / "clip.mp4").unlink(missing_ok=True)
        finally:
            shutil.rmtree(self.dir / "render", ignore_errors=True)


def job(key):
    j = JOBS.get(key)
    if not j or j.dead:
        raise HTTPException(404, "Sesión cerrada o vencida.")
    j.seen = time.monotonic()
    return j


@app.get("/health")
def health():
    return {"ok": True, "version": "2.0", "configured": len(TOKEN) >= 32}


@app.post("/jobs")
def create(cfg: Settings):
    if cfg.url:
        try:
            canonical(cfg.url)
        except ValueError:
            raise HTTPException(
                400, "Usa el enlace de un video de YouTube o un VOD de Twitch."
            )
    with LOCK:
        clean()
        if len(JOBS) >= 4:
            raise HTTPException(
                429, "Hay cuatro sesiones activas. Cierra una o espera a que caduque."
            )
        j = Job(cfg)
        JOBS[j.id] = j
    if cfg.url:
        bg(j.prepare)
    return {"id": j.id, "limit": LIMIT}


@app.put("/jobs/{key}/chunk")
async def chunk(key: str, req: Request, offset: int, last: bool = False):
    j = job(key)
    data = await req.body()
    if len(data) > 8 * 1024**2 or not data:
        raise HTTPException(413, "Cada parte debe ocupar hasta 8 MB.")
    with j.upload_lock:
        if j.status != "upload" or offset != j.size:
            raise HTTPException(409, "La carga no coincide.")
        if j.size + len(data) > LIMIT or shutil.disk_usage(j.dir).free < 380 * 1024**2:
            raise HTTPException(413, "No hay espacio temporal suficiente.")
        with j.path.open("ab") as f:
            f.write(data)
        j.size += len(data)
        if last:
            j.status = "importing"
            j.stage = "Comprobando video"
            bg(j.prepare)
    return {"received": j.size}


@app.get("/jobs/{key}")
def state(key: str, w: int = 0, p: int = 0):
    j = job(key)
    return dict(
        status=j.status,
        error=j.error,
        stage=j.stage,
        label=j.label,
        meta=j.meta,
        play=j.can_play,
        until=j.until,
        words=j.words[max(0, w) :],
        energy=j.energy[max(0, p) :],
        render=j.render_state,
        progress=j.render_progress,
        renderError=j.render_error,
    )


@app.get("/jobs/{key}/preview/{n}")
def preview(key: str, n: int):
    return FileResponse(job(key).preview(n), media_type="video/mp4")


@app.post("/jobs/{key}/image")
async def image(key: str, req: Request):
    j = job(key)
    data = await req.body()
    if len(data) > 8 * 1024**2 or len(list(j.dir.glob("*.png"))) >= 50:
        raise HTTPException(413, "Reduce el tamaño o la cantidad de imágenes.")
    try:
        im = Image.open(io.BytesIO(data), formats=["PNG", "JPEG", "WEBP"])
        im.thumbnail((2160, 2160))
        name = secrets.token_hex(8)
        im.convert("RGBA").save(j.dir / (name + ".png"))
    except Exception:
        raise HTTPException(400, "Imagen no válida.") from None
    return {"id": name}


@app.post("/jobs/{key}/export")
def export(key: str, edit: Edit):
    j = job(key)
    with LOCK:
        if not j.can_play or not j.meta:
            raise HTTPException(409, "Se necesita el archivo de video.")
        if any(x.b > j.meta["duration"] + 0.02 for x in edit.spans):
            raise HTTPException(422, "Un tramo queda fuera del video.")
        if j.render_state == "rendering":
            raise HTTPException(409, "Ya hay una exportación.")
        j.render_state = "rendering"
        j.render_error = ""
        j.render_progress = 0
        j.abort.discard("render")
        bg(j.export, edit)
    return {"ok": True}


@app.get("/jobs/{key}/clip")
def download(key: str):
    j = job(key)
    if j.render_state != "ready":
        raise HTTPException(409, "Clip en proceso.")
    return FileResponse(
        j.dir / "clip.mp4", media_type="video/mp4", filename="ClipSese.mp4"
    )


@app.post("/jobs/{key}/stop/{task}")
def stop(key: str, task: Literal["analysis", "render"]):
    job(key).stop(task)
    return {"ok": True}


@app.delete("/jobs/{key}")
def close(key: str):
    job(key).close()
    return {"ok": True}
