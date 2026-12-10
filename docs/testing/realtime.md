# Live updates: phone test script (#17)

Run this on the deployed Worker with two devices: a phone (the one under test) and a
laptop. Note the phone model, OS, browser and app versions before starting. Record
each step as pass, fail or not run, with what you saw, in the table at the end.

`npm run dev` reloads the page when the server restarts, which hides whether the socket
recovered on its own. Test against the deployed Worker, or `npm run preview` locally.

## Setup

1. On the laptop, create a board and copy the invitation link.
2. On the phone, open the link and join. Check the header shows **Connected** (green dot).
3. On the laptop, add a note. The phone should show it within a second or two.

## Steps

| # | Do this on the phone | Expect |
| --- | --- | --- |
| 1 | Leave the board open for 2 minutes without touching it. | Still **Connected**; a note added on the laptop appears at once. |
| 2 | Start typing a note, don't post it. Switch to another app for 30 s, come back. | Draft still there. Header **Connected** within a few seconds. |
| 3 | Lock the phone for 2 minutes while the laptop adds two notes. Unlock. | Both notes appear without reloading. **Session updated** shown. |
| 4 | Join a WhatsApp voice call, leave the board in the background for 5 minutes while the laptop moves to Group. Come back to the browser. | Board shows Group. Any half-typed draft is kept. |
| 5 | Turn on airplane mode. | Header shows **Offline** (hollow dot) within a second. |
| 6 | With airplane mode still on, try to post a note. | A clear "could not save" message. The text stays in the editor. |
| 7 | Turn airplane mode off. | **Reconnecting…** (amber dot) at most briefly, then **Connected**. Notes added on the laptop meanwhile appear. Post the note from step 6. |
| 8 | Switch from Wi-Fi to mobile data (or back) without going offline. | **Connected** again within about 35 s at worst (the heartbeat replaces a dead socket). Laptop notes still arrive. |
| 9 | Walk out of Wi-Fi range slowly, so the signal fades rather than drops. | Within 35 s of the connection dying, **Reconnecting…**; back to **Connected** once signal returns. |
| 10 | Leave the tab in the background for 30 minutes, then return. | **Connected** within a few seconds; board is current. |

Repeat steps 2–9 in iOS Safari and in Android Chrome, if both are available.

## Results

| Date | Device / OS / browser | Steps passed | Failures and notes |
| --- | --- | --- | --- |
| | | | |

Copy anything that fails into an issue, with the step number, what you saw, and how long
you were away.
