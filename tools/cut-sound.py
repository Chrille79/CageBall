"""
Cuts one short game sound out of a longer recording.

It starts where the sound really starts (so it never feels late), mixes to mono (so it is heard in
both ears), makes it as loud as the other sounds and fades out the end (so it never clicks).
The result is a WAV file, which the browser can start without delay.

Needs Python 3 with the numpy and soundfile packages (pip install numpy soundfile).

    python tools/cut-sound.py recording.mp3 public/sounds/shot-1.wav --start 3.6 --length 0.35

--start is roughly where the sound is, in seconds. The tool finds the exact start just after it.
"""

import argparse
import sys

try:
    import numpy as np
    import soundfile as sf
except ImportError:
    sys.exit('This tool needs numpy and soundfile. Install them with: pip install numpy soundfile')

# How loud the start of a sound must be, compared to its loudest point, to count as the start.
ONSET_SHARE = 0.25
# A little of what comes before the start is kept, so the attack is not cut off.
LEAD_IN = 0.004
FADE_IN = 0.002


def main():
    parser = argparse.ArgumentParser(description='Cuts a short game sound out of a recording.')
    parser.add_argument('source', help='the recording: mp3, wav, ogg or flac')
    parser.add_argument('target', help='the WAV file to write, for example public/sounds/shot-1.wav')
    parser.add_argument('--start', type=float, default=0, help='roughly where the sound starts, in seconds')
    parser.add_argument('--length', type=float, required=True, help='how long the cut sound is, in seconds')
    parser.add_argument('--fade', type=float, default=0.05, help='how long the end fades out, in seconds (default 0.05)')
    parser.add_argument('--peak', type=float, default=-1, help='how loud the loudest point is, in dB below full (default -1)')
    args = parser.parse_args()

    audio, rate = sf.read(args.source, always_2d=True, dtype='float32')
    # Every channel counts, so a sound recorded on only one side is still heard in both ears.
    mono = audio.mean(axis=1) * audio.shape[1] ** 0.5

    search_from = int(args.start * rate)
    search = np.abs(mono[search_from:search_from + int(args.length * rate)])
    if search.size == 0 or search.max() == 0:
        sys.exit(f'There is no sound at {args.start} s in {args.source}.')
    onset = search_from + int(np.argmax(search >= search.max() * ONSET_SHARE))
    begin = max(0, onset - int(LEAD_IN * rate))

    clip = mono[begin:begin + int(args.length * rate)].copy()
    fade_in = min(len(clip), int(FADE_IN * rate))
    clip[:fade_in] *= np.linspace(0, 1, fade_in, dtype=np.float32)
    fade_out = min(len(clip), int(args.fade * rate))
    clip[len(clip) - fade_out:] *= np.linspace(1, 0, fade_out, dtype=np.float32) ** 2

    clip *= 10 ** (args.peak / 20) / max(np.abs(clip).max(), 1e-9)
    sf.write(args.target, clip, rate, subtype='PCM_16')
    print(f'{args.target}: starts at {begin / rate:.3f} s in the recording, {len(clip) / rate:.2f} s long')


if __name__ == '__main__':
    main()
