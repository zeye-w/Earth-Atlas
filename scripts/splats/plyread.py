import numpy as np, sys
def read(path):
    f=open(path,'rb'); hdr=b''
    while not hdr.endswith(b'end_header\n'): hdr+=f.readline()
    lines=hdr.decode().split('\n'); n=0; props=[]
    for l in lines:
        if l.startswith('element vertex'): n=int(l.split()[2])
        if l.startswith('property float'): props.append(l.split()[2])
    a=np.frombuffer(f.read(n*4*len(props)),dtype='<f4').reshape(n,len(props))
    return {p:a[:,i] for i,p in enumerate(props)}
if __name__=='__main__':
    d=read(sys.argv[1])
    for k,v in d.items(): print(k, np.percentile(v,[0,1,50,99,100]).round(4))
