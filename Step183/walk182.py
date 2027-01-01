"""Local single-camera research mode. Never mix old FaceNet and ArcFace vectors."""
import hashlib
import json
import os
import time
from pathlib import Path
import numpy as np
import cv2

BASE = Path(__file__).resolve().parents[1]/'ai-backend'
MOBILE = os.getenv('WALK182_MODEL')=='mbf'
VAULT = BASE/'private_demo'/'arc-r100.enc'
if MOBILE:
    VAULT = VAULT.with_name('walk182-mbf.enc')
PAD_HASH = 'd7b3cd9ba8a7ceb13baa8c4720902e27ca3112eff52f926c08804af6b6eecc7b'


def unit(v):
    v = np.asarray(v, dtype=np.float32).reshape(512)
    n = np.linalg.norm(v)
    if not np.isfinite(n) or n < 1e-7:
        raise ValueError('Invalid embedding')
    return v/n


class Gallery:
    """One centroid per roll, so the runner-up always belongs to another roll."""
    def __init__(self, rows):
        self.ids = list(rows)
        self.matrix = np.array([unit(rows[k]) for k in self.ids], np.float32).reshape(-1,512)

    def match(self, vector):
        if not self.ids:
            return None, 0., 0.
        scores = self.matrix @ unit(vector)
        i = int(scores.argmax())
        best = float(scores[i])
        second = float(np.partition(scores,-2)[-2]) if len(scores)>1 else -1.
        return self.ids[i] if best >= .40 else None, best, best-second


class Store:
    """Authenticated encryption with a separately held key and atomic replacement."""
    def __init__(self, key, path=VAULT):
        from cryptography.fernet import Fernet
        self.path, self.box = path, Fernet(key)
        self.rows = json.loads(self.box.decrypt(path.read_bytes())) if path.exists() else {}
        self.gallery = Gallery(self.rows)

    def change(self, roll, samples=None):
        rows = self.rows.copy()
        if samples is None:
            rows.pop(roll, None)
        else:
            a = np.stack([unit(v) for v in samples])
            if len(a)<2 or (a@a.T).min()<.46:
                raise ValueError('Inconsistent enrollment. Check volunteer and lighting.')
            centroid = unit(a.mean(0))
            other = Gallery({k:v for k,v in rows.items() if k!=roll})
            if other.match(centroid)[1] >= .52:
                raise ValueError('Possible duplicate identity. Check rolls before enrollment.')
            rows[roll] = centroid.tolist()
        self.path.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
        tmp = self.path.with_suffix('.tmp')
        tmp.write_bytes(self.box.encrypt(json.dumps(rows).encode()))
        tmp.replace(self.path)
        self.rows, self.gallery = rows, Gallery(rows)


class Engine:
    """Load local files only. Avoid running unrelated age/gender or 3D models."""
    def __init__(self):
        import onnxruntime as ort
        from insightface.model_zoo.scrfd import SCRFD
        from insightface.model_zoo.arcface_onnx import ArcFaceONNX
        root = Path(os.getenv('NEXUS_MODELS',str(BASE/'models'/'antelopev2')))
        det, rec = root/'scrfd_10g_bnkps.onnx', root/('w600k_mbf.onnx' if MOBILE else 'glintr100.onnx')
        if not det.is_file() or not rec.is_file():
            raise ValueError('Install antelopev2 as described in WALKTHROUGH.md')
        providers = ['CPUExecutionProvider']
        if os.getenv('NEXUS_GPU')=='1' and 'CUDAExecutionProvider' in ort.get_available_providers():
            providers.insert(0,'CUDAExecutionProvider')
        opts = ort.SessionOptions()
        opts.intra_op_num_threads = min(4,os.cpu_count() or 1)
        # Multiple active model sessions compete on small CPUs. Let idle workers sleep.
        if os.getenv('NEXUS_CPU_TEST')=='1':
            opts.add_session_config_entry('session.intra_op.allow_spinning','0')
            opts.add_session_config_entry('session.inter_op.allow_spinning','0')
        def session(path):
            return ort.InferenceSession(str(path), sess_options=opts, providers=providers)
        self.det = SCRFD(str(det),session(det))
        recognition=session(rec)
        self.rec = ArcFaceONNX(str(rec),recognition)
        device=os.getenv('WALK182_OV','')
        if device in ('CPU','GPU'):
            try:
                import openvino as ov
                compiled=ov.Core().compile_model(str(rec),device)
                class OVSession:
                    def run(self, outputs, inputs):
                        return [compiled([next(iter(inputs.values()))])[0]]
                    def get_providers(self):
                        return ['OpenVINO '+device]
                self.rec.session=OVSession()
            except Exception as error:
                print('OpenVINO unavailable, using ONNX CPU',type(error).__name__)
        self.provider = self.rec.session.get_providers()[0]
        self.provider += ' / '+('MobileFaceNet' if MOBILE else 'R100')
        size = int(os.getenv('NEXUS_SIZE','480'))
        self.det.prepare(0,input_size=(size,size),det_thresh=.32)
        pad = root/'minifasnet_v2.onnx'
        self.size = size
        self.pad = None
        if os.getenv('WALK182_PAD')=='1' and pad.exists():
            if hashlib.sha256(pad.read_bytes()).hexdigest()!=PAD_HASH:
                raise ValueError('Unexpected MiniFASNet file. Check model source.')
            self.pad = session(pad)

    def embedding(self, frame, points):
        from insightface.utils.face_align import norm_crop
        return unit(self.rec.get_feat(norm_crop(frame,landmark=points)))

    def live(self, frame, box, profile=0):
        # Only test both interpretations on labelled controls. Never maximize per face.
        if self.pad is None:
            return None
        x,y,X,Y = box
        h,w = frame.shape[:2]
        scale = min(2.7,w/(X-x),h/(Y-y))
        a,b = int(scale*(X-x)),int(scale*(Y-y))
        i,j = int(np.clip((x+X-a)/2,0,w-a)),int(np.clip((y+Y-b)/2,0,h-b))
        blob = cv2.dnn.blobFromImage(frame[j:j+b,i:i+a],1.0 if profile else 1/255.,(80,80))
        logits = self.pad.run(None,{self.pad.get_inputs()[0].name:blob})[0].reshape(3)
        if not np.isfinite(logits).all(): return None
        p = np.exp(logits-logits.max())
        return float(p[profile]/p.sum())

    def detect(self, frame):
        # CLAHE on luminance only for dim frames. Keep original pixels for PAD.
        gray = cv2.cvtColor(frame,cv2.COLOR_BGR2GRAY)
        img = frame
        if gray.mean()<75:
            lab = cv2.cvtColor(frame,cv2.COLOR_BGR2LAB)
            lab[:,:,0] = cv2.createCLAHE(2.,(8,8)).apply(lab[:,:,0])
            img = cv2.cvtColor(lab,cv2.COLOR_LAB2BGR)
        boxes, points = self.det.detect(img)
        return img, boxes, points


def usable(crop, confidence):
    return (min(crop.shape[:2])>=55 and confidence>=.62 and
            28<crop.mean()<235 and cv2.Laplacian(crop,cv2.CV_64F).var()>22)


class CameraCheck:
    """Session-only supervised controls. No images or scores persisted."""
    labels = ('live','print','replay')
    def __init__(self):
        self.samples = [[],[],[]]
        self.seen = set()
        self.profile = None

    def report(self, note=''):
        index = sum(len(group)==5 for group in self.samples)
        phase = self.labels[index] if index<3 else ('ready' if self.profile is not None else 'failed')
        return dict(phase=phase,count=len(self.samples[index]) if index<3 else 5,note=note)

    def collect(self, phase, frame, engine):
        expected = self.report()['phase']
        if phase!=expected or phase not in self.labels:
            return self.report()
        if engine.pad is None:
            return self.report('MiniFASNet missing. Stop and check weights.')
        _, boxes, _ = engine.detect(frame)
        if len(boxes)!=1:
            return self.report('Show exactly one clear face.')
        h,w=frame.shape[:2]
        x,y,X,Y=np.clip(boxes[0,:4].astype(int),0,[w,h,w,h])
        crop=frame[y:Y,x:X]
        if not usable(crop,boxes[0,4]):
            return self.report('Move closer and improve focus.')
        digest=hashlib.sha256(crop.tobytes()).digest()
        if digest in self.seen:
            return self.report('Repeated frame. Check the camera.')
        pair=[engine.live(frame,(x,y,X,Y),i) for i in (0,1)]
        if any(v is None or not np.isfinite(v) or not 0<=v<=1 for v in pair):
            return self.report('Invalid model output.')
        self.seen.add(digest)
        self.samples[self.labels.index(phase)].append(pair)
        if all(len(group)==5 for group in self.samples):
            live, paper, video = np.asarray(self.samples)
            # Require clear separation on both negative controls. Ambiguity fails closed.
            passing=np.flatnonzero((live.min(axis=0)>=.85)&(paper.max(axis=0)<=.15)&(video.max(axis=0)<=.15))
            if len(passing)==1:
                self.profile=int(passing[0])
            return self.report('Control ranges A/B (live, print, replay) '+str([(np.min(g,axis=0).round(3).tolist(),np.max(g,axis=0).round(3).tolist()) for g in self.samples]))
        return self.report()


from votes183 import Votes
class Stream:
    def __init__(self):
        import supervision as sv
        self.tracker = sv.ByteTrack(frame_rate=8,track_activation_threshold=.55)

        self.check = CameraCheck()
        self.cooldown={}
        self.turn=0
        self.votes=Votes()
        self.mode="review"

    def process(self, frame, engine, gallery):
        import supervision as sv
        start=time.perf_counter()
        img, boxes, points = engine.detect(frame)
        detect_ms=(time.perf_counter()-start)*1000
        arc_ms=pad_ms=0.0
        ds = sv.Detections(xyxy=boxes[:,:4].copy(),confidence=boxes[:,4].copy(),
                           class_id=np.zeros(len(boxes),dtype=int),data={'idx':np.arange(len(boxes))})
        tracked = self.tracker.update_with_detections(ds)
        ids = dict(zip(tracked.data.get('idx',[]),tracked.tracker_id))
        h,w = frame.shape[:2]
        faces = []
        # One fresh recognition per request. Never use an old name on a skipped frame.
        self.cooldown={t:v-1 for t,v in self.cooldown.items() if t in ids.values() and v>1}
        order=[(self.turn+i)%len(boxes) for i in range(len(boxes))]
        for idx in order:
            box=boxes[idx]
            x,y,X,Y = np.clip(box[:4].astype(int),0,[w,h,w,h])
            f = dict(track=int(ids.get(idx,-idx-1)),box=[x/w,y/h,(X-x)/w,(Y-y)/h])
            faces.append(f)
            crop = frame[y:Y,x:X]
            if not usable(crop,box[4]) or points is None:
                f['status']='Low quality · review'
                continue
            if arc_ms or f['track'] in self.cooldown:
                f['status']='Tracking only'
                continue
            self.turn=(idx+1)%len(boxes)
            before=time.perf_counter()
            r,s,g = gallery.match(engine.embedding(img,points[idx]))
            arc_ms+=(time.perf_counter()-before)*1000
            before=time.perf_counter()
            f.update(roll=r,score=s,gap=g,live=None if self.mode=="demo" else (engine.live(frame,(x,y,X,Y),1) if self.check.profile==1 else engine.live(frame,(x,y,X,Y))),
                     digest=hashlib.sha256(crop.tobytes()).digest())
            pad_ms+=(time.perf_counter()-before)*1000
        self.timing=dict(recognized=bool(arc_ms),det=round(detect_ms),arc=round(arc_ms),pad=round(pad_ms),size=getattr(engine,'size',None))
        if self.mode in ('demo','strict'):
            self.votes.apply(faces,time.monotonic(),self.mode=='strict')
            for f in faces:
                f.pop('digest',None)
                if f.get('auto'):
                    self.cooldown[f['track']]=8
            return faces
        for f in faces:
            if 'status' in f:
                continue
            if not f['roll']:
                f['status']='Unknown'
            elif f['score']<.56 or f['gap']<.09:
                f['status']='Uncertain · review'
                f['roll']=None
            elif f['live'] is not None and not .85<=f['live']<=1:
                f['status']='Spoof risk · review'
            else:
                f['status']='Staff confirmation · review'
            if f['track']>=0 and f['roll']:
                self.cooldown[f['track']]=3
        for f in faces:
            f.pop('digest',None)
        return faces
