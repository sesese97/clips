"""Media ingress. Remote locations only come from recognized platform extractors."""

import json
import math
import os
import re
import subprocess as sp
import sys
import threading
import time
from urllib.parse import parse_qs, urlparse


def canonical(url):
    parsed = urlparse(url.strip())
    host = (parsed.hostname or "").removeprefix("www.").removeprefix("m.")
    if (
        parsed.scheme != "https"
        or parsed.username
        or parsed.password
        or parsed.port
        or len(url) > 1024
    ):
        raise ValueError("Se requiere un enlace HTTPS de YouTube o Twitch.")
    path = parsed.path.strip("/").split("/")
    if host in ("youtube.com", "youtu.be"):
        key = (
            path[0]
            if host == "youtu.be"
            else (
                parse_qs(parsed.query).get("v", [""])[0]
                if path == ["watch"]
                else path[1]
                if len(path) == 2 and path[0] in ("shorts", "live", "embed")
                else ""
            )
        )
        if re.fullmatch(r"[\w-]{11}", key, re.ASCII):
            return "https://www.youtube.com/watch?v=" + key
    if (
        host == "twitch.tv"
        and len(path) == 2
        and path[0] == "videos"
        and re.fullmatch(r"[0-9]{1,20}", path[1])
    ):
        return "https://www.twitch.tv/videos/" + path[1]
    if (
        host == "clips.twitch.tv"
        and len(path) == 1
        or host == "twitch.tv"
        and len(path) == 3
        and path[1] == "clip"
    ) and re.fullmatch("[A-Za-z0-9_-]{4,128}", path[-1]):
        return "https://clips.twitch.tv/" + path[-1]
    raise ValueError(
        "Pega el enlace a un video o VOD publicado, no el del canal en vivo."
    )


def describe(width, height, duration, sound=True):
    if not width or not height or not math.isfinite(duration) or duration < 0.3:
        raise ValueError(
            "No encontré un video con duración válida. Usa el archivo de tu grabación."
        )
    if duration > float(os.getenv("MAX_HOURS", "12")) * 3600:
        raise ValueError(
            "El video excede el límite de horas configurado para el servidor."
        )
    return dict(
        width=int(width), height=int(height), duration=round(duration, 3), sound=sound
    )


def inspect_file(filename):
    # Do not let uploaded playlists or containers open network resources.
    raw = sp.check_output(
        [
            "ffprobe",
            "-v",
            "error",
            "-protocol_whitelist",
            "file",
            "-format_whitelist",
            "mov,matroska,webm,mpegts,avi,flv,mpeg,ogg,asf",
            "-show_streams",
            "-show_format",
            "-of",
            "json",
            str(filename),
        ],
        stderr=sp.DEVNULL,
        timeout=30,
    )
    data = json.loads(raw)
    video = next(
        s
        for s in data["streams"]
        if s["codec_type"] == "video"
        and not s.get("disposition", {}).get("attached_pic")
    )
    w, h = video["width"], video["height"]
    if any(int(i.get("rotation", 0)) % 180 for i in video.get("side_data_list", [])):
        w, h = h, w
    return describe(
        w,
        h,
        float(data["format"].get("duration") or video["duration"]),
        any(s["codec_type"] == "audio" for s in data["streams"]),
    )


def remote_meta(url):
    cmd = [
        sys.executable,
        "-m",
        "yt_dlp",
        "--compat-options",
        "no-certifi",
        "--ignore-config",
        "--no-playlist",
        "--no-cache-dir",
        "-J",
        "--no-warnings",
        "--socket-timeout",
        "12",
        "--retries",
        "1",
        url,
    ]
    try:
        result = sp.run(cmd, capture_output=True, timeout=70)
        if result.returncode:
            raise ValueError()
        m = json.loads(result.stdout)
        if m.get("is_live") or m.get("live_status") in (
            "is_live",
            "is_upcoming",
            "post_live",
        ):
            raise ValueError()

        def valid(f):
            u = urlparse(f.get("url", ""))
            domain = u.hostname or ""
            return (
                u.scheme == "https"
                and not f.get("has_drm")
                and any(
                    domain == d or domain.endswith("." + d)
                    for d in (
                        "googlevideo.com",
                        "youtube.com",
                        "twitch.tv",
                        "ttvnw.net",
                        "twitchcdn.net",
                        "cloudfront.net",
                        "twitchsvc.net",
                        "twitchcdn.com",
                        "jtvnw.net",
                        "live-video.net",
                    )
                )
                and f.get("protocol") in ("https", "m3u8", "m3u8_native", None)
            )

        fs = [f for f in (m.get("formats") or [m]) if valid(f)]
        videos = [
            f for f in fs if f.get("vcodec") != "none" and (f.get("height") or 0) > 0
        ]
        audio = [f for f in fs if f.get("acodec") != "none"]
        if not audio:
            raise ValueError()
        captions = m.get("subtitles") or {}
        autos = m.get("automatic_captions") or {}

        def track(lang):
            for listing in (captions, autos):
                for key in (lang + "-orig", lang, lang + "-US", lang + "-MX"):
                    for obj in listing.get(key, []):
                        link = obj.get("url", "")
                        if (
                            obj.get("ext") == "json3"
                            and urlparse(link).hostname
                            in ("www.youtube.com", "youtube.com")
                            and urlparse(link).scheme == "https"
                        ):
                            return link
            return None

        title = (m.get("title") or "VOD")[:180]
        sound = min(
            audio,
            key=lambda f: (
                "original" not in (f.get("format_note") or "").lower(),
                not (f.get("language") or "").startswith("es"),
                f.get("vcodec") != "none",
                f.get("height") or 0,
                abs((f.get("abr") or 100) - 125),
            ),
        )
        if not videos:
            return dict(
                meta=describe(
                    m.get("width") or 1920,
                    m.get("height") or 1080,
                    float(m["duration"]),
                ),
                title=title,
                audio=sound,
                preview=None,
                full=None,
                tracks={},
            )
        high = max(
            videos,
            key=lambda f: (
                0 < (f.get("height") or 0) <= 1440,
                f.get("height") or 0,
                str(f.get("vcodec")).startswith("avc"),
                f.get("tbr") or 0,
            ),
        )
        light = min(
            videos,
            key=lambda f: (
                abs((f.get("height") or 0) - 480),
                f.get("acodec") == "none",
            ),
        )

        meta = describe(high["width"], high["height"], float(m["duration"]))
        return dict(
            meta=meta,
            title=title,
            audio=sound,
            preview=light,
            full=high,
            tracks={"es": track("es"), "en": track("en")},
        )
    except Exception:
        raise ValueError(
            "La plataforma no entregó el VOD. Comprueba que esté publicado y accesible. Si pide iniciar sesión o bloquea el servidor, sube tu archivo."
        ) from None


class Source:
    def __init__(self, url="", path=None):
        self.path = path
        self.url = canonical(url) if url else ""
        self.lock = threading.Lock()
        self.expires = 0
        self.data = {}

    def load(self, force=False):
        if self.path:
            if not self.data:
                self.data = {"meta": inspect_file(self.path), "title": "Grabación"}
        else:
            with self.lock:
                if force or time.monotonic() > self.expires:
                    self.data = remote_meta(self.url)
                    self.expires = time.monotonic() + 1200
        return self.data

    def args(self, kind, start, seconds):
        data = self.load()

        def params(f):
            cmd = ["-threads", "2"]
            if self.path:
                cmd += [
                    "-protocol_whitelist",
                    "file",
                    "-format_whitelist",
                    "mov,matroska,webm,mpegts,avi,flv,mpeg,ogg,asf",
                ]
            else:
                cmd += [
                    "-protocol_whitelist",
                    "https,tls,tcp,crypto,httpproxy",
                    "-rw_timeout",
                    "20000000",
                    "-user_agent",
                    f.get("http_headers", {}).get("User-Agent", "Mozilla/5.0"),
                ]
            return cmd + [
                "-ss",
                f"{start:.4f}",
                "-t",
                f"{seconds:.4f}",
                "-i",
                str(self.path or f["url"]),
            ]

        fmt = data.get(kind, {})
        if fmt is None:
            raise ValueError("Solo hay audio disponible. Adjunta el archivo original.")
        args = params(fmt)
        if not self.path and kind != "audio" and fmt.get("acodec") == "none":
            return args + params(data["audio"]), 1
        if not data["meta"]["sound"] and kind != "audio":
            return args + [
                "-f",
                "lavfi",
                "-t",
                str(seconds),
                "-i",
                "anullsrc=r=48000:cl=stereo",
            ], 1
        return args, 0
