# Packs every call and crowd into calls.bin, with their places in calls.js.
import sys,json,glob,subprocess
from concurrent.futures import ThreadPoolExecutor as P
out,app=sys.argv[1:3]; R={}
for f in sorted(glob.glob(out+'/[nz]?.json')): R.update({int(k):v for k,v in json.load(open(f)).items()})
def enc(name,*a):
    subprocess.run(['ffmpeg','-v','error','-y','-i',f'{out}/{name}.wav',*a,'-map_metadata','-1','-id3v2_version','0','-write_xing','0','-f','mp3',f'{out}/{name}.mp3'],check=True); return open(f'{out}/{name}.mp3','rb').read()
with P(4) as p:
    v=list(p.map(lambda t:enc(t,'-b:a','64k'),range(181))); names=['short','cheer','roar','huge']; c=list(p.map(lambda n:enc('crowd-'+n,'-b:a','96k'),names))
data=b''; voice=[]; crowd={}
for t in range(181): voice.append([len(data),len(v[t]),round(R[t][0]+.03,2)]); data+=v[t]
for n,b in zip(names,c): crowd[n]=[len(data),len(b)]; data+=b
open(app+'/calls.bin','wb').write(data)
rows='\n'.join('    '+' '.join(json.dumps(x,separators=(', ',':'))+',' for x in voice[i:i+5]) for i in range(0,181,5))
open(app+'/calls.js','w').write(f"""/* Where each recording sits in calls.bin. Written by tools/caller/pack.py; do not edit by hand. */
(function (root) {{
  'use strict';
  root.ScramCalls = {{
    bytes: {len(data)},
    // For each total from 0 to 180: start, length, and the second at which the speaking ends.
    voice: [
{rows}
    ],
    // For each crowd: start, length.
    crowd: {json.dumps(crowd)},
  }};
}})(typeof globalThis !== 'undefined' ? globalThis : this);
""")
print(len(data)/1e6,'MB')
