"""Generate simple notification sounds as WAV files (no dependencies needed)."""
import struct
import math
import os

SOUNDS_DIR = os.path.join(os.path.dirname(__file__), "static", "sounds")


def make_wav(filename, freq, duration=0.3, sample_rate=44100, volume=0.5):
    n_samples = int(sample_rate * duration)
    samples = []
    for i in range(n_samples):
        t = i / sample_rate
        envelope = max(0, 1 - t / duration)
        val = volume * envelope * math.sin(2 * math.pi * freq * t)
        samples.append(int(val * 32767))

    path = os.path.join(SOUNDS_DIR, filename)
    with open(path, "wb") as f:
        data_size = n_samples * 2
        # WAV header
        f.write(b"RIFF")
        f.write(struct.pack("<I", 36 + data_size))
        f.write(b"WAVE")
        f.write(b"fmt ")
        f.write(struct.pack("<I", 16))
        f.write(struct.pack("<HH", 1, 1))
        f.write(struct.pack("<I", sample_rate))
        f.write(struct.pack("<I", sample_rate * 2))
        f.write(struct.pack("<HH", 2, 16))
        f.write(b"data")
        f.write(struct.pack("<I", data_size))
        for s in samples:
            f.write(struct.pack("<h", s))
    print(f"  Created {path}")


if __name__ == "__main__":
    os.makedirs(SOUNDS_DIR, exist_ok=True)
    make_wav("drink-ding.mp3", freq=660, duration=0.35)
    make_wav("shot-ding.mp3", freq=880, duration=0.25)
    print("Done!")
