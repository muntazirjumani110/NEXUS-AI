"""Synthetic vectors, boxes and noise only. No camera or real participants."""
import numpy as np
from fastapi.testclient import TestClient
from cryptography.fernet import Fernet
import pytest
from walk import Gallery, Store, Stream, Evidence
import api

a,b=np.eye(512,dtype='f')[:2]

def test_store(tmp_path):
    path=tmp_path/'test.enc'
    key=Fernet.generate_key()
    s=Store(key,path)
    s.change('demo1',[a,a+.01*b])
    assert b'demo1' not in path.read_bytes()
    assert Store(key,path).gallery.match(a)[0]=='demo1'
    with pytest.raises(ValueError):
        s.change('demo2',[a,a])
    s.change('demo1')
    assert not Store(key,path).rows

def test_auth():
    c=TestClient(api.app)
    assert c.get('/api/walk/rolls').status_code==403
    assert c.post('/api/walk/frame',headers={'X-Face-Admin':api._ADMIN_KEY},
                  data={'sid':'demo','consent':'false'}).status_code==403

def test_votes():
    e=Evidence()
    def step(i,**kwargs):
        f=dict(track=1,roll='demo',score=.8,gap=.24,live=.92,digest=i)
        f.update(kwargs)
        e.update([f],i*.2)
        return f['status']
    assert step(0)==step(1)=='Checking'
    assert step(2)=='Verified demo'
    assert 'Repeated' in step(3,digest=2)
    assert 'Held' in step(3.5)
    e.update([], .75)
    assert 'Spoof' in step(4,live=.2)
    e.update([], .95)
    assert 'review' in step(5,live=None)
    assert 'review' in step(6,gap=.01)
    e.update([], 1.35)
    assert step(7,roll=None)=='Unknown'
    assert step(8)==step(9)==step(10,roll='other')=='Checking'
    assert step(30)=='Checking'

def test_real_bytetrack_simulated_detector():
    class Fake:
        def detect(self,frame):
            return frame,np.array([[10,20,90,100,.99],[150,40,240,140,.98]],dtype='f'),[a,b]
        def embedding(self,img,points):return points
        def live(self,*args):return .99
    s=Stream()
    rng=np.random.default_rng(44)
    for i in range(4):
        out=s.process(rng.integers(0,255,(240,320,3),dtype='uint8'),Fake(),Gallery({'A':a,'B':b}))
        assert [f['roll'] for f in out]==['A','B']
        assert len({f['track'] for f in out if f['track']>=0})==2

def test_studio_offline(monkeypatch):
    import sys
    from pathlib import Path
    sys.path.insert(0,str(Path(__file__).resolve().parents[2]/'studio'))
    import server
    def down(*args,**kw):raise OSError()
    monkeypatch.setattr(server.urllib.request,'urlopen',down)
    response=TestClient(server.app).post('/studio/chat',headers={'X-Nexus-Studio':'1'},
        json={'audience':'teacher','history':[{'role':'user','content':'hello'}]})
    assert response.status_code==503 and 'Ollama' in response.json()['detail']
