# NEXUS AI - Free WhatsApp Message Sharing (Step 8)

This update is based on the previous `NEXUS_FIX.zip` and keeps its password-recovery, teacher-delete, request-popup, student approval, roll number, and parent activation features.

## What is new?

- Parent activation code -> **Open WhatsApp with message (FREE)**.
- Student/Parent Forgot Password reset code -> **Open WhatsApp with message (FREE)**.
- Message includes the one-time code and brief instructions, already filled in.
- **Copy message** fallback, if WhatsApp cannot open.
- Checks that the phone is a valid Pakistan format (`03xxxxxxxxx` or `92xxxxxxxxxx`) before enabling the chat link.
- Masks most of the recipient's number in the Admin screen.

**Very important:** This button opens a draft. **It does not automatically send the OTP.** Admin has to check the correct chat and press WhatsApp's **Send** button. It uses no paid API, but requires a normal internet-connected WhatsApp account and can incur the user's ordinary internet charges. Message delivery cannot be guaranteed or tracked by this demo.

## How to test

1. Back up the old project folder. Extract the ZIP and open its `nexus-ai` folder in VS Code. Do not reset browser site data; run on the same localhost host and port as before.
2. Run `npm.cmd install`, then `npm.cmd run dev`.
3. Log in as Admin -> Accounts & Approvals -> Parent accounts & WhatsApp invitations, then generate a setup code for a **fictional** parent with a valid test number you control. Click **Open WhatsApp with message (FREE)**, verify the chat and press Send.
4. For a Student Forgot Password request, Admin -> Student & Parent password recovery -> **Verify & generate code**, then click the same WhatsApp button. For a student, the destination is the verified parent WhatsApp contact on the student record.
5. The recipient uses the code in Parent Activation or Forgot Password. New code replaces the old code; unused code works once until replaced/cancelled (this local demo does not expire it automatically).

## Limitations

No WhatsApp Business API, backend, cross-device account synchronization, real-delivery receipt, automatic sending, or secure production OTP verification. Do not put real minors' data or real secrets in the local demo. For production use a secure server, parent consent, verified recipient, short-lived codes, rate limiting and audit log.

## Test status

All included Node unit/smoke tests passed, including URL encoding, Pakistani phone validation and both WhatsApp draft messages. JSX parsing was checked; a full browser test still needs npm dependency installation in the user's environment.
