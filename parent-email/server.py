"""NEXUS AI Step 20.4: isolated LOCAL DEMO Gmail worker.

Roman Urdu: Face, Walk, Studio aur RAG se alag process.
Sirf explicitly allowed, mailbox-verified demo recipients ko fixed messages.
No arbitrary subjects, private student information, or SMTP credentials in DB.
"""
from __future__ import annotations
import argparse
import getpass
import hashlib
import hmac
import json
import re
import secrets
import smtplib
import sqlite3
import ssl
import threading
import time
from contextlib import contextmanager
from email.message import EmailMessage
from email.utils import formatdate, make_msgid
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

PORT = 8021
ORIGIN = "http://localhost:5173"
HOST = f"127.0.0.1:{PORT}"
DAILY_LIMIT = 20  # deliberately small local demo limit, NOT Gmail's entire quota
KINDS = {
    "test": ("Email connection test", "Your NEXUS AI demo email service is connected."),
    "present": ("Attendance: Present", "A linked fictional demo student has a new Present attendance record."),
    "absent": ("Attendance: Absent", "A linked fictional demo student has a new Absent attendance record."),
    "late": ("Attendance: Late", "A linked fictional demo student has a new Late attendance record."),
    "result": ("New exam result", "A linked fictional demo student has a new MCQ result in the portal."),
}
KEY_RE = re.compile(r"^[A-Za-z0-9_:\-]{3,240}$")
GMAIL_RE = re.compile(r"^[A-Za-z0-9.+_-]{1,64}@gmail\.com$", re.I)
RECIPIENT_RE = re.compile(r"^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]{1,64}@[A-Za-z0-9.-]{1,189}\.[A-Za-z]{2,63}$")
MAX_EXTRA_RECIPIENTS = 10
VERIFY_TTL = 600

def recipient_address(value):
    """Conservative ASCII email validation; never accept header injection."""
    if not isinstance(value, str):
        return ""
    value = value.strip().lower()
    if len(value)>254 or not RECIPIENT_RE.fullmatch(value):
        return ""
    local, domain = value.split("@")
    if local.startswith(".") or local.endswith(".") or ".." in local:
        return ""
    if any(not re.fullmatch(r"[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?", part) for part in domain.split(".")):
        return ""
    return value


class Queue:
    """Persistent deduplication aur nonblocking email queue."""
    def __init__(self, path, mailbox, dry=False, send=None):
        self.path = Path(path)
        self.path.parent.mkdir(parents=True, exist_ok=True)
        self.mailbox = mailbox.lower()
        self.account = hashlib.sha256(self.mailbox.encode()).hexdigest()
        self.dry = dry
        self.send = send
        self.lock = threading.Lock()
        self.active_recipients = {self.mailbox}  # sender-only remains the safe default
        with self.connect() as con:
            con.execute("""CREATE TABLE IF NOT EXISTS messages(
                id TEXT PRIMARY KEY, account TEXT NOT NULL, kind TEXT NOT NULL,
                created REAL NOT NULL, state TEXT NOT NULL, reason TEXT NOT NULL DEFAULT ''
            )""")
            # Migrate in place. Older Step 20.2 rows have empty recipient => original sender.
            columns={row[1] for row in con.execute("PRAGMA table_info(messages)")}
            if "recipient" not in columns:
                con.execute("ALTER TABLE messages ADD COLUMN recipient TEXT NOT NULL DEFAULT ''")
            con.execute("""CREATE TABLE IF NOT EXISTS verified_recipients(
                account TEXT NOT NULL, address TEXT NOT NULL, verified_at REAL NOT NULL,
                PRIMARY KEY(account,address)
            )""")
            # Crash during SMTP: never blindly retry, because Gmail may have accepted it.
            con.execute("UPDATE messages SET state='uncertain', reason='Interrupted during send; check inbox' WHERE account=? AND state='sending'", (self.account,))

    @contextmanager
    def connect(self):
        con = sqlite3.connect(self.path, timeout=5)
        try:
            with con:
                yield con
        finally:
            con.close()

    def submit(self, key, kind, recipient):
        if kind not in KINDS or not isinstance(key, str) or not KEY_RE.fullmatch(key):
            return 400, {"error": "Invalid demo event"}
        recipient = recipient_address(recipient)
        if not recipient or recipient not in self.active_recipients:
            return 403, {"error": "Recipient not enabled and mailbox-verified for this demo session"}
        if kind == "test" and recipient != self.mailbox:
            return 403, {"error": "Connection test only goes to the sender mailbox"}
        event_id = hashlib.sha256((self.account + "|" + key).encode()).hexdigest()
        now = time.time()
        with self.lock, self.connect() as con:
            old = con.execute("SELECT state FROM messages WHERE id=?", (event_id,)).fetchone()
            if old:
                return 200, {"state": old[0], "duplicate": True}
            count = con.execute("SELECT count(*) FROM messages WHERE account=? AND created>?", (self.account, now - 86400)).fetchone()[0]
            if count >= DAILY_LIMIT:
                return 429, {"error": "Demo limit reached (20 events per rolling 24 hours)"}
            con.execute("INSERT INTO messages(id,account,kind,created,state,recipient) VALUES(?,?,?,?,?,?)",
                        (event_id,self.account,kind,now,"queued",recipient))
        return 202, {"state": "queued", "duplicate": False}

    def status(self):
        with self.lock, self.connect() as con:
            rows = con.execute("SELECT state,count(*) FROM messages WHERE account=? GROUP BY state", (self.account,)).fetchall()
            last = con.execute("SELECT kind,state,reason FROM messages WHERE account=? ORDER BY created DESC LIMIT 1", (self.account,)).fetchone()
        return {"mailbox": self.mailbox, "mode": "dry-run" if self.dry else "gmail", "counts": dict(rows),
                "latest": dict(zip(("kind", "state", "reason"), last)) if last else None,
                "limit": DAILY_LIMIT, "recipientMode": "verified-demo",
                "verifiedRecipients": sorted(self.active_recipients)}

    def work_once(self):
        with self.lock, self.connect() as con:
            row = con.execute("SELECT id,kind,recipient FROM messages WHERE account=? AND state='queued' ORDER BY created LIMIT 1", (self.account,)).fetchone()
            if not row:
                return False
            event_id, kind, recipient = row
            recipient = recipient or self.mailbox
            # Consent may have been withdrawn since the message was queued.
            if recipient not in self.active_recipients:
                con.execute("UPDATE messages SET state='cancelled',reason='Recipient no longer enabled' WHERE id=?", (event_id,))
                return True
            con.execute("UPDATE messages SET state='sending' WHERE id=?", (event_id,))
        # SMTP I/O kabhi web request ya attendance save ko block nahi karta.
        try:
            if self.dry:
                state, reason = "simulated", "No email sent (dry run)"
            else:
                self.send(kind, recipient)
                state, reason = "sent", "Accepted by Gmail SMTP; inbox delivery not guaranteed"
        except smtplib.SMTPAuthenticationError:
            state, reason = "failed", "Gmail sign-in failed; check app password and 2-Step Verification"
        except smtplib.SMTPRecipientsRefused:
            state, reason = "failed", "Gmail refused recipient"
        except Exception:
            # SMTP may have accepted the message just before an error; avoid duplicate sends.
            state, reason = "uncertain", "SMTP/network error; check inbox before retesting"
        with self.lock, self.connect() as con:
            con.execute("UPDATE messages SET state=?,reason=? WHERE id=?", (state, reason, event_id))
        print(f"[NEXUS Email] {kind}: {state}. {reason}", flush=True)
        return True


def build_notification_message(mailbox, recipient, kind, code=None):
    """Create an ASCII-safe, multipart branded email. No student data in email."""
    from html import escape

    # The existing server owns every message. No user-supplied HTML or subject.
    labels = {
        "test": ("Connection verified", "#334155", "#f1f5f9"),
        "present": ("PRESENT", "#166534", "#dcfce7"),
        "absent": ("ABSENT", "#991b1b", "#fee2e2"),
        "late": ("LATE", "#92400e", "#fef3c7"),
        "result": ("RESULT AVAILABLE", "#1e40af", "#dbeafe"),
        "verification": ("VERIFY EMAIL", "#9a3412", "#ffedd5"),
    }
    if kind not in labels:
        raise ValueError("Unsupported notification type")

    signature = "NEXUS AI - Muntazir Jumani & Mehdi Channa"
    privacy = "Local demonstration only. No real student identity, grades or photos are included."
    label, status_ink, status_bg = labels[kind]
    otp_html = ""

    if kind == "verification":
        if not isinstance(code, str) or not re.fullmatch(r"[0-9]{6}", code):
            raise ValueError("Invalid NEXUS verification code")
        subject = "Demo recipient verification"
        heading = "Verify your email address"
        intro = "You have agreed to receive NEXUS AI local demo notification emails."
        instructions = (
            "This NEXUS verification code expires in 10 minutes. Enter it only in "
            "the NEXUS demo setup with the operator you know. It is not a Google "
            "login code or an App Password. If you did not consent, ignore this "
            "message and tell the operator to remove your address."
        )
        plain = (
            f"Hello,\n\n{intro}\n\nNEXUS verification code: {code}\n\n"
            f"{instructions}\n\n{privacy}\n{signature}\n"
        )
        otp_html = (
            '<tr><td style="padding:18px 0 8px;">'
            '<p style="margin:0 0 8px;font-size:13px;font-weight:bold;color:#475569;">'
            'Your NEXUS verification code</p>'
            '<div style="background:#fff7ed;border:1px solid #fed7aa;'
            'border-radius:8px;padding:16px;text-align:center;font-size:30px;'
            'font-weight:bold;letter-spacing:5px;color:#9a3412;">'
            + escape(code) + '</div></td></tr>'
        )
    else:
        subject, intro = KINDS[kind]
        heading = {
            "test": "Email service is connected",
            "present": "Attendance recorded",
            "absent": "Absence recorded",
            "late": "Late attendance recorded",
            "result": "New exam result available",
        }[kind]
        instructions = (
            "Open the Parent Portal on the demo laptop for details."
            if kind != "test" else
            "Your email connection is working. You can now receive notifications for linked, verified demo recipients."
        )
        plain = (
            f"Hello,\n\n{heading}\n{intro}\n\n{instructions}\n\n"
            f"{privacy}\n{signature}\n"
        )

    # Inline CSS and a layout table work in common mail clients without external
    # images, trackers, scripts or network calls. Plain text is always available.
    html_body = f"""<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>{escape(subject)}</title></head>
<body style="margin:0;padding:0;background:#f1f5f9;color:#1e293b;font-family:Arial,Helvetica,sans-serif;">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background:#f1f5f9;">
<tr><td align="center" style="padding:24px 12px;">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="max-width:600px;background:#ffffff;border:1px solid #e2e8f0;border-radius:12px;overflow:hidden;">
<tr><td style="background:#172b46;border-top:5px solid #f97316;padding:24px 28px;color:#ffffff;">
<div style="font-size:27px;line-height:34px;font-weight:bold;letter-spacing:0.3px;">NEXUS <span style="color:#fb923c;">AI</span></div>
<div style="margin-top:4px;color:#cbd5e1;font-size:12px;letter-spacing:1px;">SMART CLASSROOM</div>
</td></tr>
<tr><td style="padding:28px;">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0">
<tr><td style="padding-bottom:16px;">
<span style="display:inline-block;background:{status_bg};color:{status_ink};border-radius:6px;padding:7px 11px;font-size:12px;font-weight:bold;">{escape(label)}</span>
</td></tr>
<tr><td><h1 style="margin:0;font-size:25px;line-height:33px;color:#172b46;">{escape(heading)}</h1></td></tr>
<tr><td style="padding-top:16px;"><p style="margin:0;color:#475569;font-size:15px;line-height:24px;">Hello,</p>
<p style="margin:12px 0 0;color:#334155;font-size:15px;line-height:24px;">{escape(intro)}</p></td></tr>
{otp_html}
<tr><td style="padding-top:20px;"><div style="padding:14px 16px;border-left:4px solid #f97316;background:#fff7ed;color:#334155;font-size:14px;line-height:22px;">{escape(instructions)}</div></td></tr>
</table>
</td></tr>
<tr><td style="border-top:1px solid #e2e8f0;padding:20px 28px;background:#f8fafc;">
<p style="font-size:13px;line-height:20px;color:#172b46;font-weight:bold;margin:0 0 8px;">{escape(signature)}</p>
<p style="font-size:12px;line-height:19px;color:#64748b;margin:0;">{escape(privacy)}</p>
</td></tr>
</table>
</td></tr>
</table></body></html>"""

    msg = EmailMessage()
    msg["From"] = f"NEXUS AI Demo <{mailbox}>"
    msg["To"] = recipient
    msg["Subject"] = f"NEXUS AI | {subject}"
    msg["Date"] = formatdate(localtime=True)
    msg["Message-ID"] = make_msgid()
    msg.set_content(plain, charset="utf-8")
    msg.add_alternative(html_body, subtype="html", charset="utf-8")
    return msg


def gmail_sender(mailbox, password):
    """Same authenticated Gmail transport and explicit recipient as Step 20.3."""
    def send(kind, recipient, code=None):
        msg = build_notification_message(mailbox, recipient, kind, code)
        with smtplib.SMTP_SSL("smtp.gmail.com", 465, context=ssl.create_default_context(), timeout=20) as smtp:
            smtp.login(mailbox, password)
            smtp.send_message(msg, from_addr=mailbox, to_addrs=[recipient])
    return send


def verify_and_enable(queue, address, input_fn=input, now_fn=time.time):
    """Operator is local and must confirm consent. OTP is never persisted/logged in live mode."""
    address = recipient_address(address)
    if not address or address == queue.mailbox:
        return address == queue.mailbox
    with queue.lock, queue.connect() as con:
        known = con.execute("SELECT 1 FROM verified_recipients WHERE account=? AND address=?",
                            (queue.account,address)).fetchone()
    consent = input_fn(f"Recipient {address} is a consenting adult demo participant or your own inbox? Type YES to enable: ")
    if consent.strip() != "YES":
        print("Skipped recipient.")
        return False
    if known:
        queue.active_recipients.add(address)
        print("Previously verified recipient enabled for this session.")
        return True
    # Persistent cooldown/quota survives worker restarts; verification itself is a mail.
    now=now_fn()
    verification_id=hashlib.sha256((queue.account+"|verify|"+secrets.token_hex(24)).encode()).hexdigest()
    with queue.lock, queue.connect() as con:
        count=con.execute("SELECT count(*) FROM messages WHERE account=? AND created>?", (queue.account, now-86400)).fetchone()[0]
        recent=con.execute("SELECT 1 FROM messages WHERE account=? AND recipient=? AND kind='verification' AND created>?",
                           (queue.account,address,now-VERIFY_TTL)).fetchone()
        if count>=DAILY_LIMIT or recent:
            print("Verification paused: daily demo limit or 10-minute recipient cooldown.")
            return False
        con.execute("INSERT INTO messages(id,account,kind,created,state,recipient) VALUES(?,?,?,?,?,?)",
                    (verification_id,queue.account,"verification",now,"sending",address))
    otp=f"{secrets.randbelow(1000000):06d}"
    expiry=now_fn()+VERIFY_TTL
    try:
        if queue.dry:
            print("DRY RUN ONLY - simulated verification code:",otp,flush=True)
            state,reason="simulated","No email sent (dry run)"
        else:
            queue.send("verification",address,otp)
            state,reason="sent","Verification accepted by Gmail SMTP"
            print("Verification email sent. Check the recipient inbox.",flush=True)
    except smtplib.SMTPAuthenticationError:
        state,reason="failed","Gmail sign-in failed; check App Password"
    except Exception as exc:
        print("SMTP diagnostic:", type(exc).__name__, getattr(exc, "smtp_code", ""), flush=True)
        state,reason="uncertain","Verification SMTP error; check recipient inbox"
    with queue.lock, queue.connect() as con:
        con.execute("UPDATE messages SET state=?,reason=? WHERE id=?", (state,reason,verification_id))
    if state=="failed":
        print(reason)
        return False
    if state=="uncertain":
        print(reason)
    # At most five attempts; re-start does not free the persistent mail cooldown.
    for attempt in range(5):
        if now_fn()>expiry:
            break
        reply=input_fn("Enter the NEXUS 6-digit code from the recipient (Enter to skip): ").strip()
        if not reply:
            return False
        if now_fn()>expiry:
            break
        if re.fullmatch(r"[0-9]{6}",reply) and hmac.compare_digest(reply,otp):
            with queue.lock, queue.connect() as con:
                con.execute("INSERT OR REPLACE INTO verified_recipients(account,address,verified_at) VALUES(?,?,?)",
                            (queue.account,address,now_fn()))
            queue.active_recipients.add(address)
            print("Recipient verified and enabled.")
            return True
        print("Incorrect code.")
    print("Verification not completed; this recipient will receive no notifications.")
    return False


def configure_recipients(queue, requested, forget=None):
    # Revocation also cancels any previously accepted, not-yet-sent events.
    if forget:
        with queue.lock, queue.connect() as con:
            for raw in forget:
                address=recipient_address(raw)
                if not address or address==queue.mailbox:
                    continue
                con.execute("DELETE FROM verified_recipients WHERE account=? AND address=?", (queue.account,address))
                con.execute("UPDATE messages SET state='cancelled',reason='Recipient revoked' WHERE account=? AND recipient=? AND state='queued'",
                            (queue.account,address))
    addresses=list(dict.fromkeys(recipient_address(raw) for raw in requested.split(",") if raw.strip()))
    if "" in addresses or len(addresses)>MAX_EXTRA_RECIPIENTS:
        print("Invalid email or too many addresses; continuing sender-only.")
        return
    for address in addresses:
        verify_and_enable(queue,address)


def handler_for(queue, token):
    class Handler(BaseHTTPRequestHandler):
        # No request payload, token or private email in terminal logs.
        def log_message(self, *args):
            pass

        def origin_ok(self):
            return self.headers.get("Host") == HOST and self.headers.get("Origin") == ORIGIN

        def reply(self, code, obj=None):
            payload = json.dumps(obj or {}).encode("utf-8")
            self.send_response(code)
            if self.origin_ok():
                self.send_header("Access-Control-Allow-Origin", ORIGIN)
                self.send_header("Vary", "Origin")
            self.send_header("Content-Type", "application/json")
            self.send_header("Cache-Control", "no-store")
            self.send_header("Content-Length", str(len(payload)))
            self.end_headers()
            self.wfile.write(payload)

        def do_OPTIONS(self):
            if not self.origin_ok():
                return self.reply(403)
            self.send_response(204)
            self.send_header("Access-Control-Allow-Origin", ORIGIN)
            self.send_header("Vary", "Origin")
            self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
            self.send_header("Access-Control-Allow-Headers", "Content-Type, X-Nexus-Email-Key")
            self.send_header("Access-Control-Max-Age", "300")
            self.end_headers()

        def authorized(self):
            key = self.headers.get("X-Nexus-Email-Key", "")
            return self.origin_ok() and hmac.compare_digest(key.encode("utf-8"), token.encode("utf-8"))

        def do_GET(self):
            if not self.authorized():
                return self.reply(403, {"error": "Reconnect with the private email key"})
            if self.path != "/status":
                return self.reply(404)
            return self.reply(200, queue.status())

        def do_POST(self):
            if not self.authorized():
                return self.reply(403, {"error": "Reconnect with the private email key"})
            try:
                size = int(self.headers.get("Content-Length", "0"))
                if not 0 < size <= 4096 or self.headers.get("Content-Type", "").split(";")[0] != "application/json":
                    return self.reply(400, {"error": "Invalid request"})
                self.connection.settimeout(5)
                body = json.loads(self.rfile.read(size))
                if not isinstance(body, dict):
                    return self.reply(400)
            except (ValueError, OSError):
                return self.reply(400)
            if self.path == "/test":
                if body:
                    return self.reply(400)
                # Same test request within a minute is deduplicated.
                code, result = queue.submit("test:" + str(int(time.time() // 60)), "test", queue.mailbox)
            elif self.path == "/event":
                if set(body) != {"eventKey", "kind", "parentEmail"} or body.get("kind") not in ("present", "absent", "late", "result"):
                    return self.reply(400, {"error": "Invalid event"})
                key = body.get("eventKey")
                if not isinstance(key, str) or not key.startswith("event:"):
                    return self.reply(400, {"error": "Invalid event key"})
                code, result = queue.submit(key, body["kind"], body["parentEmail"])
            else:
                return self.reply(404)
            return self.reply(code, result)
    return Handler


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--dry-run", action="store_true", help="Simulate only. No SMTP.")
    parser.add_argument("--forget-recipient", action="append", default=[], help="Revoke remembered recipient verification and cancel pending mail.")
    args = parser.parse_args()
    print("NEXUS AI | Step 20.4 Parent Email (private laptop demo)", flush=True)
    print("Sender + explicitly enabled, mailbox-verified demo recipients only.")
    print("Use consenting adult or your own test inboxes; no real student data.")
    mailbox = input("Your Gmail address: ").strip().lower()
    if not GMAIL_RE.fullmatch(mailbox):
        raise SystemExit("Enter a personal Gmail address ending in @gmail.com.")
    password = ""
    if not args.dry_run:
        password = "".join(getpass.getpass("Google App Password (hidden, NOT Gmail login password): ").split())
        if len(password) != 16 or not password.isascii() or not password.isalnum():
            raise SystemExit("Use a 16-character Google App Password.")
    # Folder is already marked private and ignored by the installer; password stays in RAM.
    db = Path(__file__).resolve().parent / "private" / ("queue-dry-run.sqlite3" if args.dry_run else "queue.sqlite3")
    token = secrets.token_urlsafe(32)
    # Bind before starting the worker: never run two email senders on the same queue.
    class LocalServer(ThreadingHTTPServer):
        daemon_threads = True
    try:
        server = LocalServer(("127.0.0.1", PORT), BaseHTTPRequestHandler)
    except OSError:
        raise SystemExit("Email port 8021 is in use. Close the previous email worker first.")
    try:
        queue = Queue(db, mailbox, dry=args.dry_run, send=gmail_sender(mailbox, password))
        addresses=input("Extra demo recipient email(s), comma separated (Enter = sender only): ").strip()
        configure_recipients(queue,addresses,args.forget_recipient)
        print(f"Enabled demo recipients: {len(queue.active_recipients)}", flush=True)
        server.RequestHandlerClass = handler_for(queue, token)
    except Exception:
        server.server_close()
        raise
    stop = threading.Event()
    def run_queue():
        while not stop.is_set():
            try:
                if not queue.work_once():
                    stop.wait(1)
                else:
                    stop.wait(2)
            except sqlite3.Error:
                print("Email queue database busy; will retry processing.", flush=True)
                stop.wait(3)
    thread = threading.Thread(target=run_queue, daemon=True)
    thread.start()
    print(f"\nEmail worker: http://{HOST} ({'DRY RUN' if args.dry_run else 'GMAIL'})")
    print("PRIVATE EMAIL KEY (only paste into Nexus Admin > Notifications):")
    print(token, flush=True)
    print("Keep this terminal open. Do not share key or app password.", flush=True)
    try:
        server.serve_forever(poll_interval=0.5)
    except KeyboardInterrupt:
        pass
    finally:
        stop.set()
        server.server_close()
        thread.join(timeout=25)
        print("Email worker stopped. Classic, Walk-through and Studio are unaffected.")

if __name__ == "__main__":
    main()

