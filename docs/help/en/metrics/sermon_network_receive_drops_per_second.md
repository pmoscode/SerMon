# Dropped packets (receive)

Received packets the kernel dropped per second, e.g. because buffers were full.

## Reading it

Lasting values point to overload or too small buffers. A few drops per minute on a quiet interface are usually
harmless: Linux also counts frames as dropped for which it knows no protocol, such as the loop detection of switches
or LLDP. The default rule therefore reports only from one drop per second.

Metric: `sermon_network_receive_drops_per_second`
