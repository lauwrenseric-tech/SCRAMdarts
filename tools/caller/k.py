import numpy as np, onnxruntime as ort, soundfile as sf
from kokoro_onnx.tokenizer import Tokenizer
import os
so=ort.SessionOptions(); so.intra_op_num_threads=int(os.environ.get('TH','2'))
A=ort.InferenceSession('k1.onnx',so); B=ort.InferenceSession('k2.onnx',so)
V=np.load('voices.bin'); tk=Tokenizer()
SR=24000
def phon(t): return tk.phonemize(t,'en-gb')
def plan(ph,voice,speed=1.,scale=None):
    ids=[0]+tk.tokenize(ph)+[0]; st=(V[voice] if isinstance(voice,str) else voice)[len(ids)-2].astype(np.float32).reshape(1,256)
    ds=np.ones((1,len(ids)),np.float32) if scale is None else np.array([[1]+list(scale)+[1]],np.float32)
    f=dict(tokens=np.array([ids],np.int64),style=st,speed=np.array([speed],np.float32),dur_scale=ds)
    d,f0,n=A.run(None,f); return f,d.reshape(-1),f0,n
def synth(f,f0,n): return B.run(None,{**f,'f0_in':f0.astype(np.float32),'n_in':n.astype(np.float32)})[0].reshape(-1)
