NEXUS AI | Step 20.3 | Verified Recipient Email Demo
====================================================
This is an incremental upgrade from Step 20.2. It does not modify face
recognition, attendance saving, AI Studio, remote camera, or RAG.

1. Stop ONLY the email worker (port 8021) with Ctrl+C.
   Do not stop the existing Step184 or Studio processes.
2. In the project root run the Step20.3 installer.
3. Start the upgraded worker:
   .\studio\.venv\Scripts\python.exe .\parent-email\server.py
   Enter your original sender Gmail and existing Google App Password.
4. At "Extra demo recipient email(s)", enter a second inbox you own or a
   consenting adult demo participant's email; separate multiple addresses
   with commas (maximum 10 extra addresses). Enter alone means sender-only.
   The local operator must confirm explicit consent for each address.
5. For each new address, a NEXUS verification email is sent. Enter the
   6-digit NEXUS code from that inbox (not a Google code). The code expires
   after ten minutes and allows up to five attempts. Press Enter to skip.
   Verified addresses are remembered locally in SQLite, but must still be
   explicitly enabled and consent reconfirmed at every worker restart.
6. Keep the terminal open. In the existing private localhost Chrome tab,
   go to Admin > Notifications, enter the NEW private email key and connect.
   Confirm the intended address is listed under Enabled demo recipient mailboxes.
7. Account & Approvals > edit the fictional student's linked parent account
   so its notification email exactly matches that enabled address. Correct
   conflicting signup proposals using the parent editor. Mark a new
   confirmed attendance (Classic, Walk, QR, or manual) or submit a new MCQ.
   No old records are sent retroactively. A saved present/absent/late event
   is deduplicated by student/date; a result by student/exam. New emails use
   the active linked account address, not the sender unless they match.
8. To disable an address, restart the worker and omit it. To erase remembered
   verification and cancel queued emails for that address, start:
   .\studio\.venv\Scripts\python.exe .\parent-email\server.py --forget-recipient "recipient@example.com"
   Do not include the forgotten address again unless fresh consent and
   verification are intended. SMTP-accepted messages cannot be recalled.

Safe defaults:
- Worker bound only to 127.0.0.1:8021; exact localhost frontend origin and
  private random key required for status and event API.
- Recipients are never enabled by the browser. Only the local terminal can
  enable and verify. The sender's own authenticated inbox remains the default.
- All events use fixed templates with no student names, scores, photos,
  phone numbers or identity. Verification code and SMTP password are not
  written to the database. Only the addresses, verified timestamps and
  queue metadata are recorded locally. Do not publish private/ or backups.
- Existing Step20.2 queue SQLite DB is migrated in place; old messages retain
  the sender destination and deduplication history. An omitted or revoked
  recipient's not-yet-sent queued messages are cancelled. Messages already
  accepted by Gmail cannot be recalled. Failed/uncertain messages are not
  blindly retried. 20 attempts/accepted events per rolling 24 hours including
  verification and tests; demo-only cap, not a promise about Gmail limits.
- For local simulation only add --dry-run (separate database and no SMTP).
- Mailbox ownership is not verified guardian identity. Browser login and
  student/parent membership are simulated, editable localStorage data.
  This is NOT approved for real pupil or school records; do not use real
  identities/grades or send notifications to guardians without consent.
  True online use requires server-authenticated roles, authoritative records,
  server-owned guardian associations, consent revocation and hosted mail
  infrastructure. This worker still needs the laptop running.
- Announcements and automatic daily absence calculation remain pending.
- Rollback: stop the email worker; restore all six backed-up files from the Step20_3 backup. Never downgrade to the old email worker with an
  upgraded live queue containing multi-recipient messages (old code could
  interpret them as sender-only). Use the new worker in sender-only mode
  instead, or preserve/move the entire upgraded private queue before rollback.
