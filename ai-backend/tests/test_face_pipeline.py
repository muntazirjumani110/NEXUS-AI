"""Fast detector, safe incremental enrollment and API tests (no real faces used)."""
from pathlib import Path
import sys
import numpy as np
import cv2
import pytest
from fastapi.testclient import TestClient

sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
import face_engine,face_detector,api


def test_small_background_face_is_ignored_without_identity_guessing():
    main={'x':200,'y':125,'w':190,'h':210,'score':.9}
    far={'x':40,'y':40,'w':35,'h':39,'score':.8}
    target,ignored=face_detector.choose_primary([main,far],640,480)
    assert target is main and ignored==1
    big={'x':430,'y':135,'w':150,'h':180,'score':.9}
    with pytest.raises(face_detector.FaceSelectionError,match='MULTIPLE_PROMINENT_FACES'):
        face_detector.choose_primary([main,big],640,480)


def test_no_face_or_off_center_requires_review():
    with pytest.raises(face_detector.FaceSelectionError,match='FACE_NOT_DETECTED'):
        face_detector.choose_primary([],640,480)
    with pytest.raises(face_detector.FaceSelectionError,match='FACE_OFF_CENTER'):
        face_detector.choose_primary([{'x':5,'y':15,'w':65,'h':80,'score':.8}],640,480)


def test_detection_api_returns_primary_without_running_deepface(monkeypatch):
    monkeypatch.setattr(face_detector,'detect',lambda im,max_dimension=640: (
        [{'x':200,'y':80,'w':170,'h':170,'score':.9,'method':'mock'},
         {'x':5,'y':10,'w':35,'h':30,'score':.7,'method':'mock'}],'mock'))
    frame=np.zeros((480,640,3),dtype='uint8')
    ok,jpeg=cv2.imencode('.jpg',frame)
    assert ok
    response=TestClient(api.app).post('/api/face/detect',files={'image':('frame.jpg',jpeg.tobytes(),'image/jpeg')})
    assert response.status_code==200,response.text
    data=response.json()
    assert data['face_state']=='one_primary'
    assert data['primary_index']==0
    assert data['ignored_background_faces']==1
    assert data['liveness_verified'] is False


def test_single_photo_adds_without_destroying_previous(monkeypatch,tmp_path):
    monkeypatch.setattr(face_engine,'DB_PATH',tmp_path/'test.sqlite3')
    original=[1.,0.,0.]
    new=[.99,.11,0.]
    face_engine.enroll('adult_a',original)
    monkeypatch.setattr(api,'embedding_from_image',lambda raw, return_metadata=False: (new,{'liveness_verified':False}) if return_metadata else new)
    client=TestClient(api.app)
    client.headers.update({'X-Face-Admin':api._ADMIN_KEY})
    fields={'student_id':'adult_a','consent_confirmed':'true'}
    fake={'image':('test.jpg',b'fake-bytes','image/jpeg')}
    first=client.post('/api/face/enroll-add',data=fields,files=fake)
    assert first.status_code==200,first.text
    assert first.json()['samples_enrolled']==2
    assert face_engine.list_enrollments()[0]['sample_count']==2
    again=client.post('/api/face/enroll-add',data=fields,files=fake)
    assert again.status_code==422
    assert face_engine.list_enrollments()[0]['sample_count']==2
    assert client.post('/api/face/enroll-add',data={'student_id':'adult_a','consent_confirmed':'false'},files=fake).status_code==400


def test_identify_remains_human_review_only(monkeypatch,tmp_path):
    monkeypatch.setattr(face_engine,'DB_PATH',tmp_path/'test.sqlite3')
    face_engine.enroll('adult_a',[1.,0.,0.])
    monkeypatch.setattr(api,'embedding_from_image',lambda raw, return_metadata=False: ([1.,0.,0.],{'ignored_background_faces':0,'detector':'test','liveness_verified':False}))
    result=TestClient(api.app).post('/api/face/identify',files={'image':('test.jpg',b'fake-bytes','image/jpeg')})
    assert result.status_code==200
    data=result.json()
    assert data['status']=='candidate_for_staff_review'
    assert data['candidate_id']=='adult_a'
    assert data['liveness_verified'] is False
    assert 'warning' in data
