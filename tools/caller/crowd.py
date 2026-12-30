# Cuts the four crowd reactions from two CC0 field recordings (see sounds-license.txt).
import sys, numpy as np, librosa, soundfile as sf, pyloudnorm as pyln
from pedalboard import Pedalboard,HighpassFilter,HighShelfFilter,PeakFilter,Limiter
SR=44100; src,out=sys.argv[1:3]
A,_=librosa.load(src+'/829453.mp3',sr=SR,mono=False); B,_=librosa.load(src+'/397434.mp3',sr=SR,mono=False)
if B.ndim==1: B=np.stack([B,B])
def cut(x,a,b,fin,fout):
    y=x[:,int(a*SR):int(b*SR)].copy(); i,o=int(fin*SR),int(fout*SR)
    y[:,:i]*=np.sin(np.linspace(0,np.pi/2,i))**2; y[:,-o:]*=np.cos(np.linspace(0,np.pi/2,o))**2; return y
C={'short':cut(A,7.3,10.7,.12,1.9),'cheer':cut(A,.45,5.5,.12,2.2),'roar':cut(A,22.7,28.9,.15,2.4),'huge':cut(A,33.7,44.9,.15,4)}
h=C['huge']; b=cut(B,1.0,1.0+h.shape[1]/SR,1.2,5)[:,:h.shape[1]]; rms=lambda x:np.sqrt((x**2).mean()); C['huge']=h+b*rms(h)/rms(b)*.45
for n,y in C.items():
    y=Pedalboard([HighpassFilter(90),PeakFilter(1500,2,.7),HighShelfFilter(3200,5)])(y.astype(np.float32),SR,reset=True)
    y=y*10**((-15-pyln.Meter(SR).integrated_loudness(y.T))/20)
    y=Pedalboard([Limiter(threshold_db=-2,release_ms=250)])(y,SR,reset=True); y*=min(1,.88/np.abs(y).max())
    sf.write(f'{out}/crowd-{n}.wav',y.T,SR); print(n,round(y.shape[1]/SR,2),'peak',np.abs(y).max().round(2),'ends',abs(y[:,0]).max(),abs(y[:,-1]).max())
