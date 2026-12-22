"""Short-lived subprocess. JSON lines on stdout only. Audio stays in a bounded pipe."""

import json
import os
import sys

import numpy as np


def emit(**data):
    print(json.dumps(data, ensure_ascii=True, separators=(",", ":")), flush=True)


def energies(samples):
    # One peak/RMS envelope value per quarter second, in percent.
    x = np.pad(samples, (0, (-len(samples)) % 4000)).reshape((-1, 4000))
    db = 10 * np.log10((x * x).mean(axis=1) + 1e-10)
    return np.clip((db + 55) * 2, 0, 100).round().astype("uint8").tolist()


def run():
    config = json.loads(sys.stdin.buffer.readline())
    from faster_whisper import WhisperModel

    emit(stage="Preparando Whisper")
    language = config["lang"]
    model = WhisperModel(
        os.getenv("WHISPER_MODEL", "small"),
        device=os.getenv("WHISPER_DEVICE", "cpu"),
        compute_type=os.getenv("WHISPER_COMPUTE", "int8"),
        cpu_threads=int(os.getenv("WHISPER_THREADS", "3")),
        download_root=os.getenv("MODEL_DIR") or None,
    )
    emit(stage="Leyendo audio", ready=True)
    limit = config["duration"]
    at = 0.0
    overlap = np.zeros(0, np.float32)
    # Decode overlapping windows, keep only words whose midpoint belongs to this window.
    rate = 16000
    while at < limit:
        length = min(60.0, limit - at)
        count = round(length * rate)
        raw = sys.stdin.buffer.read(
            (count + rate) * 2 if not len(overlap) else count * 2
        )
        block = np.frombuffer(raw, dtype="<i2").astype(np.float32) / 32768.0
        if not len(block) and not len(overlap):
            break
        audio = np.concatenate([overlap, block])
        head = rate if at else 0
        base = at - head / rate
        core = audio[head : head + count]
        if len(core) == 0:
            break
        emit(stage="Buscando voz y reacciones", at=round(at, 3), energy=energies(core))
        segments, _ = model.transcribe(
            audio,
            task="transcribe",
            language=language if language != "auto" else None,
            vad_filter=True,
            vad_parameters={"min_silence_duration_ms": 450, "speech_pad_ms": 220},
            beam_size=3,
            word_timestamps=True,
            condition_on_previous_text=False,
            initial_prompt=config["prompt"][:280],
            hotwords=config["hints"][:310],
            temperature=0.0,
            repetition_penalty=1.08,
            no_speech_threshold=0.55,
        )
        words = []
        for segment in segments:
            if segment.no_speech_prob > 0.78 and segment.avg_logprob < -0.75:
                continue
            for word in segment.words or []:
                a = base + word.start
                b = base + word.end
                center = (a + b) / 2
                if (
                    center < at
                    or center >= at + length
                    or b <= a
                    or not word.word.strip()
                ):
                    continue
                words.append(
                    [
                        round(max(at, a), 3),
                        round(min(b, limit), 3),
                        word.word.strip(),
                        round(word.probability, 2),
                    ]
                )
        emit(words=words, until=round(at + len(core) / rate, 3))
        if len(core) < count:
            break
        overlap = audio[head + count - rate :]
        at += length


if __name__ == "__main__":
    run()
