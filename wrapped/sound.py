# The soundtrack of one film: python3 sound.py <dir>
# `node gen/museum.js <dir> cues` lists every event that should be heard and its moment. Each cue is synthesized
# (gen/sfx.py), placed at that moment, panned to where it happens on screen and sent to one room reverb,
# then the mix is put into <dir>/museum.mp4, if there is one, in place of whatever sound it had.
import inspect, json, os, subprocess, sys, wave
import numpy as np

here = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, here + '/gen')
import sfx

d = sys.argv[1].rstrip('/'); C = json.load(open(d + '/cues.json')); SR = sfx.SR; dur = C['dur']; N = int((dur + 1.5) * SR)
rng = np.random.default_rng(len(C['cues']) * 1000 + int(dur * 100))   # the same film always gets the same soundtrack
dry = np.zeros((N, 2)); wet = np.zeros((N, 2)); seen = {}
for c in C['cues']:
    f = sfx.SOUNDS.get(c['s'])
    if not f: continue
    x = np.asarray(f(rng, **{k: v for k, v in c.items() if k in inspect.signature(f).parameters}), float).ravel()
    i = int(c['t'] * SR); x = x[:max(0, N - i)]
    k = seen[c['s']] = seen.get(c['s'], 0) + 1
    g = 10 ** ((sfx.GAIN.get(c['s'], -12) + rng.uniform(-1.5, 1.5) - min(4, .35 * (k - 1))) / 20)   # no two hits are equally loud, and a run of the same sound steps back as it goes on
    th = (np.clip(.45 * c.get('pan', 0) + rng.uniform(-.04, .04), -1, 1) + 1) * np.pi / 4; lr = np.array([np.cos(th), np.sin(th)]) * 2 ** .5   # the film is watched on a phone: things lean to their side of the screen, no more
    dry[i:i + len(x)] += x[:, None] * g * lr; wet[i:i + len(x)] += x[:, None] * g * sfx.SEND.get(c['s'], .2) * (.6 + .4 * lr)

ir = np.asarray(sfx.room_ir(rng), float); ir = ir if ir.ndim == 2 else np.stack([ir, ir], 1)
M = 1 << int(np.ceil(np.log2(N + len(ir)))); room = np.stack([np.fft.irfft(np.fft.rfft(wet[:, k], M) * np.fft.rfft(ir[:, k], M), M)[:N] for k in (0, 1)], 1)
mix = dry + room * (.55 if C.get('night') or C.get('style') == 'lab' else .4)   # an empty museum at night rings longer
mix = mix[:int(dur * SR)]; mix *= min(2.0, .5 / max(1e-6, np.percentile(np.abs(mix), 99.9)))   # level by the body of the mix, then round the few peaks above it off
mix = np.tanh(mix * 1.25) * .93; n = int(.3 * SR); mix[-n:] *= np.linspace(1, 0, n)[:, None] ** 2
with wave.open(d + '/sound.wav', 'wb') as w:
    w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR); w.writeframes((mix * 32767).astype('<i2').tobytes())
print(len(C['cues']), 'cues,', 'peak %.2f' % np.abs(mix).max(), 'rms %.3f' % (mix ** 2).mean() ** .5)
if not os.path.exists(d + '/museum.mp4'): sys.exit()
tmp = d + '/museum_sound.mp4'
subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-i', d + '/museum.mp4', '-i', d + '/sound.wav', '-map', '0:v', '-map', '1:a', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '160k', '-movflags', '+faststart', '-shortest', tmp], check=True)
os.replace(tmp, d + '/museum.mp4')
