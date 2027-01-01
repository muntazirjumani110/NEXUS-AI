"""One operator at a time. Camera credentials and encryption key stay server-side."""

import base64
import threading
import os
import time
import cv2

from fastapi import (
    APIRouter,
    Depends,
    File,
    Form,
    HTTPException,
    UploadFile
)

from face_detector import decode_image
from face_engine import STUDENT_ID_RE
from walk182 import MOBILE, Engine, Store, Stream, usable
from cloud_demo_sync import submit_walk_matches


def register(app, auth):

    router = APIRouter(
        prefix="/api/walk",
        dependencies=[Depends(auth)]
    )

    lock = threading.Lock()
    state = {}

    # ==========================================
    # ENCRYPTED FACE DATABASE
    # ==========================================

    def store():
        if "store" not in state:

            key = os.getenv("NEXUS_VAULT_KEY")

            if not key:
                raise HTTPException(
                    503,
                    "Set NEXUS_VAULT_KEY first. See WALKTHROUGH.md"
                )

            try:
                state["store"] = Store(key)

            except Exception:
                raise HTTPException(
                    503,
                    "Cannot unlock vault. Check the original key."
                )

        return state["store"]

    # ==========================================
    # AI FACE RECOGNITION ENGINE
    # ==========================================

    def engine():
        if "engine" not in state:

            try:
                state["engine"] = Engine()

            except ValueError as e:
                raise HTTPException(503, str(e))

            except Exception:
                raise HTTPException(
                    503,
                    "Check ONNX files and requirements-walk.txt"
                )

        return state["engine"]

    # ==========================================
    # RESET CAMERA AND TRACKING SESSION
    # ==========================================

    def reset():

        if "camera" in state:
            state.pop("camera").release()

        state.pop("stream", None)
        state.pop("sid", None)

    # ==========================================
    # GET ALL ENROLLED STUDENTS
    # ==========================================

    @router.get("/rolls")
    def rolls():

        with lock:
            return sorted(store().rows)

    # ==========================================
    # ARCFACE R100 + MOBILEFACENET ENROLLMENT
    # ==========================================

    @router.post("/enroll")
    def enroll(
        roll: str = Form(...),
        consent: bool = Form(...),
        photos: list[UploadFile] = File(...)
    ):

        # Enable R100 enrollment through server settings.
        if not MOBILE and os.getenv("WALK184_R100_ADD") != "1":
            raise HTTPException(
                409,
                "R100 enrollment is off. Set WALK184_R100_ADD=1 before START.cmd."
            )

        # Validate consent, student roll and photo count.
        if (
            not consent
            or not STUDENT_ID_RE.fullmatch(roll)
            or not 2 <= len(photos) <= 5
        ):
            raise HTTPException(
                422,
                "Confirm adult consent and choose 2–5 distinct images."
            )

        with lock:

            vault = store()

            # Protect existing student enrollments.
            if roll in vault.rows:
                raise HTTPException(
                    409,
                    "Existing roll protected"
                )

            net = engine()

            samples = []
            seen = set()

            try:

                for photo in photos:

                    # Maximum image size is 12 MB.
                    raw = photo.file.read(12 * 1024 * 1024 + 1)

                    if len(raw) > 12 * 1024 * 1024:
                        raise HTTPException(
                            413,
                            "Each photo must be at most 12 MB."
                        )

                    # Prevent duplicate image uploads.
                    if raw in seen:
                        raise ValueError(
                            "Duplicate image. Please select different photos."
                        )

                    seen.add(raw)

                    # Decode the uploaded image.
                    frame = decode_image(raw)

                    # Detect face using SCRFD.
                    img, boxes, points = net.detect(frame)

                    # Each enrollment photo must contain one face.
                    if len(boxes) != 1 or points is None:
                        raise ValueError(
                            "Exactly one face required per photo"
                        )

                    # Extract face coordinates.
                    x, y, X, Y = (
                        boxes[0, :4]
                        .astype(int)
                        .clip(0)
                    )

                    # Validate face quality and lighting.
                    if not usable(
                        frame[y:Y, x:X],
                        boxes[0, 4]
                    ):
                        raise ValueError(
                            "Use a clearer, well-lit close-up"
                        )

                    # Generate face embedding.
                    embedding = net.embedding(
                        img,
                        points[0]
                    )

                    samples.append(embedding)

                # Save the encrypted face template.
                # Store.change also checks identity consistency
                # and possible duplicate enrollments.
                vault.change(roll, samples)

                # Reset previous recognition session.
                reset()

                return sorted(vault.rows)

            except ValueError as e:
                raise HTTPException(422, str(e))

    # ==========================================
    # STOP LIVE CAMERA
    # ==========================================

    @router.post("/stop")
    def stop(sid: str = Form(...)):

        with lock:

            if state.get("sid") == sid:
                reset()

            return {
                "stopped": True
            }

    # ==========================================
    # REAL-TIME WALK-THROUGH FACE RECOGNITION
    # ==========================================

    @router.post("/frame")
    def scan(
        sid: str = Form(...),
        phase: str = Form("review"),
        consent: bool = Form(...),
        image: UploadFile | None = File(None)
    ):

        if not consent:
            raise HTTPException(
                403,
                "Adult consent required"
            )

        with lock:

            vault = store()
            net = engine()

            # Create a new tracking session when required.
            if (
                state.get("sid") != sid
                or state.get("remote") != (image is None)
            ):

                reset()

                state.update(
                    stream=Stream(),
                    sid=sid,
                    remote=image is None
                )

            preview = None

            # ==================================
            # CCTV / RTSP CAMERA SUPPORT
            # ==================================

            if image is None:

                url = os.getenv("NEXUS_RTSP", "")

                if not url.startswith(
                    ("rtsp://", "rtsps://")
                ):
                    raise HTTPException(
                        503,
                        "Configure NEXUS_RTSP on the laptop"
                    )

                if "camera" not in state:

                    state["camera"] = cv2.VideoCapture(
                        url,
                        cv2.CAP_FFMPEG,
                        [
                            cv2.CAP_PROP_OPEN_TIMEOUT_MSEC,
                            4000,
                            cv2.CAP_PROP_READ_TIMEOUT_MSEC,
                            3000
                        ]
                    )

                ok, frame = state["camera"].read()

                if not ok:

                    reset()

                    raise HTTPException(
                        503,
                        "IP stream unavailable. Check camera and network."
                    )

                # Resize large CCTV frames for performance.
                if frame.shape[1] > 960:

                    frame = cv2.resize(
                        frame,
                        (
                            960,
                            round(
                                960
                                * frame.shape[0]
                                / frame.shape[1]
                            )
                        )
                    )

                preview = base64.b64encode(
                    cv2.imencode(".jpg", frame)[1]
                ).decode()

            # ==================================
            # LAPTOP / ANDROID / IPHONE CAMERA
            # ==================================

            else:

                try:

                    frame = decode_image(
                        image.file.read(
                            3 * 1024 * 1024 + 1
                        )
                    )

                except ValueError:

                    raise HTTPException(
                        422,
                        "Invalid camera frame"
                    )

            # Start AI processing timer.
            start = time.perf_counter()

            stream = state["stream"]

            check = None

            # ==================================
            # ANTI-SPOOFING AND LIVENESS CHECK
            # ==================================

            if phase in stream.check.labels:

                if net.pad is None:
                    raise HTTPException(
                        409,
                        "MiniFASNet missing. Strict mode unavailable."
                    )

                check = stream.check.collect(
                    phase,
                    frame,
                    net
                )

                faces = []

            # ==================================
            # FACE RECOGNITION AND TRACKING
            # ==================================

            else:

                if phase not in (
                    "review",
                    "demo",
                    "strict"
                ):
                    raise HTTPException(
                        403,
                        "Unknown mode"
                    )

                # Strict mode requires successful liveness controls.
                if (
                    phase == "strict"
                    and stream.check.profile is None
                ):
                    raise HTTPException(
                        409,
                        "Liveness controls did not pass."
                    )

                # Prevent mode changes during active scanning.
                if (
                    hasattr(stream, "started")
                    and stream.mode != phase
                ):
                    raise HTTPException(
                        409,
                        "Restart to change mode"
                    )

                stream.started = True
                stream.mode = phase

                # Process detected faces using the existing engine.
                faces = stream.process(
                    frame,
                    net,
                    vault.gallery
                )
                # Only queues a server-produced, opt-in demo event.
                submit_walk_matches(faces, phase)

            # ==================================
            # RETURN REAL-TIME AI RESULTS
            # ==================================

            return dict(

                mode="walk183",

                timing=(
                    getattr(stream, "timing", None)
                    if check is None
                    else None
                ),

                check=check,

                faces=faces,

                preview=preview,

                provider=net.provider,

                pad=net.pad is not None,

                ms=round(
                    1000 * (
                        time.perf_counter() - start
                    ),
                    1
                )
            )

    # Register all Walk-through API endpoints.
    @router.delete("/student-templates/{roll}")
    def delete_student_templates(roll: str):
        from face_engine import delete_enrollment

        if not STUDENT_ID_RE.fullmatch(roll):
            raise HTTPException(422, "Invalid roll number.")

        if MOBILE:
            raise HTTPException(409, "Start Step184 in R100 mode.")

        with lock:
            vault = store()
            arc_deleted = roll in vault.rows

            if arc_deleted:
                vault.change(roll, None)
                reset()

            classic_deleted = delete_enrollment(roll)

            return {
                "roll": roll,
                "arcface_deleted": arc_deleted,
                "classic_deleted": classic_deleted
            }

    from signup_faces import register_signup
    register_signup(router, enroll, rolls)
    app.include_router(router)