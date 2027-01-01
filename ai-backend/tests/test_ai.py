"""ML pipeline + real HTTP API tests; DeepFace is optional, not tested."""
import os
import sys
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))

from fastapi.testclient import TestClient
from train_ml import train, make_synthetic_samples
from face_engine import enroll, identify, delete_enrollment
from api import app, load_model


def test_synthetic_training_and_ml_api():
    train()
    load_model.cache_clear()
    client=TestClient(app)
    assert client.get('/api/health').json()['ml_model_loaded']
    body={'study_hours_per_day':4,'attendance_percent':85,'previous_marks_percent':70,'assignment_completion_percent':75}
    response=client.post('/api/ml/predict',json=body)
    assert response.status_code==200, response.text
    result=response.json()
    assert 0<=result['pass_probability_demo_percent']<=100
    assert result['is_real_world_prediction'] is False
    assert client.post('/api/ml/predict',json={**body,'attendance_percent':180}).status_code==422


def test_face_enrollment_consent_and_review(tmp_path,monkeypatch):
    import face_engine
    monkeypatch.setattr(face_engine,'DB_PATH',tmp_path/'demo_face.sqlite3')
    import api
    client=TestClient(app)
    client.headers.update({'X-Face-Admin':api._ADMIN_KEY})
    assert client.post('/api/face/enroll',data={'student_id':'adult_test','consent_confirmed':'false'},files={'image':('a.png',b'abcd','image/png')}).status_code==400
    # Test similarity logic with fake vectors only, NOT any real face or inferred identity.
    vector_a=[1.,0.,0.]
    vector_b=[0.,1.,0.]
    enroll('adult_a',vector_a)
    enroll('adult_b',vector_b)
    result=identify([1.,0.,0.])
    assert result['candidate_id']=='adult_a'
    assert result['status']=='candidate_for_staff_review'
    assert identify([0.,0.,1.])['candidate_id'] is None
    assert delete_enrollment('adult_a') is True
    assert delete_enrollment('adult_a') is False
