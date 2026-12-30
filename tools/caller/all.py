import sys,json; from make import *; from master import master; from asr import hear
k=int(sys.argv[1]); R={}; L=eval(sys.argv[2])
for t in L[k::4]:
    a,_,_=raw(t); y,sp=master(a,tier(t)); sf.write(f'out/{t}.wav',y,SR); R[t]=[round(sp,3),round(len(y)/SR,3),float(np.abs(y).max()),hear(y,SR)]
P=f'out/r{k}.json'; json.dump(R,open(f'out/{sys.argv[3] if len(sys.argv)>3 else 'n'}{k}.json','w'))
