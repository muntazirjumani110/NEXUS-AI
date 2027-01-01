"""Session-only votes. Tracking alone never counts as a recognition."""
import math
class Votes:
    def __init__(self):
        self.pending={}
        self.held=set()

    def apply(self, faces, now, strict):
        visible={f['track'] for f in faces if f['track']>=0}
        self.pending={k:v for k,v in self.pending.items() if k in visible and now-v[0]<=10}
        for f in faces:
            k=f['track']
            if k<0:
                f['status']='Waiting for track'
                continue
            if f.get('status')=='Tracking only':
                continue
            if k in self.held:
                f['status']='Held · review'
                continue
            if f.get('status') or not f.get('roll'):
                self.pending.pop(k,None)
                f.setdefault('status','Unknown')
                continue
            roll=f['roll']
            old=self.pending.get(k)
            if not (0.65<=f['score']<=1.001 and .12<=f['gap']<=2.01):
                f['status']='Uncertain · review'
            elif strict and not (f['live'] is not None and .85<=f['live']<=1):
                f['status']='Liveness failed · review'
            elif old and old[1]!=roll:
                f['status']='Identity changed · review'
            elif old and old[2]==f['digest']:
                f['status']='Repeated crop · review'
            elif not old:
                self.pending[k]=(now,roll,f['digest'],f['box'])
                f['status']='Matched 1/2'
                continue
            else:
                x,y,w,h=f['box']
                a,b,c,d=old[3]
                motion=math.hypot(x+w/2-a-c/2,y+h/2-b-d/2)+abs(w-c)
                if now-old[0]<.15 or motion<.008:
                    f['status']='Matched 1/2 · move slightly'
                    continue
                f['status']='Auto verified' if strict else 'Auto demo · no liveness'
                f['auto']=True
                self.pending.pop(k,None)
                continue
            self.held.add(k)
            self.pending.pop(k,None)
