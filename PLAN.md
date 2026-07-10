2. Camera Preview Bug

Current issue:

After joining the meeting:

Turn camera OFF.
Turn camera ON again.

The application indicates that the camera is ON, but the local user cannot see their own video preview.

Other participants may still receive the video correctly, but the local preview is not restored.

Required Fix
Ensure the local preview always reconnects to the latest local video stream after re-enabling the camera.
The PiP/self-view should always stay synchronized with the active local stream.
3. Dynamic Layout Resizing

Currently opening Chat, Whiteboard, Participants or File Sharing does not resize the meeting area intelligently.

Required Behavior

When any side panel is opened:

Automatically resize the meeting layout according to the panel.

Examples:

Participants

Small side panel

Video Area ████████████████
Participants ██
Chat

Medium width

Video Area ████████████
Chat █████
File Sharing

Medium width

Video Area ████████████
Files █████
Whiteboard

Largest workspace

Video ███████
Whiteboard ███████████████

The whiteboard should receive significantly more space than the other side panels.

When the panel is closed, restore the previous meeting layout automatically.

4. Per-User Layout

The UI state should be completely local.

Example:

If User A opens Chat:

Only User A's layout changes.

Users B, C and D continue using their own layouts.

Likewise:

User B opens Whiteboard → only B's screen changes.
User C opens Participants → only C's screen changes.
User D opens File Sharing → only D's screen changes.

Opening or closing UI panels should never affect another participant's interface.

5. Better Empty States

Improve placeholders such as:

Waiting for participants...
Connecting...
Camera Off

Use:

Icons
Better typography
Consistent spacing
Softer colors

instead of plain text.

6. Meeting Layout Polish

Improve visual hierarchy.

Examples:

Better use of available screen space.
Larger presentation area when appropriate.
Better thumbnail sizing.
Smoother resizing transitions.
7. Panel Animations

When opening or closing:

Chat
Whiteboard
Participants
File Sharing

Add smooth animations.

Examples:

Slide in/out
Fade
Width transition

Avoid sudden layout jumps.

8. Responsive Behaviour

Ensure dynamic resizing works correctly on:

Desktop
Tablet
Mobile

Each device should use an optimized layout rather than simply shrinking the desktop version.

9. General UI Polish

Review the entire meeting interface for consistency.

Improve:

Spacing
Padding
Alignment
Border radius
Shadows
Icons
Typography
Hover states
Focus states

Maintain a consistent modern design similar to Google Meet.