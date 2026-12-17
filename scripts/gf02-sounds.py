"""Render the Fairway Club shot layers with NumPy + SoundFile. Sources in artifacts/gf00/sources.csv."""
from pathlib import Path
import numpy as np
import soundfile as sf

sr = 48000
rng = np.random.default_rng(2846)
out = Path('public/audio/gf02')
out.mkdir(parents=True, exist_ok=True)


def begin(seconds):
    global t, x
    t = np.arange(round(sr*seconds))/sr
    x = np.zeros_like(t)


def env(at, decay, attack=.002):
    u = (t-at).clip(0)
    return (1-np.exp(-u/attack))*np.exp(-u/decay)


def add_tone(freq, amp):
    x[:] += np.sin(2*np.pi*np.cumsum(freq+0*t)/sr)*amp


def band(lo, hi):
    f = np.fft.rfftfreq(len(t), 1/sr)
    y = np.fft.irfft(np.fft.rfft(rng.normal(size=len(t))) *
                     np.exp(-(f/hi)**4)*(1-np.exp(-(f/lo)**4)), n=len(t))
    return y/y.std()


def sample(n, peak, speed=1):
    path, = Path('artifacts/gf00/CC0').glob(f'{n}_*-hq.mp3')
    data, rate = sf.read(path, always_2d=True)
    y = data.mean(axis=1)
    y -= y.mean()
    pos = (t-peak)*speed*rate + np.argmax(abs(y))
    return np.interp(pos, np.arange(len(y)), y, left=0, right=0)/max(abs(y))


def save(name, peak=.8, room=.07):
    y = x.copy()
    for i in range(24):
        delay = round(sr*(.014+.006*i+rng.uniform(0,.004)))
        y[delay:] += x[:-delay]*room*np.exp(-i/10)*rng.choice([-1,1])
    y = np.tanh(1.6*y/max(abs(y)))
    y *= peak/max(abs(y))
    y[:24] *= np.linspace(0,1,24)
    y[-1200:] *= np.linspace(1,0,1200)
    sf.write(out/(name+'.wav'), y, sr, subtype='PCM_16')


# A picked glass attack followed by a fast upward flourish and a wide, decaying fifth.
begin(.87)
x += sample(614832,.002,1.065)*env(0,.115,.0002)
add_tone(1320-620*np.exp(-t/.011), .56*env(0,.095,.0006))
for i,hz in enumerate([1318.51,1975.53,2637.02,3322.44]):
    u = (t-.024*i).clip(0)
    add_tone(hz*(1+.094*np.exp(-u/.009)), .31*env(.024*i,.115,.003))
    add_tone(hz*1.003, .12*env(.03+.024*i,.185,.017))
x += .23*band(4200,9800)*env(.018,.082,.013)
x += .52*sample(562196,.10,.76)*env(.094,.18)
for i, hz in enumerate([1975.5,2637,3322]):
    add_tone(hz, .17*env(.098+.037*i,.092,.003))
save('perfect',.74,.14)

# Air trails have a quick peak and no sustained oscillator.
begin(.36)
x += .68*sample(802451,.215,.94)
for i in range(13):
    u=i/12
    f=340+2650*np.exp(-((u-.78)/.24)**2)
    x += band(f*.5,f*1.65)*(.08+.64*u**2)*np.exp(-((t-.028-.215*u)/.046)**2)
add_tone(460+420*np.sin(11*t), .23*np.exp(-((t-.202)/.055)**2))
save('swing',.8,.04)

begin(1.36)
x += band(300,2300)*np.sin(np.pi*t/1.36)**2*(.58+.2*np.sin(t*14))
x += band(1450,4800)*np.exp(-((t-.96)/.23)**2)*.22
save('lift',.65)

# Real club transients, a short descending body, and a small puff of air off the ball.
for name, take, speed, base, edge, decay in [
    ('driver',618278,.93,145,1890,.061), ('wood',618278,1.14,192,1220,.053),
    ('iron',593483,.86,258,2930,.041), ('wedge',618276,1.16,352,2340,.028),
    ('putter',512505,1.08,510,1520,.021)]:
    begin(.55 if name!='putter' else .26)
    x += sample(take,.003,speed)*2.2*env(0,.09,.0003)
    if name=='driver':
        x += .61*sample(593483,.005,.77)*env(0,.074,.0005)
    add_tone(base*(.7+1.85*np.exp(-t/.011)),1.19*env(0,decay,.0005))
    add_tone(base*1.8*(1+.78*np.exp(-t/.007)),.62*env(0,.024,.0004))
    add_tone(edge,.21*env(0,decay*.65,.0007))
    x += .85*band(1250,8500)*env(0,.007,.0003)
    if name!='putter':
        x += .46*band(130,680)*env(.002,decay,.003)
        x += .22*band(700,4400)*env(.019,.086,.035)
    save(name,.85,.11 if name!='putter' else .035)

# Accelerating ripples only during the approach to a special shot.
begin(1.25)
u=t/1.25
pulses=(.5+.5*np.cos(2*np.pi*(6*u+8*u*u)))**2
x += (.12+.34*u)*band(250,1500)*(.16+.84*pulses)*u
for mult in (1,1.5,2.01):
    add_tone(mult*(245+885*u**2+120*pulses), .39*pulses*u)
x += band(1900,6700)*.34*u**4
save('charge',.7,.08)

# Arcing whistle just before a charged swing. It resolves before the impact.
begin(.39)
u=t/.39
pitch=780+1480*np.exp(-((u-.49)/.24)**2)-285*u
for ratio, strength in [(1,.9),(1.5,.18),(2.015,.16)]:
    add_tone(ratio*pitch*(1+.026*np.sin(83*t)),strength*np.sin(np.pi*u)**2.4)
x += .35*band(2100,5700)*np.sin(np.pi*u)**2
save('whistle',.75,.1)

begin(.78)
x += .96*sample(336006,.012,.81)*env(0,.18)
x += .64*band(95,1100)*env(.002,.14)
add_tone(62+225*np.exp(-t/.052),1.22*env(0,.11))
x += .31*band(1800,7200)*env(.016,.115,.012)
save('launch',.8,.14)

begin(1.28)
x += 1.5*sample(336006,.008,.58)*env(0,.35,.0005)
x += band(70,520)*env(.003,.27)+.68*band(600,4700)*env(0,.083)
add_tone(48+167*np.exp(-t/.08),1.15*env(0,.18))
for i in range(15):
    x += .4*band(1200,7100)*env(rng.uniform(.08,.56),.024)
save('landing',.84,.16)
