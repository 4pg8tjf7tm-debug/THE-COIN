import tensorflow as tf, numpy as np
from nets import weights
def folded(k):
    g,C,L=weights(k); bn={}
    for n in g.node:
        if n.op=='FusedBatchNorm': bn[n.name.split('/BatchNorm')[0].replace('/depthwise/depthwise','')]=([C[x.replace('/read','')] for x in n.input[1:]],n.attr['epsilon'].f)
    out={}
    for n,(op,i,s,p) in L.items():
        W=C[i[1].replace('/read','')].astype(np.float64); sc=n.rsplit('/',1)[0]; key=sc
        b=[k2 for k2 in bn if k2==sc or k2==sc.replace('/depthwise','/depthwise')]
        if sc in bn:
            (ga,be,mu,va),e=bn[sc]; f=ga/np.sqrt(va+e); W=W*(f.reshape(1,1,-1,1) if op.startswith('Dep') else f); B=be-mu*f
        else: B=C[sc+'/biases'].astype(np.float64)
        out[sc]=(op[0],W.astype(np.float32),B.astype(np.float32),s[1])
    return out
def run(F,x,dec):
    c=lambda x,n,d=1,act=tf.nn.relu6:(lambda op,W,B,s: act((tf.nn.conv2d(x,W,s,'SAME') if op=='C' else tf.nn.depthwise_conv2d(x,W,[1,s,s,1],'SAME',dilations=[d,d]))+B))(*F[n])
    I=lambda x:x; x=c(x,'MobilenetV2/Conv'); low=None
    for i in range(17):
        n='MobilenetV2/expanded_conv'+(f'_{i}' if i else ''); y=x; d=1 if i<7 else 2 if i<14 else 4
        if i: y=c(y,n+'/expand'); 
        y=c(y,n+'/depthwise',d)
        if i==2: low=y
        y=c(y,n+'/project',1,I); x=x+y if y.shape==x.shape and i else y
    h,w=x.shape[1:3]; r=tf.nn.relu; p=c(tf.reduce_mean(x,[1,2],keepdims=True),'image_pooling',1,r); p=tf.tile(p,[1,h,w,1]); a=c(x,'aspp0',1,r); x=c(tf.concat([p,a],3),'concat_projection',1,r)
    if dec:
        f=c(low,'decoder/feature_projection0',1,r); x=tf.compat.v1.image.resize_bilinear(x,f.shape[1:3],align_corners=True); x=tf.concat([x,f],3)
        for j in (0,1): x=c(x,f'decoder/decoder_conv{j}_depthwise',1,r); x=c(x,f'decoder/decoder_conv{j}_pointwise',1,r)
    return c(x,'logits/semantic',1,I)
if __name__=='__main__':
    import cv2,time
    from ev import M
    F=folded('ade'); print(list(F)[:5],len(F),sum(v[1].size for v in F.values())/1e6,'M'); im=cv2.imread('img/street.png')[:,:,::-1]; h,w=im.shape[:2]; k=513/max(h,w); im=cv2.resize(im,(int(w*k),int(h*k))); pad=np.full((513,513,3),127.5,np.float32); pad[:im.shape[0],:im.shape[1]]=im
    a=run(F,(pad/127.5-1)[None].astype(np.float32),True)[0].numpy(); s,g=M['ade']; b=s.run('logits/semantic/BiasAdd:0',{'ImageTensor:0':im[None]})[0]; print('dif',np.abs(a-b).max(),'acuerdo',(a.argmax(-1)==b.argmax(-1)).mean())
    F=folded('city'); im=cv2.resize(cv2.imread('img/demo.png')[:,:,::-1],(2049,1025)); a=run(F,(im/127.5-1)[None].astype(np.float32),False)[0].numpy(); s,g=M['city']; b=s.run('logits/semantic/BiasAdd:0',{'ImageTensor:0':im[None]})[0]; print('dif',np.abs(a-b).max(),'acuerdo',(a.argmax(-1)==b.argmax(-1)).mean())
