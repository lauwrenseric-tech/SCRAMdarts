import onnx
from onnx import helper as h, TensorProto as T
def ren(g,old,new,skip=()):
    for n in g.node:
        if n.name in skip: continue
        for k,i in enumerate(n.input):
            if i==old: n.input[k]=new
for two in (0,1):
    m=onnx.load('kokoro.onnx'); g=m.graph
    # per-sound length: multiply just before rounding
    ren(g,'/encoder/Div_output_0','dur_scaled'); k=[i for i,n in enumerate(g.node) if n.name=='/encoder/Round'][0]
    g.node.insert(k,h.make_node('Mul',['/encoder/Div_output_0','dur_scale'],['dur_scaled'],name='durmul'))
    g.input.append(h.make_tensor_value_info('dur_scale',T.FLOAT,[1,'sequence_length']))
    if two:
        ren(g,'/encoder/Squeeze_output_0','f0_in'); ren(g,'/encoder/Squeeze_1_output_0','n_in')
        for x in('f0_in','n_in'): g.input.append(h.make_tensor_value_info(x,T.FLOAT,[1,'frames2']))
        onnx.save(m,'k2.onnx')
    else:
        del g.output[:]
        for x in('/encoder/Clip_output_0','/encoder/Squeeze_output_0','/encoder/Squeeze_1_output_0'): g.output.append(h.make_tensor_value_info(x,T.FLOAT,None))
        onnx.save(m,'k1.onnx')
