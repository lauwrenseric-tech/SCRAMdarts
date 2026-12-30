# Last step for every call: holds back harsh "t" and "s" sounds so they sit under the vowels.
import sys, numpy as np, soundfile as sf
from scipy.signal import butter, sosfiltfilt
def soften(x,sr,ratio=.3):
    sm=lambda v,ms:np.convolve(v,np.hanning(int(ms*sr/1000)|1)/np.hanning(int(ms*sr/1000)|1).sum(),'same')
    hi=sosfiltfilt(butter(4,3800,'high',fs=sr,output='sos'),x); lo=x-hi
    env=np.sqrt(sm(hi**2,4)+1e-12); body=np.sqrt(sm(lo**2,30)); lim=ratio*np.percentile(body,85)
    g=np.minimum(1,(lim/env)**.85); g=sm(np.minimum.reduce([np.roll(g,k) for k in range(-48,49,12)]),3)
    return lo+hi*g
if __name__=='__main__':
    src,dst=sys.argv[1:3]
    for t in range(181):
        x,sr=sf.read(f'{src}/{t}.wav'); y=soften(x,sr); y*=min(1,.82/np.abs(y).max()); sf.write(f'{dst}/{t}.wav',y,sr)
        if t in (6,60,85,100,140,180): print(t,'step',np.abs(np.diff(x)).max().round(2),'->',np.abs(np.diff(y)).max().round(2),'peak',np.abs(x).max().round(2),'->',np.abs(y).max().round(2))
