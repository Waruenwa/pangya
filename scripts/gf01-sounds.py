"""GF01 auditions. Run with Python 3, NumPy and SoundFile from the repo root.
CC0 recording credits and URLs are in artifacts/gf00/sources.csv.
"""
import wave
from pathlib import Path
import numpy as np
import soundfile as sf

rate = 48000
rng = np.random.default_rng(4614)
out = Path('public/audio/gf01')
out.mkdir(parents=True, exist_ok=True)


def make(seconds):
    global t, signal
    t = np.arange(round(seconds*rate))/rate
    signal = np.zeros((len(t), 2))


def add(y, pan=0):
    signal[:] += y[:, None] * np.sqrt([1-pan, 1+pan])


def recording(identifier, level, speed=1, peak_at=.003, decay=.14, pan=0):
    path, = Path('artifacts/gf00/CC0').glob(f'{identifier}_*-hq.mp3')
    data, sr = sf.read(path, always_2d=True)
    mono = data.mean(axis=1)
    # Align the actual transient, removing microphone lead-in from the preview.
    pos = np.argmax(abs(mono)) + (t-peak_at)*speed*sr
    y = np.interp(pos, np.arange(len(mono)), mono, left=0, right=0)
    env = np.minimum(t/.0005, 1)*np.exp(-np.maximum(t-peak_at, 0)/decay)
    add(level*y*env/np.max(abs(mono)), pan)


def noise(lo, hi):
    freq = np.fft.rfftfreq(len(t), 1/rate)
    x = np.fft.rfft(rng.normal(size=len(t)))
    y = np.fft.irfft(x * np.exp(-(freq/hi)**4) * (1-np.exp(-(freq/lo)**4)), n=len(t))
    return y/y.std()


def note(at, hz, level, decay, pan=0, attack=.001, bend=0):
    u = np.maximum(0,t-at)
    phase = hz*u + bend*.016*(1-np.exp(-u/.016))
    add(level*np.sin(2*np.pi*phase)*(1-np.exp(-u/attack))*np.exp(-u/decay),pan)


def save(name, peak=.76, stereo=False, wet=.13):
    # Short diffuse stereo reflections with unequal left and right paths.
    y = signal.copy()
    for i in range(24):
        d = int((.014 + i*.007 + rng.uniform(0,.005))*rate)
        y[d:] += wet*np.exp(-i/9)*signal[:-d,::-1]*rng.choice([-1,1],2)
    if not stereo:
        y = y.mean(axis=1)
    y = np.tanh(.92*y/np.max(abs(y)))
    y *= peak/np.max(abs(y))
    if name.startswith('perfect-'):
        # Match the energy of the first 200 ms across the three auditions.
        y *= min(1, .13/np.sqrt(np.mean(y[:rate//5]**2)))
    y[-960:] *= np.linspace(1,0,960).reshape((-1,)+(1,)*(y.ndim-1))
    with wave.open(str(out/(name+'.wav')), 'wb') as w:
        w.setparams((y.ndim,2,rate,0,'NONE','NONE'))
        w.writeframes((y*32767).astype('<i2').tobytes())


# Ping, chord voicing, scattered upper partials, then a soft detuned tail.
for name, root, chord, sparkle, length, decay in [
    ('perfect-a', 1174.66,[.5,.75,1.25,1.5],[1.5,2,2.5],.72,.095),
    ('perfect-b', 1567.98,[.375,.5,.625,.9375],[1.25,1.875,1.5,2,2.5,3],1.12,.17),
    ('perfect-c', 987.77,[.25,.5,.75,1.125,1.5],[1.5,2.25,2.5,3],.98,.13)]:
    make(length)
    if name=='perfect-a':
        recording(614832,1.1,2*root/2469,decay=.08)
    elif name=='perfect-b':
        recording(614833,.68,3*root/5460,decay=.09)
        recording(562196,.53,2*root/3468,.046,.24,.28)
    else:
        recording(614832,.94,2*root/2469,decay=.13)
        recording(562196,.32,3*root/3468,.095,.18,-.35)
    for ratio, amp in [(1,1),(2.01,.22),(2.76,.095),(4.13,.06),(5.36,.025)]:
        note(0,root*ratio,amp,decay/ratio**.57,bend=92*ratio)
    add(noise(3100,8900)*np.exp(-t/.006)*.085)
    for i, ratio in enumerate(chord):
        at=.013+i*(.023 if name=='perfect-a' else .009)
        note(at,root*ratio,.29,decay,(-1)**i*.36,.004,16)
        note(at+.05,root*ratio*1.004,.125,decay*1.55,(-1)**(i+1)*.62,.04)
    for i, ratio in enumerate(sparkle):
        note(.072+i*.043,root*ratio,.25/(1+i*.24),decay*.62,(-1)**i*.7,.001,75)
    if name=='perfect-c':
        note(0,196,.72,.084,bend=290)
        note(.032,739.99,.46,.18,.1,.024,240)
    add(noise(3600,8000)*.016*np.exp(-t/(decay*1.4))*(1-np.exp(-t/.05)))
    save(name,.54,True,.18 if name!='perfect-a' else .11)

make(.32)
recording(802451,1.9,1.15,.18,.052)
for i in range(11):
    u=t-(.065+i*.019)
    freq=315+1680*np.exp(-((i-7)/3)**2)
    add(noise(freq*.46,freq*1.9)*np.exp(-(u/.039)**2-((i-7)/4)**2),.1*i-.55)
add(np.sin(2*np.pi*(390*t-380*t*t))*.37*np.exp(-((t-.19)/.057)**2))
save('swing',.52,True,.04)

# Modal club-head ring, downward body resonance, ball snap and turf brush.
for name,body,metal,ring,brush,level in [
    ('driver',139,2230,.087,.04,.83),('wood',211,1520,.043,.075,.79),
    ('iron',370,3170,.065,.16,.76),('wedge',470,2350,.029,.34,.68),
    ('putter',615,1670,.022,.008,.49)]:
    make(.48 if name!='putter' else .22)
    soft=name=='putter'
    sample, speed = {'driver':(618278,1), 'wood':(618278,.86),
                     'iron':(593483,.93), 'wedge':(618276,1.05),
                     'putter':(512505,1)}[name]
    recording(sample,2.5,speed,decay=.055 if soft else .12)
    if name=='driver':
        recording(593483,.82,.83,decay=.05)
    note(0,body,1,.023 if soft else .043,bend=body*.74)
    note(.001,body*1.85,.5,.021,bend=body*1.4)
    for ratio,amp in [(1,.48),(1.37,.24),(2.17,.16)]:
        note(.0003,metal*ratio,amp,ring/ratio,attack=.0003,bend=100)
    add(noise(940,8300)*(.23 if soft else .7)*np.exp(-t/.007))
    add(noise(150,1300)*(.09 if soft else .38)*np.exp(-t/.022))
    add(noise(420,5700)*brush*np.exp(-((t-.027)/.023)**2))
    save(name,level,wet=.04 if soft else .095)
