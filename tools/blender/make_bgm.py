"""
Offline BGM generator for City-Flash (44.1 kHz MP3 via Blender's built-in FFmpeg).
Synthesizes the project's original D-minor heroic hybrid pulse loop (zero copyright risk)
so Douyin packages have real pre-baked BGM without violating common.runtime-audio.
"""

import os
import sys
import wave
import numpy as np
import bpy


def _parse_out():
    argv = sys.argv
    if "--" in argv:
        argv = argv[argv.index("--") + 1 :]
    if argv:
        return argv[0]
    return os.path.join(os.getcwd(), "audio", "bgm.mp3")


def synthesize_loop(sr=44100, bpm=144, bars=8):
    beat_sec = 60.0 / bpm
    step_sec = beat_sec / 4.0  # 16th notes
    total_steps = bars * 16
    dur = total_steps * step_sec
    n = int(sr * dur)
    t = np.arange(n, dtype=np.float32) / sr

    out = np.zeros(n, dtype=np.float32)
    motif_low = [146.83, 174.61, 220.0, 174.61, 233.08, 220.0, 174.61, 164.81]
    motif_hi = [293.66, 349.23, 440.0, 523.25, 440.0, 466.16, 440.0, 349.23]
    bass_roots = [73.42, 73.42, 58.27, 65.41]

    rng = np.random.default_rng(77)

    # Sustained dark cinematic pad drone (root + fifth)
    pad = (
        0.045 * np.sin(2 * np.pi * 73.42 * t)
        + 0.032 * np.sin(2 * np.pi * 110.0 * t)
        + 0.022 * np.sin(2 * np.pi * 146.83 * t)
    )
    out += pad * (0.78 + 0.22 * np.sin(2 * np.pi * t / (beat_sec * 4.0)))

    for step in range(total_steps):
        s_start = int(step * step_sec * sr)
        bar = step // 16
        in_bar = step % 16

        # Punchy kick drum on beats 1, 3 (and extra syncopation in climax bars 4-7)
        if in_bar in (0, 8) or (bar >= 4 and in_bar == 14):
            klen = min(int(0.24 * sr), n - s_start)
            kt = np.arange(klen, dtype=np.float32) / sr
            freq = 48.0 + 115.0 * np.exp(-kt * 26.0)
            phase = 2 * np.pi * np.cumsum(freq) / sr
            env = np.exp(-kt * 11.5)
            out[s_start:s_start + klen] += 0.42 * np.sin(phase) * env

        # Tight taiko/snare hit on 4, 12
        if in_bar in (4, 12):
            slen = min(int(0.16 * sr), n - s_start)
            st = np.arange(slen, dtype=np.float32) / sr
            noise = rng.normal(0.0, 1.0, slen).astype(np.float32)
            env = np.exp(-st * 20.0)
            out[s_start:s_start + slen] += (0.14 * noise + 0.12 * np.sin(2 * np.pi * 170.0 * st)) * env

        # Crisp 16th-note pulse hi-hat
        if in_bar % 2 == 0 or bar >= 2:
            hlen = min(int(0.055 * sr), n - s_start)
            ht = np.arange(hlen, dtype=np.float32) / sr
            noise = rng.normal(0.0, 1.0, hlen).astype(np.float32)
            amp = 0.045 if in_bar % 4 == 2 else 0.024
            out[s_start:s_start + hlen] += amp * noise * np.exp(-ht * 55.0)

        # Driving bass pulse every 8th note
        if in_bar % 2 == 0:
            blen = min(int(step_sec * 1.85 * sr), n - s_start)
            bt = np.arange(blen, dtype=np.float32) / sr
            bf = bass_roots[(bar // 2) % len(bass_roots)]
            wave_b = 0.55 * np.sin(2 * np.pi * bf * bt) + 0.25 * np.sin(2 * np.pi * bf * 2 * bt)
            out[s_start:s_start + blen] += 0.14 * wave_b * np.exp(-bt * 6.5)

        # Arpeggiated heroic motif (low in bars 0-3, high climax in bars 4-7)
        if in_bar % 2 == 0:
            mlen = min(int(step_sec * 1.9 * sr), n - s_start)
            mt = np.arange(mlen, dtype=np.float32) / sr
            idx = (in_bar // 2) % 8
            mf = motif_hi[idx] if bar >= 4 else motif_low[idx]
            lead = 0.65 * np.sin(2 * np.pi * mf * mt) + 0.25 * np.sin(2 * np.pi * mf * 2 * mt)
            env = np.exp(-mt * 7.0) * np.minimum(1.0, mt / 0.008)
            out[s_start:s_start + mlen] += (0.11 if bar >= 4 else 0.085) * lead * env

    # Normalize & gentle loop fade (12 ms) so looping never clicks
    peak = max(1e-4, float(np.max(np.abs(out))))
    out = out * (0.82 / peak)
    fade_n = int(0.015 * sr)
    fade_in = np.linspace(0.0, 1.0, fade_n, dtype=np.float32)
    out[:fade_n] *= fade_in
    out[-fade_n:] *= fade_in[::-1]
    return np.clip(out, -1.0, 1.0), sr, n


def main():
    out_mp3 = _parse_out()
    os.makedirs(os.path.dirname(os.path.abspath(out_mp3)), exist_ok=True)
    tmp_wav = out_mp3.replace(".mp3", "_tmp.wav")

    samples, sr, n = synthesize_loop()
    pcm16 = (samples * 32767.0).astype(np.int16)
    with wave.open(tmp_wav, "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(sr)
        wf.writeframes(pcm16.tobytes())

    # Use Blender's bundled FFmpeg sequencer mixdown to encode real 44.1 kHz MP3
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.fps = 30
    scene.frame_start = 1
    scene.frame_end = max(2, int(round((n / sr) * 30)))
    scene.render.ffmpeg.audio_codec = "MP3"
    scene.render.ffmpeg.audio_bitrate = 128
    scene.render.ffmpeg.audio_mixrate = sr
    scene.sequence_editor_create()
    scene.sequence_editor.strips.new_sound(name="bgm", filepath=tmp_wav, channel=1, frame_start=1)
    bpy.ops.sound.mixdown(filepath=out_mp3, container="MP3", codec="MP3", accuracy=1024, format="S16")

    if os.path.exists(tmp_wav):
        os.remove(tmp_wav)

    kb = os.path.getsize(out_mp3) / 1024.0
    print(f"[City-Flash] Generated BGM: {out_mp3} ({kb:.1f} KB)")


if __name__ == "__main__":
    main()
