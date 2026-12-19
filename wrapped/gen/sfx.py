"""Physical-modelling foley synthesis library for a quiet museum gallery.

Pure Python 3 + NumPy + math, SR = 48000 Hz.
Every sound function has signature ``name(rng, **params)`` and returns a mono
``float32`` NumPy array in ``[-1, 1]`` with smooth click-free ends.
``room_ir(rng)`` returns a stereo ``float32`` small-hall impulse response of
shape ``(n, 2)``.
"""

import math
import numpy as np

SR = 48000


# ---------------------------------------------------------------------------
# Core DSP & physical-modelling primitives (all vectorized, pure NumPy)
# ---------------------------------------------------------------------------

def _rng(rng):
    return rng if rng is not None else np.random.default_rng()


def _n(dur):
    return max(32, int(round(float(dur) * SR)))


def _t(n):
    return np.arange(n, dtype=np.float64) / SR


def _next_pow2(n):
    n = max(1, int(n))
    return 1 << (n - 1).bit_length()


def _fade(x, fade_in=0.002, fade_out=0.006):
    y = np.array(x, dtype=np.float64, copy=True)
    n = len(y)
    if n < 2:
        return y
    mi = int(round(fade_in * SR))
    mo = int(round(fade_out * SR))
    if mi + mo > n:
        scale = n / float(max(mi + mo, 1))
        mi = int(mi * scale)
        mo = n - mi
    if mi > 1:
        k = np.linspace(0.0, math.pi, mi, dtype=np.float64)
        y[:mi] *= 0.5 - 0.5 * np.cos(k)
    elif mi == 1:
        y[0] = 0.0
    if mo > 1:
        k = np.linspace(0.0, math.pi, mo, dtype=np.float64)
        y[-mo:] *= 0.5 + 0.5 * np.cos(k)
    elif mo == 1:
        y[-1] = 0.0
    if fade_in > 0.0:
        y[0] = 0.0
    if fade_out > 0.0:
        y[-1] = 0.0
    return y


def _biquad_coeffs(kind, fc, Q=0.7071, gain_db=0.0):
    fc = float(min(max(fc, 5.0), 0.485 * SR))
    Q = float(max(Q, 0.1))
    w0 = 2.0 * math.pi * fc / SR
    cw = math.cos(w0)
    sw = math.sin(w0)
    alpha = sw / (2.0 * Q)

    if kind == "lp":
        b0 = 0.5 * (1.0 - cw)
        b1 = 1.0 - cw
        b2 = 0.5 * (1.0 - cw)
        a0 = 1.0 + alpha
        a1 = -2.0 * cw
        a2 = 1.0 - alpha
    elif kind == "hp":
        b0 = 0.5 * (1.0 + cw)
        b1 = -(1.0 + cw)
        b2 = 0.5 * (1.0 + cw)
        a0 = 1.0 + alpha
        a1 = -2.0 * cw
        a2 = 1.0 - alpha
    elif kind == "bp":
        b0 = alpha
        b1 = 0.0
        b2 = -alpha
        a0 = 1.0 + alpha
        a1 = -2.0 * cw
        a2 = 1.0 - alpha
    elif kind == "notch":
        b0 = 1.0
        b1 = -2.0 * cw
        b2 = 1.0
        a0 = 1.0 + alpha
        a1 = -2.0 * cw
        a2 = 1.0 - alpha
    elif kind == "peak":
        A = 10.0 ** (float(gain_db) / 40.0)
        b0 = 1.0 + alpha * A
        b1 = -2.0 * cw
        b2 = 1.0 - alpha * A
        a0 = 1.0 + alpha / A
        a1 = -2.0 * cw
        a2 = 1.0 - alpha / A
    else:
        raise ValueError("Unknown biquad kind: " + str(kind))

    return (b0 / a0, b1 / a0, b2 / a0), (1.0, a1 / a0, a2 / a0)


def _biquad_H(kind, fc, Q, gain_db, nfft):
    (b0, b1, b2), (a0, a1, a2) = _biquad_coeffs(kind, fc, Q, gain_db)
    w = 2.0 * np.pi * np.fft.rfftfreq(nfft, d=1.0)
    z1 = np.exp(-1j * w)
    z2 = z1 * z1
    return (b0 + b1 * z1 + b2 * z2) / (a0 + a1 * z1 + a2 * z2)


def _biquad(x, kind, fc, Q=0.7071, gain_db=0.0, order=1):
    """Exact causal biquad filter evaluated via padded FFT (zero pre-ringing)."""
    n = len(x)
    if n == 0:
        return np.zeros(0, dtype=np.float64)
    fc_c = float(min(max(fc, 5.0), 0.485 * SR))
    Q_c = float(max(Q, 0.1))
    pad = int(min(max(2048, round(12.0 * Q_c * SR / max(fc_c, 20.0))), 65536))
    nfft = _next_pow2(n + pad)
    X = np.fft.rfft(np.asarray(x, dtype=np.float64), n=nfft)
    H = _biquad_H(kind, fc_c, Q_c, gain_db, nfft)
    if order > 1:
        H = H ** int(order)
    return np.fft.irfft(X * H, n=nfft)[:n]


def _biquad_chain(x, stages):
    """Apply a sequence of (kind, fc, Q, gain_db) biquad stages in one FFT."""
    n = len(x)
    if n == 0 or not stages:
        return np.asarray(x, dtype=np.float64).copy()
    max_pad = 2048
    for st in stages:
        fc_c = float(min(max(st[1], 5.0), 0.485 * SR))
        Q_c = float(max(st[2], 0.1))
        p = int(round(12.0 * Q_c * SR / max(fc_c, 20.0)))
        if p > max_pad:
            max_pad = p
    pad = min(max_pad, 65536)
    nfft = _next_pow2(n + pad)
    X = np.fft.rfft(np.asarray(x, dtype=np.float64), n=nfft)
    H = np.ones(len(X), dtype=np.complex128)
    for st in stages:
        kind = st[0]
        fc = st[1]
        Q = st[2]
        gdb = st[3] if len(st) > 3 else 0.0
        H *= _biquad_H(kind, fc, Q, gdb, nfft)
    return np.fft.irfft(X * H, n=nfft)[:n]


def _sweep_bp(x, fc_curve, Q=3.0, n_bands=18):
    """Time-varying causal bandpass filter via equal-power filterbank morphing."""
    x = np.asarray(x, dtype=np.float64)
    n = len(x)
    if n == 0:
        return x.copy()
    fc = np.clip(np.asarray(fc_curve, dtype=np.float64), 30.0, 0.45 * SR)
    f_lo = float(np.min(fc))
    f_hi = float(np.max(fc))
    if f_hi <= f_lo * 1.02 or n_bands < 2:
        return _biquad(x, "bp", f_lo, Q=Q)

    centers = np.geomspace(f_lo, f_hi, n_bands)
    pad = int(min(max(2048, round(10.0 * Q * SR / max(f_lo, 25.0))), 32768))
    nfft = _next_pow2(n + pad)
    X = np.fft.rfft(x, n=nfft)
    w = 2.0 * np.pi * np.fft.rfftfreq(nfft, d=1.0)
    z1 = np.exp(-1j * w)
    z2 = z1 * z1

    Y = np.empty((n_bands, n), dtype=np.float64)
    for k in range(n_bands):
        (b0, b1, b2), (a0, a1, a2) = _biquad_coeffs("bp", float(centers[k]), Q)
        H = (b0 + b1 * z1 + b2 * z2) / (a0 + a1 * z1 + a2 * z2)
        Y[k] = np.fft.irfft(X * H, n=nfft)[:n]

    log_lo = math.log(f_lo)
    log_hi = math.log(f_hi)
    u = (np.log(fc) - log_lo) / (log_hi - log_lo) * (n_bands - 1)
    u = np.clip(u, 0.0, float(n_bands - 1) - 1e-9)
    idx = np.clip(u.astype(np.int64), 0, n_bands - 2)
    frac = u - idx
    cols = np.arange(n)
    w1 = np.cos(0.5 * np.pi * frac)
    w2 = np.sin(0.5 * np.pi * frac)
    return w1 * Y[idx, cols] + w2 * Y[idx + 1, cols]


def _convolve_fft(x, h, trim=False):
    x = np.asarray(x, dtype=np.float64)
    h = np.asarray(h, dtype=np.float64)
    nx, nh = len(x), len(h)
    if nx == 0 or nh == 0:
        return np.zeros(nx, dtype=np.float64)
    n_out = nx + nh - 1
    nfft = _next_pow2(n_out)
    y = np.fft.irfft(np.fft.rfft(x, n=nfft) * np.fft.rfft(h, n=nfft), n=nfft)[:n_out]
    return y[:nx] if trim else y


def _colored_noise(rng, n, alpha=1.0):
    """Noise with power spectrum ~ 1 / f**alpha (1=pink, 2=brown)."""
    if n <= 0:
        return np.zeros(0, dtype=np.float64)
    w = rng.standard_normal(n)
    W = np.fft.rfft(w)
    f = np.fft.rfftfreq(n, d=1.0 / SR)
    scale = np.zeros_like(f)
    if len(f) > 1:
        scale[1:] = 1.0 / (np.maximum(f[1:], 18.0) ** (0.5 * alpha))
    y = np.fft.irfft(W * scale, n=n)
    std = float(np.std(y))
    if std > 1e-12:
        y /= std
    return y


def _modal_bank(
    n,
    freqs,
    amps,
    decays,
    rng=None,
    attack=0.0008,
    pitch_drop=0.0,
    pitch_tau=0.012,
):
    """Sum of damped (optionally pitch-dropping) sinusoidal modes."""
    t = _t(n)
    y = np.zeros(n, dtype=np.float64)
    m = len(freqs)
    for k in range(m):
        f = float(freqs[k])
        a = float(amps[k])
        d = float(decays[k])
        if f <= 5.0 or f >= 0.47 * SR or a == 0.0:
            continue
        phi = float(rng.uniform(0.0, 2.0 * math.pi)) if rng is not None else 0.0
        env = a * np.exp(-t / max(d, 1e-4))
        if pitch_drop != 0.0:
            tau = max(float(pitch_tau), 1e-5)
            phase = 2.0 * np.pi * f * (t + pitch_drop * tau * (1.0 - np.exp(-t / tau))) + phi
        else:
            phase = 2.0 * np.pi * f * t + phi
        y += env * np.sin(phase)
    if attack > 0.0:
        y *= 1.0 - np.exp(-t / max(float(attack), 1e-5))
    return y


def _body_ir(rng, modes, dur=0.038, noise_amt=0.14, direct=0.55):
    """Short physical structural impulse response for body-resonance convolution."""
    n = _n(dur)
    t = _t(n)
    ir = np.zeros(n, dtype=np.float64)
    ir[0] = direct
    for k in range(len(modes)):
        f, a, d = modes[k]
        if 15.0 < f < 0.46 * SR:
            phi = rng.uniform(0.0, 0.35 * math.pi)
            ir += a * np.exp(-t / max(d, 0.001)) * np.sin(2.0 * np.pi * f * t + phi)
    if noise_amt > 0.0:
        diff = _biquad(rng.standard_normal(n), "bp", 1200.0, Q=0.8)
        ir += noise_amt * diff * np.exp(-t / max(dur * 0.28, 0.003))
    ir = _fade(ir, fade_in=0.0, fade_out=min(0.008, dur * 0.3))
    norm = float(np.sqrt(np.sum(ir * ir)))
    if norm > 1e-9:
        ir /= norm
    return ir


def _karplus_strong(rng, freq, dur, decay_s=0.35, bright=0.62, pluck_pos=0.22, exc_lp=5500.0):
    """Block-vectorized fractional-delay Karplus-Strong plucked string."""
    n = _n(dur)
    freq = float(min(max(freq, 40.0), 3500.0))
    period = SR / freq
    L = max(2, int(math.floor(period)))
    frac = period - L

    exc = rng.standard_normal(L)
    exc -= np.mean(exc)
    if L >= 6:
        exc = _biquad(exc, "lp", min(exc_lp, 0.45 * SR), Q=0.707)
    shift = max(1, min(L - 1, int(round(pluck_pos * L))))
    buf = exc - np.roll(exc, shift)
    buf -= np.mean(buf)
    mx = float(np.max(np.abs(buf)))
    if mx > 1e-9:
        buf /= mx

    periods_in_decay = max(float(decay_s) * freq, 1.0)
    rho = float(min(max(10.0 ** (-3.0 / periods_in_decay), 0.55), 0.9994))
    bright = float(min(max(bright, 0.08), 0.98))

    out = np.zeros(n, dtype=np.float64)
    take = min(L, n)
    out[:take] = buf[:take]
    pos = take
    prev_raw = 0.0
    prev_del = 0.0

    while pos < n:
        shifted = np.empty(L, dtype=np.float64)
        shifted[0] = prev_raw
        shifted[1:] = buf[:-1]
        prev_raw = float(buf[-1])
        delayed = (1.0 - frac) * buf + frac * shifted

        d_shifted = np.empty(L, dtype=np.float64)
        d_shifted[0] = prev_del
        d_shifted[1:] = delayed[:-1]
        prev_del = float(delayed[-1])

        buf = rho * (bright * delayed + (1.0 - bright) * d_shifted)
        take = min(L, n - pos)
        out[pos : pos + take] = buf[:take]
        pos += take

    # Smooth 0.6 ms start ramp so pluck doesn't click
    out = _fade(out, fade_in=0.0008, fade_out=0.010)
    return out


def _mix_at(dst, src, offset_s, gain=1.0):
    start = int(round(float(offset_s) * SR))
    src_start = 0
    if start < 0:
        src_start = -start
        start = 0
    if start >= len(dst) or src_start >= len(src):
        return
    avail = min(len(dst) - start, len(src) - src_start)
    if avail > 0:
        dst[start : start + avail] += float(gain) * src[src_start : src_start + avail]


def _bell_strike(rng, dur, f0, ratios, amps, decays, doublet_hz=2.8, strike_amt=0.35):
    """Inharmonic circular bell/dome resonator with natural doublet beating."""
    n = _n(dur)
    t = _t(n)
    y = np.zeros(n, dtype=np.float64)
    for k in range(len(ratios)):
        fk = f0 * ratios[k] * rng.uniform(0.996, 1.004)
        ak = amps[k]
        dk = decays[k] * rng.uniform(0.92, 1.08)
        if fk >= 0.46 * SR:
            continue
        env = ak * np.exp(-t / max(dk, 0.005))
        phi1 = rng.uniform(0.0, 2.0 * math.pi)
        y += env * np.sin(2.0 * np.pi * fk * t + phi1)
        # Spun-brass asymmetry doublet on the main ringing modes
        if k < 4:
            df = doublet_hz * (0.6 + 0.35 * k) * rng.uniform(0.75, 1.25)
            phi2 = rng.uniform(0.0, 2.0 * math.pi)
            y += 0.55 * env * np.sin(2.0 * np.pi * (fk + df) * t + phi2)
    y *= 1.0 - np.exp(-t / 0.0006)
    # Tiny metallic striker contact transient
    if strike_amt > 0.0:
        ns = min(n, _n(0.015))
        ts = _t(ns)
        imp = rng.standard_normal(ns) * np.exp(-ts / 0.0018)
        imp = _biquad(imp, "bp", min(f0 * 2.1, 9000.0), Q=1.4)
        mx = float(np.max(np.abs(imp)))
        if mx > 1e-9:
            y[:ns] += strike_amt * (imp / mx)
    return y


def _wood_impact(rng, dur, base_f, bright=1.0, hollow=0.4, attack_ms=0.6):
    """Physical wood-on-wood or wood-on-plaster impact via modal bank + noise tap."""
    n = _n(dur)
    t = _t(n)
    # Inharmonic wooden plate/frame bar ratios
    ratios = [1.0, 1.78, 2.86, 4.35, 6.22, 8.65]
    freqs = [base_f * r * rng.uniform(0.96, 1.04) for r in ratios]
    amps = [0.65 + 0.35 * hollow, 0.85, 0.62 * bright, 0.40 * bright, 0.22 * bright, 0.11 * bright]
    decays = [
        0.055 * (0.7 + 0.6 * hollow),
        0.042,
        0.028,
        0.017,
        0.010,
        0.006,
    ]
    body = _modal_bank(
        n,
        freqs,
        amps,
        decays,
        rng=rng,
        attack=attack_ms * 0.001,
        pitch_drop=0.06,
        pitch_tau=0.006,
    )
    # Broadband contact transient
    tc = min(n, _n(0.025))
    tt = _t(tc)
    tap = rng.standard_normal(tc) * np.exp(-tt / (0.0022 + 0.002 * (1.0 - bright)))
    tap = _biquad_chain(
        tap,
        [
            ("hp", 180.0, 0.707),
            ("lp", 900.0 + 4200.0 * bright, 0.75),
        ],
    )
    mx = float(np.max(np.abs(tap)))
    if mx > 1e-9:
        body[:tc] += (0.55 + 0.45 * bright) * (tap / mx)
    return body


def _finalize(x, target_peak=0.88, fade_in=0.0015, fade_out=0.006, hp_hz=20.0):
    """Clean DC, apply click-free fades, level/soft-limit into float32 [-1, 1]."""
    y = np.asarray(x, dtype=np.float64)
    y = np.nan_to_num(y, nan=0.0, posinf=0.0, neginf=0.0)
    if hp_hz > 0.0 and len(y) > 64:
        y = _biquad(y, "hp", hp_hz, Q=0.707)
    y = _fade(y, fade_in=fade_in, fade_out=fade_out)
    mx = float(np.max(np.abs(y)))
    if mx > 1e-12:
        if target_peak is not None:
            y *= float(target_peak) / mx
        elif mx > 0.96:
            y = 0.96 * np.tanh(y / 0.96)
    return np.clip(y, -1.0, 1.0).astype(np.float32)


# ---------------------------------------------------------------------------
# Small-hall stereo impulse response
# ---------------------------------------------------------------------------

def room_ir(rng):
    """Short, natural small museum hall IR (~0.9 s, stereo, shape (n, 2))."""
    rng = _rng(rng)
    dur = 0.90
    n = _n(dur)
    t = _t(n)
    ir = np.zeros((n, 2), dtype=np.float64)

    # Early reflections: discrete plaster/wood/ceiling bounces (6 ms .. 72 ms)
    # Distinct L/R timing & polarity create believable gallery width
    er_times_ms = [
        7.2, 11.4, 15.8, 19.6, 24.3, 29.1, 34.7, 40.2,
        46.5, 52.8, 59.4, 66.2, 73.0,
    ]
    for ch in range(2):
        er = np.zeros(n, dtype=np.float64)
        for k in range(len(er_times_ms)):
            t_ms = er_times_ms[k] + rng.uniform(-1.6, 1.6) + (1.1 if ch == 1 and k % 2 == 0 else -0.7)
            idx = int(round(max(t_ms, 4.5) * 0.001 * SR))
            if idx < n - 8:
                amp = (0.48 / (1.0 + 0.19 * k)) * rng.uniform(0.78, 1.22)
                sign = -1.0 if rng.random() < 0.5 else 1.0
                # Soft 3-sample air-damped reflection pulse
                er[idx] += sign * amp
                er[idx + 1] += sign * amp * 0.35
                er[idx + 2] += sign * amp * 0.10
        # Plaster & wood absorption on early reflections
        er = _biquad_chain(er, [("hp", 75.0, 0.707), ("lp", 5800.0, 0.707)])
        ir[:, ch] += er

    # Late diffuse tail with frequency-dependent RT60 (4 crossover bands)
    onset = 1.0 - np.exp(-np.maximum(t - 0.014, 0.0) / 0.022)
    onset *= (t >= 0.012).astype(np.float64)

    # RT60 -> tau = RT60 / ln(1000) = RT60 / 6.9078
    bands = [
        ("lp", 340.0, 0.707, 0.86 / 6.9078, 0.34),
        ("bp", 820.0, 0.85, 0.74 / 6.9078, 0.42),
        ("bp", 2300.0, 0.90, 0.48 / 6.9078, 0.28),
        ("bp", 5600.0, 1.00, 0.24 / 6.9078, 0.14),
    ]
    for ch in range(2):
        w = rng.standard_normal(n)
        tail = np.zeros(n, dtype=np.float64)
        for k in range(len(bands)):
            kind, fc, Q, tau, gain = bands[k]
            b = _biquad(w, kind, fc * rng.uniform(0.97, 1.03), Q=Q)
            tail += gain * b * onset * np.exp(-np.maximum(t - 0.012, 0.0) / tau)
        ir[:, ch] += 0.24 * tail

    # Clean edges and calibrate overall IR energy so sends of 0.15..0.55 sit naturally
    for ch in range(2):
        ir[:, ch] = _biquad(ir[:, ch], "hp", 35.0, Q=0.707)
        ir[:, ch] = _fade(ir[:, ch], fade_in=0.001, fade_out=0.085)

    rms_energy = float(np.sqrt(0.5 * (np.sum(ir[:, 0] ** 2) + np.sum(ir[:, 1] ** 2))))
    if rms_energy > 1e-9:
        ir *= 0.42 / rms_energy
    mx = float(np.max(np.abs(ir)))
    if mx > 0.95:
        ir *= 0.95 / mx
    return np.clip(ir, -1.0, 1.0).astype(np.float32)


# ---------------------------------------------------------------------------
# Foley Sound Functions (34 sounds)
# ---------------------------------------------------------------------------

def switch(rng):
    """Old light switch flipped and lamp flickers on (click, tiny buzz, click)."""
    rng = _rng(rng)
    dur = rng.uniform(0.50, 0.58)
    n = _n(dur)
    y = np.zeros(n, dtype=np.float64)

    # 1. Bakelite toggle snap-over click
    t1 = 0.012
    n_c1 = _n(0.045)
    c1 = _modal_bank(
        n_c1,
        [880 * rng.uniform(0.94, 1.06), 1720 * rng.uniform(0.95, 1.05), 3150, 5200],
        [0.55, 0.85, 0.65, 0.35],
        [0.014, 0.010, 0.007, 0.005],
        rng=rng,
        attack=0.0003,
    )
    nt = _n(0.012)
    imp = _biquad(rng.standard_normal(nt) * np.exp(-_t(nt) / 0.0016), "bp", 2600.0, Q=1.1)
    c1[:nt] += 0.9 * imp / max(float(np.max(np.abs(imp))), 1e-9)
    # Tiny pre-contact finger tick 6 ms before snap
    _mix_at(y, 0.22 * c1[:_n(0.012)], t1 - 0.006, 1.0)
    _mix_at(y, c1, t1, 1.0)

    # 2. Tiny electrical ballast/filament buzz with 1-2 flickers
    t_b0 = t1 + rng.uniform(0.032, 0.052)
    t_b1 = t_b0 + rng.uniform(0.20, 0.26)
    nb = _n(dur - t_b0)
    tb = _t(nb)
    f_line = 60.0 * rng.uniform(0.996, 1.004)
    buzz = np.zeros(nb, dtype=np.float64)
    harms = [(1, 0.25), (2, 0.85), (3, 0.45), (4, 0.38), (6, 0.24), (8, 0.14), (10, 0.08)]
    for k in range(len(harms)):
        h, a = harms[k]
        buzz += a * np.sin(2.0 * np.pi * f_line * h * tb + rng.uniform(0.0, 2.0 * math.pi))
    # Subtle micro-arcing crackle during flicker window
    flick_len = t_b1 - t_b0
    flick_env = (tb < flick_len).astype(np.float64)
    # 2 brief sputter dips
    dip1 = rng.uniform(0.05, 0.10)
    dip2 = dip1 + rng.uniform(0.05, 0.09)
    flick_mod = (
        1.0
        - 0.78 * np.exp(-((tb - dip1) / 0.011) ** 2)
        - 0.65 * np.exp(-((tb - dip2) / 0.014) ** 2)
    )
    sputter = _biquad(rng.standard_normal(nb), "bp", 4200.0, Q=1.6)
    sputter *= (
        np.exp(-((tb - dip1) / 0.009) ** 2)
        + 0.8 * np.exp(-((tb - dip2) / 0.009) ** 2)
    )
    after_hum = np.where(tb >= flick_len, 0.35 * np.exp(-(tb - flick_len) / 0.14), 0.0)
    b_env = (flick_env * flick_mod + after_hum) * (1.0 - np.exp(-tb / 0.008))
    _mix_at(y, 0.14 * buzz * b_env + 0.11 * sputter, t_b0, 1.0)

    # 3. Second lighter relay/starter click as the lamp catches
    n_c2 = _n(0.035)
    c2 = _modal_bank(
        n_c2,
        [1450 * rng.uniform(0.95, 1.05), 2680, 4400, 6700],
        [0.45, 0.80, 0.55, 0.30],
        [0.011, 0.009, 0.007, 0.005],
        rng=rng,
        attack=0.00025,
    )
    imp2 = _biquad(rng.standard_normal(nt) * np.exp(-_t(nt) / 0.0012), "bp", 3600.0, Q=1.3)
    c2[:nt] += 0.65 * imp2 / max(float(np.max(np.abs(imp2))), 1e-9)
    _mix_at(y, c2, t_b1, 0.62)

    return _finalize(y, target_peak=0.88, fade_in=0.001, fade_out=0.015, hp_hz=35.0)


def creak(rng):
    """Heavy framed picture swings on its nail and settles (soft wooden creak, 1.2 s)."""
    rng = _rng(rng)
    dur = rng.uniform(1.16, 1.24)
    n = _n(dur)
    exc = np.zeros(n, dtype=np.float64)

    def _add_slip_segment(t0, seg_dur, f_hi, f_lo, gain):
        ns = _n(seg_dur)
        ts = _t(ns)
        # Rate slows as frame approaches swing apex -> audible woody grain ticks
        rate = f_hi + (f_lo - f_hi) * ((ts / max(seg_dur, 0.01)) ** 0.72)
        rate *= 1.0 + 0.08 * np.sin(2.0 * np.pi * rng.uniform(3.5, 6.5) * ts)
        phi = np.cumsum(np.maximum(rate, 8.0)) / SR
        crossings = np.flatnonzero(np.diff(np.floor(phi)) >= 1.0)
        seg = np.zeros(ns, dtype=np.float64)
        if len(crossings) > 0:
            env = np.sin(np.pi * (crossings / float(max(ns, 1)))) ** 0.75
            amps = env * rng.uniform(0.55, 1.25, size=len(crossings))
            # Slightly asymmetric 2-sample stick-slip impulse
            seg[crossings] += amps
            c1 = np.minimum(crossings + 1, ns - 1)
            seg[c1] -= 0.42 * amps
        # Soft dry friction whisper underneath the discrete slips
        rub = _biquad(rng.standard_normal(ns), "bp", 920.0, Q=1.4)
        rub *= (np.sin(np.pi * ts / max(seg_dur, 0.01)) ** 1.1) * 0.045
        _mix_at(exc, seg + rub, t0, gain)

    # First heavier swing
    _add_slip_segment(0.04, rng.uniform(0.42, 0.48), rng.uniform(86.0, 108.0), rng.uniform(24.0, 34.0), 1.0)
    # Softer return swing after apex pause
    t2 = rng.uniform(0.58, 0.65)
    _add_slip_segment(t2, rng.uniform(0.28, 0.34), rng.uniform(66.0, 82.0), rng.uniform(19.0, 27.0), 0.62)
    # Tiny final settle creak
    t3 = t2 + rng.uniform(0.32, 0.37)
    if t3 + 0.14 < dur:
        _add_slip_segment(t3, 0.11, rng.uniform(44.0, 56.0), rng.uniform(16.0, 22.0), 0.28)

    # Convolve stick-slip excitation with heavy wooden frame + nail resonance
    f_base = rng.uniform(215.0, 255.0)
    wood_ir = _body_ir(
        rng,
        [
            (f_base, 0.55, 0.032),
            (f_base * 1.74, 0.90, 0.026),
            (f_base * 2.88, 0.70, 0.020),
            (f_base * 4.65, 0.45, 0.014),
            (f_base * 7.80, 0.22, 0.010),
            (2850.0 * rng.uniform(0.92, 1.08), 0.14, 0.012),  # subtle wire-on-nail edge
        ],
        dur=0.055,
        noise_amt=0.10,
        direct=0.18,
    )
    y = _convolve_fft(exc, wood_ir, trim=True)

    # Tiny soft wood-on-plaster rest settle near the end
    settle = _wood_impact(rng, 0.09, base_f=rng.uniform(140.0, 175.0), bright=0.22, hollow=0.6, attack_ms=2.5)
    _mix_at(y, settle, dur - 0.12, 0.22)

    y = _biquad_chain(y, [("hp", 110.0, 0.707), ("lp", 4200.0, 0.707)])
    return _finalize(y, target_peak=0.78, fade_in=0.010, fade_out=0.035, hp_hz=80.0)


def swish(rng):
    """Title wiped onto the wall (short soft air swish)."""
    rng = _rng(rng)
    dur = rng.uniform(0.27, 0.34)
    n = _n(dur)
    t = _t(n)
    u = t / dur

    # Smooth asymmetrical gesture envelope
    env = (u ** 1.35) * ((1.0 - u) ** 2.1)
    env /= max(float(np.max(env)), 1e-9)

    # Airy pink-tinted noise swept smoothly upward then easing down
    w = _colored_noise(rng, n, alpha=0.8)
    f_start = rng.uniform(320.0, 440.0)
    f_peak = rng.uniform(1250.0, 1750.0)
    f_end = rng.uniform(520.0, 720.0)
    arc = np.sin(np.pi * (u ** 0.78))
    fc = f_start + (f_peak - f_start) * arc + (f_end - f_start) * (u ** 2) * 0.45
    air = _sweep_bp(w, fc, Q=1.9, n_bands=16)

    # Subtle low-air breath underneath
    puff = _biquad(w, "bp", rng.uniform(170.0, 230.0), Q=1.1)
    y = (0.85 * air + 0.28 * puff) * env
    y = _biquad(y, "lp", 4600.0, Q=0.707)
    return _finalize(y, target_peak=0.76, fade_in=0.015, fade_out=0.030, hp_hz=65.0)


def stamp(rng):
    """Small enamel seal pressed onto a wooden frame (muted tap + tiny metallic ring)."""
    rng = _rng(rng)
    dur = rng.uniform(0.22, 0.28)
    n = _n(dur)
    y = np.zeros(n, dtype=np.float64)

    # Muted wooden frame tap
    tap = _wood_impact(rng, 0.14, base_f=rng.uniform(195.0, 240.0), bright=0.45, hollow=0.35, attack_ms=1.1)
    _mix_at(y, tap, 0.004, 0.92)

    # Tiny enamel-on-brass seal ring
    f_enamel = rng.uniform(2650.0, 3150.0)
    ring = _modal_bank(
        n,
        [f_enamel, f_enamel * 1.62, f_enamel * 2.41],
        [0.24, 0.14, 0.07],
        [0.095, 0.055, 0.030],
        rng=rng,
        attack=0.0007,
    )
    _mix_at(y, ring, 0.004, 0.85)
    return _finalize(y, target_peak=0.84, fade_in=0.001, fade_out=0.018, hp_hz=45.0)


def unhook(rng):
    """Brass hook of a velvet rope unclipped from a post (metal click + short ring)."""
    rng = _rng(rng)
    dur = rng.uniform(0.34, 0.42)
    n = _n(dur)
    y = np.zeros(n, dtype=np.float64)

    # 1. Thumb presses spring clasp latch
    n_l = _n(0.04)
    latch = _modal_bank(
        n_l,
        [2900 * rng.uniform(0.95, 1.05), 5100, 7600],
        [0.45, 0.55, 0.35],
        [0.010, 0.008, 0.005],
        rng=rng,
        attack=0.0002,
    )
    _mix_at(y, latch, 0.004, 0.48)

    # 2. Brass hook slips off stanchion ring and snaps shut -> bright brass clink + ring
    t_snap = rng.uniform(0.036, 0.054)
    f0 = rng.uniform(1420.0, 1680.0)
    ring = _bell_strike(
        rng,
        dur - t_snap,
        f0=f0,
        ratios=[1.0, 1.88, 2.79, 4.05, 5.45],
        amps=[0.55, 0.72, 0.48, 0.30, 0.16],
        decays=[0.18, 0.13, 0.085, 0.048, 0.025],
        doublet_hz=5.5,
        strike_amt=0.65,
    )
    _mix_at(y, ring, t_snap, 0.95)

    # Subtle hollow brass stanchion post knock
    post = _modal_bank(
        _n(0.11),
        [410 * rng.uniform(0.94, 1.06), 860 * rng.uniform(0.94, 1.06)],
        [0.32, 0.22],
        [0.042, 0.028],
        rng=rng,
        attack=0.0006,
    )
    _mix_at(y, post, t_snap, 0.55)
    return _finalize(y, target_peak=0.88, fade_in=0.001, fade_out=0.020, hp_hz=60.0)


def rope_drop(rng):
    """Velvet rope falls on a wooden floor (soft heavy flop)."""
    rng = _rng(rng)
    dur = rng.uniform(0.42, 0.52)
    n = _n(dur)
    y = np.zeros(n, dtype=np.float64)

    # Primary heavy cushioned hit on parquet
    t1 = 0.008
    n1 = _n(0.28)
    tt = _t(n1)
    floor1 = _modal_bank(
        n1,
        [64 * rng.uniform(0.94, 1.06), 112 * rng.uniform(0.94, 1.06), 185],
        [0.95, 0.65, 0.32],
        [0.085, 0.055, 0.032],
        rng=rng,
        attack=0.0055,
        pitch_drop=0.10,
        pitch_tau=0.015,
    )
    slap1 = _biquad(_colored_noise(rng, n1, alpha=1.2), "bp", 380.0, Q=0.85)
    slap1 *= np.exp(-tt / 0.032) * (1.0 - np.exp(-tt / 0.004))
    _mix_at(y, floor1 + 0.72 * slap1, t1, 1.0)

    # Secondary coil flop 50-80 ms later (rest of the velvet rope landing)
    t2 = t1 + rng.uniform(0.052, 0.082)
    floor2 = _modal_bank(
        _n(0.22),
        [58 * rng.uniform(0.94, 1.06), 104, 165],
        [0.55, 0.35, 0.16],
        [0.070, 0.048, 0.025],
        rng=rng,
        attack=0.007,
    )
    n2 = _n(0.14)
    slap2 = _biquad(_colored_noise(rng, n2, alpha=1.4), "bp", 290.0, Q=0.9)
    slap2 *= np.exp(-_t(n2) / 0.035) * (1.0 - np.exp(-_t(n2) / 0.005))
    _mix_at(y, floor2, t2, 0.65)
    _mix_at(y, slap2, t2, 0.45)

    # Faint muffled brass clasp touching parquet beside the rope
    clasp = _modal_bank(
        _n(0.09),
        [1280 * rng.uniform(0.92, 1.08), 2350],
        [0.14, 0.08],
        [0.032, 0.018],
        rng=rng,
        attack=0.001,
    )
    _mix_at(y, clasp, t1 + rng.uniform(0.018, 0.035), 0.38)

    y = _biquad(y, "lp", 2600.0, Q=0.707)
    return _finalize(y, target_peak=0.85, fade_in=0.002, fade_out=0.025, hp_hz=28.0)


def walk(rng, dur=1.0):
    """Camera walks to next hall: 2-3 soft footsteps on parquet + faint air movement."""
    rng = _rng(rng)
    dur = float(max(dur, 0.40))
    n = _n(dur)
    t = _t(n)
    y = np.zeros(n, dtype=np.float64)

    n_steps = 2 if dur < 0.96 else 3
    usable = max(dur - 0.20, 0.20)
    stride = usable / float(n_steps)

    for k in range(n_steps):
        t_step = 0.055 + k * stride + rng.uniform(-0.018, 0.018)
        t_step = max(0.02, min(t_step, dur - 0.16))
        # Subtle left/right foot asymmetry
        side = 1.0 if k % 2 == 0 else 0.88
        step_gain = side * rng.uniform(0.88, 1.06)

        # Heel strike: soft leather sole on wooden parquet
        heel_f = rng.uniform(82.0, 108.0) * (1.0 if k % 2 == 0 else 1.06)
        heel = _modal_bank(
            _n(0.14),
            [heel_f, heel_f * 1.72, heel_f * 3.1, heel_f * 5.8],
            [0.85, 0.55, 0.30, 0.14],
            [0.052, 0.034, 0.018, 0.009],
            rng=rng,
            attack=0.0032,
            pitch_drop=0.08,
            pitch_tau=0.010,
        )
        nh = _n(0.045)
        h_tap = _biquad(_colored_noise(rng, nh, alpha=1.0), "bp", rng.uniform(480.0, 760.0), Q=0.9)
        h_tap *= np.exp(-_t(nh) / 0.012) * (1.0 - np.exp(-_t(nh) / 0.0025))
        _mix_at(y, heel, t_step, step_gain)
        _mix_at(y, h_tap, t_step, step_gain * 0.55)

        # Ball/toe roll & soft scuff 65-85 ms later
        t_ball = t_step + rng.uniform(0.065, 0.086)
        nb = _n(0.09)
        tb = _t(nb)
        ball_body = _modal_bank(
            nb,
            [heel_f * 1.25, heel_f * 2.4],
            [0.35, 0.22],
            [0.032, 0.018],
            rng=rng,
            attack=0.004,
        )
        scuff = _biquad(_colored_noise(rng, nb, alpha=0.8), "bp", rng.uniform(1100.0, 1700.0), Q=1.1)
        scuff *= (tb / 0.09) * np.exp(-tb / 0.019) * 5.0
        _mix_at(y, ball_body + 0.26 * scuff, t_ball, step_gain * 0.72)

    # Faint continuous air / cloth sway across the walk
    air = _biquad(_colored_noise(rng, n, alpha=1.3), "bp", rng.uniform(220.0, 320.0), Q=0.8)
    air_env = np.sin(np.pi * t / dur) ** 0.85
    air_env *= 0.65 + 0.35 * np.sin(2.0 * np.pi * (n_steps / dur) * t)
    y += 0.09 * air * air_env

    y = _biquad(y, "lp", 3400.0, Q=0.707)
    return _finalize(y, target_peak=0.82, fade_in=0.010, fade_out=0.030, hp_hz=32.0)


def hang(rng, v=0.7):
    """Framed picture slapped onto wall; v in 0..1 is how hard (wood knock on plaster)."""
    rng = _rng(rng)
    v = float(min(max(v, 0.0), 1.0))
    dur = rng.uniform(0.18, 0.24)
    n = _n(dur)
    y = np.zeros(n, dtype=np.float64)

    # Plaster-over-stud wall thud
    wall = _modal_bank(
        n,
        [92 * rng.uniform(0.93, 1.07), 164 * rng.uniform(0.94, 1.06), 285],
        [0.82, 0.55, 0.28],
        [0.058, 0.038, 0.022],
        rng=rng,
        attack=0.0012 + 0.0018 * (1.0 - v),
        pitch_drop=0.08 * v,
        pitch_tau=0.008,
    )
    _mix_at(y, wall, 0.003, 0.85)

    # Hardwood frame knock (brighter and tighter at higher velocity)
    bright = 0.25 + 0.75 * v
    knock = _wood_impact(
        rng,
        0.14,
        base_f=rng.uniform(310.0, 385.0),
        bright=bright,
        hollow=0.45,
        attack_ms=0.5 + 1.0 * (1.0 - v),
    )
    _mix_at(y, knock, 0.003, 0.92)

    # Micro-settle of bottom corner against wall 18-30 ms later
    t_settle = 0.003 + rng.uniform(0.018, 0.030)
    settle = _wood_impact(
        rng,
        0.08,
        base_f=rng.uniform(360.0, 440.0),
        bright=bright * 0.65,
        hollow=0.30,
        attack_ms=0.9,
    )
    _mix_at(y, settle, t_settle, 0.22 + 0.16 * v)

    # Slight backing/wire micro-buzz only on harder hangs
    if v > 0.55:
        nr = _n(0.07)
        rattle = _modal_bank(
            nr,
            [1850 * rng.uniform(0.92, 1.08), 3200],
            [0.12, 0.08],
            [0.026, 0.016],
            rng=rng,
            attack=0.002,
        )
        _mix_at(y, rattle, 0.008, (v - 0.55) * 0.6)

    target = 0.26 + 0.66 * (v ** 0.85)
    return _finalize(y, target_peak=target, fade_in=0.001, fade_out=0.015, hp_hz=32.0)


def lamp(rng):
    """Small picture lamp clicks on (soft, warm)."""
    rng = _rng(rng)
    dur = rng.uniform(0.21, 0.27)
    n = _n(dur)
    t = _t(n)
    y = np.zeros(n, dtype=np.float64)

    # Soft intimate toggle click + delicate brass picture-light shade resonance
    nc = _n(0.075)
    click = _modal_bank(
        nc,
        [1120 * rng.uniform(0.95, 1.05), 2180 * rng.uniform(0.95, 1.05), 3750],
        [0.58, 0.72, 0.34],
        [0.024, 0.016, 0.009],
        rng=rng,
        attack=0.0005,
    )
    ni = _n(0.010)
    imp = _biquad(rng.standard_normal(ni) * np.exp(-_t(ni) / 0.0014), "bp", 2200.0, Q=1.2)
    click[:ni] += 0.52 * imp / max(float(np.max(np.abs(imp))), 1e-9)
    _mix_at(y, click, 0.005, 0.92)

    # Barely-there warm filament/transformer bloom
    warm = (
        0.55 * np.sin(2.0 * np.pi * 120.0 * t + rng.uniform(0.0, 2.0 * math.pi))
        + 0.25 * np.sin(2.0 * np.pi * 240.0 * t + rng.uniform(0.0, 2.0 * math.pi))
        + 0.20 * _biquad(_colored_noise(rng, n, alpha=1.6), "bp", 310.0, Q=0.9)
    )
    w_env = (1.0 - np.exp(-np.maximum(t - 0.006, 0.0) / 0.018)) * np.exp(-np.maximum(t - 0.006, 0.0) / 0.095)
    w_env *= (t >= 0.006).astype(np.float64)
    y += 0.12 * warm * w_env

    y = _biquad(y, "lp", 5200.0, Q=0.707)
    return _finalize(y, target_peak=0.78, fade_in=0.001, fade_out=0.022, hp_hz=45.0)


def card(rng):
    """Paper label card slapped on the wall (flat paper slap)."""
    rng = _rng(rng)
    dur = rng.uniform(0.13, 0.17)
    n = _n(dur)
    y = np.zeros(n, dtype=np.float64)

    # Tiny pre-air approach puff
    na = _n(0.022)
    ta = _t(na)
    puff = _biquad(_colored_noise(rng, na, alpha=1.0), "bp", 480.0, Q=1.0)
    puff *= (ta / 0.022) ** 1.5
    _mix_at(y, puff, 0.002, 0.18)

    # Crisp flat cardstock slap: broadband papery snap + trapped air pocket
    ns = _n(0.085)
    ts = _t(ns)
    snap = rng.standard_normal(ns) * np.exp(-ts / rng.uniform(0.007, 0.011))
    snap = _biquad_chain(
        snap,
        [
            ("hp", 320.0, 0.707),
            ("peak", rng.uniform(1600.0, 2300.0), 1.2, 5.5),
            ("lp", 6800.0, 0.707),
        ],
    )
    mx = float(np.max(np.abs(snap)))
    if mx > 1e-9:
        snap /= mx

    air_pocket = _modal_bank(
        ns,
        [rng.uniform(310.0, 410.0), rng.uniform(620.0, 780.0)],
        [0.48, 0.25],
        [0.012, 0.008],
        rng=rng,
        attack=0.0005,
        pitch_drop=0.14,
        pitch_tau=0.005,
    )
    plaster = _modal_bank(
        ns,
        [rng.uniform(125.0, 155.0)],
        [0.24],
        [0.022],
        rng=rng,
        attack=0.001,
    )
    _mix_at(y, 0.90 * snap + 0.55 * air_pocket + plaster, 0.018, 1.0)
    return _finalize(y, target_peak=0.84, fade_in=0.001, fade_out=0.014, hp_hz=60.0)


def tick(rng):
    """One tick of a mechanical counter (very short, varied per call)."""
    rng = _rng(rng)
    dur = rng.uniform(0.032, 0.044)
    n = _n(dur)
    t = _t(n)

    # Pawl-on-wheel escapement with natural per-tooth pitch & brightness tolerance
    s = rng.uniform(0.95, 1.06)
    pawl = _modal_bank(
        n,
        [680 * s, 1420 * s, 2650 * s, 4350 * s, 6600 * s],
        [0.32, 0.45, 0.85, 0.65, 0.35],
        [0.007, 0.006, 0.0055, 0.0042, 0.0030],
        rng=rng,
        attack=0.00018,
    )
    # Ultra-crisp 1 ms mechanical contact impulse
    imp = rng.standard_normal(n) * np.exp(-t / rng.uniform(0.0009, 0.0015))
    imp = _biquad(imp, "bp", rng.uniform(2800.0, 4600.0), Q=1.1)
    mx = float(np.max(np.abs(imp)))
    if mx > 1e-9:
        pawl += 0.68 * (imp / mx)

    return _finalize(pawl, target_peak=rng.uniform(0.76, 0.90), fade_in=0.0004, fade_out=0.005, hp_hz=120.0)


def ding(rng):
    """Small brass desk bell, once (counter reached its number)."""
    rng = _rng(rng)
    dur = rng.uniform(1.12, 1.28)
    f0 = rng.uniform(1940.0, 2120.0)
    bell = _bell_strike(
        rng,
        dur,
        f0=f0,
        ratios=[0.503, 1.0, 2.015, 2.75, 3.88, 5.21, 6.76],
        amps=[0.18, 0.95, 0.56, 0.34, 0.22, 0.12, 0.06],
        decays=[0.42, 0.46, 0.28, 0.16, 0.095, 0.052, 0.028],
        doublet_hz=rng.uniform(2.2, 3.8),
        strike_amt=0.38,
    )
    # Tiny plunger spring click 4 ms before strike
    n = len(bell)
    y = np.zeros(n, dtype=np.float64)
    plunger = _modal_bank(_n(0.02), [1400.0, 3100.0], [0.22, 0.18], [0.006, 0.004], rng=rng, attack=0.0003)
    _mix_at(y, plunger, 0.002, 0.45)
    _mix_at(y, bell, 0.006, 1.0)
    return _finalize(y, target_peak=0.86, fade_in=0.0008, fade_out=0.040, hp_hz=90.0)


def fall(rng):
    """A frame comes off the wall (short scrape and air, 0.35 s)."""
    rng = _rng(rng)
    dur = rng.uniform(0.33, 0.38)
    n = _n(dur)
    t = _t(n)
    y = np.zeros(n, dtype=np.float64)

    # 1. Dry plaster & wood scrape as wire/nail slips (0..0.13 s)
    ns = _n(0.14)
    ts = _t(ns)
    grain = 0.5 + 0.5 * np.sin(2.0 * np.pi * rng.uniform(55.0, 85.0) * ts + 2.0 * rng.standard_normal(ns))
    scrape = _biquad(_colored_noise(rng, ns, alpha=0.6), "bp", rng.uniform(1350.0, 1950.0), Q=1.4)
    scrape *= (0.4 + 0.6 * grain) * np.sin(np.pi * ts / 0.14) ** 0.8
    _mix_at(y, scrape, 0.005, 0.55)

    # Tiny nail/wire metallic slip-tink
    tink = _modal_bank(
        _n(0.055),
        [3150 * rng.uniform(0.93, 1.07), 5400],
        [0.26, 0.14],
        [0.022, 0.012],
        rng=rng,
        attack=0.0004,
    )
    _mix_at(y, tink, rng.uniform(0.018, 0.042), 0.42)

    # 2. Falling air whoosh (rising in intensity as frame accelerates downward)
    u = t / dur
    w = _colored_noise(rng, n, alpha=1.1)
    fc = rng.uniform(760.0, 920.0) * (1.0 - 0.55 * (u ** 1.1))
    whoosh = _sweep_bp(w, fc, Q=1.7, n_bands=14)
    w_env = (np.maximum(u - 0.12, 0.0) / 0.88) ** 1.25 * (1.0 - 0.18 * (u ** 8))
    y += 0.85 * whoosh * w_env

    y = _biquad(y, "lp", 5200.0, Q=0.707)
    return _finalize(y, target_peak=0.80, fade_in=0.005, fade_out=0.015, hp_hz=55.0)


def crash(rng):
    """Frame hits the wooden floor (wood clatter, heavy, with a short rattle)."""
    rng = _rng(rng)
    dur = rng.uniform(0.72, 0.84)
    n = _n(dur)
    y = np.zeros(n, dtype=np.float64)

    # 1. Heavy parquet floorboard boom + primary carved-wood corner hit
    t0 = 0.004
    boom = _modal_bank(
        _n(0.32),
        [58 * rng.uniform(0.93, 1.07), 102 * rng.uniform(0.94, 1.06), 172],
        [0.95, 0.72, 0.40],
        [0.115, 0.075, 0.045],
        rng=rng,
        attack=0.0012,
        pitch_drop=0.12,
        pitch_tau=0.014,
    )
    hit1 = _wood_impact(rng, 0.24, base_f=rng.uniform(260.0, 325.0), bright=0.95, hollow=0.65, attack_ms=0.4)
    _mix_at(y, boom, t0, 0.92)
    _mix_at(y, hit1, t0, 1.0)

    # 2. Opposite side of frame slams flat onto parquet 38-64 ms later
    t1 = t0 + rng.uniform(0.038, 0.064)
    hit2 = _wood_impact(rng, 0.20, base_f=rng.uniform(320.0, 410.0), bright=0.88, hollow=0.55, attack_ms=0.5)
    _mix_at(y, hit2, t1, 0.78)

    # 3. Decaying wooden clatter + loose backing/glass/wire rattle inside the frame
    t_r = t1 + rng.uniform(0.032, 0.052)
    amp = 0.46
    for k in range(7):
        if t_r >= dur - 0.10:
            break
        sub = _wood_impact(
            rng,
            0.10,
            base_f=rng.uniform(380.0, 620.0),
            bright=0.65 + 0.25 * (1.0 - k / 7.0),
            hollow=0.35,
            attack_ms=0.5,
        )
        _mix_at(y, sub, t_r, amp * rng.uniform(0.75, 1.2))
        # Subtle glass/backing plate micro-chatter
        if k < 5:
            ng = _n(0.055)
            gl = _modal_bank(
                ng,
                [rng.uniform(1650.0, 2400.0), rng.uniform(3400.0, 4900.0)],
                [0.28, 0.22],
                [0.022, 0.012],
                rng=rng,
                attack=0.0004,
            )
            _mix_at(y, gl, t_r + rng.uniform(0.002, 0.012), amp * 0.55)
        t_r += rng.uniform(0.032, 0.068) * (1.0 + 0.14 * k)
        amp *= rng.uniform(0.58, 0.74)

    # Body convolution with subtle parquet-room floorboard coupling
    fl_ir = _body_ir(
        rng,
        [(135.0, 0.35, 0.038), (280.0, 0.28, 0.024), (620.0, 0.18, 0.014)],
        dur=0.045,
        noise_amt=0.10,
        direct=0.72,
    )
    y = _convolve_fft(y, fl_ir, trim=True)
    return _finalize(y, target_peak=0.94, fade_in=0.0008, fade_out=0.030, hp_hz=26.0)


def clack(rng, v=0.65):
    """Frame tumbles and bounces on parquet, one bounce (wooden clack, lighter than crash)."""
    rng = _rng(rng)
    v = float(min(max(v, 0.0), 1.0))
    dur = rng.uniform(0.18, 0.25)
    n = _n(dur)
    y = np.zeros(n, dtype=np.float64)

    bright = 0.30 + 0.70 * v
    main = _wood_impact(
        rng,
        0.16,
        base_f=rng.uniform(340.0, 445.0),
        bright=bright,
        hollow=0.45,
        attack_ms=0.4 + 0.8 * (1.0 - v),
    )
    parquet = _modal_bank(
        _n(0.11),
        [rng.uniform(110.0, 140.0), rng.uniform(210.0, 260.0)],
        [0.45, 0.25],
        [0.036, 0.022],
        rng=rng,
        attack=0.001,
    )
    _mix_at(y, main, 0.003, 0.95)
    _mix_at(y, parquet, 0.003, 0.50)

    # Occasional tiny double-edge micro-clack (adjacent frame corner)
    if v > 0.25:
        t2 = 0.003 + rng.uniform(0.014, 0.026)
        edge = _wood_impact(
            rng,
            0.09,
            base_f=rng.uniform(440.0, 580.0),
            bright=bright * 0.8,
            hollow=0.25,
            attack_ms=0.5,
        )
        _mix_at(y, edge, t2, 0.25 + 0.22 * v)

    target = 0.24 + 0.66 * (v ** 0.85)
    return _finalize(y, target_peak=target, fade_in=0.0008, fade_out=0.016, hp_hz=40.0)


def cloth(rng):
    """Velvet drape slides off a picture (0.45 s whoosh of fabric)."""
    rng = _rng(rng)
    dur = rng.uniform(0.43, 0.48)
    n = _n(dur)
    t = _t(n)
    u = t / dur

    # Plush undulating envelope (2-3 gentle velvet fold ripples)
    env = (u ** 0.95) * ((1.0 - u) ** 1.45)
    env /= max(float(np.max(env)), 1e-9)
    ripple = 0.82 + 0.18 * np.sin(2.0 * np.pi * rng.uniform(4.2, 6.2) * t + rng.uniform(0.0, 2.0 * math.pi))
    env *= ripple

    w = _colored_noise(rng, n, alpha=1.15)
    # Warm velvet body motion
    fc_low = rng.uniform(220.0, 280.0) + rng.uniform(260.0, 380.0) * np.sin(np.pi * (u ** 0.85))
    body = _sweep_bp(w, fc_low, Q=1.4, n_bands=14)

    # Fine plush velvet pile friction sliding over wood/glass
    fc_hi = rng.uniform(1350.0, 1750.0) + rng.uniform(900.0, 1450.0) * np.sin(np.pi * (u ** 0.72))
    pile = _sweep_bp(_colored_noise(rng, n, alpha=0.85), fc_hi, Q=1.6, n_bands=14)

    y = (0.78 * body + 0.40 * pile) * env
    y = _biquad(y, "lp", 3900.0, Q=0.707)
    return _finalize(y, target_peak=0.76, fade_in=0.015, fade_out=0.035, hp_hz=70.0)


def thump(rng):
    """Velvet drape lands in a heap (soft)."""
    rng = _rng(rng)
    dur = rng.uniform(0.26, 0.34)
    n = _n(dur)
    t = _t(n)
    y = np.zeros(n, dtype=np.float64)

    # Cushioned low floorboard thump (soft onset, no hard click)
    low = _modal_bank(
        n,
        [rng.uniform(52.0, 66.0), rng.uniform(92.0, 114.0), rng.uniform(145.0, 175.0)],
        [0.95, 0.55, 0.22],
        [0.095, 0.062, 0.035],
        rng=rng,
        attack=0.009,
        pitch_drop=0.09,
        pitch_tau=0.018,
    )
    # Soft muted fabric puff
    puff = _biquad(_colored_noise(rng, n, alpha=1.5), "lp", rng.uniform(460.0, 620.0), Q=0.75)
    p_env = (1.0 - np.exp(-t / 0.008)) * np.exp(-t / 0.048)
    y += low + 0.58 * puff * p_env

    # Subtle fabric fold settle 55 ms later
    n2 = _n(0.11)
    t2 = _t(n2)
    fold = _biquad(_colored_noise(rng, n2, alpha=1.4), "bp", 310.0, Q=1.0)
    fold *= (1.0 - np.exp(-t2 / 0.010)) * np.exp(-t2 / 0.032)
    _mix_at(y, fold, rng.uniform(0.048, 0.072), 0.32)

    y = _biquad(y, "lp", 1400.0, Q=0.707)
    return _finalize(y, target_peak=0.80, fade_in=0.004, fade_out=0.028, hp_hz=26.0)


def twang(rng, i=0, n=8):
    """Thread i of n shot between two frames and pulled tight (plucked taut string)."""
    rng = _rng(rng)
    n_tot = max(1, int(n))
    frac = 0.5 if n_tot == 1 else float(min(max(i, 0), n_tot - 1)) / float(n_tot - 1)

    # Pitch rises gently across threads (about a fifth + minor organic variance)
    f0 = 192.0 * (2.0 ** (0.68 * frac)) * rng.uniform(0.985, 1.015)
    dur = rng.uniform(0.30, 0.38)
    ns = _n(dur)
    y = np.zeros(ns, dtype=np.float64)

    # 1. Brief fibrous pull-taut zip leading into the pluck (24 ms)
    nz = _n(0.030)
    tz = _t(nz)
    z_fc = 1400.0 + 2400.0 * (tz / 0.030)
    pull = _sweep_bp(_colored_noise(rng, nz, alpha=0.6), z_fc, Q=2.6, n_bands=10)
    pull *= (tz / 0.030) ** 1.1
    _mix_at(y, pull, 0.002, 0.24)

    # 2. Karplus-Strong taut thread with nonlinear initial tension-settle pitch bend
    ks_len = dur * 1.12
    ks = _karplus_strong(
        rng,
        freq=f0,
        dur=ks_len,
        decay_s=rng.uniform(0.26, 0.34),
        bright=rng.uniform(0.56, 0.72),
        pluck_pos=rng.uniform(0.16, 0.28),
        exc_lp=4800.0,
    )
    # Apply subtle 3.5% initial sharp tension-twang settling over 16 ms via resampling
    nk = _n(dur - 0.020)
    tk = _t(nk)
    speed = 1.0 + 0.036 * np.exp(-tk / 0.016)
    pos = np.clip(np.cumsum(speed), 0.0, float(len(ks) - 1) - 1e-4)
    plucked = np.interp(pos, np.arange(len(ks), dtype=np.float64), ks)

    # Convolve with tiny wooden frame-pin bridge IR so it feels anchored to wood
    pin_ir = _body_ir(
        rng,
        [(360.0, 0.35, 0.018), (780.0, 0.28, 0.012), (1650.0, 0.16, 0.008)],
        dur=0.024,
        noise_amt=0.06,
        direct=0.78,
    )
    plucked = _convolve_fft(plucked, pin_ir, trim=True)
    _mix_at(y, plucked, 0.020, 1.0)

    return _finalize(y, target_peak=0.84, fade_in=0.001, fade_out=0.022, hp_hz=65.0)


def slack(rng):
    """One thread lets go and drops (a string going slack, short downward glide)."""
    rng = _rng(rng)
    dur = rng.uniform(0.27, 0.34)
    n = _n(dur)
    t = _t(n)
    y = np.zeros(n, dtype=np.float64)

    # Tiny dry pin-release tick
    tick_rel = _modal_bank(_n(0.02), [1850.0, 3600.0], [0.28, 0.20], [0.005, 0.003], rng=rng, attack=0.0002)
    _mix_at(y, tick_rel, 0.003, 0.42)

    # Karplus-Strong string losing tension rapidly (downward pitch & brightness glide)
    f0 = rng.uniform(255.0, 325.0)
    ks = _karplus_strong(rng, freq=f0, dur=dur * 1.15, decay_s=0.45, bright=0.68, pluck_pos=0.22)
    r_end = rng.uniform(0.24, 0.32)
    tau = rng.uniform(0.055, 0.085)
    speed = r_end + (1.0 - r_end) * np.exp(-t / tau)
    pos = np.clip(np.cumsum(speed), 0.0, float(len(ks) - 1) - 1e-4)
    glided = np.interp(pos, np.arange(len(ks), dtype=np.float64), ks)

    # Crossfade from bright to dull as slack thread loses stiffness
    dark = _biquad(glided, "lp", 520.0, Q=0.75)
    alpha = np.exp(-t / (tau * 0.9))
    string_part = (alpha * glided + (1.0 - alpha) * dark) * np.exp(-t / rng.uniform(0.11, 0.15))
    _mix_at(y, string_part, 0.004, 1.0)

    # Faint loose-thread whip/air flutter as it falls
    whip = _biquad(_colored_noise(rng, n, alpha=1.1), "bp", 480.0, Q=1.2)
    whip *= (t / dur) * np.exp(-t / 0.085) * 2.2
    y += 0.14 * whip

    return _finalize(y, target_peak=0.80, fade_in=0.001, fade_out=0.025, hp_hz=45.0)


def zip(rng, dur=0.5):
    """Long thread pulled out along the floor for dur s (thin fibrous hiss rising in pitch)."""
    rng = _rng(rng)
    dur = float(max(dur, 0.12))
    n = _n(dur)
    t = _t(n)
    u = t / dur

    # Fine fibrous micro-grain (thread twist dragging across parquet wood grain)
    w = _colored_noise(rng, n, alpha=0.55)
    grain_mod = _biquad(rng.standard_normal(n), "bp", rng.uniform(65.0, 110.0), Q=1.5)
    grain_mod = 1.0 + 0.35 * np.clip(grain_mod / max(float(np.std(grain_mod)), 1e-9), -1.5, 1.5)

    # Thin rising fibrous band
    fc_hi = rng.uniform(1550.0, 1950.0) * (1.0 + 2.15 * (u ** 1.15))
    fiber = _sweep_bp(w * grain_mod, fc_hi, Q=3.2, n_bands=18)

    # Subtle lower floor-contact friction rising gently
    fc_lo = rng.uniform(520.0, 680.0) * (1.0 + 1.35 * (u ** 1.05))
    floor_rub = _sweep_bp(_colored_noise(rng, n, alpha=1.0), fc_lo, Q=1.8, n_bands=14)

    # Smooth rising pull envelope with clean finish
    env = (1.0 - np.exp(-t / min(0.045, dur * 0.25))) * (0.48 + 0.52 * (u ** 0.7))
    env *= 1.0 - (np.maximum(u - 0.86, 0.0) / 0.14) ** 2.0
    y = (0.82 * fiber + 0.34 * floor_rub) * env

    return _finalize(y, target_peak=0.76, fade_in=0.008, fade_out=0.018, hp_hz=180.0)


def powerdown(rng):
    """Hall lights give out (electrical buzz, flicker, down-glide, 0.7 s)."""
    rng = _rng(rng)
    dur = rng.uniform(0.68, 0.74)
    n = _n(dur)
    t = _t(n)
    y = np.zeros(n, dtype=np.float64)

    # 1. Heavy gallery breaker/relay clunk at start
    breaker = _modal_bank(
        _n(0.06),
        [240 * rng.uniform(0.94, 1.06), 720, 1950, 3900],
        [0.65, 0.55, 0.45, 0.25],
        [0.020, 0.014, 0.009, 0.005],
        rng=rng,
        attack=0.0004,
    )
    _mix_at(y, breaker, 0.004, 0.72)

    # 2. Electrical ballast/transformer buzz -> flicker -> magnetic down-glide
    t_glide = rng.uniform(0.18, 0.24)
    f_line = 60.0 * rng.uniform(0.996, 1.004)
    # Pitch ratio stays near 1.0 during flicker then drops to ~0.34 as coils discharge
    after = np.maximum(t - t_glide, 0.0)
    g_dur = max(dur - t_glide, 0.20)
    f_ratio = 0.33 + 0.67 * np.exp(-after / (g_dur * 0.42))
    phase_base = 2.0 * np.pi * f_line * np.cumsum(f_ratio) / SR

    hum = np.zeros(n, dtype=np.float64)
    # Higher winding harmonics die out faster during discharge
    partials = [(1, 0.32, 0.38), (2, 0.88, 0.32), (3, 0.52, 0.24), (4, 0.38, 0.18), (6, 0.26, 0.12), (9, 0.14, 0.08)]
    for k in range(len(partials)):
        h, a, d_after = partials[k]
        phi = rng.uniform(0.0, 2.0 * math.pi)
        p_env = np.where(t < t_glide, 1.0, np.exp(-after / d_after))
        hum += a * p_env * np.sin(h * phase_base + phi)

    # Voltage-sag flicker dropouts before final cut
    f1 = rng.uniform(0.045, 0.085)
    f2 = f1 + rng.uniform(0.055, 0.085)
    flick = (
        1.0
        - 0.82 * np.exp(-((t - f1) / 0.012) ** 2)
        - 0.74 * np.exp(-((t - f2) / 0.015) ** 2)
    )
    overall = (1.0 - np.exp(-t / 0.010)) * np.where(t < t_glide, flick, np.exp(-after / (g_dur * 0.52)))
    y += 0.68 * hum * overall

    # Crisp electrical arc crackles on the two flickers
    crackle = _biquad(rng.standard_normal(n), "bp", 3800.0, Q=1.4)
    c_env = (
        np.exp(-((t - f1) / 0.008) ** 2)
        + 0.85 * np.exp(-((t - f2) / 0.009) ** 2)
        + 0.70 * np.exp(-((t - t_glide) / 0.007) ** 2)
    )
    y += 0.24 * crackle * c_env

    # Soft secondary relay release midway through fade
    relay2 = _modal_bank(_n(0.03), [1350.0, 2850.0], [0.32, 0.22], [0.008, 0.005], rng=rng, attack=0.0003)
    _mix_at(y, relay2, t_glide + rng.uniform(0.14, 0.24), 0.35)

    return _finalize(y, target_peak=0.88, fade_in=0.001, fade_out=0.035, hp_hz=26.0)


def curtain(rng, dur=1.1):
    """Heavy curtains drawn apart, rings sliding on a brass rail, dur ~ 1.1 s."""
    rng = _rng(rng)
    dur = float(max(dur, 0.30))
    n = _n(dur)
    t = _t(n)
    u = t / dur
    y = np.zeros(n, dtype=np.float64)

    # Pull velocity profile: accelerates cleanly, glides, decelerates into gather
    vel = np.sin(np.pi * (u ** 0.85)) ** 0.75
    vel /= max(float(np.max(vel)), 1e-9)

    # 1. Heavy velvet curtain swoosh
    w_fab = _colored_noise(rng, n, alpha=1.2)
    fc_fab = rng.uniform(210.0, 270.0) + rng.uniform(340.0, 480.0) * vel
    fab_body = _sweep_bp(w_fab, fc_fab, Q=1.35, n_bands=16)
    fab_pile = _biquad(_colored_noise(rng, n, alpha=0.9), "bp", 1450.0, Q=1.2)
    y += (0.72 * fab_body + 0.22 * fab_pile) * vel

    # 2. Brass-on-brass rail slide resonance
    slide_exc = _biquad(rng.standard_normal(n), "bp", rng.uniform(2600.0, 3600.0), Q=2.2) * vel
    rail_ir = _body_ir(
        rng,
        [(690.0, 0.35, 0.030), (1440.0, 0.45, 0.025), (2780.0, 0.40, 0.018), (4400.0, 0.22, 0.012)],
        dur=0.045,
        noise_amt=0.08,
        direct=0.35,
    )
    y += 0.24 * _convolve_fft(slide_exc, rail_ir, trim=True)

    # 3. Brass curtain rings clinking along the rail (bunching slightly toward the end)
    n_rings = max(6, int(round(dur * rng.uniform(12.0, 16.0))))
    # Slightly denser clustering near 0.65..0.92 of dur as rings collide at the end
    raw_u = np.sort(rng.uniform(0.04, 0.92, size=n_rings) ** 0.78)
    for k in range(n_rings):
        tk = float(raw_u[k]) * dur
        f_ring = rng.uniform(2150.0, 3450.0)
        amp_ring = (0.28 + 0.45 * float(raw_u[k])) * rng.uniform(0.65, 1.25)
        ring = _modal_bank(
            _n(0.085),
            [f_ring, f_ring * 1.64, f_ring * 2.38],
            [0.65, 0.45, 0.25],
            [0.048, 0.030, 0.016],
            rng=rng,
            attack=0.0003,
        )
        _mix_at(y, ring, tk, amp_ring * 0.42)

    # Soft plush stop gather at the end
    stop_n = _n(0.14)
    stop_t = _t(stop_n)
    stop_puff = _biquad(_colored_noise(rng, stop_n, alpha=1.4), "lp", 520.0, Q=0.8)
    stop_puff *= (1.0 - np.exp(-stop_t / 0.012)) * np.exp(-stop_t / 0.042)
    _mix_at(y, stop_puff, max(0.0, dur - 0.14), 0.34)

    return _finalize(y, target_peak=0.82, fade_in=0.012, fade_out=0.035, hp_hz=55.0)


def shutter(rng):
    """Camera shutter with a flash pop (used up to 13 times, accelerating)."""
    rng = _rng(rng)
    dur = rng.uniform(0.16, 0.21)
    n = _n(dur)
    y = np.zeros(n, dtype=np.float64)

    s = rng.uniform(0.95, 1.05)

    # 1. Mirror-up & first shutter curtain snick
    n1 = _n(0.040)
    t1 = _t(n1)
    c1 = _modal_bank(
        n1,
        [920 * s, 1840 * s, 3350 * s, 5600 * s],
        [0.52, 0.78, 0.65, 0.38],
        [0.011, 0.008, 0.0055, 0.0038],
        rng=rng,
        attack=0.0002,
    )
    imp1 = _biquad(rng.standard_normal(n1) * np.exp(-t1 / 0.0018), "bp", 3100.0 * s, Q=0.9)
    c1 += 0.78 * imp1 / max(float(np.max(np.abs(imp1))), 1e-9)
    _mix_at(y, c1, 0.002, 0.95)

    # 2. Crisp xenon flash tube pop (electrostatic snap + tiny warm air pop)
    t_flash = rng.uniform(0.012, 0.019)
    nf = _n(0.025)
    tf = _t(nf)
    f_snap = _biquad(rng.standard_normal(nf) * np.exp(-tf / 0.0014), "bp", rng.uniform(4200.0, 6200.0), Q=1.1)
    f_snap /= max(float(np.max(np.abs(f_snap))), 1e-9)
    f_pop = _modal_bank(nf, [rng.uniform(380.0, 520.0)], [0.45], [0.008], rng=rng, attack=0.0003, pitch_drop=0.22, pitch_tau=0.004)
    _mix_at(y, 0.72 * f_snap + 0.50 * f_pop, t_flash, 0.85)

    # 3. Second curtain & mirror return clack (slightly fuller/lower)
    t_ret = rng.uniform(0.044, 0.064)
    n2 = _n(0.055)
    t2 = _t(n2)
    c2 = _modal_bank(
        n2,
        [680 * s, 1420 * s, 2780 * s, 4600 * s],
        [0.65, 0.72, 0.48, 0.26],
        [0.016, 0.011, 0.007, 0.0045],
        rng=rng,
        attack=0.0003,
    )
    imp2 = _biquad(rng.standard_normal(n2) * np.exp(-t2 / 0.0024), "bp", 2200.0 * s, Q=1.0)
    c2 += 0.60 * imp2 / max(float(np.max(np.abs(imp2))), 1e-9)
    _mix_at(y, c2, t_ret, 0.82)

    return _finalize(y, target_peak=rng.uniform(0.82, 0.92), fade_in=0.0005, fade_out=0.015, hp_hz=80.0)


def peel(rng):
    """Sticker peeled off glass (short tearing crackle, rising)."""
    rng = _rng(rng)
    dur = rng.uniform(0.28, 0.37)
    n = _n(dur)
    t = _t(n)
    u = t / dur

    # Adhesive stick-slip micro-crackles accelerating slightly and rising in brightness
    imp = np.zeros(n, dtype=np.float64)
    n_ticks = int(rng.integers(38, 58))
    # Slight bunching toward the peel finish
    pos_u = rng.uniform(0.02, 0.96, size=n_ticks) ** 0.88
    idx = np.clip((pos_u * (n - 2)).astype(np.int64), 1, n - 2)
    amps = (0.35 + 0.65 * pos_u) * rng.uniform(0.4, 1.3, size=n_ticks) * rng.choice([-1.0, 1.0], size=n_ticks)
    np.add.at(imp, idx, amps)

    # Filter micro-crackles with a rising bandpass so pitch climbs as sticker lifts
    fc_c = rng.uniform(1900.0, 2400.0) * (1.0 + 2.1 * (u ** 1.1))
    crackle = _sweep_bp(imp, fc_c, Q=2.2, n_bands=16)

    # Continuous thin adhesive rip hiss rising alongside crackles
    w = _colored_noise(rng, n, alpha=0.45)
    hiss = _sweep_bp(w, fc_c * 1.15, Q=2.6, n_bands=14)
    h_env = (u ** 0.7) * (1.0 - np.maximum(u - 0.88, 0.0) / 0.12)
    y = 0.88 * crackle + 0.18 * hiss * np.maximum(h_env, 0.0)

    # Crisp final release flick off the glass
    nr = _n(0.024)
    rel = _biquad(rng.standard_normal(nr) * np.exp(-_t(nr) / 0.0022), "bp", rng.uniform(4600.0, 6400.0), Q=1.6)
    rel /= max(float(np.max(np.abs(rel))), 1e-9)
    _mix_at(y, rel, dur - 0.032, 0.55)

    return _finalize(y, target_peak=0.80, fade_in=0.004, fade_out=0.014, hp_hz=280.0)


def fly(rng, dur=0.7):
    """Sticker flies across the room, dur ~ 0.7 s (airy whoosh with doppler-like arc)."""
    rng = _rng(rng)
    dur = float(max(dur, 0.15))
    n = _n(dur)
    t = _t(n)
    u = t / dur

    # Proximity bell envelope peaking near mid-flight
    peak_u = rng.uniform(0.44, 0.56)
    env = np.exp(-0.5 * ((u - peak_u) / 0.21) ** 2)
    env *= np.sin(np.pi * u) ** 0.55

    # Doppler-like spectral arc: climbs subtly on approach, drops smoothly passing listener
    f_high = rng.uniform(1350.0, 1750.0)
    f_low = rng.uniform(420.0, 560.0)
    doppler = 0.5 - 0.5 * np.tanh(4.2 * (u - peak_u))
    # Slight upward lift right before apex
    approach = 0.18 * np.exp(-0.5 * ((u - peak_u * 0.72) / 0.14) ** 2)
    fc = f_low + (f_high - f_low) * np.clip(doppler + approach, 0.0, 1.0)

    # Subtle aerodynamic flat-card flutter (15-22 Hz)
    flutter_hz = rng.uniform(15.0, 22.0) * (0.85 + 0.30 * doppler)
    flutter = 0.80 + 0.20 * np.sin(2.0 * np.pi * np.cumsum(flutter_hz) / SR + rng.uniform(0.0, 2.0 * math.pi))

    w = _colored_noise(rng, n, alpha=0.95)
    whoosh = _sweep_bp(w, fc, Q=2.2, n_bands=18)
    low_air = _biquad(w, "bp", rng.uniform(175.0, 245.0), Q=1.1)

    y = (0.85 * whoosh * flutter + 0.24 * low_air) * env
    y = _biquad(y, "lp", 4800.0, Q=0.707)
    return _finalize(y, target_peak=0.78, fade_in=0.015, fade_out=0.030, hp_hz=70.0)


def stick(rng):
    """Sticker slapped onto a pegboard (flat, slightly hollow slap)."""
    rng = _rng(rng)
    dur = rng.uniform(0.13, 0.17)
    n = _n(dur)
    t = _t(n)

    # Thin hollow perforated hardboard/pegboard panel thump
    panel = _modal_bank(
        n,
        [rng.uniform(195.0, 235.0), rng.uniform(375.0, 445.0), rng.uniform(660.0, 780.0)],
        [0.85, 0.62, 0.32],
        [0.036, 0.024, 0.015],
        rng=rng,
        attack=0.0007,
        pitch_drop=0.09,
        pitch_tau=0.006,
    )
    # Flat vinyl/paper adhesive slap transient
    snap = rng.standard_normal(n) * np.exp(-t / rng.uniform(0.005, 0.008))
    snap = _biquad_chain(
        snap,
        [
            ("hp", 550.0, 0.707),
            ("peak", rng.uniform(1900.0, 2700.0), 1.3, 5.0),
            ("lp", 6400.0, 0.707),
        ],
    )
    mx = float(np.max(np.abs(snap)))
    if mx > 1e-9:
        snap /= mx

    y = 0.78 * panel + 0.85 * snap
    return _finalize(y, target_peak=0.85, fade_in=0.0008, fade_out=0.014, hp_hz=55.0)


def pop(rng):
    """Sticker pops out of a frame (light cork-like pop)."""
    rng = _rng(rng)
    dur = rng.uniform(0.095, 0.135)
    n = _n(dur)
    t = _t(n)

    # Cork/cavity pop: upward-sweeping Helmholtz air-burst as aperture opens
    f_start = rng.uniform(220.0, 275.0)
    f_end = rng.uniform(680.0, 860.0)
    tau = rng.uniform(0.010, 0.016)
    f_inst = f_end - (f_end - f_start) * np.exp(-t / tau)
    phase = 2.0 * np.pi * np.cumsum(f_inst) / SR

    body = np.sin(phase) * (1.0 - np.exp(-t / 0.0012)) * np.exp(-t / rng.uniform(0.015, 0.022))
    # Subtle second overtone gives woody hollowness instead of pure sine bloop
    body += 0.24 * np.sin(2.12 * phase + 0.4) * np.exp(-t / 0.009)

    # Tiny unsealing air-lip puff at onset
    puff = _biquad(rng.standard_normal(n) * np.exp(-t / 0.0032), "bp", rng.uniform(1600.0, 2400.0), Q=1.4)
    mx = float(np.max(np.abs(puff)))
    if mx > 1e-9:
        puff /= mx

    y = 0.90 * body + 0.34 * puff
    return _finalize(y, target_peak=0.84, fade_in=0.0006, fade_out=0.014, hp_hz=75.0)


def register(rng):
    """Old brass cash register: key press, drawer, and its bell (ka-ching), ~0.9 s."""
    rng = _rng(rng)
    dur = rng.uniform(0.90, 0.98)
    n = _n(dur)
    y = np.zeros(n, dtype=np.float64)

    # Stage 1: Heavy brass key press & internal mechanical linkage (0.01..0.14 s)
    t_key = 0.010
    key_clack = _modal_bank(
        _n(0.06),
        [620 * rng.uniform(0.94, 1.06), 1380, 2650, 4400],
        [0.65, 0.85, 0.62, 0.35],
        [0.020, 0.014, 0.009, 0.005],
        rng=rng,
        attack=0.0003,
    )
    _mix_at(y, key_clack, t_key, 0.78)
    # 3 rapid internal gear/ratchet ticks
    for k in range(3):
        tk = t_key + 0.032 + k * rng.uniform(0.022, 0.032)
        rt = _modal_bank(
            _n(0.03),
            [1800 * rng.uniform(0.9, 1.1), 3800 * rng.uniform(0.9, 1.1)],
            [0.45, 0.35],
            [0.008, 0.005],
            rng=rng,
            attack=0.0002,
        )
        _mix_at(y, rt, tk, 0.42 * rng.uniform(0.75, 1.15))

    # Stage 2: Drawer springs open on brass rollers + slight coin tray jingle (0.14..0.32 s)
    t_dr = rng.uniform(0.14, 0.165)
    dr_dur = rng.uniform(0.14, 0.17)
    nd = _n(dr_dur)
    td = _t(nd)
    # Mechanical spring latch release
    latch = _wood_impact(rng, 0.09, base_f=rng.uniform(220.0, 275.0), bright=0.85, hollow=0.65, attack_ms=0.4)
    _mix_at(y, latch, t_dr, 0.72)

    # Sliding drawer noise through brass/wood box resonance
    slide = _biquad(_colored_noise(rng, nd, alpha=0.85), "bp", 1150.0, Q=0.9)
    slide *= np.sin(np.pi * td / dr_dur) ** 0.7
    box_ir = _body_ir(
        rng,
        [(260.0, 0.45, 0.028), (580.0, 0.38, 0.020), (1450.0, 0.30, 0.014)],
        dur=0.040,
        noise_amt=0.12,
        direct=0.45,
    )
    _mix_at(y, _convolve_fft(slide, box_ir, trim=True), t_dr + 0.008, 0.55)

    # Drawer hits wooden stop
    stop_hit = _wood_impact(rng, 0.11, base_f=rng.uniform(165.0, 210.0), bright=0.55, hollow=0.75, attack_ms=0.8)
    _mix_at(y, stop_hit, t_dr + dr_dur - 0.015, 0.65)

    # Subtle metallic coin-tray jingle as drawer stops
    for k in range(5):
        tc = t_dr + rng.uniform(0.04, dr_dur + 0.03)
        fc = rng.uniform(3600.0, 6800.0)
        coin = _modal_bank(
            _n(0.065),
            [fc, fc * 1.48],
            [0.32, 0.20],
            [0.032, 0.018],
            rng=rng,
            attack=0.0002,
        )
        _mix_at(y, coin, tc, rng.uniform(0.18, 0.34))

    # Stage 3: Iconic bright brass register bell ("ching!")
    t_bell = t_dr + rng.uniform(0.055, 0.085)
    f_bell = rng.uniform(2380.0, 2640.0)
    bell = _bell_strike(
        rng,
        dur - t_bell,
        f0=f_bell,
        ratios=[0.502, 1.0, 2.01, 2.77, 3.92, 5.26],
        amps=[0.16, 0.98, 0.58, 0.36, 0.22, 0.11],
        decays=[0.36, 0.38, 0.24, 0.14, 0.08, 0.04],
        doublet_hz=rng.uniform(3.2, 5.2),
        strike_amt=0.42,
    )
    _mix_at(y, bell, t_bell, 0.92)

    return _finalize(y, target_peak=0.90, fade_in=0.001, fade_out=0.035, hp_hz=45.0)


def letter(rng):
    """Huge heavy letter drops onto a ledge (deep wooden thud + little dust rattle)."""
    rng = _rng(rng)
    dur = rng.uniform(0.56, 0.68)
    n = _n(dur)
    y = np.zeros(n, dtype=np.float64)

    # 1. Deep weighty wooden sculptural impact
    t0 = 0.006
    deep = _modal_bank(
        _n(0.38),
        [
            rng.uniform(48.0, 58.0),
            rng.uniform(82.0, 98.0),
            rng.uniform(135.0, 158.0),
            rng.uniform(225.0, 265.0),
        ],
        [1.0, 0.80, 0.52, 0.30],
        [0.145, 0.095, 0.062, 0.038],
        rng=rng,
        attack=0.0022,
        pitch_drop=0.11,
        pitch_tau=0.016,
    )
    knock = _wood_impact(rng, 0.22, base_f=rng.uniform(240.0, 295.0), bright=0.62, hollow=0.72, attack_ms=0.9)
    _mix_at(y, deep, t0, 1.0)
    _mix_at(y, knock, t0, 0.72)

    # 2. Heavy seating micro-bounce 42-68 ms later
    t_set = t0 + rng.uniform(0.042, 0.068)
    settle = _wood_impact(rng, 0.14, base_f=rng.uniform(180.0, 230.0), bright=0.35, hollow=0.65, attack_ms=1.6)
    _mix_at(y, settle, t_set, 0.34)

    # 3. Little dust / plaster-grit sprinkle rattle (0.04..0.38 s)
    nd = _n(0.36)
    imp = np.zeros(nd, dtype=np.float64)
    n_grains = int(rng.integers(12, 20))
    g_u = rng.uniform(0.0, 1.0, size=n_grains) ** 1.35
    g_idx = np.clip((g_u * (nd - 2)).astype(np.int64), 1, nd - 2)
    g_amp = np.exp(-g_u * 2.4) * rng.uniform(0.35, 1.25, size=n_grains) * rng.choice([-1.0, 1.0], size=n_grains)
    np.add.at(imp, g_idx, g_amp)
    dust = _biquad_chain(imp, [("hp", 1800.0, 0.707), ("bp", 3800.0, 1.1)])
    mx = float(np.max(np.abs(dust)))
    if mx > 1e-9:
        _mix_at(y, dust / mx, t0 + 0.040, 0.16)

    return _finalize(y, target_peak=0.92, fade_in=0.001, fade_out=0.035, hp_hz=22.0)


def trolley(rng, dur=1.0):
    """Magnifying glass on a brass stand wheeled over parquet for dur s."""
    rng = _rng(rng)
    dur = float(max(dur, 0.25))
    n = _n(dur)
    t = _t(n)
    u = t / dur
    y = np.zeros(n, dtype=np.float64)

    # Smooth rolling velocity curve (starts rolling, cruises, eases slightly)
    env = (1.0 - np.exp(-t / min(0.09, dur * 0.25))) * (1.0 - 0.35 * (np.maximum(u - 0.78, 0.0) / 0.22) ** 1.5)

    # 1. Continuous caster-on-parquet wooden floorboard rumble
    w = _colored_noise(rng, n, alpha=1.4)
    rumble = _biquad_chain(
        w,
        [
            ("hp", 65.0, 0.707),
            ("peak", rng.uniform(135.0, 175.0), 1.4, 5.0),
            ("lp", 520.0, 0.75),
        ],
    )
    # Subtle wheel eccentricity modulation (5-9 Hz)
    w_rot = 0.80 + 0.20 * np.sin(2.0 * np.pi * rng.uniform(5.5, 8.5) * t + rng.uniform(0.0, 2.0 * math.pi))
    y += 0.68 * rumble * w_rot * env

    # 2. Parquet board seam double-ticks (front caster, then rear caster ~45 ms later)
    seam_step = rng.uniform(0.16, 0.23)
    t_s = rng.uniform(0.06, 0.14)
    while t_s < dur - 0.08:
        for wheel_idx in range(2):
            tw = t_s + (0.0 if wheel_idx == 0 else rng.uniform(0.038, 0.058))
            if tw >= dur - 0.04:
                break
            tap = _wood_impact(
                rng,
                0.055,
                base_f=rng.uniform(210.0, 285.0),
                bright=0.35,
                hollow=0.55,
                attack_ms=1.0,
            )
            _mix_at(y, tap, tw, rng.uniform(0.24, 0.38))
            # Slight brass stand micro-rattle triggered by the parquet seam
            rattle = _modal_bank(
                _n(0.065),
                [rng.uniform(1380.0, 1620.0), rng.uniform(2550.0, 3050.0), rng.uniform(4100.0, 4800.0)],
                [0.24, 0.20, 0.12],
                [0.028, 0.020, 0.012],
                rng=rng,
                attack=0.0008,
            )
            _mix_at(y, rattle, tw + 0.002, rng.uniform(0.14, 0.26))
        t_s += seam_step * rng.uniform(0.85, 1.18)

    # 3. Delicate continuous brass caster bearing chatter
    chatter = _biquad(rng.standard_normal(n), "bp", rng.uniform(2100.0, 2800.0), Q=2.4)
    c_mod = 0.5 + 0.5 * np.sin(2.0 * np.pi * rng.uniform(14.0, 22.0) * t)
    y += 0.075 * chatter * c_mod * env

    return _finalize(y, target_peak=0.78, fade_in=0.018, fade_out=0.030, hp_hz=35.0)


def clunk(rng):
    """Trolley stops and settles."""
    rng = _rng(rng)
    dur = rng.uniform(0.28, 0.36)
    n = _n(dur)
    y = np.zeros(n, dtype=np.float64)

    # Solid caster-stop wooden floorboard thump
    stop_w = _wood_impact(rng, 0.17, base_f=rng.uniform(125.0, 165.0), bright=0.45, hollow=0.68, attack_ms=1.1)
    _mix_at(y, stop_w, 0.005, 0.95)

    # Brass stand stem muted hollow metallic settle
    brass = _modal_bank(
        _n(0.20),
        [rng.uniform(580.0, 680.0), rng.uniform(1280.0, 1480.0), rng.uniform(2380.0, 2760.0)],
        [0.42, 0.36, 0.20],
        [0.085, 0.058, 0.032],
        rng=rng,
        attack=0.0008,
    )
    _mix_at(y, brass, 0.006, 0.65)

    # Tiny rock-back settle click 58-88 ms later
    t2 = rng.uniform(0.058, 0.088)
    rock = _wood_impact(rng, 0.09, base_f=rng.uniform(180.0, 240.0), bright=0.32, hollow=0.45, attack_ms=1.2)
    b2 = _modal_bank(_n(0.09), [1350.0, 2600.0], [0.22, 0.14], [0.036, 0.020], rng=rng, attack=0.0006)
    _mix_at(y, rock, t2, 0.38)
    _mix_at(y, b2, t2 + 0.003, 0.30)

    return _finalize(y, target_peak=0.84, fade_in=0.001, fade_out=0.022, hp_hz=35.0)


def chip(rng, v=0.7):
    """Clay poker chip drops onto a brass scale pan or other chips (ceramic click + brass shimmer)."""
    rng = _rng(rng)
    v = float(min(max(v, 0.0), 1.0))
    dur = rng.uniform(0.24, 0.32)
    n = _n(dur)
    y = np.zeros(n, dtype=np.float64)

    def _ceramic_click(scale_f):
        nc = _n(0.055)
        tc = _t(nc)
        # Circular ceramic/clay disc inharmonic modes
        ratios = [1.0, 1.58, 2.13, 2.89, 3.62]
        freqs = [scale_f * r * rng.uniform(0.98, 1.02) for r in ratios]
        amps = [0.75, 0.90, 0.62, 0.42, 0.24]
        decays = [0.020, 0.015, 0.011, 0.008, 0.005]
        c = _modal_bank(nc, freqs, amps, decays, rng=rng, attack=0.00018)
        imp = _biquad(rng.standard_normal(nc) * np.exp(-tc / 0.0009), "bp", min(scale_f * 1.9, 9500.0), Q=1.2)
        mx = float(np.max(np.abs(imp)))
        if mx > 1e-9:
            c += 0.65 * (imp / mx)
        return c

    f_chip = rng.uniform(2550.0, 3050.0)
    _mix_at(y, _ceramic_click(f_chip), 0.003, 1.0)

    # Secondary tiny settle-bounce of chip edge (24-46 ms later)
    if v > 0.22:
        t_b = 0.003 + rng.uniform(0.024, 0.046)
        _mix_at(y, _ceramic_click(f_chip * rng.uniform(0.97, 1.04)), t_b, 0.30 + 0.26 * v)

    # Delicate brass scale pan shimmer underneath
    pan = _bell_strike(
        rng,
        dur,
        f0=rng.uniform(1120.0, 1340.0),
        ratios=[1.0, 1.66, 2.68, 3.95, 5.25],
        amps=[0.28, 0.32, 0.24, 0.16, 0.09],
        decays=[0.18, 0.14, 0.10, 0.065, 0.038],
        doublet_hz=rng.uniform(4.5, 7.5),
        strike_amt=0.12,
    )
    _mix_at(y, pan, 0.003, 0.42 + 0.22 * v)

    target = 0.26 + 0.62 * (v ** 0.85)
    return _finalize(y, target_peak=target, fade_in=0.0005, fade_out=0.022, hp_hz=110.0)


def tape(rng):
    """Strip of vinyl barrier tape pulled and slapped across a frame (ripping stretch then slap)."""
    rng = _rng(rng)
    dur = rng.uniform(0.44, 0.52)
    n = _n(dur)
    y = np.zeros(n, dtype=np.float64)

    # 1. Ripping vinyl stretch off roll (0.01..0.28 s)
    t_pull = rng.uniform(0.24, 0.28)
    npull = _n(t_pull)
    tp = _t(npull)
    up = tp / t_pull

    # Plastic adhesive micro-rip ticks + taut vinyl resonant whine
    rip_imp = np.zeros(npull, dtype=np.float64)
    n_rips = int(rng.integers(45, 70))
    r_idx = np.clip((rng.uniform(0.03, 0.97, size=n_rips) * (npull - 2)).astype(np.int64), 1, npull - 2)
    r_amp = rng.uniform(0.4, 1.2, size=n_rips) * rng.choice([-1.0, 1.0], size=n_rips)
    np.add.at(rip_imp, r_idx, r_amp)

    fc_rip = rng.uniform(1550.0, 1950.0) * (1.0 + 0.85 * (up ** 0.9))
    vinyl_rip = _sweep_bp(rip_imp + 0.30 * _colored_noise(rng, npull, alpha=0.5), fc_rip, Q=2.8, n_bands=14)
    p_env = (1.0 - np.exp(-tp / 0.014)) * (1.0 - np.maximum(up - 0.88, 0.0) / 0.12)
    _mix_at(y, vinyl_rip * np.maximum(p_env, 0.0), 0.008, 0.72)

    # 2. Taut vinyl slap onto wooden frame (after brief 25 ms swing)
    t_slap = 0.008 + t_pull + rng.uniform(0.022, 0.036)
    ns = _n(0.15)
    ts = _t(ns)
    # Taut plastic membrane snap + flat slap noise
    v_snap = rng.standard_normal(ns) * np.exp(-ts / 0.0075)
    v_snap = _biquad_chain(v_snap, [("hp", 500.0, 0.707), ("peak", 2100.0, 1.3, 4.5), ("lp", 6500.0, 0.707)])
    mx = float(np.max(np.abs(v_snap)))
    if mx > 1e-9:
        v_snap /= mx

    v_twang = _modal_bank(
        ns,
        [rng.uniform(270.0, 340.0), rng.uniform(540.0, 680.0)],
        [0.52, 0.28],
        [0.018, 0.011],
        rng=rng,
        attack=0.0006,
        pitch_drop=0.14,
        pitch_tau=0.006,
    )
    frame_back = _wood_impact(rng, 0.12, base_f=rng.uniform(190.0, 235.0), bright=0.35, hollow=0.50, attack_ms=1.0)
    _mix_at(y, 0.88 * v_snap + 0.55 * v_twang, t_slap, 0.96)
    _mix_at(y, frame_back, t_slap, 0.55 * 0.96)

    return _finalize(y, target_peak=0.86, fade_in=0.002, fade_out=0.018, hp_hz=45.0)


def tone(rng, dur=5.0):
    """Room tone of an empty museum for dur s: quiet air, far ventilation hum, no hiss wall."""
    rng = _rng(rng)
    dur = float(max(dur, 0.15))
    n = _n(dur)
    t = _t(n)

    # Dark, natural air body (steeply rolled off above ~450 Hz — zero hiss wall)
    air = _colored_noise(rng, n, alpha=1.75)
    air = _biquad_chain(
        air,
        [
            ("hp", 34.0, 0.707),
            ("peak", rng.uniform(95.0, 130.0), 1.1, 3.5),
            ("lp", 420.0, 0.707),
            ("lp", 950.0, 0.707),
        ],
    )
    # Barely audible warm mid-air presence so it feels like an open room, not muffled underwater
    mid_air = _biquad(_colored_noise(rng, n, alpha=1.5), "bp", 680.0, Q=0.85)
    air_mix = 0.92 * air + 0.08 * mid_air

    # Far HVAC ventilation hum with slow organic air-duct drift
    f_hvac = rng.uniform(48.5, 51.5)
    drift = 0.75 + 0.25 * np.sin(2.0 * np.pi * rng.uniform(0.14, 0.28) * t + rng.uniform(0.0, 2.0 * math.pi))
    drift2 = 0.80 + 0.20 * np.sin(2.0 * np.pi * rng.uniform(0.09, 0.19) * t + rng.uniform(0.0, 2.0 * math.pi))
    hum = (
        0.55 * np.sin(2.0 * np.pi * f_hvac * t + rng.uniform(0.0, 2.0 * math.pi)) * drift
        + 0.32 * np.sin(2.0 * np.pi * (2.0 * f_hvac * 1.003) * t + rng.uniform(0.0, 2.0 * math.pi)) * drift2
        + 0.14 * np.sin(2.0 * np.pi * (3.0 * f_hvac * 0.998) * t + rng.uniform(0.0, 2.0 * math.pi)) * drift
    )
    # Normalize air_mix and blend gentle far hum
    std_air = float(np.std(air_mix))
    if std_air > 1e-12:
        air_mix /= std_air
    y = 0.84 * air_mix + 0.26 * hum

    fade_s = min(0.15, dur * 0.22)
    return _finalize(y, target_peak=0.45, fade_in=fade_s, fade_out=fade_s, hp_hz=26.0)


# ---------------------------------------------------------------------------
# Mix metadata & registry
# ---------------------------------------------------------------------------

GAIN = {
    "switch": -10.5,
    "creak": -15.5,
    "swish": -17.5,
    "stamp": -12.5,
    "unhook": -10.0,
    "rope_drop": -10.5,
    "walk": -16.0,
    "hang": -7.5,
    "lamp": -14.0,
    "card": -13.5,
    "tick": -19.0,
    "ding": -8.0,
    "fall": -13.5,
    "crash": -4.5,
    "clack": -9.5,
    "cloth": -16.5,
    "thump": -14.0,
    "twang": -12.0,
    "slack": -13.5,
    "zip": -18.0,
    "powerdown": -10.0,
    "curtain": -11.0,
    "shutter": -12.0,
    "peel": -16.0,
    "fly": -17.5,
    "stick": -12.5,
    "pop": -13.0,
    "register": -6.5,
    "letter": -5.5,
    "trolley": -17.0,
    "clunk": -11.5,
    "chip": -12.5,
    "tape": -11.0,
    "tone": -34.0,
}

SEND = {
    "switch": 0.24,
    "creak": 0.24,
    "swish": 0.16,
    "stamp": 0.20,
    "unhook": 0.34,
    "rope_drop": 0.32,
    "walk": 0.30,
    "hang": 0.36,
    "lamp": 0.20,
    "card": 0.18,
    "tick": 0.10,
    "ding": 0.45,
    "fall": 0.30,
    "crash": 0.55,
    "clack": 0.38,
    "cloth": 0.22,
    "thump": 0.28,
    "twang": 0.32,
    "slack": 0.28,
    "zip": 0.16,
    "powerdown": 0.42,
    "curtain": 0.38,
    "shutter": 0.15,
    "peel": 0.14,
    "fly": 0.36,
    "stick": 0.18,
    "pop": 0.18,
    "register": 0.46,
    "letter": 0.48,
    "trolley": 0.28,
    "clunk": 0.32,
    "chip": 0.34,
    "tape": 0.22,
    "tone": 0.00,
}

SOUNDS = {
    "switch": switch,
    "creak": creak,
    "swish": swish,
    "stamp": stamp,
    "unhook": unhook,
    "rope_drop": rope_drop,
    "walk": walk,
    "hang": hang,
    "lamp": lamp,
    "card": card,
    "tick": tick,
    "ding": ding,
    "fall": fall,
    "crash": crash,
    "clack": clack,
    "cloth": cloth,
    "thump": thump,
    "twang": twang,
    "slack": slack,
    "zip": zip,
    "powerdown": powerdown,
    "curtain": curtain,
    "shutter": shutter,
    "peel": peel,
    "fly": fly,
    "stick": stick,
    "pop": pop,
    "register": register,
    "letter": letter,
    "trolley": trolley,
    "clunk": clunk,
    "chip": chip,
    "tape": tape,
    "tone": tone,
}
