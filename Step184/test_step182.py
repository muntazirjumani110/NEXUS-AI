import sys
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'ai-backend'))
import walk182 as w, walk_api182
import numpy as np
from fastapi import FastAPI
from fastapi.testclient import TestClient
from cryptography.fernet import Fernet

class Fake:
    pad=None
    provider='mock'
    def detect(self,img):
        return img,np.array([[10,20,90,100,.99],[150,40,240,140,.98]],dtype='f'),np.eye(512)[:2]
    def embedding(self,img,p):return p
    def live(self,*args):return None

def test_rotation():
    stream=w.Stream()
    a,b=np.eye(512)[:2]
    gallery=w.Gallery({'A':a,'B':b})
    results=[]
    for i in range(7):
        out=stream.process(np.random.default_rng(i).integers(0,255,(240,320,3),dtype='uint8'),Fake(),gallery)
        assert all(f['status'] in ('Staff confirmation · review','Tracking only') for f in out)
        assert all('roll' not in f for f in out if f['status']=='Tracking only')
        results.append([f.get('roll') for f in out if f.get('roll')])
    assert results[:3]==[['A'],['B'],[]],results

def test_staff(monkeypatch,tmp_path):
    app=FastAPI()
    monkeypatch.setenv('NEXUS_VAULT_KEY',Fernet.generate_key().decode())
    monkeypatch.setattr(walk_api182,'Store',lambda key:w.Store(key,tmp_path/'fake.enc'))
    monkeypatch.setattr(walk_api182,'Engine',Fake)
    walk_api182.register(app,lambda:None)
    client=TestClient(app)
    assert client.delete('/api/walk/rolls/demo').status_code in (404,405)
    raw=w.cv2.imencode('.jpg',np.random.default_rng(1).integers(0,255,(240,320,3),dtype='uint8'))[1].tobytes()
    def scan(phase):
        return client.post('/api/walk/frame',data={'sid':'abc','consent':'true','phase':phase},files={'image':('test.jpg',raw,'image/jpeg')})
    assert scan('run').status_code==403
    assert scan('review').json()['mode']=='walk183'
