"""NEXUS AI local face embeddings (Fast primary-face crop + FaceNet512).

Only a prototype for consenting adults; NEVER automatically mark school attendance.
A crop and a face match do not prove liveness or identity. Templates contain
sensitive biometric data. This local demo lacks production authentication.
"""
from __future__ import annotations
import json
from functools import lru_cache
from time import perf_counter
import re
import sqlite3
from datetime import datetime, timezone
from pathlib import Path

import cv2
import numpy as np
from face_detector import decode_image, focus_face, FaceSelectionError

MODEL_NAME = 'Facenet512'
DEMO_COSINE_DISTANCE_CUTOFF = .30  # Demo ONLY: no real-world calibration.
DB_PATH = Path(__file__).resolve().parent / 'private_demo' / 'face_templates.sqlite3'
STUDENT_ID_RE = re.compile(r'^[a-zA-Z0-9_-]{1,80}$')
MAX_TEMPLATES_PER_STUDENT = 5


class FaceUnavailable(RuntimeError):
    pass


class FaceNeedsReview(ValueError):
    pass


def _open_db():
    DB_PATH.parent.mkdir(parents=True, exist_ok=True)
    con = sqlite3.connect(DB_PATH, timeout=10)
    con.execute('CREATE TABLE IF NOT EXISTS templates (student_id TEXT PRIMARY KEY, embedding TEXT NOT NULL, created_at TEXT NOT NULL)')
    con.execute('CREATE TABLE IF NOT EXISTS template_samples (id INTEGER PRIMARY KEY AUTOINCREMENT, student_id TEXT NOT NULL, embedding TEXT NOT NULL, created_at TEXT NOT NULL)')
    # Safe migration: existing enrollment vectors are kept and NOT overwritten.
    con.execute('''INSERT INTO template_samples(student_id, embedding, created_at)
        SELECT t.student_id, t.embedding, t.created_at FROM templates t
        WHERE NOT EXISTS (SELECT 1 FROM template_samples s WHERE s.student_id=t.student_id)''')
    con.commit()
    return con


def _normalized(embedding):
    arr = np.asarray(embedding, dtype=np.float64)
    if arr.ndim != 1 or arr.size < 3 or not np.isfinite(arr).all():
        raise ValueError('Invalid embedding.')
    size = np.linalg.norm(arr)
    if size < 1e-8:
        raise ValueError('Empty embedding.')
    return (arr / size).tolist()


def _represent(image, detector_backend):
    """Isolated call for easy testing; warmed DeepFace model is cached by library."""
    try:
        from deepface import DeepFace
    except (ImportError, OSError) as exc:
        raise FaceUnavailable('DeepFace cannot load. Install requirements-dl-optional.txt in the ai-backend .venv.') from exc
    # Face is already selected by the fast detector; do NOT rerun spoof detector
    # on still photos and pretend the result proves liveness.
    try:
        results = DeepFace.represent(
            img_path=image,
            model_name=MODEL_NAME,
            detector_backend=detector_backend,
            enforce_detection=(detector_backend!='skip'),
            align=(detector_backend!='skip'),
            anti_spoofing=False,
        )
    except Exception as exc:
        raise FaceNeedsReview('ANALYSIS_FAILED: DeepFace FaceNet512 could not analyse the main face: '+str(exc)[:150]) from exc
    if len(results) != 1:
        raise FaceNeedsReview('FACE_COUNT: Recognition returned multiple results. Teacher review required.')
    return _normalized(results[0].get('embedding', []))


def embedding_from_image(raw: bytes, return_metadata=False):
    """Detect a dominant face, ignore minor background faces, crop and embed.

    DOES NOT run liveness verification: candidates are ALWAYS for human review.
    """
    try:
        started=perf_counter()
        frame = decode_image(raw)
        roi, meta = focus_face(frame)
    except FaceSelectionError as exc:
        raise FaceNeedsReview(str(exc)) from exc
    # Resize only the selected face, not the whole image, for CPU efficiency.
    h,w=roi.shape[:2]
    if max(h,w)>720:
        ratio=720/max(h,w)
        roi=cv2.resize(roi,(max(1,round(w*ratio)),max(1,round(h*ratio))),interpolation=cv2.INTER_AREA)
    detected=perf_counter()
    vector=_represent(roi,'skip')
    meta.update(detect_ms=round(1000*(detected-started)),embed_ms=round(1000*(perf_counter()-detected)))
    meta.update({'liveness_verified':False, 'recognizer':'Facenet512/face-crop-v2',
                 'warning':'Liveness not verified. An uploaded photo or video could fool matching; staff must verify.'})
    return (vector,meta) if return_metadata else vector


def embedding_legacy_compatible(raw:bytes):
    """Slower compatibility path for old FaceNet512/full-frame template records.

    Call ONLY on an unmatched frame, and only after checking one dominant face.
    """
    try:
        frame=decode_image(raw)
        focus_face(frame)  # review multiple prominent faces first
    except FaceSelectionError as exc:
        raise FaceNeedsReview(str(exc)) from exc
    h,w=frame.shape[:2]
    if max(h,w)>1080:
        ratio=1080/max(h,w)
        frame=cv2.resize(frame,(round(w*ratio),round(h*ratio)),interpolation=cv2.INTER_AREA)
    return _represent(frame,'opencv')


def _saved_vectors(con, student_id):
    rows=con.execute('SELECT embedding FROM template_samples WHERE student_id=? ORDER BY id', (student_id,)).fetchall()
    result=[]
    for (raw,) in rows:
        try:result.append(np.asarray(_normalized(json.loads(raw))))
        except (TypeError,ValueError,RuntimeError):pass
    return result


def enroll(student_id: str, embedding: list[float]):
    """Legacy single-template API, intentionally replaces one student's samples."""
    if not STUDENT_ID_RE.fullmatch(student_id):
        raise ValueError('Invalid student ID.')
    vector = _normalized(embedding)
    now=datetime.now(timezone.utc).isoformat()
    with _open_db() as con:
        con.execute('INSERT OR REPLACE INTO templates(student_id,embedding,created_at) VALUES(?,?,?)',
                    (student_id,json.dumps(vector),now))
        con.execute('DELETE FROM template_samples WHERE student_id=?',(student_id,))
        con.execute('INSERT INTO template_samples(student_id,embedding,created_at) VALUES(?,?,?)',
                    (student_id,json.dumps(vector),now))


def append_sample(student_id: str, embedding: list[float]):
    """Add one photo at a time WITHOUT overwriting earlier samples.

    Reject duplicates and obvious inconsistent photos. These checks are not
    identity proof; only staff can verify enrollment.
    """
    if not STUDENT_ID_RE.fullmatch(student_id):
        raise ValueError('Invalid student ID.')
    vector=np.asarray(_normalized(embedding))
    now=datetime.now(timezone.utc).isoformat()
    with _open_db() as con:
        known=_saved_vectors(con,student_id)
        if len(known)>=MAX_TEMPLATES_PER_STUDENT:
            raise FaceNeedsReview('ENROLLMENT_FULL: Five saved samples already exist. Use Reset Enrollment only after staff checks the records.')
        compatible=[vec for vec in known if vec.shape==vector.shape]
        if known and not compatible:
            raise FaceNeedsReview('TEMPLATE_MODEL_MISMATCH: Existing templates need a verified re-enrollment.')
        distances=[1-float(np.dot(vec,vector)) for vec in compatible]
        if any(d<.001 for d in distances):
            raise FaceNeedsReview('DUPLICATE_PHOTO: This face image is nearly identical to an enrolled sample. Use a different angle.')
        if distances and min(distances)>DEMO_COSINE_DISTANCE_CUTOFF:
            raise FaceNeedsReview('SAMPLE_MISMATCH: Photo is not similar enough to saved samples. Staff must verify before re-enrolling.')
        con.execute('INSERT INTO template_samples(student_id,embedding,created_at) VALUES(?,?,?)',
                    (student_id,json.dumps(vector.tolist()),now))
        con.execute('INSERT OR IGNORE INTO templates(student_id,embedding,created_at) VALUES(?,?,?)',
                    (student_id,json.dumps(vector.tolist()),now))
        return len(known)+1


def enroll_multiple(student_id: str, embeddings: list[list[float]], *, protect_existing=False):
    """Replace enrollment atomically only after ALL 2-5 samples pass review."""
    if not STUDENT_ID_RE.fullmatch(student_id):
        raise ValueError('Invalid student ID.')
    if not 2<=len(embeddings)<=MAX_TEMPLATES_PER_STUDENT:
        raise ValueError('Provide 2 to 5 different photos of one consenting adult.')
    vectors=[_normalized(vec) for vec in embeddings]
    if any(len(v)!=len(vectors[0]) for v in vectors):
        raise FaceNeedsReview('MODEL_MISMATCH: Face templates have mismatched dimensions.')
    # Compare every sample to the FIRST one rather than trusting unrelated photos.
    anchor=np.asarray(vectors[0]);distances=[1-float(np.dot(anchor,np.asarray(v))) for v in vectors[1:]]
    if any(d>DEMO_COSINE_DISTANCE_CUTOFF for d in distances):
        raise FaceNeedsReview('SAMPLES_DISAGREE: Photos do not look like the same person. Enrollment has NOT changed.')
    now=datetime.now(timezone.utc).isoformat()
    with _open_db() as con:
        if protect_existing:
            con.execute('BEGIN IMMEDIATE')
            if con.execute('SELECT 1 FROM templates WHERE student_id=?',(student_id,)).fetchone():
                raise FaceNeedsReview('Existing Classic template protected.')
        con.execute('DELETE FROM template_samples WHERE student_id=?',(student_id,))
        con.executemany('INSERT INTO template_samples(student_id,embedding,created_at) VALUES(?,?,?)',
                        [(student_id,json.dumps(v),now) for v in vectors])
        con.execute('INSERT OR REPLACE INTO templates(student_id,embedding,created_at) VALUES(?,?,?)',
                    (student_id,json.dumps(vectors[0]),now))
    return len(vectors)


@lru_cache(maxsize=1)
def _gallery(rows, dimension):
    # Cache only the last database snapshot. Any changed row forces a rebuild.
    ids, vectors = [], []
    for sid, raw in rows:
        try: known = _normalized(json.loads(raw))
        except (ValueError, TypeError): continue
        if len(known)==dimension:
            ids.append(sid)
            vectors.append(known)
    return ids, np.asarray(vectors, dtype=np.float64)


def identify(embedding: list[float]):
    probe=np.asarray(_normalized(embedding))
    with _open_db() as con:
        rows=tuple(con.execute('SELECT student_id,embedding FROM template_samples ORDER BY id'))
    if not rows:
        _gallery.cache_clear()
        return {'status':'review','candidate_id':None,'reason':'No enrolled face templates.'}
    ids, matrix = _gallery(rows, probe.size)
    best_by_student={}
    if ids:
        for student_id,score in zip(ids,np.einsum('ij,j->i',matrix,probe)):
            distance=max(0.,1-float(score))
            best_by_student[student_id]=min(distance,best_by_student.get(student_id,float('inf')))
    if not best_by_student:
        return {'status':'review','candidate_id':None,'reason':'No compatible face templates. Re-enrollment may be needed.'}
    ranking=sorted((distance,sid) for sid,distance in best_by_student.items())
    closest,candidate_id=ranking[0]
    second=ranking[1][0] if len(ranking)>1 else None
    if closest>DEMO_COSINE_DISTANCE_CUTOFF:
        return {'status':'review','candidate_id':None,'reason':'Unknown Student / not similar enough. Teacher review required.',
                'distance':round(closest,4),'match_label':'Unknown Student','review_flag':'unmatched_face',
                'liveness_verified':False}
    if second is not None and second-closest<.05:
        return {'status':'review','candidate_id':None,'reason':'Ambiguous identity; two students look similarly close. Teacher review required.',
                'distance':round(closest,4),'match_label':'Needs Review','review_flag':'ambiguous_face',
                'liveness_verified':False}
    return {'status':'candidate_for_staff_review','candidate_id':candidate_id,
            'distance':round(closest,4),'similarity_score_percent':round(max(0.,min(1.,1-closest))*100,1),
            'score_is_probability':False,'liveness_verified':False,
            'sample_count':sum(1 for sid,_ in rows if sid==candidate_id),
            'reason':'Candidate only; liveness is NOT verified. Staff must manually confirm before attendance.'}


def delete_enrollment(student_id: str):
    _gallery.cache_clear()
    with _open_db() as con:
        con.execute('DELETE FROM template_samples WHERE student_id=?',(student_id,))
        cur=con.execute('DELETE FROM templates WHERE student_id=?',(student_id,))
    return cur.rowcount>0


def list_enrollments():
    with _open_db() as con:
        rows=con.execute('''SELECT t.student_id, COUNT(s.id), MAX(s.created_at)
            FROM templates t LEFT JOIN template_samples s ON s.student_id=t.student_id
            GROUP BY t.student_id ORDER BY t.student_id''').fetchall()
    return [{'student_id':student_id,'sample_count':int(count or 0),'last_enrolled_at':created}
            for student_id,count,created in rows]
