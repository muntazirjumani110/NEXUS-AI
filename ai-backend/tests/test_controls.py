import numpy as np
import pytest
from walk import CameraCheck,Engine

class Fake:
    pad=True
    def detect(self,frame):
        return frame,np.array([[1,1,95,95,.99]]),None
    def live(self,frame,box,i):
        return self.values[i]

@pytest.mark.parametrize("real,printout,replay,expected",[
    ((.99,0),(0,0),(0,0),0),
    ((0,.98),(0,.03),(0,.06),1),
    ((0,0),(0,0),(0,0),None),
    ((1,1),(0,0),(0,0),None),
    ((0,.98),(0,.99),(0,0),None),
    ((0,.98),(0,0),(0,.9),None)])
def test_camera(real,printout,replay,expected):
    check=CameraCheck()
    engine=Fake()
    rng=np.random.default_rng(19)
    for phase,engine.values in zip(check.labels,[real,printout,replay]):
        for i in range(5):
            frame=rng.integers(0,255,(100,100,3),dtype='uint8')
            assert check.profile is None
            check.collect(phase,frame,engine)
            if i<4:
                assert check.collect(phase,frame,engine)['count']==i+1
    assert check.profile==expected
    assert check.report()['phase']==('failed' if expected is None else 'ready')

def test_scaling():
    class Net:
        name='input'
        def get_inputs(self):return [self]
        def run(self,out,d):
            self.maximum=d['input'].max()
            return [np.array([0.,8.,0.])]
    engine=Engine.__new__(Engine)
    engine.pad=Net()
    frame=np.full((135,135,3),255,'uint8')
    box=(45,45,90,90)
    assert engine.live(frame,box,0)<.01 and engine.pad.maximum==1
    assert engine.live(frame,box,1)>.99 and engine.pad.maximum==255

def test_api_separates_controls(monkeypatch,tmp_path):
    from fastapi import FastAPI
    from fastapi.testclient import TestClient
    from cryptography.fernet import Fernet
    import walk_api, walk, cv2
    engine=Fake()
    engine.provider='test'
    monkeypatch.setattr(walk_api,'Engine',lambda:engine)
    monkeypatch.setattr(walk_api,'Store',lambda key:walk.Store(key,tmp_path/'test.enc'))
    monkeypatch.setenv('NEXUS_VAULT_KEY',Fernet.generate_key().decode())
    monkeypatch.setattr(walk.Stream,'process',lambda *args:[dict(status='Verified demo')])
    app=FastAPI()
    walk_api.register(app,lambda:None)
    client=TestClient(app)
    rng=np.random.default_rng(94)
    def frame(phase,sid='1'):
        img=cv2.imencode('.jpg',rng.integers(0,255,(320,320,3),dtype='uint8'))[1].tobytes()
        return client.post('/api/walk/frame',data=dict(sid=sid,consent='true',phase=phase),files={'image':('camera.jpg',img,'image/jpeg')}).json()
    assert frame('run')['faces']==[]
    for phase in ('live','print','replay'):
        engine.values=(0,int(phase=='live'))
        for i in range(5):
            assert frame(phase)['faces']==[]
    assert frame('run')['faces'][0]['status']=='Verified demo'
    assert 'review' in frame('review')['faces'][0]['status']
    assert frame('run','2')['faces']==[]
