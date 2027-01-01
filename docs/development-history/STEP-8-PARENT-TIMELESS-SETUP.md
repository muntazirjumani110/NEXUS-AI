# Step 8 Parent Setup Code (No Time Expiry)

This revision changes **newly generated** parent invitations from 6-digit / 15-minute OTPs into 12-character single-use setup codes. It is NOT a permanent login PIN.

## Exact parent flow
1. Student self-registers without a roll number. Admin reviews and approves. The system assigns the roll number and links the verified guardian.
2. In Admin > Accounts & Approvals, select **Generate setup code** for a parent not yet active. Admin must independently confirm the guardian/phone relationship.
3. A random 12-character setup code appears on screen, and the **Open WhatsApp** link pre-fills a message. The Admin manually presses Send. (This local demo does not send real automatic WhatsApp messages.)
4. Parent can enter phone number, code, and new password on **Parent Activation** at any time after issue: **no expiry time** for NEW codes. Code works once; five wrong attempts lock it. The Admin can cancel or replace it, instantly invalidating the previous code.
5. Successful activation clears the invitation. Parent then logs in whenever desired using **mobile number + own password**. There is no OTP requirement on ordinary login. Parent must never share passwords with Admin.
6. Existing active parents cannot be issued a new setup code by this screen; the normal login continues. Password recovery requires a separate identity-verified process (not included).

## Existing project data
- Old 15-minute codes retain their original expiry, rather than silently being resurrected. Issue a **new** code once after installing this revision.
- Approved students, auto-assigned roll numbers, parent/child links and existing active-parent passwords stay unchanged.
- Continue using the same browser, same port, and same localhost origin as the previous demo. **Do not clear localStorage**.

## Security limitation
This is a **single-browser local demonstration**, not a secure production school deployment. The entire data store is editable in browser localStorage; another device cannot share accounts. A non-expiring code is inherently riskier if its WhatsApp message is exposed; for real deployments, prefer short-lived server-issued invitations, robust guardian verification, server-side hashing, rate limits, revocation and audit logs. No real child data or live parent numbers should be entered into this demo.

## Basic checks
`node tests/check-project.mjs`
`node tests/check-parent-hotfix.mjs`
`node tests/check-auto-roll.mjs`

Run locally with `npm.cmd install` and `npm.cmd run dev` from inside `nexus-ai` on Windows.
