import numpy as np, sys
from k import *
from pedalboard import time_stretch
from scipy.ndimage import gaussian_filter1d as gf
ONES=['','one','two','three','four','five','six','seven','eight','nine','ten','eleven','twelve','thirteen','fourteen','fifteen','sixteen','seventeen','eighteen','nineteen']
TENS=['','','twenty','thirty','forty','fifty','sixty','seventy','eighty','ninety']
def words(n):
    if n>=100: return ONES[n//100]+' hundred'+(' and '+words(n%100) if n%100 else '')
    if n>=20: return TENS[n//10]+('-'+ONES[n%10] if n%10 else '')
    return ONES[n]
VOICE=0.6*V['bm_george']+0.4*V['bm_lewis']
DBG=[]
LONG=set('eaɑɔoəuʊɜOAIWYQ'); VOW=set('eaɑɔoəuʊɜiɪɛæʌɒɐᵻ')
# f: centre pitch Hz, rng: pitch movement, base: speed of everything, st: stressed vowels, end: vowels of the last word, n: vocal effort, arc: lift on the last word
# main/tail/st: shortest length in frames (25 ms) of the last word's main vowel, its final -y, and other stressed vowels
TIERS={
 'calm': dict(f=112,rng=1.0,base=1.08,main=0,tail=0,st=0,n=1.0,arc=0),
 'loud': dict(f=142,rng=1.25,base=1.05,main=6,tail=6,st=4,n=1.08,arc=.06),
 'shout':dict(f=168,rng=1.2,base=1.2,main=11,tail=9,st=6,n=1.12,arc=.12,hold=(1.4,1.6)),
 'big':  dict(f=188,rng=1.2,base=1.3,main=14,tail=12,st=8,n=1.16,arc=.16,hold=(1.9,2.2)),
 'max':  dict(f=205,rng=1.15,base=1.3,main=15,tail=18,st=10,n=1.2,arc=.2,hold=(2.4,3.6))}
def hold(a,spans,k):
    '''Lengthens the steady middle of each held vowel, easing in and out of the stretch.'''
    a=a.astype(np.float32); rate=np.ones(len(a)); H=120; W=720
    fr=np.lib.stride_tricks.sliding_window_view(np.pad(a,W//2),W)[::H]*np.hanning(W)
    en=20*np.log10(np.sqrt((fr**2).mean(1))+1e-6); sp=np.log(np.abs(np.fft.rfft(fr))[:,:150]+1e-3); sp=gf(sp,2,axis=1)
    flux=gf(np.r_[0,np.abs(np.diff(sp,axis=0)).mean(1)],2)
    ac=np.fft.irfft(np.abs(np.fft.rfft(fr,2*W))**2)[:,:W]; per=ac[:,SR//330:SR//90].max(1)/(ac[:,0]+1e-9)
    for q,(s0,s1,sh) in enumerate(spans):
        g=k[1] if q else k[0]
        if len(spans)==1: g=max(k)
        if sh: g=1+(g-1)*.35
        i0,i1=max(0,s0//H-6),min(len(en),s1//H+10); w=slice(i0,i1)
        ok=(en[w]>en[w].max()-(13 if q else 7))&(per[w]>(.5 if q else .62))&(flux[w]<np.median(flux[w])*1.6)
        best=(0,0); st=None
        for z,o in enumerate(np.r_[ok,False]):
            if o and st is None: st=z
            if not o and st is not None:
                if z-st>best[1]-best[0]: best=(st,z)
                st=None
        L=best[1]-best[0]; DBG.append((q,i0,i1,best,len(en),en[w].round().astype(int).tolist()[::2],(per[w]*10).round().astype(int).tolist()[::2]))
        if L<8: continue
        c0,c1=(i0+best[0]+.2*L)*H,(i0+best[0]+.8*L)*H
        extra=(g-1)*(s1-s0); rate[int(c0):int(c1)]=1/min(5.5 if q else 3.2,1+extra/(c1-c0))
    rate=np.exp(gf(np.log(rate),SR*.02))
    y=time_stretch(a[None],SR,stretch_factor=rate,high_quality=True,transient_mode='smooth',transient_detector='soft',use_time_domain_smoothing=True)[0]
    return y
def tier(t): return 'max' if t==180 else 'big' if t>=140 else 'shout' if t>=100 else 'loud' if t>=80 else 'calm'
FIX={117:dict(main=9,hold=(1.2,1.2))}
def raw(total,name=None,voice=None,**over):
    p={**TIERS[name or tier(total)],**FIX.get(total,{}),**over}; text='No score' if total==0 else words(total).capitalize()
    ph=phon(text+('.' if total<80 else '!')); ph=ph.replace(' and ',' ænd ' if total>=100 else ' and ')
    # Under 100, say a short word first and keep only the number: single words come out cleaner
    lead=0
    if total<100: pre=phon('Right.' if total<80 else 'Right!')+' '; lead=len([c for c in pre if tk.tokenize(c)]); ph=pre+ph
    toks=[c for c in ph if tk.tokenize(c)]
    s=''.join(toks); lastw=max(s.rfind(' '),0)
    if total and total%100>20 and total%10: # stretch only the final unit word of twenty-six
        u=[c for c in phon(ONES[total%10]) if tk.tokenize(c)]; u=''.join(u).strip(' .'); j=s.rfind(u.lstrip('ˈ')); lastw=j if j>0 else lastw
    vo=VOICE if voice is None else voice
    d0=plan(ph,vo)[1][1:-1]; want=d0*p['base']; stressed=False; i=0; holds=[]
    while i<len(toks):
        c=toks[i]
        if c in 'ˈˌ': stressed=True
        elif c==' ' or c=='-': stressed=False
        elif c in VOW:
            j=i+1
            while j<len(toks) and (toks[j] in VOW or toks[j]=='ː') and not(c=='i' and toks[j]!='ː'): j+=1
            grp=np.arange(i,j); lst=i>=lastw
            tail=lst and not stressed and all(q not in VOW for q in toks[j:])
            m=p['main'] if lst and stressed else p['tail'] if tail else p['st'] if stressed else 0
            short=j-i==1 and c in 'ɪɛæʌɒʊ'
            if short: m*=.55
            tot=want[grp].sum()
            if m>tot:
                # hold the open first part of a diphthong longest
                w=want[grp]/tot; 
                if j-i>1: w=np.r_[.52,np.full(j-i-1,.48/(j-i-1))]
                want[grp]=m*w
            if m and lst and p['main']>10:
                holds.append((i,j,short))
                if tail and want[grp].sum()>14: want[grp]*=14/want[grp].sum()
                for q in range(j,len(toks)):
                    if toks[q] in 'nm': want[q]=max(want[q],p['main']*.3)
                    if toks[q] in VOW: break
            stressed=False if m else stressed; i=j; continue
        i+=1
    f,d,f0,n=plan(ph,vo,1.,want/np.maximum(d0,1))
    x=f0[0].copy(); v=x>40; mu=np.exp(np.mean(np.log(x[v])))
    st=int(2*d[:lastw+1].sum()); en=len(x)-int(2*d[-2:].sum())
    y=np.where(v,p['f']*(np.maximum(x,41)/mu)**p['rng'],x)
    t=np.arange(len(x)); u=np.clip((t-st)/max(1,en-st),0,1)
    lift=1+p['arc']*np.where(t>=st,np.sin(np.pi*np.clip(u*.95+.05,0,1)**.7),0); lift=gf(lift,4)
    held=gf(((u>.25)&(u<1)).astype(float),6) if p['main']>10 else 0
    wob=np.random.RandomState(total).randn(len(x)); wob=gf(wob,5)*2.5
    y=np.where(v,y*lift*(1+held*(.011*np.sin(2*np.pi*5.2*t*.0125)+.008*wob)),y)
    n=n*p['n']; edge=np.r_[0,np.cumsum(d)].astype(int)*600
    if len(holds)>1: # keep the final -y voiced and strong instead of trailing off into breath
        i,j,_=holds[-1]; s0,s1=edge[i+1]//300,edge[j+1]//300; r=np.arange(s0+3,s1-1); k=np.linspace(0,1,len(r))
        c=y[r]; good=c>.75*p['f']; base=np.median(c[good]) if good.any() else p['f']
        y[r]=np.where(good,c,base); y[r]=gf(y[r],2)*(1-.12*np.clip((k-.7)/.3,0,1)**1.5)
        top=n[0,s0-20:s1].max(); m=n[0].copy(); m[r]=np.maximum(m[r],top*(.95-.3*np.clip((k-.75)/.25,0,1))); n=np.where(np.arange(len(m))>=s0,gf(m,1.5),n[0])[None]
    # no voice once the last sound is over, or during a final k, s, t: otherwise "six" gains an "-uh"
    fin=len(toks)-1
    while toks[fin] in '.!': fin-=1
    e1=edge[fin+2]//300; z=fin
    while toks[z] in 'kstfθp': z-=1
    y[(edge[z+2]//300 if z<fin else e1):]=0
    q=np.arange(len(y)); n=n*np.interp(q,[e1-2,e1+8],[1,.05])[None]
    a=synth(f,y[None],n); cut=min(len(a),e1*300+int((.02 if z<fin else .09)*SR)); a=a[:cut]; w=int((.05 if z<fin else .1)*SR); a[-w:]*=np.cos(np.linspace(0,np.pi/2,w))**2
    if p.get('hold'): a=hold(a,[(edge[i+1],edge[j+1],sh) for i,j,sh in holds],p['hold'])
    if lead:
        s0=int(edge[lead+1]); en=np.sqrt(np.convolve(a**2,np.ones(240)/240,'same')); lo=max(0,s0-3000)
        c=lo+int(np.argmin(en[lo:s0+700])); a=a[c:].copy(); r=int(.012*SR); a[:r]*=np.linspace(0,1,r)
    # cut the silence either side
    e=np.abs(a); th=.02*e.max(); w=np.where(e>th)[0]; a=a[max(0,w[0]-int(.03*SR)):w[-1]+int(.12*SR)]
    return a,ph,d
