"""Optional one-participant, staff-authorized ArcFace demo sync.

No production identity assertion. No photos, templates or scores leave the laptop.
Uses the existing staff manual RPC; no privileged database key is required.
"""
import datetime as dt
import getpass
import json
import os
import queue
import threading
import time
import urllib.error
import urllib.request

URL = os.environ.get('NEXUS_DEMO_SYNC_URL', '')
KEY = os.environ.get('NEXUS_DEMO_SYNC_PUBLISHABLE_KEY', '')
ROLL = os.environ.get('NEXUS_DEMO_SYNC_ROLL', 'NEX-DEMO-001')
CLASS = '12-A'
SESSION = None

class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None

OPENER = urllib.request.build_opener(NoRedirect())

def request(path, token=None, body=None):
    headers = {'apikey': KEY, 'Accept': 'application/json'}
    if token:
        headers['Authorization'] = 'Bearer ' + token
    data = None
    if body is not None:
        headers['Content-Type'] = 'application/json'
        data = json.dumps(body).encode('utf-8')
    req = urllib.request.Request(URL + path, headers=headers, data=data)
    try:
        with OPENER.open(req, timeout=15) as res:
            raw = res.read(262145)
            if len(raw) > 262144:
                raise RuntimeError('Cloud response too large')
            return json.loads(raw) if raw else None
    except urllib.error.HTTPError as exc:
        raise RuntimeError('Cloud HTTP ' + str(exc.code)) from None
    except (urllib.error.URLError, TimeoutError, ValueError, OSError):
        raise RuntimeError('Cloud network or response error') from None

def lookup(token, expected_id=None):
    rows = request('/rest/v1/rpc/nexus_attendance_target', token, {'p_roll_number': ROLL})
    if not isinstance(rows,list) or len(rows)!=1 or rows[0].get('class_code')!=CLASS:
        raise RuntimeError('Mapped 12-A demo student unavailable')
    row=rows[0]
    if not row.get('student_id') or (expected_id and row['student_id']!=expected_id):
        raise RuntimeError('Mapping changed; restart and review')
    return row['student_id']

def day():
    return dt.datetime.now(dt.timezone(dt.timedelta(hours=5))).date().isoformat()

class DemoSync:
    def __init__(self, token, student_id, expires_in, *, start_thread=True):
        self.token=token
        self.student_id=student_id
        self.expires=time.monotonic()+expires_in-15
        self.jobs=queue.Queue(maxsize=1)
        self.lock=threading.Lock()
        self.pending=False
        self.closed=False
        self.completed_day=None
        self.retry_at=0
        self.thread=None
        if start_thread:
            self.thread=threading.Thread(target=self.worker,daemon=True,name='nexus-cloud-demo')
            self.thread.start()

    def offer(self, faces, phase):
        # Only backend-produced two-vote events, never a browser-supplied roll submit.
        if phase!='demo' or not any(isinstance(f,dict) and f.get('roll')==ROLL and
            f.get('auto') is True and f.get('status')=='Auto demo Â· no liveness' for f in faces):
            return
        self.offer_approved()

    def offer_approved(self):
        # Called only after the local backend validates a demo recognition event.
        with self.lock:
            if self.closed:
                return 'session_unavailable'
            if self.completed_day==day():
                return 'already_recorded'
            if self.pending:
                return 'pending'
            if time.monotonic()<self.retry_at:
                return 'retry_later'
            if time.monotonic()>=self.expires:
                print('[Cloud Auto Demo] Session expired; restart to reconnect. Local attendance unaffected.',flush=True)
                self.closed=True
                return 'session_unavailable'
            self.pending=True
            try:
                self.jobs.put_nowait(day())
                return 'queued'
            except queue.Full:
                self.pending=False
                return 'queue_full'

    def process(self, event_day):
        try:
            if self.closed or event_day!=day() or time.monotonic()>=self.expires:
                return
            lookup(self.token,self.student_id)
            if self.closed or event_day!=day() or time.monotonic()>=self.expires:
                return
            result=request('/rest/v1/rpc/nexus_record_manual_attendance', self.token,
                {'p_student_id':self.student_id,'p_status':'present'})
            if not isinstance(result,dict) or result.get('outcome') not in ('saved','duplicate'):
                raise RuntimeError('Save outcome unknown; check Cloud Dashboard')
            with self.lock:
                self.completed_day=result.get('date')
            message='Saved online' if result['outcome']=='saved' else 'Already recorded online; unchanged'
            print('[Cloud Auto Demo] '+message+' ('+str(result.get('date'))+'). Cloud method: Manual.',flush=True)
        except Exception as exc:
            # Avoid dumping credentials, server responses or stack traces.
            print('[Cloud Auto Demo] Sync not confirmed ('+type(exc).__name__+'). Check dashboard; retry on a fresh eligible scan after 30s.',flush=True)
            with self.lock:
                self.retry_at=time.monotonic()+30
        finally:
            with self.lock:
                self.pending=False

    def worker(self):
        while not self.closed:
            try:
                event_day=self.jobs.get(timeout=0.5)
            except queue.Empty:
                continue
            self.process(event_day)

    def close(self):
        with self.lock:
            self.closed=True
        if self.thread:
            self.thread.join(timeout=0.25)
        # Memory-only access token; no refresh token or password retained.
        self.token=None

def configure():
    global SESSION
    if os.environ.get('NEXUS_CLOUD_AUTO_DEMO')!='1' or not URL or not KEY:
        return
    token=None
    try:
        if getpass.getpass('I confirm I am the consenting adult test participant the configured fictional/adult demo record; type YES to enable automatic demo sync: ')!='YES':
            print('[Cloud Auto Demo] Disabled; local attendance unchanged.',flush=True)
            return
        email=getpass.getpass('Cloud Admin email (hidden): ').strip()
        password=getpass.getpass('Cloud Admin account password (hidden): ')
        if not email or not password:
            return
        try:
            logged=request('/auth/v1/token?grant_type=password',body={'email':email,'password':password})
        finally:
            password=None
        token=logged.get('access_token')
        user_id=logged.get('user',{}).get('id')
        expires=float(logged.get('expires_in',0))
        logged=None
        if not token or not user_id or not 30<expires<=86400:
            raise RuntimeError('Invalid session')
        profiles=request('/rest/v1/nexus_profiles?select=id,auth_user_id,role,status&limit=2',token)
        if not isinstance(profiles,list) or len(profiles)!=1 or profiles[0].get('auth_user_id')!=user_id or profiles[0].get('role')!='admin' or profiles[0].get('status')!='active':
            raise RuntimeError('Active Admin required')
        student_id=lookup(token)
        SESSION=DemoSync(token,student_id,expires)
        print('[Cloud Auto Demo] Enabled for the single mapped adult demo roll. ArcFace and Classic Auto Demo.',flush=True)
        print('[Cloud Auto Demo] Cloud method = Manual; not verified biometric attendance. Session expires automatically.',flush=True)
    except Exception as exc:
        SESSION=None
        print('[Cloud Auto Demo] Disabled: cloud sign-in or mapping failed ('+str(exc)+'). Local attendance unaffected.',flush=True)
        if token:
            try: request('/auth/v1/logout?scope=local',token,{})
            except Exception: pass

def submit_walk_matches(faces, phase):
    session=SESSION
    if session is not None:
        # A queue operation only; no network calls on the camera request thread.
        try:
            session.offer(faces,phase)
        except Exception:
            print('[Cloud Auto Demo] Queue unavailable; local attendance unaffected.',flush=True)

def shutdown():
    global SESSION
    session=SESSION
    SESSION=None
    if session:
        session.close()

