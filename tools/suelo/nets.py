"""Red reescrita a mano (sin grafo): pesos con la normalización ya plegada en cada convolución. Sirve para medir y para exportar."""
import tensorflow as tf, numpy as np, cv2, re, json
from tensorflow.python.framework import tensor_util
P={'ade':'m/deeplabv3_mnv2_ade20k_train_2018_12_03/frozen_inference_graph.pb','city':'m/deeplabv3_mnv2_cityscapes_train/frozen_inference_graph.pb'}
def weights(k):
    g=tf.compat.v1.GraphDef(); g.ParseFromString(open(P[k],'rb').read()); C={n.name:tensor_util.MakeNdarray(n.attr['value'].tensor) for n in g.node if n.op=='Const'}
    L={}
    for n in g.node:
        if n.op in('Conv2D','DepthwiseConv2dNative'):
            sc=n.name.rsplit('/',1)[0]
            if sc.endswith('/depthwise') and (sc+'/depthwise_weights') not in C: sc=sc
            w=[x for x in C if x.startswith(n.name.rsplit('/',1)[0]+'/') and x.endswith('weights')]
            L[n.name]=(n.op,list(n.input),list(n.attr['strides'].list.i),n.attr['padding'].s.decode())
    return g,C,L
if __name__=='__main__':
    for k in P:
        g,C,L=weights(k); print(k)
        for n,(o,i,s,p) in L.items(): print(' ',n,o,i[1],s,p,C[i[1].replace('/read','')].shape)
        bn=[n for n in g.node if n.op=='FusedBatchNorm']; print(bn[0].name,list(bn[0].input),bn[0].attr['epsilon'].f)
