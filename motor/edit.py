import re
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator


class Strict(BaseModel):
    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)


class Span(Strict):
    a: float = Field(ge=0, le=86400)
    b: float = Field(gt=0, le=86400)

    @model_validator(mode="after")
    def ordered(self):
        if self.b - self.a < 0.095:
            raise ValueError("Tramo muy corto o invertido")
        return self


class Zone(Strict):
    x: float = Field(ge=0, le=1)
    y: float = Field(ge=0, le=1)
    z: float = Field(ge=1, le=6)


class Image(Span):
    id: str = Field(pattern="^[a-f0-9]{16}$")
    x: float = Field(ge=0, le=1)
    y: float = Field(ge=0, le=1)
    w: float = Field(ge=0.08, le=1)


class Cue(Strict):
    a: float = Field(ge=0, le=180.1)
    b: float = Field(ge=0, le=180.1)
    text: str = Field(max_length=240)


class Edit(Strict):
    spans: list[Span] = Field(min_length=1, max_length=60)
    layout: Literal["single", "pod", "pack", "fit"]
    zones: list[Zone] = Field(min_length=2, max_length=2)
    aspect: Literal["9:16", "16:9", "1:1"]
    quality: Literal[720, 1080]
    cues: list[Cue] = Field(default_factory=list, max_length=1500)
    captions: Literal["pop", "white", "none"]
    capY: float = Field(ge=0.15, le=0.9)
    images: list[Image] = Field(default_factory=list, max_length=10)

    @model_validator(mode="after")
    def valid(self):
        if sum(x.b - x.a for x in self.spans) > 180.00001:
            raise ValueError("El montaje supera 3 minutos")
        return self

    def size(self):
        w = self.quality
        h = w * 16 // 9
        return (
            (w, h)
            if self.aspect == "9:16"
            else (h, w)
            if self.aspect == "16:9"
            else (w, w)
        )


def stamp(t):
    n = max(0, round(t * 100))
    return f"{n // 360000}:{n // 6000 % 60:02d}:{n // 100 % 60:02d}.{n % 100:02d}"


def captions(edit, path):
    w, h = edit.size()
    size = int(min(w, h) * 0.062)
    fill = "&H0049FFCB" if edit.captions == "pop" else "&H00FFFFFF"
    head = f"""[Script Info]
ScriptType: v4.00+
PlayResX: {w}
PlayResY: {h}
WrapStyle: 0
ScaledBorderAndShadow: yes
[V4+ Styles]
Format: Name,Fontname,Fontsize,PrimaryColour,SecondaryColour,OutlineColour,BackColour,Bold,Italic,Underline,StrikeOut,ScaleX,ScaleY,Spacing,Angle,BorderStyle,Outline,Shadow,Alignment,MarginL,MarginR,MarginV,Encoding
Style: C,DejaVu Sans,{size},{fill},&H00FFFFFF,&H00090603,&H80000000,-1,0,0,0,100,100,0,0,1,{max(2, size * 0.067):.1f},1,5,{int(0.08 * w)},{int(0.08 * w)},0,1
[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
"""
    for c in edit.cues:
        s = " ".join(re.sub(r"[{}\\]", "", c.text).split())
        if not s or c.b <= c.a:
            continue
        if edit.captions == "pop":
            s = s.upper()
        head += f"Dialogue: 0,{stamp(c.a)},{stamp(c.b)},C,,0,0,0,,{{\\pos({w // 2},{int(h * edit.capY)})}}{s}\n"
    path.write_text(head, encoding="utf-8")


def even(n):
    return max(2, round(n / 2) * 2)


def layout_graph(edit, src):
    w, h = edit.size()
    W, H = src["width"], src["height"]
    if edit.layout == "fit":
        return f"[0:v:0]scale={w}:{h}:force_original_aspect_ratio=decrease:force_divisible_by=2,pad={w}:{h}:(ow-iw)/2:(oh-ih)/2:0x0b0e13,setsar=1[v]"

    def zone(inp, label, ww, hh, z):
        factor = min(W / ww, H / hh) / z.z
        cw, ch = min(W // 2 * 2, even(ww * factor)), min(H // 2 * 2, even(hh * factor))
        x = max(0, min(W - cw, round(z.x * W - cw / 2))) // 2 * 2
        y = max(0, min(H - ch, round(z.y * H - ch / 2))) // 2 * 2
        return f"[{inp}]crop={cw}:{ch}:{x}:{y},scale={ww}:{hh}:flags=bicubic,setsar=1[{label}]"

    if edit.layout == "single":
        return zone("0:v:0", "v", w, h, edit.zones[0])
    ratio = 0.4 if edit.layout == "pack" else 0.5
    if edit.aspect == "16:9":
        r = even(w * ratio)
        left = (r, h)
        right = (w - r, h)
        stack = "hstack"
    else:
        r = even(h * ratio)
        left = (w, r)
        right = (w, h - r)
        stack = "vstack"
    return ";".join(
        [
            "[0:v:0]split=2[l][r]",
            zone("l", "top", *left, edit.zones[0]),
            zone("r", "bot", *right, edit.zones[1]),
            f"[top][bot]{stack}=inputs=2[v]",
        ]
    )


def cut(job, e, span, offset, out):
    src = job.src
    inputs, ai = src.args("full", span.a, span.b - span.a)
    audio_input = ai
    w, h = e.size()
    filters = [
        layout_graph(e, job.meta),
        f"[v]fps=30,setpts=PTS-STARTPTS+{offset:.5f}/TB[v0]",
    ]
    label = "v0"
    for k, image in enumerate(e.images):
        if image.a >= offset + span.b - span.a or image.b <= offset:
            continue
        img = job.dir / (image.id + ".png")
        if not img.is_file():
            raise ValueError("Vuelve a agregar la imagen.")
        idx = ai + 1
        ai += 1
        inputs += ["-i", str(img)]
        filters.append(f"[{idx}:v:0]scale={even(w * image.w)}:-2[im{k}]")
        filters.append(
            f"[{label}][im{k}]overlay=x={round(w * image.x)}-w/2:y={round(h * image.y)}-h/2:enable='between(t,{image.a:.4f},{image.b:.4f})':eof_action=repeat[o{k}]"
        )
        label = f"o{k}"
    if e.cues and e.captions != "none":
        filters.append(f"[{label}]ass=cues.ass[sub]")
        label = "sub"
    filters.append(f"[{label}]setpts=PTS-STARTPTS,format=yuv420p[final]")
    # The audio input can be separate, e.g. adaptive YouTube streams.
    ai = audio_input
    length = span.b - span.a
    filters.append(
        f"[{ai}:a:0]aresample=48000:async=1:first_pts=0,apad,atrim=duration={length:.6f},asetpts=PTS-STARTPTS[snd]"
    )
    return [
        "ffmpeg",
        "-hide_banner",
        "-loglevel",
        "error",
        "-nostdin",
        "-y",
        *inputs,
        "-filter_complex_threads",
        "2",
        "-filter_complex",
        ";".join(filters),
        "-map",
        "[final]",
        "-map",
        "[snd]",
        "-t",
        f"{length:.6f}",
        "-c:v",
        "libx264",
        "-threads",
        "3",
        "-crf",
        "19",
        "-preset",
        "veryfast",
        "-g",
        "60",
        "-bf",
        "0",
        "-pix_fmt",
        "yuv420p",
        "-c:a",
        "pcm_s16le",
        "-ar",
        "48000",
        "-ac",
        "2",
        "-map_metadata",
        "-1",
        out,
    ]


def render(job, edit):
    out = job.dir / "clip.mp4"
    temp = job.dir / "render"
    temp.mkdir(exist_ok=True)
    paths = []
    offset = 0.0
    captions(edit, temp / "cues.ass")
    for i, x in enumerate(edit.spans):
        job.render_progress = round(94 * offset / sum(s.b - s.a for s in edit.spans))
        target = f"part{i}.mkv"
        # Align cumulative boundaries to frames to avoid drift across repeated jump cuts.
        end = round((offset + x.b - x.a) * 30) / 30
        start = round(offset * 30) / 30
        precise = x.model_copy(update={"b": x.a + end - start})
        job.execute(cut(job, edit, precise, start, target), temp, 600, "render")
        paths.append(f"file '{target}'\nduration {end - start:.6f}\n")
        offset += x.b - x.a
    (temp / "edl.txt").write_text("".join(paths), encoding="ascii")
    job.render_progress = 96
    job.execute(
        [
            "ffmpeg",
            "-v",
            "error",
            "-nostdin",
            "-y",
            "-f",
            "concat",
            "-safe",
            "1",
            "-i",
            "edl.txt",
            "-map",
            "0:v:0",
            "-map",
            "0:a:0",
            "-c:v",
            "copy",
            "-tag:v",
            "avc1",
            "-c:a",
            "aac",
            "-ar",
            "48000",
            "-b:a",
            "160k",
            "-af",
            "aresample=async=1:first_pts=0",
            "-t",
            str(min(180, offset)),
            "-map_metadata",
            "-1",
            "-movflags",
            "+faststart",
            str(out),
        ],
        temp,
        150,
        "render",
    )
    from source import inspect_file

    result = inspect_file(out)
    if (
        not result["sound"]
        or (result["width"], result["height"]) != edit.size()
        or abs(offset - result["duration"]) > 0.22
    ):
        raise ValueError(
            "La salida no coincide con el montaje. Revisa los tramos y la pista de audio."
        )
