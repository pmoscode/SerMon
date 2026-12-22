# Charts and time range

All charts on a page show the same time range and follow the mouse pointer together.

## Using them

- **Pick a time range:** with the buttons (15 minutes to 30 days). The range always ends now and moves along.
- **Zoom in:** drag across an area of a chart. All charts on the page zoom with it.
- **Back:** double-click a chart or use “Reset zoom”.
- **Read values:** under the mouse pointer a box shows the time and the values of all lines, the largest first; the line at the pointer stands out. In the same way the log histogram and the failed logins show the range of the bar with the counts per severity or node, the small trends in fleet, capacity and dashboards the time and value, and the heatmap the node, range and value of the cell.
- **Legend:** clicking an entry hides the line or shows it again, the axis adapts. Pointing at an entry highlights its line. From the sixth line on, the colours repeat dashed.
- **Loading:** the first load shows “Loading …” over the chart. When a chart loads again, e.g. after changing the time range, the old values stay and a thin bar at the top of the chart shows that new ones are coming.

## Resolution

The last 15 minutes have a value per second, older data has 10-second, minute and hour values. For long ranges a point shows the average of a period, so short spikes look flatter.

## Gaps

A gap in a line means there are no values for that time, for example because the server was off or the agent had no connection. The agent sends buffered values once it is connected again.
