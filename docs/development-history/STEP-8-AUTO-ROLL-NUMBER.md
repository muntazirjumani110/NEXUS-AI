# Step 8 Roll Number Auto-Assignment Fix (13 December 2026)

- Student self-registration no longer asks for a roll number.
- Admin approval automatically generates a unique demo roll number, e.g. `NEX-10A-001`, `NEX-10A-002` for class `10-A`.
- Admin direct student registration also generates a roll number automatically. The Admin edit form shows the existing number as read-only.
- Existing approved student records with a blank roll number get a roll the next time the application opens. Pending, rejected and disabled applications remain unassigned. Existing numbers and parent links are preserved.
- Student Directory, Digital Student ID, QR labels, attendance exports all use the same stored roll number. A student keeps the same roll number if their class is edited.
- The number allocation counter persists in browser localStorage and is not reset by student deletion. Each class has a separate sequence.
- Existing approved records are NOT deleted. Do not clear browser localStorage when upgrading.
- **Local demo only**: For real multi-device simultaneous enrollment a backend transaction and database UNIQUE constraint are essential. The browser demo cannot securely guarantee global uniqueness across multiple computers.

## Test
1. Backup the old `nexus-ai` project, unpack this ZIP, then run `npm.cmd install` and `npm.cmd run dev` in the folder.
2. Open the same browser and same localhost origin as before; do not clear site data.
3. Login as a demo student or create a student self-registration. Roll number field no longer exists on Student Sign Up.
4. Login as Admin, visit Accounts & Approvals and approve a pending student.
5. Open Students and confirm the roll number is `NEX-<class>-001` (or next available), then check Digital Student ID.
6. Refresh browser; the roll number should remain the same.
