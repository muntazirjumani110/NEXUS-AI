"""NEXUS AI Step 10 | LOCAL-only Python API for ML and optional DL.

No real authentication, HTTPS, encrypted templates or multi-device database.
Do not bind this demo API to 0.0.0.0 or deploy it publicly.
"""
from functools import lru_cache
import asyncio
import importlib.util
from pathlib import Path

import cv2
import numpy as np

import joblib
from fastapi import FastAPI, HTTPException, File, Form, UploadFile
from pydantic import BaseModel, Field

from face_engine import (FaceNeedsReview, FaceUnavailable, embedding_from_image,
    embedding_legacy_compatible, append_sample, enroll_multiple, identify,
    delete_enrollment, list_enrollments, STUDENT_ID_RE)
from face_detector import decode_image, preview, model_status, FaceSelectionError

MODEL_FILE = Path(__file__).resolve().parent / 'models' / 'demo_pass_risk.joblib'
app = FastAPI(title='NEXUS AI Step 10 Local ML/DL API', version='0.1.0')


class PredictionInput(BaseModel):
    study_hours_per_day: float = Field(ge=0, le=12)
    attendance_percent: float = Field(ge=0, le=100)
    previous_marks_percent: float = Field(ge=0, le=100)
    assignment_completion_percent: float = Field(ge=0, le=100)


@lru_cache(maxsize=1)
def load_model():
    if not MODEL_FILE.exists():
        raise FileNotFoundError('ML model missing. Run: python train_ml.py')
    return joblib.load(MODEL_FILE)


@app.get('/api/health')
def health():
    return {'status':'ok', 'ml_model_loaded':MODEL_FILE.exists(),
        'face_detector':model_status(),
        'face_recognition_installed':importlib.util.find_spec('deepface') is not None,
        'face_engine':'primary_face_crop + optional_FaceNet512', 'usage':'local_demo_only',
        'liveness_verified':False}


@app.post('/api/ml/predict')
def ml_predict(sample: PredictionInput):
    """True RandomForest inference, trained on synthetic examples (NOT real predictions)."""
    try:
        payload=load_model()
    except FileNotFoundError as exc:
        raise HTTPException(503, str(exc)) from exc
    features=payload['features']
    data=[float(getattr(sample, key)) for key in features]
    model=payload['model']
    probability=float(model.predict_proba([data])[0, list(model.classes_).index(1)])
    if probability < .40:
        band='needs_teacher_support'
    elif probability < .70:
        band='monitor_and_support'
    else:
        band='model_estimates_lower_risk'
    # These are descriptive observations, NOT SHAP or learned causal attributions.
    flags=[]
    if sample.attendance_percent < 75: flags.append('Low recorded attendance')
    if sample.previous_marks_percent < 50: flags.append('Previous test score below 50%')
    if sample.study_hours_per_day < 2: flags.append('Low reported study hours')
    if sample.assignment_completion_percent < 60: flags.append('Assignments need attention')
    return {
        'pass_probability_demo_percent': round(probability*100,1),
        'support_band': band,
        'observations': flags or ['No obvious low-input indicators from supplied numbers'],
        'source':'RandomForestClassifier trained only on synthetic demonstration samples',
        'is_real_world_prediction': False,
        'warning':'Educational demo only. Not validated on real students; never use as a final Pass/Fail decision.'
    }


async def read_image(image: UploadFile) -> bytes:
    if image.content_type not in ('image/png','image/jpeg','image/jpg','image/webp'):
        raise HTTPException(415,'Use JPG, PNG, or WebP images only.')
    # 12MB + one-byte limit. Decoded pixel count also checked before analysis.
    raw=await image.read(12*1024*1024+1)
    if len(raw)>12*1024*1024:
        raise HTTPException(413,'Image over 12MB.')
    return raw


import secrets
import os
import sys
from fastapi import Depends, Header

# The browser's demo role alone cannot authorize database changes.
_ADMIN_KEY = os.environ.get("NEXUS_FACE_ADMIN_KEY")
if not _ADMIN_KEY:
    _ADMIN_KEY = secrets.token_urlsafe(18)
    if sys.stderr.isatty():
        print("Face admin key (private):", _ADMIN_KEY, file=sys.stderr, flush=True)
    else:
        print("Non-interactive server: set NEXUS_FACE_ADMIN_KEY to manage enrollments.", file=sys.stderr)
if len(_ADMIN_KEY)<16 or not _ADMIN_KEY.isascii() or not _ADMIN_KEY.isprintable() or _ADMIN_KEY.strip()!=_ADMIN_KEY:
    raise RuntimeError("Use at least 16 printable ASCII characters for NEXUS_FACE_ADMIN_KEY.")

def require_face_admin(x_face_admin: str = Header(default="")):
    if not secrets.compare_digest(x_face_admin.encode(), _ADMIN_KEY.encode()):
        raise HTTPException(403,"Enter the current face admin key from the Python terminal.")

@app.post('/api/face/enroll', dependencies=[Depends(require_face_admin)])
async def face_enroll(student_id: str = Form(...), consent_confirmed: bool = Form(False), image: UploadFile=File(...)):
    if not STUDENT_ID_RE.fullmatch(student_id):
        raise HTTPException(422,'Invalid student ID.')
    if not consent_confirmed:
        raise HTTPException(400,'Explicit informed consent confirmation required.')
    try:
        vector,meta=await asyncio.to_thread(embedding_from_image,await read_image(image),True)
        count=await asyncio.to_thread(append_sample,student_id,vector)
        return {'status':'enrolled_for_local_demo', 'student_id':student_id,
                'samples_enrolled':count, 'raw_photo_saved':False, **meta,
                'warning':'One sample added without erasing old enrollment. Liveness unverified; staff must approve.'}
    except FaceUnavailable as exc:
        raise HTTPException(503,str(exc)) from exc
    except FaceNeedsReview as exc:
        raise HTTPException(422,str(exc)) from exc


@app.post('/api/face/enroll-add', dependencies=[Depends(require_face_admin)])
async def face_enroll_add(student_id: str = Form(...), consent_confirmed: bool = Form(False), image: UploadFile=File(...)):
    # Explicit alias so the frontend can add photos one by one.
    return await face_enroll(student_id,consent_confirmed,image)


@app.post('/api/face/enroll-multi', dependencies=[Depends(require_face_admin)])
async def face_enroll_multi(student_id: str = Form(...), consent_confirmed: bool = Form(False), images: list[UploadFile] = File(...)):
    """Validate all samples before replacing the stored demo enrollment."""
    if not STUDENT_ID_RE.fullmatch(student_id):
        raise HTTPException(422, 'Invalid student ID.')
    if not consent_confirmed:
        raise HTTPException(400, 'Explicit informed consent of an adult volunteer is required.')
    if not 2 <= len(images) <= 5:
        raise HTTPException(422, 'Choose 2 to 5 different JPEG/PNG/WebP photos of the same person.')
    try:
        vectors = []
        for index, image in enumerate(images, 1):
            try:
                vectors.append(await asyncio.to_thread(embedding_from_image,await read_image(image)))
            except FaceNeedsReview as exc:
                raise HTTPException(422, f'Photo {index}: {exc}') from exc
        count = await asyncio.to_thread(enroll_multiple,student_id,vectors)
        return {'status':'enrolled_for_local_demo','student_id':student_id,
                'samples_enrolled':count,'raw_photo_saved':False,
                'warning':'Photos not saved; embeddings saved locally. Liveness NOT verified. Do not use real student biometrics in this demo.'}
    except FaceUnavailable as exc:
        raise HTTPException(503, str(exc)) from exc
    except FaceNeedsReview as exc:
        raise HTTPException(422, str(exc)) from exc


@app.post('/api/face/identify')
async def face_identify(image: UploadFile=File(...), x_face_admin: str=Header(default='')):
    try:
        raw=await read_image(image)
        vector,meta=await asyncio.to_thread(embedding_from_image,raw,True)
        from time import perf_counter
        started=perf_counter()
        result=await asyncio.to_thread(identify,vector)
        # Preserve previously saved Step 12/13 vectors if newer primary crop
        # representation differs: try legacy inference only for an unmatched face.
        if result.get('status')=='review' and result.get('review_flag')=='unmatched_face':
            try:
                older=await asyncio.to_thread(embedding_legacy_compatible,raw)
                legacy=await asyncio.to_thread(identify,older)
                if legacy.get('status')=='candidate_for_staff_review':
                    result=legacy
                    result['recognizer']='Facenet512/legacy_compatibility'
            except (FaceNeedsReview,FaceUnavailable,ValueError):
                pass
        response={**result,**meta,'match_ms':round(1000*(perf_counter()-started)),'liveness_verified':False,
            'warning':'Face similarity is not identity proof; staff must verify. Photo/video spoofing is NOT automatically excluded.'}
        # A ticket is issued only to the authorized local launcher browser.
        if secrets.compare_digest(x_face_admin.encode(), _ADMIN_KEY.encode()):
            try:
                from classic_cloud_demo import issue
                ticket=issue(response,raw)
                if ticket:
                    response['cloud_demo_ticket']=ticket
            except Exception:
                # Cloud evidence must never prevent normal local identification.
                pass
        return response
    except FaceUnavailable as exc:
        raise HTTPException(503,str(exc)) from exc
    except FaceNeedsReview as exc:
        # Review outcome; do not pretend to know whether a photo/video attack occurred.
        return {'status':'review', 'candidate_id':None, 'reason':str(exc)}


class ClassicDemoEvidence(BaseModel):
    first_ticket: str = Field(min_length=32,max_length=32)
    second_ticket: str = Field(min_length=32,max_length=32)

@app.post('/api/face/auto-sync', dependencies=[Depends(require_face_admin)])
def classic_demo_sync(evidence: ClassicDemoEvidence):
    try:
        from classic_cloud_demo import accept
        result=accept(evidence.first_ticket,evidence.second_ticket)
    except ImportError:
        raise HTTPException(503,'Local demo sync unavailable') from None
    if result=='invalid_evidence':
        raise HTTPException(409,'Expired, repeated or invalid demo evidence')
    return {'outcome':result}


# Staff-authorized expiring QR demo, one mapped consented roll.
class DemoQRIssue(BaseModel):
    roll: str = Field(min_length=1,max_length=80)
    local_id: str = Field(min_length=1,max_length=100)

class DemoQRClaim(BaseModel):
    code: str = Field(min_length=1,max_length=100)

class DemoQRCommit(BaseModel):
    claim: str = Field(min_length=32,max_length=32)

@app.post('/api/qr-demo/issue', dependencies=[Depends(require_face_admin)])
def demo_qr_issue(body: DemoQRIssue):
    from qr_cloud_demo import issue
    return issue(body.roll,body.local_id)

@app.post('/api/qr-demo/claim', dependencies=[Depends(require_face_admin)])
def demo_qr_claim(body: DemoQRClaim):
    from qr_cloud_demo import claim
    return claim(body.code)

@app.post('/api/qr-demo/commit', dependencies=[Depends(require_face_admin)])
def demo_qr_commit(body: DemoQRCommit):
    from qr_cloud_demo import commit
    return commit(body.claim)


@app.delete('/api/face/enroll/{student_id}', dependencies=[Depends(require_face_admin)])
def face_delete(student_id: str):
    if not STUDENT_ID_RE.fullmatch(student_id):
        raise HTTPException(422,'Invalid student ID.')
    return {'deleted': delete_enrollment(student_id), 'student_id':student_id}


@app.get('/api/face/enrollments')
def face_enrollments():
    """Local demo only. Never publish this endpoint without staff authentication."""
    return {'status': 'ok', 'enrollments': list_enrollments(),
            'warning': 'Local demo metadata only; not protected by real staff authentication.'}


@app.post('/api/face/detect')
async def face_detect(image: UploadFile=File(...)):
    """Fast lightweight face boxes. No DeepFace inference or identity lookup."""
    try:
        raw=await read_image(image)
        frame=await asyncio.to_thread(decode_image,raw)
        return await asyncio.to_thread(preview,frame)
    except FaceSelectionError as exc:
        raise HTTPException(422,str(exc)) from exc


# Step 16 pairing is a separate, in-memory demo relay (never official attendance).
from mobile_relay import register_mobile_routes
register_mobile_routes(app)

# All new research routes require the local operator key, even for previews.
from walk_api import register as register_walk
register_walk(app, require_face_admin)
