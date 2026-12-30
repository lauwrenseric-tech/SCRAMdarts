import numpy as np
from scipy.signal import butter,sosfilt,fftconvolve,resample_poly
import pyloudnorm as pyln
from pedalboard import Pedalboard,HighpassFilter,PeakFilter,HighShelfFilter,LowShelfFilter,Compressor,Limiter
SR=24000
def arena(rt,seed=7):
    r=np.random.RandomState(seed); n=int(rt*SR); t=np.arange(n)/SR
    x=r.randn(n)*10**(-3*t/rt); x=sosfilt(butter(2,[220,4200],'band',fs=SR,output='sos'),x)
    x*=np.clip(t/.05,0,1); x/=np.sqrt((x**2).sum())
    for ms,g in((37,.5),(61,.38),(97,.3),(143,.22)): x[int(ms*SR/1000)]+=g*.6
    return x
FX={ # body dB, presence dB, air dB, comp threshold/ratio, grit, echo level, echo time, loudness
 'calm': (1.5,1.5,1,-20,2.0,0,.05,.5,-18),
 'loud': (1,3,2,-24,3.0,.25,.10,.8,-15.5),
 'shout':(0,4,2.5,-26,3.5,.45,.17,1.3,-14),
 'big':  (0,4.5,3,-28,4.0,.55,.21,1.7,-13),
 'max':  (.5,4.5,3,-28,4.0,.6,.25,2.2,-12.5)}
def master(a,name):
    lo,pr,air,th,ra,grit,wet,rt,lufs=FX[name]
    a=a/np.abs(a).max()*.7
    b=Pedalboard([HighpassFilter(75),LowShelfFilter(170,lo),PeakFilter(2300,pr,.8),HighShelfFilter(5000,air),
        Compressor(threshold_db=th,ratio=ra,attack_ms=6,release_ms=130)])
    x=b(a.astype(np.float32),SR,reset=True)
    x=x/np.abs(x).max()
    if grit: # gentle, oversampled so that it adds warmth and not fizz
        u=resample_poly(x,4,1); s=np.tanh(u*1.8)/np.tanh(1.8); x=resample_poly((1-grit*.5)*u+grit*.5*s,1,4)
    dry=len(x); x=np.pad(x,(int(.005*SR),int(rt*.8*SR)))
    w=fftconvolve(x,arena(rt))[:len(x)]; w*=wet/ (np.sqrt((w**2).mean())/np.sqrt((x**2).mean()))*2.2
    y=x+w
    n=len(y); f=int(.35*rt*SR); y[-f:]*=np.cos(np.linspace(0,np.pi/2,f))**2; k=int(.004*SR); y[:k]*=np.linspace(0,1,k)
    m=pyln.Meter(SR,block_size=.3); y=y*10**((lufs-m.integrated_loudness(y))/20)
    y=Pedalboard([Limiter(threshold_db=-2,release_ms=120)])(y.astype(np.float32),SR,reset=True)
    pk=np.abs(y).max(); y=y*min(1,.82/pk)
    return y,dry/SR
