from votes183 import Votes
def vote(v,i,strict=False,**kw):
    f=dict(track=1,roll='A',digest=i,box=[i*.02,.1,.2,.2],score=.8,gap=.3,live=.95)
    f.update(kw)
    v.apply([f],i,strict)
    return f.get('auto',False)
for kw in ({'score':.5},{'gap':.03},{'track':-1},{'digest':1},{'roll':'B'},{'box':[.02,.1,.2,.2]},{'live':0},{'live':None}):
    v=Votes()
    assert not vote(v,1,True)
    assert not vote(v,2,True,**kw)
for strict in (True,False):
    v=Votes()
    assert not vote(v,1,strict)
    assert vote(v,2,strict)
v=Votes()
assert not vote(v,1) and not vote(v,15)
print('11 vote cases passed')
