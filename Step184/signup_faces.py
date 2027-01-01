"""Private, local-only consent-demo signup sample staging and enrollment."""
import base64
import hashlib
import io
import json
import os
import re
import secrets
import threading
import time
from pathlib import Path

from cryptography.fernet import Fernet, InvalidToken
from fastapi import File, Form, HTTPException, UploadFile
from face_detector import decode_image
from face_engine import (
    STUDENT_ID_RE, FaceNeedsReview, FaceUnavailable,
    embedding_from_image, enroll_multiple, list_enrollments,
)
from walk182 import MOBILE

ROOT = Path(__file__).resolve().parents[1] / "ai-backend" / "private_demo" / "signup_pending"
LIMIT = 4 * 1024 * 1024
TTL = 7 * 86400
MAX_PENDING = 12
MIME = {"image/jpeg", "image/jpg", "image/png", "image/webp"}
ID_RE = re.compile(r"^[a-f0-9]{32}$")


def box():
    raw = os.getenv("NEXUS_VAULT_KEY", "")
    try:
        Fernet(raw)
        key = hashlib.sha256(b"nexus-signup-stage-v1:" + raw.encode()).digest()
        return Fernet(base64.urlsafe_b64encode(key))
    except (ValueError, TypeError):
        raise HTTPException(503, "Start Step184 with the original vault key.")


def item_path(pending_id):
    if not ID_RE.fullmatch(pending_id):
        raise HTTPException(422, "Invalid pending enrollment reference.")
    return ROOT / (pending_id + ".enc")


def clean_expired():
    ROOT.mkdir(parents=True, exist_ok=True)
    for p in ROOT.glob("*.enc"):
        if time.time() - p.stat().st_mtime > TTL:
            p.unlink(missing_ok=True)


def load(pending_id):
    p = item_path(pending_id)
    if p.exists() and time.time() - p.stat().st_mtime > TTL:
        p.unlink(missing_ok=True)
    if not p.exists():
        raise HTTPException(404, "Pending samples missing or expired. Re-upload after staff review.")
    try:
        return json.loads(box().decrypt(p.read_bytes()))
    except (InvalidToken, ValueError, OSError):
        raise HTTPException(503, "Unable to unlock pending samples with the original vault key.")


def save(pending_id, doc):
    p = item_path(pending_id)
    ROOT.mkdir(parents=True, exist_ok=True)
    tmp = p.with_suffix(".tmp")
    try:
        tmp.write_bytes(box().encrypt(json.dumps(doc, separators=(",", ":")).encode()))
        tmp.replace(p)
    finally:
        tmp.unlink(missing_ok=True)


def read_samples(photos, consent):
    if not consent or len(photos) != 5:
        raise HTTPException(422, "Confirm adult volunteer consent and select five distinct photos.")
    seen = set()
    samples = []
    for i, photo in enumerate(photos, 1):
        if photo.content_type not in MIME:
            raise HTTPException(415, "Use JPG, PNG or WebP photos.")
        raw = photo.file.read(LIMIT + 1)
        if not raw or len(raw) > LIMIT:
            raise HTTPException(413, f"Photo {i}: use a non-empty image up to 4 MB.")
        digest = hashlib.sha256(raw).digest()
        if digest in seen:
            raise HTTPException(422, f"Photo {i} is a duplicate.")
        seen.add(digest)
        try:
            decode_image(raw)
        except Exception:
            raise HTTPException(422, f"Photo {i} cannot be decoded.")
        samples.append(base64.b64encode(raw).decode("ascii"))
    return samples


def classic_ids():
    return {row["student_id"] for row in list_enrollments()}


def register_signup(router, enroll_arc, arc_rolls):
    # Router is already protected by the Step184 operator key.
    # This capability is not per-user student/admin authorization.
    mutex = threading.Lock()
    clean_expired()

    @router.post("/signup/stage")
    def stage(consent: bool = Form(False), photos: list[UploadFile] = File(...)):
        with mutex:
            clean_expired()
            arc_rolls()  # Confirm the existing vault can be opened.
            if sum(bool(load(p.stem).get("samples")) for p in ROOT.glob("*.enc")) >= MAX_PENDING:
                raise HTTPException(429, "Local pending enrollment limit reached.")
            samples = read_samples(photos, consent)
            pending_id = secrets.token_hex(16)
            save(pending_id, {"samples": samples, "roll": None, "arc": False, "classic": False})
            return {"pending_id": pending_id, "count": 5}

    @router.post("/signup/replace")
    def replace(pending_id: str = Form(...), roll: str = Form(""),
                consent: bool = Form(False), photos: list[UploadFile] = File(...)):
        with mutex:
            existing_arc = set(arc_rolls())
            existing_classic = classic_ids()
            if roll and (roll in existing_arc or roll in existing_classic):
                raise HTTPException(409, "Existing templates protected. Staff review required.")
            try:
                doc = load(pending_id)
            except HTTPException as exc:
                if exc.status_code != 404:
                    raise
                # Expired/missing staging may be recreated, not an existing template.
                doc = {"samples": [], "roll": roll or None, "arc": False, "classic": False}
            if doc["arc"] or doc["classic"]:
                raise HTTPException(409, "Partially enrolled. Staff review required before replacement.")
            if doc["roll"] and doc["roll"] != roll:
                raise HTTPException(409, "Pending roll mismatch.")
            doc["samples"] = read_samples(photos, consent)
            save(pending_id, doc)
            return {"count": 5}

    @router.post("/signup/discard")
    def discard(pending_id: str = Form(...), roll: str = Form("")):
        with mutex:
            try:
                doc = load(pending_id)
            except HTTPException as exc:
                if exc.status_code == 404:
                    if roll and (roll in arc_rolls() or roll in classic_ids()):
                        raise HTTPException(409, "Existing templates protected. Staff review required.")
                    return {"discarded": True}
                raise
            if doc["roll"] and roll and doc["roll"] != roll:
                raise HTTPException(409, "Pending roll mismatch.")
            roll = doc["roll"] or roll
            if doc["arc"] or doc["classic"] or (roll and (roll in arc_rolls() or roll in classic_ids())):
                raise HTTPException(409, "Templates exist. Staff review required before rejection.")
            item_path(pending_id).unlink(missing_ok=True)
            return {"discarded": True}

    @router.post("/signup/approve")
    def approve(pending_id: str = Form(...), roll: str = Form(...),
                consent: bool = Form(False)):
        if not consent or not STUDENT_ID_RE.fullmatch(roll):
            raise HTTPException(422, "Confirm adult consent and use a valid roll number.")
        if MOBILE or os.getenv("WALK184_R100_ADD") != "1":
            raise HTTPException(409, "Start Step184 in R100 mode with enrollment enabled.")
        with mutex:
            doc = load(pending_id)
            if doc["roll"] and doc["roll"] != roll:
                raise HTTPException(409, "Pending samples already belong to a different roll.")
            actual_arc = roll in arc_rolls()
            actual_classic = roll in classic_ids()
            if actual_arc != doc["arc"] or actual_classic != doc["classic"]:
                raise HTTPException(409, "Existing or inconsistent template state. Staff review required; no overwrite.")
            if doc["arc"] and doc["classic"]:
                if doc["samples"]:
                    doc["samples"] = []
                    save(pending_id, doc)
                return {"status": "enrolled", "roll": roll}
            if len(doc["samples"]) != 5:
                raise HTTPException(422, "Five pending samples required.")
            doc["roll"] = roll
            save(pending_id, doc)
            raws = [base64.b64decode(value, validate=True) for value in doc["samples"]]
            try:
                # Validate Classic extraction before committing the Arc template.
                vectors = []
                if not doc["classic"]:
                    for index, raw in enumerate(raws, 1):
                        try:
                            vectors.append(embedding_from_image(raw))
                        except FaceNeedsReview as exc:
                            raise HTTPException(422, f"Classic photo {index}: {exc}") from exc
                if not doc["arc"]:
                    uploads = [
                        UploadFile(file=io.BytesIO(raw), filename=f"sample-{i}.jpg")
                        for i, raw in enumerate(raws, 1)
                    ]
                    # Existing Arc API checks consent, quality, consistency,
                    # duplicate identities and protects any existing roll.
                    enroll_arc(roll, True, uploads)
                    doc["arc"] = True
                    save(pending_id, doc)
                if not doc["classic"]:
                    enroll_multiple(roll, vectors, protect_existing=True)
                    doc["classic"] = True
                    save(pending_id, doc)
                # Receipt permits a retry if browser approval writing fails.
                # No raw sample bytes are retained in the completed receipt.
                doc["samples"] = []
                save(pending_id, doc)
                return {"status": "enrolled", "roll": roll}
            except HTTPException:
                raise
            except FaceUnavailable as exc:
                raise HTTPException(503, "Classic model unavailable. Retry after setup.") from exc
            except (FaceNeedsReview, ValueError) as exc:
                raise HTTPException(422, str(exc)) from exc
            except Exception as exc:
                raise HTTPException(503, "Enrollment interrupted. Retry or request staff review.") from exc
