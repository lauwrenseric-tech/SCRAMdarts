import sherpa_onnx, numpy as np, librosa,glob
d='asr/sherpa-onnx-whisper-base.en/base.en-'
R=sherpa_onnx.OfflineRecognizer.from_whisper(encoder=d+'encoder.int8.onnx',decoder=d+'decoder.int8.onnx',tokens=d+'tokens.txt',num_threads=2)
def hear(x,sr):
    s=R.create_stream(); y=librosa.resample(np.pad(x.astype(np.float32),int(sr)),orig_sr=sr,target_sr=16000); s.accept_waveform(16000,y); R.decode_stream(s); return s.result.text.strip()
