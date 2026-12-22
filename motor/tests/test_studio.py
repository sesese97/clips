"""Pruebas aisladas con video y audio sintéticos. Sin conexión a plataformas."""

import io
import json
import secrets
import shutil
import subprocess
import tempfile
import time
import unittest
from pathlib import Path
from unittest.mock import patch
from fastapi.testclient import TestClient
from pydantic import ValidationError
from PIL import Image
import main
from edit import Edit
from source import canonical


def options():
    return dict(
        spans=[dict(a=2.6, b=3.6), dict(a=0.3, b=1.4)],
        layout="pack",
        zones=[dict(x=0.25, y=0.3, z=1.3), dict(x=0.65, y=0.6, z=1)],
        aspect="9:16",
        quality=720,
        captions="pop",
        capY=0.75,
        cues=[dict(a=0, b=1.1, text="¡El último sobre!")],
    )


class StudioTest(unittest.TestCase):
    def test_platforms(self):
        self.assertEqual(
            canonical("https://youtu.be/a1234567890?t=10"),
            "https://www.youtube.com/watch?v=a1234567890",
        )
        self.assertEqual(
            canonical("https://www.twitch.tv/videos/123?t=10s"),
            "https://www.twitch.tv/videos/123",
        )
        for url in [
            "https://example.org/video",
            "https://youtube.com.example.org/watch?v=a1234567890",
            "file:///tmp/demo",
            "https://www.twitch.tv/user",
        ]:
            with self.assertRaises(ValueError):
                canonical(url)

    def test_duration(self):
        settings = options()
        for spans in [
            [dict(a=0, b=150), dict(a=152, b=183)],
            [dict(a=20, b=20)],
            [dict(a=0, b=1)] * 61,
        ]:
            with self.assertRaises(ValidationError):
                Edit(**{**settings, "spans": spans})
        Edit(**{**settings, "spans": [dict(a=0, b=180)]})

    @unittest.skipUnless(
        shutil.which("ffmpeg") and shutil.which("ffprobe"), "Se necesita FFmpeg"
    )
    def test_export_and_teardown(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            source = root / "test.mp4"
            subprocess.run(
                [
                    "ffmpeg",
                    "-v",
                    "error",
                    "-f",
                    "lavfi",
                    "-i",
                    "testsrc2=size=320x180:rate=30",
                    "-f",
                    "lavfi",
                    "-i",
                    "sine=frequency=440:sample_rate=44100",
                    "-t",
                    "4",
                    "-c:v",
                    "libx264",
                    "-c:a",
                    "aac",
                    str(source),
                ],
                check=True,
            )
            with (
                patch.object(main, "ROOT", root / "jobs"),
                patch.object(main, "TOKEN", secrets.token_hex(24)),
                TestClient(main.app) as c,
            ):
                self.assertEqual(c.post("/jobs", json={}).status_code, 401)
                c.headers["Authorization"] = "Bearer " + main.TOKEN
                url = "/jobs/" + c.post("/jobs", json={"manual": True}).json()["id"]
                data = source.read_bytes()
                self.assertEqual(
                    c.put(url + "/chunk?offset=0", content=data[:1000]).status_code, 200
                )
                self.assertEqual(
                    c.put(url + "/chunk?offset=0", content=data[1000:]).status_code, 409
                )
                self.assertEqual(
                    c.put(
                        url + "/chunk?offset=1000&last=true", content=data[1000:]
                    ).status_code,
                    200,
                )

                def wait(key):
                    for _ in range(240):
                        d = c.get(url).json()
                        if d[key] in ("ready", "error"):
                            self.assertEqual(
                                d[key], "ready", d.get("renderError") or d.get("error")
                            )
                            return
                        time.sleep(0.1)
                    self.fail(key)

                wait("status")
                self.assertEqual(
                    c.get(
                        url + "/preview/0", headers={"Range": "bytes=0-99"}
                    ).status_code,
                    206,
                )
                img = io.BytesIO()
                Image.new("RGBA", (200, 50), (240, 180, 20, 180)).save(img, "PNG")
                asset = c.post(url + "/image", content=img.getvalue()).json()["id"]
                edit = options()
                edit["images"] = [dict(id=asset, a=0, b=1.8, x=0.5, y=0.18, w=0.45)]
                self.assertEqual(c.post(url + "/export", json=edit).status_code, 200)
                wait("render")
                out = root / "final.mp4"
                out.write_bytes(c.get(url + "/clip").content)
                info = json.loads(
                    subprocess.check_output(
                        [
                            "ffprobe",
                            "-v",
                            "error",
                            "-show_streams",
                            "-show_format",
                            "-of",
                            "json",
                            str(out),
                        ]
                    )
                )
                video, audio = info["streams"]
                self.assertEqual(
                    (
                        video["codec_name"],
                        video["width"],
                        video["height"],
                        video["pix_fmt"],
                        audio["codec_name"],
                    ),
                    ("h264", 720, 1280, "yuv420p", "aac"),
                )
                self.assertAlmostEqual(
                    float(info["format"]["duration"]), 2.1, delta=0.2
                )
                self.assertEqual(c.delete(url).status_code, 200)
                self.assertEqual(c.get(url).status_code, 404)
                self.assertFalse(list(main.ROOT.iterdir()))
