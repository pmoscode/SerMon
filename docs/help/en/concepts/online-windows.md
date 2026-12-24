# Online windows

Some hosts run only at times by plan, such as a backup server that works a few hours at night and then switches itself off. For them you enter online windows on the node page under **Manage**: windows per weekday with start, duration and time zone. Without windows a node always runs, as before.

## What a window means

The node **comes online in each window**. When it goes off again is its own business, also in the middle of the window. For a node with online windows therefore:

- **No "node offline" and no "reboot detected":** switching off and starting are its normal course.
- **"Online window missed"** (`system.node.window_missed`, critical) comes **at the end of a window** in which it did not report. The alert ends with its next report. A long window reports a failed start only at its end; to be warned earlier, choose a shorter window.
- In the fleet it shows as **"Off as planned"** and does not count as an outage. Once it missed a window, it shows as "Offline".

A window that began before the online windows were saved does not count yet. Maintenance windows mute this alert as well.

## Several windows

Up to 14 windows per node, each 15 minutes to 24 hours long, e.g. Monday to Friday from 01:00 for 4 h and at the weekend from 22:00 for 3 h. A window may span midnight; the times hold in the chosen time zone, also across the change to and from daylight saving time.

## Updates

The rollout of updates skips nodes that are offline. If the window of the update policy lies outside the online windows, the node gets no automatic updates; place the windows so that they overlap.

Admins of the node's group set online windows, with a fresh confirmation of the password; every change is in the audit log with the old and the new state.
