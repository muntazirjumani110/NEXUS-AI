"""Synthetic gallery lookup or optional end-to-end comparison on the same adult photos."""
from pathlib import Path
import sys,time
import numpy as np
from walk import Gallery,Engine,unit
from face_detector import decode_image

def run():
    rng=np.random.default_rng(770)
    rows={f'fiction-{i}':unit(rng.normal(size=512)) for i in range(150)}
    g=Gallery(rows)
    times=[]
    hits=0
    for r,v in list(rows.items())*10:
        q=v+rng.normal(0,.015,512)
        start=time.perf_counter()
        found,score,gap=g.match(q)
        times.append(1000*(time.perf_counter()-start))
        hits+=int(found==r)
    print('Synthetic only: 150 enrolled, 1500 noisy queries, correct nearest ID',hits)
    print('Lookup milliseconds median / p95:',np.percentile(times,[50,95]))
    if len(sys.argv)<2:return
    from face_engine import embedding_from_image
    engine=Engine()
    def arc(raw):
        img,boxes,points=engine.detect(decode_image(raw))
        if len(boxes)!=1:raise ValueError()
        return engine.embedding(img,points[0])
    folders=[d for d in Path(sys.argv[1]).iterdir() if d.is_dir()]
    groups=[sorted(d.glob('*.jpg')) for d in folders]
    assert len(groups)>=2 and all(len(x)>=2 for x in groups)
    for name,embed in [('ArcFace',arc),('FaceNet512',embedding_from_image)]:
        vectors={}
        for i,group in enumerate(groups):
            vectors[str(i)]=unit(embed(group[0].read_bytes()))
        gallery=Gallery(vectors)
        times=[];hits=failed=0
        for i,group in enumerate(groups):
            for p in group[1:]:
                raw=p.read_bytes()
                start=time.perf_counter()
                try:
                    result=gallery.matrix@unit(embed(raw))
                    hits+=int(result.argmax()==i)
                    times.append(1000*(time.perf_counter()-start))
                except Exception:failed+=1
        print(name,'closed-set top1 hits',hits,'total',len(times)+failed,'failed',failed,
              'successful ms median/p95',np.percentile(times,[50,95]) if times else 'N/A')
if __name__=='__main__':run()
