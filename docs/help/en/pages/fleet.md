# Fleet

The overview of all servers you may see in your node groups – with status and the most important key figures at a glance.

## Reading this page

- From top to bottom: the **situation** in one sentence with the counters per state (a click filters) and what else is pending (alerts, security updates, reboots); then **All nodes**: first those under **Needs attention**, the worst in front, then the others by group, each group foldable. Every node appears exactly once; “2 of 3” at a group means that one of its nodes stands further up. With a filter and in the table all matches are in one list.
- Why a node stands out is on its tile: the names of its open alerts, a yellow or red bar above the threshold or “Last seen”. If many nodes have the same open alert, the situation names it once; a click leads to these alerts.
- The state comes from the key figures (warning from 80 %, critical from 90 %) and is raised by the node's open alerts: a critical alert makes it critical. Acknowledged and muted alerts don't count.
- **Online** means the agent reported within the last 60 seconds. A server without contact shows as **offline**, even if it only lost its network.
- The key figures show the latest value of the past minute: [CPU busy](help:figures/cpu_busy), [memory](help:figures/memory_used) and [fullest file system](help:figures/filesystem_max_used), [uptime](help:figures/uptime) and the CPU trend of the last 15 minutes on the tiles; [load per CPU](help:figures/load_per_cpu) and [network](help:figures/network) also in the table.
- A missing key figure has not been sent by the agent yet, for example right after it started.
- [Tags](help:concepts/tags) such as `env=prod` appear below the name; the **Tag** filter shows only servers with that pair, and the search finds tags too.

## Typical next steps

1. Check offline servers: is the `sermon-agent` service running, can the server be reached?
2. Open servers with unusual values and look at the history in the node detail. How the charts work is explained in [Charts and time range](help:concepts/charts).
3. Add new servers with “Add node”.
