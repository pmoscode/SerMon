# Verworfene Pakete (Empfang)

Empfangene Pakete, die der Kernel pro Sekunde verworfen hat, etwa weil Puffer voll waren.

## Einordnung

Dauerhafte Werte deuten auf Überlast oder zu kleine Puffer hin. Wenige Drops pro Minute auf einem ruhigen Interface
sind meist harmlos: Linux zählt auch Frames als verworfen, für die es kein Protokoll kennt, etwa die
Schleifenerkennung von Switches oder LLDP. Die Standardregel meldet deshalb erst ab einem Drop pro Sekunde.

Metrik: `sermon_network_receive_drops_per_second`
